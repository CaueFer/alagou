package com.alagou.controller;

import com.alagou.alert.AlertType;
import com.alagou.alert.Severity;
import com.alagou.alert.controller.AlertController;
import com.alagou.alert.service.AlertService;
import com.alagou.camera.controller.CameraController;
import com.alagou.camera.service.CameraService;
import com.alagou.clearreport.service.ClearReportService;
import com.alagou.confirmation.service.ConfirmationService;
import com.alagou.dto.LoginRequest;
import com.alagou.dto.RegisterRequest;
import com.alagou.feed.FeedController;
import com.alagou.feed.RecentAlertsService;
import com.alagou.health.HealthController;
import com.alagou.presence.PresenceController;
import com.alagou.presence.PresenceService;
import com.alagou.security.ClientIpResolver;
import com.alagou.service.AuthService;
import com.alagou.weather.controller.WeatherController;
import com.alagou.weather.service.WeatherService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {AlertController.class, AuthController.class, FeedController.class,
        WeatherController.class, CameraController.class, HealthController.class, PresenceController.class})
@AutoConfigureMockMvc(addFilters = false)
class PublicControllersTest {

    @Autowired private MockMvc mockMvc;

    @MockBean private AlertService alertService;
    @MockBean private ConfirmationService confirmationService;
    @MockBean private ClearReportService clearReportService;
    @MockBean private ClientIpResolver clientIpResolver;
    @MockBean private AuthService authService;
    @MockBean private RecentAlertsService recentAlertsService;
    @MockBean private WeatherService weatherService;
    @MockBean private CameraService cameraService;
    @MockBean private PresenceService presenceService;
    @MockBean private DataSource dataSource;

    @Test
    void alertEndpointsDelegateToTheirServices() throws Exception {
        when(alertService.findAll(any(), any())).thenReturn(List.of());
        when(clientIpResolver.resolve(any())).thenReturn("10.0.0.1");

        mockMvc.perform(get("/api/alerts").param("expired", "false")).andExpect(status().isOk());
        verify(alertService).findAll(false, "recent");

        mockMvc.perform(get("/api/alerts/5")).andExpect(status().isOk());
        verify(alertService).findById(5L);

        MockMultipartFile photo = new MockMultipartFile("photos", "a.jpg", "image/jpeg", new byte[]{1});
        mockMvc.perform(multipart("/api/alerts").file(photo)
                        .param("type", "USER").param("username", "Maria")
                        .param("severity", "SEVERE").param("lat", "-26.3").param("lng", "-48.8"))
                .andExpect(status().isCreated());
        verify(alertService).create(eq(AlertType.USER), eq("Maria"), eq(Severity.SEVERE), eq(-26.3), eq(-48.8), anyList());

        mockMvc.perform(post("/api/alerts/5/confirmations").param("username", "Maria"))
                .andExpect(status().isCreated());
        verify(confirmationService).create(5L, "Maria", "10.0.0.1");

        mockMvc.perform(post("/api/alerts/5/clear-reports").param("username", "Maria"))
                .andExpect(status().isCreated());
        verify(clearReportService).create(5L, "Maria", "10.0.0.1");
    }

    @Test
    void alertParametersAreValidated() throws Exception {
        mockMvc.perform(post("/api/alerts/5/confirmations").param("username", "<script>"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void authEndpointsDelegateToTheService() throws Exception {
        mockMvc.perform(post("/api/auth/google").contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"tok\"}")).andExpect(status().isOk());
        verify(authService).loginWithGoogle("tok");

        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Ana\",\"email\":\"ana@x.com\",\"password\":\"12345678\"}"))
                .andExpect(status().isOk());
        verify(authService).register(new RegisterRequest("Ana", "ana@x.com", "12345678"));

        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"ana@x.com\",\"password\":\"12345678\"}"))
                .andExpect(status().isOk());
        verify(authService).login(new LoginRequest("ana@x.com", "12345678"));

        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"not-an-email\",\"password\":\"\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void listingEndpointsDelegateToTheirServices() throws Exception {
        when(recentAlertsService.listRecentAlerts()).thenReturn(List.of());
        when(cameraService.listAll()).thenReturn(List.of());

        mockMvc.perform(get("/api/recent-alerts")).andExpect(status().isOk()).andExpect(content().json("[]"));
        mockMvc.perform(get("/api/cameras")).andExpect(status().isOk()).andExpect(content().json("[]"));
        mockMvc.perform(get("/api/weather").param("lat", "-26.3").param("lng", "-48.8")).andExpect(status().isOk());
        verify(weatherService).getCurrentWeather(-26.3, -48.8);
    }

    @Test
    void presenceHeartbeatReturnsActiveUsers() throws Exception {
        when(presenceService.recordHeartbeat("abc")).thenReturn(4L);

        mockMvc.perform(post("/api/presence/heartbeat").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"deviceId\":\"abc\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeUsers").value(4));
    }

    @Test
    void healthEndpointsReportApiAndDatabaseState() throws Exception {
        mockMvc.perform(get("/api/health")).andExpect(status().isOk())
                .andExpect(content().string("Alagou API funcionando!"));

        Connection valid = mock(Connection.class);
        when(valid.isValid(2)).thenReturn(true);
        Connection invalid = mock(Connection.class);
        when(dataSource.getConnection()).thenReturn(valid, invalid).thenThrow(new SQLException("down"));

        mockMvc.perform(get("/api/db")).andExpect(status().isOk()).andExpect(jsonPath("$.database").value("up"));
        mockMvc.perform(get("/api/db")).andExpect(status().isServiceUnavailable());
        mockMvc.perform(get("/api/db")).andExpect(status().isServiceUnavailable());
    }
}
