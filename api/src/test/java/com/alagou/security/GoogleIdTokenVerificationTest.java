package com.alagou.security;

import com.alagou.exception.InvalidCredentialsException;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GoogleIdTokenVerificationTest {

    private final GoogleIdTokenVerifierService service = new GoogleIdTokenVerifierService("client-id");

    private GoogleIdTokenVerifier mockVerifier() {
        GoogleIdTokenVerifier verifier = mock(GoogleIdTokenVerifier.class);
        ReflectionTestUtils.setField(service, "verifier", verifier);
        return verifier;
    }

    @Test
    void initBuildsAVerifierThatRejectsMalformedTokens() {
        service.init();

        assertThat(ReflectionTestUtils.getField(service, "verifier")).isNotNull();
        assertThatThrownBy(() -> service.verify("not-a-jwt"))
                .isInstanceOf(InvalidCredentialsException.class)
                .hasMessage("Não foi possível validar o token do Google");
    }

    @Test
    void ioFailuresAreReportedAsInvalidCredentials() throws Exception {
        when(mockVerifier().verify("tkn")).thenThrow(new IOException("offline"));

        assertThatThrownBy(() -> service.verify("tkn"))
                .isInstanceOf(InvalidCredentialsException.class)
                .hasMessage("Não foi possível validar o token do Google");
    }

    @Test
    void rejectedTokensAreReportedAsInvalidOrExpired() throws Exception {
        when(mockVerifier().verify("tkn")).thenReturn(null);

        assertThatThrownBy(() -> service.verify("tkn"))
                .isInstanceOf(InvalidCredentialsException.class)
                .hasMessage("Token do Google inválido ou expirado");
    }

    @Test
    void verifiedTokensExposeTheUserInfo() throws Exception {
        GoogleIdToken.Payload payload = new GoogleIdToken.Payload();
        payload.setEmailVerified(true);
        payload.setEmail("ana@gmail.com");
        payload.setSubject("google-1");
        payload.set("name", "Ana");
        GoogleIdToken token = mock(GoogleIdToken.class);
        when(token.getPayload()).thenReturn(payload);
        when(mockVerifier().verify("tkn")).thenReturn(token);

        GoogleUserInfo info = service.verify("tkn");

        assertThat(info.email()).isEqualTo("ana@gmail.com");
        assertThat(info.name()).isEqualTo("Ana");
    }
}
