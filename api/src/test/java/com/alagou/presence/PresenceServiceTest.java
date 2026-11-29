package com.alagou.presence;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PresenceServiceTest {

    @Test
    void countsDistinctDevicesSeenInTheWindow() {
        PresenceService service = new PresenceService(120);
        String device = UUID.randomUUID().toString();

        assertThat(service.recordHeartbeat(device)).isEqualTo(1);
        assertThat(service.recordHeartbeat(device.toUpperCase())).isEqualTo(1);
        assertThat(service.recordHeartbeat(UUID.randomUUID().toString())).isEqualTo(2);
        assertThat(service.countActiveUsers()).isEqualTo(2);
    }

    @Test
    void devicesOutsideTheWindowAreForgotten() {
        PresenceService service = new PresenceService(-1);

        service.recordHeartbeat(UUID.randomUUID().toString());

        assertThat(service.countActiveUsers()).isZero();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "not-a-uuid", "0123456789012345678901234567890123456789"})
    void rejectsInvalidDeviceIds(String deviceId) {
        PresenceService service = new PresenceService(120);

        assertThatThrownBy(() -> service.recordHeartbeat(deviceId))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("deviceId inválido");
    }
}
