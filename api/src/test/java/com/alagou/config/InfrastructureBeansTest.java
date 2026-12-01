package com.alagou.config;

import com.alagou.civildefense.scheduler.CivilDefenseNoticeScheduler;
import com.alagou.civildefense.service.CivilDefenseNoticeService;
import com.alagou.officialdata.HttpClientConfig;
import com.alagou.officialdata.weather.CurrentWeatherReading;
import com.alagou.officialdata.openmeteo.OpenMeteoForecastClient;
import com.alagou.weather.dto.WeatherResponse;
import com.alagou.weather.service.WeatherService;
import io.micrometer.observation.ObservationRegistry;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.client.RestClient;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class InfrastructureBeansTest {

    @Test
    void httpClientBeansBuildRestClients() {
        HttpClientConfig config = new HttpClientConfig();
        RestClient.Builder builder = RestClient.builder();

        config.outboundHttpTimeouts().customize(builder);

        assertThat(builder.build()).isNotNull();
        assertThat(config.civilDefenseNewsRestClientBuilder(ObservationRegistry.NOOP).build()).isNotNull();
    }

    @Test
    void weatherServiceCachesByRoundedCoordinates() {
        OpenMeteoForecastClient client = mock(OpenMeteoForecastClient.class);
        Instant observed = Instant.parse("2026-09-20T15:00:00Z");
        when(client.fetchCurrentWeather(-26.301, -48.849))
                .thenReturn(new CurrentWeatherReading(22.0, "Chuva", 61, true, observed));
        WeatherService service = new WeatherService(client);

        WeatherResponse first = service.getCurrentWeather(-26.301, -48.849);
        WeatherResponse second = service.getCurrentWeather(-26.302, -48.8488);

        assertThat(first).isEqualTo(second);
        assertThat(first).isEqualTo(new WeatherResponse(22.0, "Chuva", 61, true, observed));
        verify(client, times(1)).fetchCurrentWeather(-26.301, -48.849);
    }

    @Test
    void civilDefenseSchedulerWrapsFailures() {
        CivilDefenseNoticeService service = mock(CivilDefenseNoticeService.class);
        CivilDefenseNoticeScheduler scheduler = new CivilDefenseNoticeScheduler(service);

        scheduler.ingestNotices();
        verify(service).ingestNotices();

        doThrow(new RuntimeException("offline")).when(service).ingestNotices();
        assertThatThrownBy(scheduler::ingestNotices)
                .isInstanceOf(IllegalStateException.class)
                .hasRootCauseMessage("offline");
    }

    @Test
    void uploadedPhotosGetSafeHeaders() throws Exception {
        UploadPhotoHeadersFilter filter = new UploadPhotoHeadersFilter();
        FilterChain chain = mock(FilterChain.class);

        MockHttpServletResponse png = new MockHttpServletResponse();
        filter.doFilter(new MockHttpServletRequest("GET", "/uploads/photos/a.png"), png, chain);
        assertThat(png.getContentType()).isEqualTo("image/png");
        assertThat(png.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(png.getHeader("Content-Disposition")).isEqualTo("inline");
        assertThat(png.getHeader("Cache-Control")).isEqualTo("public, max-age=86400");

        MockHttpServletResponse other = new MockHttpServletResponse();
        filter.doFilter(new MockHttpServletRequest("GET", "/uploads/photos/a.webp"), other, chain);
        assertThat(other.getContentType()).isEqualTo("image/jpeg");
    }
}
