package com.alagou.admin;

import com.alagou.admin.dto.ApiStatusResponse;
import com.alagou.domain.Role;
import com.alagou.security.ClientIpResolver;
import com.alagou.security.JwtTokenProvider;
import com.alagou.security.RestAuthenticationEntryPoint;
import com.alagou.security.SecurityConfig;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(value = AdminController.class, properties = {
        "app.security.jwt.secret=test-secret-with-at-least-thirty-two-bytes!!",
        "app.security.jwt.expiration-ms=60000",
        "app.security.cors.allowed-origins=http://localhost:[*]"
})
@Import({SecurityConfig.class, JwtTokenProvider.class, RestAuthenticationEntryPoint.class,
        ClientIpResolver.class, AdminControllerSecurityTest.Metrics.class})
class AdminControllerSecurityTest {

    @TestConfiguration
    static class Metrics {
        @Bean
        MeterRegistry meterRegistry() {
            return new SimpleMeterRegistry();
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @MockBean
    private AdminService adminService;

    private String bearer(Role role) {
        return "Bearer " + jwtTokenProvider.generateToken(1L, "x@alagou.app", role);
    }

    @Test
    void anonymousRequestsGetAJsonUnauthorized() throws Exception {
        mockMvc.perform(get("/api/admin/overview"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Autenticação necessária"))
                .andExpect(header().string("X-Frame-Options", "DENY"));
    }

    @Test
    void invalidOrNonBearerTokensAreIgnored() throws Exception {
        mockMvc.perform(get("/api/admin/overview").header("Authorization", "Bearer not-a-jwt"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/overview").header("Authorization", "Basic abc"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void regularUsersAreForbidden() throws Exception {
        mockMvc.perform(get("/api/admin/overview").header("Authorization", bearer(Role.USER)))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminsReachEveryAdminEndpoint() throws Exception {
        String token = bearer(Role.ADMIN);
        when(adminService.status()).thenReturn(new ApiStatusResponse("UP", "UP", Instant.EPOCH, 1, Instant.EPOCH, "v"));
        when(adminService.listAlerts(any(), any(), any(), anyString(), any())).thenReturn(List.of());
        when(adminService.alertTimeline(any())).thenReturn(List.of());
        when(adminService.listSchedulers()).thenReturn(List.of());

        mockMvc.perform(get("/api/admin/overview").header("Authorization", token)).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/alerts").header("Authorization", token)).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/alerts/timeline").header("Authorization", token)).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/schedulers").header("Authorization", token)).andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/status").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));

        verify(adminService).listAlerts(null, null, null, "recent", 50);
        verify(adminService).alertTimeline(7);
    }

    @Test
    void corsPreflightAllowsConfiguredOrigins() throws Exception {
        mockMvc.perform(options("/api/admin/overview")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
    }
}
