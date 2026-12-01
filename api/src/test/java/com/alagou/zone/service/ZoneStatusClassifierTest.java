package com.alagou.zone.service;

import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.officialdata.rain.RainThresholds;
import com.alagou.officialdata.river.RiverDischargeReading;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.RainStatus;
import com.alagou.zone.RiverStatus;
import com.alagou.zone.dto.CivilDefenseData;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ZoneStatusClassifierTest {

    private static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");

    private ZoneStatusClassifier classifier;

    @BeforeEach
    void setUp() {
        RainThresholds thresholds = new RainThresholds();
        thresholds.getLastHour().setAttention(10.0);
        thresholds.getLastHour().setAlert(20.0);
        thresholds.getLastHour().setCritical(30.0);
        thresholds.getLast24Hours().setAttention(50.0);
        thresholds.getLast24Hours().setAlert(80.0);
        thresholds.getLast24Hours().setCritical(100.0);
        classifier = new ZoneStatusClassifier(thresholds);
    }

    private static RainData rain(RainStatus status) {
        return new RainData(RainWindow.of(null, null), RainWindow.of(null, null), List.of(), status, NOW);
    }

    private static RiverData river(RiverStatus status) {
        return new RiverData(null, null, status, NOW);
    }

    private static CivilDefenseData civilDefense(CivilDefenseRiskLevel level) {
        return new CivilDefenseData(level, List.of(), NOW);
    }

    @Test
    void rainUsesTheWorstBetweenMeasuredAndForecast() {
        assertThat(classifier.classifyRain(RainWindow.of(25.0, 2.0), RainWindow.of(null, null)))
                .isEqualTo(RainStatus.ALERT);
        assertThat(classifier.classifyRain(RainWindow.of(1.0, 12.0), RainWindow.of(null, null)))
                .isEqualTo(RainStatus.ATTENTION);
    }

    @Test
    void rainUsesTheWorstBetweenLastHourAndLast24Hours() {
        assertThat(classifier.classifyRain(RainWindow.of(5.0, null), RainWindow.of(120.0, null)))
                .isEqualTo(RainStatus.CRITICAL);
    }

    @Test
    void rainWithoutValuesIsUnknown() {
        assertThat(classifier.classifyRain(RainWindow.of(null, null), null)).isEqualTo(RainStatus.UNKNOWN);
    }

    @ParameterizedTest
    @CsvSource({"10.0,15.0,NORMAL", "10.0,20.0,ATTENTION", "10.0,30.0,ALERT", "0.0,30.0,UNKNOWN"})
    void riverUsesTheRatioBetweenForecastPeakAndCurrentDischarge(double current, double peak, RiverStatus expected) {
        assertThat(classifier.classifyRiver(new RiverDischargeReading(current, peak, NOW))).isEqualTo(expected);
    }

    @Test
    void overallIsTheWorstOfAllSources() {
        assertThat(classifier.classifyOverall(rain(RainStatus.NORMAL), river(RiverStatus.ATTENTION),
                civilDefense(CivilDefenseRiskLevel.EMERGENCY))).isEqualTo(OverallStatus.CRITICAL);
        assertThat(classifier.classifyOverall(rain(RainStatus.ALERT), river(RiverStatus.NORMAL),
                civilDefense(CivilDefenseRiskLevel.NONE))).isEqualTo(OverallStatus.ALERT);
    }

    @Test
    void overallWithoutMeasurementsIsUnknownInsteadOfNormal() {
        assertThat(classifier.classifyOverall(rain(RainStatus.UNKNOWN), river(RiverStatus.UNKNOWN),
                civilDefense(CivilDefenseRiskLevel.NONE))).isEqualTo(OverallStatus.UNKNOWN);
    }

    @Test
    void worsenedComparesSeverity() {
        assertThat(ZoneStatusClassifier.worsened(OverallStatus.UNKNOWN, OverallStatus.ALERT)).isTrue();
        assertThat(ZoneStatusClassifier.worsened(OverallStatus.CRITICAL, OverallStatus.ALERT)).isFalse();
    }
}
