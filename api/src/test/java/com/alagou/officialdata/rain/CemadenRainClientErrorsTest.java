package com.alagou.officialdata.rain;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class CemadenRainClientErrorsTest {

    private static final String CATALOG = """
            estacoes([{"estacao":[
              {"idestacao":1,"codibge":4209102,"nomeestacao":"Centro","latitude":-26.3,"longitude":-48.8}
            ]}])
            """;

    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    private final CemadenRainClient client = new CemadenRainClient(builder, new ObjectMapper(),
            "https://cemaden/catalog", "https://cemaden/readings", "SC", 4209102);

    private void respond(String... bodies) {
        for (String body : bodies) {
            server.expect(method(HttpMethod.GET)).andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
        }
    }

    @Test
    void emptyCatalogBodyIsRejected() {
        server.expect(method(HttpMethod.GET)).andRespond(withSuccess());

        assertThatThrownBy(client::fetchCityReadings)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("resposta vazia para o catálogo de estações");
    }

    @Test
    void catalogWithoutJsonpEnvelopeIsRejected() {
        respond("[]");

        assertThatThrownBy(client::fetchCityReadings).hasMessageContaining("catálogo de estações em formato inesperado");
    }

    @Test
    void catalogWithReversedEnvelopeIsRejected() {
        respond(")oops(");

        assertThatThrownBy(client::fetchCityReadings).hasMessageContaining("formato inesperado");
    }

    @Test
    void malformedCatalogJsonIsRejected() {
        respond("estacoes({broken)");

        assertThatThrownBy(client::fetchCityReadings).hasMessageContaining("Falha ao ler o catálogo");
    }

    @Test
    void catalogWithoutCityStationsIsRejected() {
        respond("estacoes([{\"estacao\":[{\"idestacao\":2,\"codibge\":1}]}])");

        assertThatThrownBy(client::fetchCityReadings).hasMessageContaining("nenhuma estação para o código IBGE");
    }

    @Test
    void readingsThatAreNotAnArrayAreRejected() {
        respond(CATALOG, "{}");

        assertThatThrownBy(client::fetchCityReadings).hasMessageContaining("leituras de chuva em formato inesperado");
    }

    @Test
    void malformedReadingsAreRejected() {
        respond(CATALOG, "[{broken");

        assertThatThrownBy(client::fetchCityReadings).hasMessageContaining("Falha ao ler as leituras de chuva");
    }

    @Test
    void readingsFromUnknownStationsAndBadTimestampsAreHandled() {
        respond(CATALOG, """
                [
                  {"idestacao":99,"codibge":4209102,"acc1hr":1.0},
                  {"idestacao":1,"codibge":4209102,"acc1hr":1.0,"datahoraUltimovalor":"ontem"},
                  {"idestacao":1,"codibge":4209102,"acc1hr":2.0,"datahoraUltimovalor":"  "},
                  {"idestacao":1,"codibge":4209102,"acc1hr":3.0}
                ]
                """);

        List<CemadenRainReading> readings = client.fetchCityReadings();

        assertThat(readings).hasSize(3).allSatisfy(reading -> assertThat(reading.observedAt()).isNull());
    }
}
