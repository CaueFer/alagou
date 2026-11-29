package com.alagou.security;

import com.google.api.client.http.ByteArrayContent;
import com.google.api.client.http.GenericUrl;
import com.google.api.client.http.HttpHeaders;
import com.google.api.client.http.HttpRequest;
import com.google.api.client.http.HttpResponse;
import com.google.api.client.http.LowLevelHttpRequest;
import com.google.api.client.http.LowLevelHttpResponse;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TimeBoundedHttpTransportTest {

    private HttpServer server;
    private final AtomicReference<String> receivedBody = new AtomicReference<>();
    private final AtomicReference<String> receivedHeader = new AtomicReference<>();
    private final AtomicReference<String> receivedContentType = new AtomicReference<>();
    private final TimeBoundedHttpTransport transport =
            new TimeBoundedHttpTransport(Duration.ofSeconds(2), Duration.ofSeconds(2));

    @BeforeEach
    void startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/certs", exchange -> {
            receivedBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            receivedHeader.set(exchange.getRequestHeaders().getFirst("X-Test"));
            receivedContentType.set(exchange.getRequestHeaders().getFirst("Content-Type"));
            byte[] body = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.getResponseHeaders().add("X-Multi", "a");
            exchange.getResponseHeaders().add("X-Multi", "b");
            exchange.sendResponseHeaders(201, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    private String url() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/certs";
    }

    @Test
    void getRequestsReturnStatusHeadersAndBody() throws IOException {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Test", "hello");
        HttpRequest request = transport.createRequestFactory().buildGetRequest(new GenericUrl(url()));
        request.setHeaders(headers);

        HttpResponse response = request.execute();

        assertThat(response.getStatusCode()).isEqualTo(201);
        assertThat(response.parseAsString()).isEqualTo("{\"ok\":true}");
        assertThat(response.getContentType()).isEqualTo("application/json");
        assertThat(response.getHeaders().getHeaderStringValues("x-multi")).containsExactlyInAnyOrder("a", "b");
        assertThat(receivedHeader.get()).isEqualTo("hello");
        assertThat(receivedBody.get()).isEmpty();
    }

    @Test
    void postRequestsSendTheirBodyAndContentType() throws IOException {
        HttpRequest request = transport.createRequestFactory().buildPostRequest(new GenericUrl(url()),
                ByteArrayContent.fromString("text/plain", "payload"));

        request.execute();

        assertThat(receivedBody.get()).isEqualTo("payload");
        assertThat(receivedContentType.get()).startsWith("text/plain");
    }

    @Test
    void lowLevelResponseExposesRawMetadata() throws Exception {
        LowLevelHttpRequest request = transport.buildRequest("GET", url());
        request.addHeader("Host", "ignored.example");
        request.addHeader("Connection", "close");
        request.addHeader("X-Test", "raw");

        LowLevelHttpResponse response = request.execute();

        assertThat(response.getStatusLine()).isNull();
        assertThat(response.getReasonPhrase()).isNull();
        assertThat(response.getContentEncoding()).isNull();
        assertThat(response.getContentLength()).isEqualTo(11);
        assertThat(response.getHeaderCount()).isPositive();
        assertThat(response.getHeaderName(0)).isNotBlank();
        assertThat(response.getHeaderValue(0)).isNotNull();
        assertThat(response.getContent().readAllBytes()).hasSize(11);
        assertThat(receivedHeader.get()).isEqualTo("raw");
    }

    @Test
    void interruptionIsReportedAsIoException() throws Exception {
        LowLevelHttpRequest request = transport.buildRequest("GET", url());
        Thread.currentThread().interrupt();
        try {
            assertThatThrownBy(request::execute)
                    .isInstanceOf(IOException.class)
                    .hasMessageContaining("Interrupted");
            assertThat(Thread.currentThread().isInterrupted()).isTrue();
        } finally {
            Thread.interrupted();
        }
    }
}
