package com.alagou.exception;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Path;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class GlobalExceptionHandlerMappingTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void domainExceptionsMapToTheirStatus() {
        assertResponse(handler.handleNotFound(new ResourceNotFoundException("missing")),
                HttpStatus.NOT_FOUND, "missing");
        assertResponse(handler.handleBusinessRule(new BusinessRuleException("rule")),
                HttpStatus.UNPROCESSABLE_ENTITY, "rule");
        assertResponse(handler.handleInvalidCredentials(new InvalidCredentialsException("creds")),
                HttpStatus.UNAUTHORIZED, "creds");
        assertResponse(handler.handleIllegalArgument(new IllegalArgumentException("bad")),
                HttpStatus.BAD_REQUEST, "bad");
    }

    @Test
    void fieldValidationErrorsAreJoined() throws Exception {
        BeanPropertyBindingResult result = new BeanPropertyBindingResult(new Object(), "request");
        result.addError(new FieldError("request", "email", "must not be blank"));
        result.addError(new FieldError("request", "password", "too short"));
        MethodParameter parameter = new MethodParameter(Object.class.getMethod("equals", Object.class), 0);

        ResponseEntity<ErrorResponse> response = handler.handleValidation(
                new MethodArgumentNotValidException(parameter, result));

        assertResponse(response, HttpStatus.BAD_REQUEST, "email: must not be blank; password: too short");
    }

    @Test
    void constraintViolationsAreJoined() {
        Set<ConstraintViolation<?>> violations = new LinkedHashSet<>(List.of(
                violation("lat", "out of range"), violation("lng", "out of range")));

        ResponseEntity<ErrorResponse> response = handler.handleConstraintViolation(
                new ConstraintViolationException(violations));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().detail().split("; "))
                .containsExactlyInAnyOrder("lat: out of range", "lng: out of range");
    }

    @Test
    void handlerMethodValidationHidesDetails() {
        ResponseEntity<ErrorResponse> response = handler.handleHandlerMethodValidation(
                mock(HandlerMethodValidationException.class));

        assertResponse(response, HttpStatus.BAD_REQUEST, "Parâmetros da requisição fora dos limites permitidos.");
    }

    private static ConstraintViolation<?> violation(String path, String message) {
        ConstraintViolation<?> violation = mock(ConstraintViolation.class);
        Path propertyPath = mock(Path.class);
        when(propertyPath.toString()).thenReturn(path);
        when(violation.getPropertyPath()).thenReturn(propertyPath);
        when(violation.getMessage()).thenReturn(message);
        return violation;
    }

    private static void assertResponse(ResponseEntity<ErrorResponse> response, HttpStatus status, String detail) {
        assertThat(response.getStatusCode()).isEqualTo(status);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().detail()).isEqualTo(detail);
    }
}
