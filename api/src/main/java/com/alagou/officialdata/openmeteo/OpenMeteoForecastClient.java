package com.alagou.officialdata.openmeteo;

import com.alagou.officialdata.rain.ForecastRainReading;
import com.alagou.officialdata.weather.CurrentWeatherReading;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Cliente único da API de previsão do Open-Meteo ({@code /v1/forecast}), usado para:
 * <ul>
 *   <li>o tempo atual do botão de clima do mapa ({@link #fetchCurrentWeather}), sob demanda;</li>
 *   <li>a chuva modelada da última hora e das últimas 24h de cada zona ({@link #fetchRain}), no job de
 *   15 minutos, ao lado da chuva medida pelo CEMADEN.</li>
 * </ul>
 * A vazão dos rios vem de outra API do Open-Meteo (flood-api) e fica no {@code OpenMeteoFloodClient}.
 */
@Component
public class OpenMeteoForecastClient {

    private static final int PAST_HOURS = 24;

    private final RestClient restClient;
    private final String baseUrl;

    public OpenMeteoForecastClient(RestClient.Builder builder, @Value("${app.officialdata.openmeteo.base-url}") String baseUrl) {
        this.restClient = builder.build();
        this.baseUrl = baseUrl;
    }

    public CurrentWeatherReading fetchCurrentWeather(double latitude, double longitude) {
        CurrentResponse response = restClient.get()
                .uri(forecastUri(latitude, longitude, Map.of("current", "temperature_2m,weather_code,is_day")))
                .retrieve()
                .body(CurrentResponse.class);

        if (response == null || response.current() == null) {
            throw new IllegalStateException("Open-Meteo retornou resposta vazia");
        }

        CurrentResponse.Current current = response.current();
        boolean isDay = current.isDay() == null || current.isDay() == 1;
        return new CurrentWeatherReading(current.temperature(), describeWeatherCode(current.weatherCode()),
                current.weatherCode(), isDay, parseUtc(current.time()));
    }

    public ForecastRainReading fetchRain(double latitude, double longitude) {
        JsonNode response = restClient.get()
                .uri(forecastUri(latitude, longitude, Map.of(
                        "hourly", "precipitation",
                        "past_hours", PAST_HOURS,
                        "forecast_hours", 1)))
                .retrieve()
                .body(JsonNode.class);

        JsonNode hourly = response != null ? response.path("hourly") : null;
        if (hourly == null || !hourly.path("precipitation").isArray() || !hourly.path("time").isArray()) {
            throw new IllegalStateException("Open-Meteo retornou resposta sem série horária de precipitação");
        }

        List<Double> values = new ArrayList<>();
        for (JsonNode value : hourly.path("precipitation")) {
            values.add(value.isNumber() ? value.asDouble() : null);
        }

        // A série traz as 24 horas passadas e mais 1 hora de previsão, que não entra no acumulado
        List<Double> completedHours = values.subList(0, Math.min(PAST_HOURS, values.size()));
        Double accumulated24h = sum(completedHours);
        Double accumulated1h = completedHours.isEmpty() ? null : completedHours.get(completedHours.size() - 1);

        JsonNode times = hourly.path("time");
        Instant observedAt = times.isEmpty() ? Instant.now() : parseUtc(times.get(times.size() - 1).asText());

        return new ForecastRainReading(accumulated1h, accumulated24h, observedAt);
    }

    private URI forecastUri(double latitude, double longitude, Map<String, Object> params) {
        UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(baseUrl)
                .queryParam("latitude", latitude)
                .queryParam("longitude", longitude)
                .queryParam("timezone", "UTC");
        params.forEach(uri::queryParam);
        return uri.build().encode().toUri();
    }

    // Com timezone=UTC o Open-Meteo devolve horários locais sem offset ("2026-09-20T15:00")
    private static Instant parseUtc(String time) {
        return LocalDateTime.parse(time).toInstant(ZoneOffset.UTC);
    }

    private static Double sum(List<Double> values) {
        double total = 0;
        boolean hasValue = false;
        for (Double value : values) {
            if (value != null) {
                total += value;
                hasValue = true;
            }
        }
        return hasValue ? total : null;
    }

    // Códigos WMO usados pelo Open-Meteo
    private static String describeWeatherCode(Integer code) {
        if (code == null) {
            return "Condição desconhecida";
        }
        if (code == 0) {
            return "Céu limpo";
        }
        if (code >= 1 && code <= 3) {
            return "Parcialmente nublado";
        }
        if (code == 45 || code == 48) {
            return "Nevoeiro";
        }
        if (code >= 51 && code <= 57) {
            return "Garoa";
        }
        if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
            return "Chuva";
        }
        if (code >= 95 && code <= 99) {
            return "Tempestade";
        }
        return "Condição desconhecida";
    }

    record CurrentResponse(Current current) {
        record Current(
                String time,
                @JsonProperty("temperature_2m") Double temperature,
                @JsonProperty("weather_code") Integer weatherCode,
                @JsonProperty("is_day") Integer isDay
        ) {}
    }
}
