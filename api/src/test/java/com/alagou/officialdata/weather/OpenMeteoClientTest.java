package com.alagou.officialdata.weather;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class OpenMeteoClientTest {

    private static final String BASE_URL = "https://api.open-meteo.com/v1/forecast";

    private CurrentWeatherReading fetch(String json) {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenMeteoClient client = new OpenMeteoClient(builder, BASE_URL);
        server.expect(method(HttpMethod.GET))
                .andExpect(queryParam("latitude", "-26.3"))
                .andExpect(queryParam("longitude", "-48.8"))
                .andRespond(withSuccess(json, MediaType.APPLICATION_JSON));
        CurrentWeatherReading reading = client.fetchCurrent(-26.3, -48.8);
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
