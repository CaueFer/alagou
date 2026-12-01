package com.alagou.zone.service;

import com.alagou.officialdata.tide.TideExtreme;
import com.alagou.officialdata.tide.TideType;
import com.alagou.zone.dto.TideData;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class TideEstimatorTest {

    private static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");

    @Test
    void withoutExtremesTheTideIsUnknown() {
        TideData tide = TideEstimator.estimate(List.of(), NOW);

        assertThat(tide.status()).isEqualTo("UNKNOWN");
        assertThat(tide.currentHeightMeters()).isNull();
        assertThat(TideEstimator.estimate(null, NOW).status()).isEqualTo("UNKNOWN");
    }

    @Test
    void interpolatesHalfwayBetweenLowAndHighTide() {
        TideData tide = TideEstimator.estimate(List.of(
                new TideExtreme(NOW.minus(Duration.ofHours(3)), 0.2, TideType.LOW),
                new TideExtreme(NOW.plus(Duration.ofHours(3)), 1.2, TideType.HIGH)), NOW);

        assertThat(tide.currentHeightMeters()).isCloseTo(0.7, within(0.001));
        assertThat(tide.lastUpdate()).isEqualTo(NOW);
    }

    @Test
    void statusFollowsTheNearestExtreme() {
        TideData tide = TideEstimator.estimate(List.of(
                new TideExtreme(NOW.minus(Duration.ofHours(1)), 1.1, TideType.HIGH),
                new TideExtreme(NOW.plus(Duration.ofHours(5)), 0.1, TideType.LOW)), NOW);

        assertThat(tide.status()).isEqualTo("HIGH_TIDE");
    }

    @Test
    void outsideTheForecastWindowUsesTheNearestHeight() {
        TideData tide = TideEstimator.estimate(List.of(
                new TideExtreme(NOW.minus(Duration.ofHours(8)), 0.3, TideType.LOW),
                new TideExtreme(NOW.minus(Duration.ofHours(2)), 1.0, TideType.HIGH)), NOW);

        assertThat(tide.currentHeightMeters()).isEqualTo(1.0);
        assertThat(tide.status()).isEqualTo("HIGH_TIDE");
    }
}
