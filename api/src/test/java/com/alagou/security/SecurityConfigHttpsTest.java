package com.alagou.security;

import com.alagou.admin.AdminController;
import com.alagou.admin.AdminService;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(value = AdminController.class, properties = {
        "app.security.jwt.secret=test-secret-with-at-least-thirty-two-bytes!!",
        "app.security.jwt.expiration-ms=60000",
        "app.security.cors.allowed-origins=http://localhost:[*]",
        "app.security.require-https=true"
})
@Import({SecurityConfig.class, JwtTokenProvider.class, RestAuthenticationEntryPoint.class,
        ClientIpResolver.class, SecurityConfigHttpsTest.Metrics.class})
class SecurityConfigHttpsTest {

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
    private PasswordEncoder passwordEncoder;

    @MockBean
    private AdminService adminService;

    @Test
    void plainHttpRequestsAreRedirectedToHttps() throws Exception {
        mockMvc.perform(get("/api/admin/overview"))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("https://localhost/api/admin/overview"));
    }

    @Test
    void passwordEncoderIsBcrypt() {
        String hash = passwordEncoder.encode("secret");

        assertThat(hash).startsWith("$2");
        assertThat(passwordEncoder.matches("secret", hash)).isTrue();
    }
}
