package com.alagou.security;

import com.alagou.domain.Role;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JwtTokenProviderTest {

    private static final String SECRET = "test-secret-with-at-least-thirty-two-bytes!!";

    private final JwtTokenProvider provider = new JwtTokenProvider(SECRET, 60_000);

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void generatedTokensRoundTrip() {
        String token = provider.generateToken(7L, "a@b.c", Role.ADMIN);

        assertThat(provider.validateAndGetUser(token))
                .contains(new JwtTokenProvider.AuthenticatedUser(7L, "ADMIN"));
    }

    @Test
    void rejectsGarbageExpiredForeignAndWrongIssuerTokens() {
        assertThat(provider.validateAndGetUser("garbage")).isEmpty();
        assertThat(provider.validateAndGetUser("")).isEmpty();

        String expired = new JwtTokenProvider(SECRET, -1_000).generateToken(1L, "a@b.c", Role.USER);
        assertThat(provider.validateAndGetUser(expired)).isEmpty();

        String foreign = new JwtTokenProvider("another-secret-with-at-least-thirty-two-bytes", 60_000)
                .generateToken(1L, "a@b.c", Role.USER);
        assertThat(provider.validateAndGetUser(foreign)).isEmpty();

        String wrongIssuer = Jwts.builder().issuer("someone-else").subject("1")
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8))).compact();
        assertThat(provider.validateAndGetUser(wrongIssuer)).isEmpty();

        String nonNumericSubject = Jwts.builder().issuer("alagou").subject("abc")
                .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8))).compact();
        assertThat(provider.validateAndGetUser(nonNumericSubject)).isEmpty();
    }

    @Test
    void filterAuthenticatesUsersWithoutRoleWithNoAuthorities() throws Exception {
        JwtTokenProvider mockProvider = mock(JwtTokenProvider.class);
        when(mockProvider.validateAndGetUser("tkn"))
                .thenReturn(Optional.of(new JwtTokenProvider.AuthenticatedUser(5L, null)));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer tkn");
        FilterChain chain = mock(FilterChain.class);
        MockHttpServletResponse response = new MockHttpServletResponse();

        new JwtAuthenticationFilter(mockProvider).doFilter(request, response, chain);

        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        assertThat(authentication.getPrincipal()).isEqualTo(5L);
        assertThat(authentication.getAuthorities()).isEmpty();
        verify(chain).doFilter(request, response);
    }
}
