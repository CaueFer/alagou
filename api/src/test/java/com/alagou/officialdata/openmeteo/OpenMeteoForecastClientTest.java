package com.alagou.officialdata.openmeteo;

import com.alagou.officialdata.rain.ForecastRainReading;
import com.alagou.officialdata.weather.CurrentWeatherReading;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class OpenMeteoForecastClientTest {

    private static final String BASE_URL = "https://api.open-meteo.com/v1/forecast";

    private MockRestServiceServer server;
    private OpenMeteoForecastClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new OpenMeteoForecastClient(builder, BASE_URL);
    }

    @Nested
    class CurrentWeather {

        private CurrentWeatherReading fetch(String json) {
            server.expect(method(HttpMethod.GET))
                    .andExpect(queryParam("latitude", "-26.3"))
                    .andExpect(queryParam("longitude", "-48.8"))
                    .andExpect(queryParam("current", "temperature_2m,weather_code,is_day"))
                    .andExpect(queryParam("timezone", "UTC"))
                    .andRespond(withSuccess(json, MediaType.APPLICATION_JSON));
            CurrentWeatherReading reading = client.fetchCurrentWeather(-26.3, -48.8);
            server.verify();
            return reading;
        }

        private static String current(String code, String isDay) {
            return """
                    {"current":{"time":"2026-09-20T15:00","temperature_2m":21.5,"weather_code":%s,"is_day":%s}}
                    """.formatted(code, isDay);
        }

        @ParameterizedTest
        @CsvSource({
                "0,Céu limpo", "1,Parcialmente nublado", "3,Parcialmente nublado", "4,Condição desconhecida",
                "45,Nevoeiro", "48,Nevoeiro", "50,Condição desconhecida", "51,Garoa", "57,Garoa",
                "60,Condição desconhecida", "61,Chuva", "67,Chuva", "70,Condição desconhecida", "80,Chuva",
                "82,Chuva", "83,Condição desconhecida", "95,Tempestade", "99,Tempestade", "100,Condição desconhecida",
                "-1,Condição desconhecida"
        })
        void mapsWeatherCodesToConditions(int code, String condition) {
            assertThat(fetch(current(String.valueOf(code), "1")).condition()).isEqualTo(condition);
        }

        @Test
        void readsTheCurrentObservation() {
            CurrentWeatherReading reading = fetch(current("0", "0"));

            assertThat(reading.temperature()).isEqualTo(21.5);
            assertThat(reading.weatherCode()).isZero();
            assertThat(reading.isDay()).isFalse();
            assertThat(reading.observedAt()).isEqualTo(Instant.parse("2026-09-20T15:00:00Z"));
        }

        @Test
        void missingCodeAndDayFlagFallBackToDefaults() {
            CurrentWeatherReading reading = fetch(current("null", "null"));

            assertThat(reading.condition()).isEqualTo("Condição desconhecida");
            assertThat(reading.isDay()).isTrue();
        }

        @Test
        void emptyResponsesAreRejected() {
            assertThatThrownBy(() -> fetch("{}")).isInstanceOf(IllegalStateException.class);
        }
    }

    @Nested
    class Rain {

        private String hourlyResponse() {
            String times = IntStream.rangeClosed(0, 24)
                    .mapToObj(hour -> "\"2026-08-27T%02d:00\"".formatted(hour % 24))
                    .collect(Collectors.joining(","));
            String values = IntStream.rangeClosed(0, 24)
                    .mapToObj(hour -> hour == 23 ? "5.0" : (hour == 24 ? "9.9" : "1.0"))
                    .collect(Collectors.joining(","));
            return "{\"hourly\":{\"time\":[%s],\"precipitation\":[%s]}}".formatted(times, values);
        }

        @Test
        void accumulatesCompletedPastHoursAndIgnoresForecastHour() {
            server.expect(method(HttpMethod.GET))
                    .andExpect(queryParam("latitude", "-26.301"))
                    .andExpect(queryParam("longitude", "-48.847"))
                    .andExpect(queryParam("hourly", "precipitation"))
                    .andExpect(queryParam("past_hours", "24"))
                    .andExpect(queryParam("forecast_hours", "1"))
                    .andExpect(queryParam("timezone", "UTC"))
                    .andRespond(withSuccess(hourlyResponse(), MediaType.APPLICATION_JSON));

            ForecastRainReading reading = client.fetchRain(-26.301, -48.847);

            assertThat(reading.accumulated1hMm()).isEqualTo(5.0);
            assertThat(reading.accumulated24hMm()).isEqualTo(28.0);
        }

        @Test
        void readsObservedAtFromLastTimestamp() {
            server.expect(method(HttpMethod.GET))
                    .andRespond(withSuccess("""
                            {"hourly":{"time":["2026-08-28T14:00","2026-08-28T15:00"],"precipitation":[2.0,3.0]}}
                            """, MediaType.APPLICATION_JSON));

            ForecastRainReading reading = client.fetchRain(-26.301, -48.847);

            assertThat(reading.observedAt()).isEqualTo(Instant.parse("2026-08-28T15:00:00Z"));
            assertThat(reading.accumulated24hMm()).isEqualTo(5.0);
            assertThat(reading.accumulated1hMm()).isEqualTo(3.0);
        }

        @Test
        void failsWhenSeriesIsMissing() {
            server.expect(method(HttpMethod.GET))
                    .andRespond(withSuccess("{\"error\":true}", MediaType.APPLICATION_JSON));

            assertThatThrownBy(() -> client.fetchRain(-26.301, -48.847))
                    .isInstanceOf(IllegalStateException.class);
        }
    }
}
