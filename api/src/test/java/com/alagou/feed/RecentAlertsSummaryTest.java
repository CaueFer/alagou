package com.alagou.feed;

import com.alagou.alert.AlertType;
import com.alagou.alert.Severity;
import com.alagou.alert.dto.AlertResponse;
import com.alagou.alert.service.AlertService;
import com.alagou.civildefense.service.CivilDefenseNoticeService;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.RainStatus;
import com.alagou.zone.RiverStatus;
import com.alagou.zone.Zone;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import com.alagou.zone.dto.TideData;
import com.alagou.zone.dto.ZoneData;
import com.alagou.zone.service.ZoneService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RecentAlertsSummaryTest {

    private static final Instant NOW = Instant.parse("2026-09-20T15:00:00Z");

    @Mock private AlertService alertService;
    @Mock private CivilDefenseNoticeService civilDefenseNoticeService;
    @Mock private ZoneService zoneService;

    private RecentAlertsService service;

    @BeforeEach
    void setUp() {
        service = new RecentAlertsService(alertService, civilDefenseNoticeService, zoneService);
        lenient().when(alertService.findAll(false, "recent")).thenReturn(List.of());
        lenient().when(civilDefenseNoticeService.listNotices()).thenReturn(List.of());
        lenient().when(zoneService.getAllZoneData()).thenReturn(List.of());
        lenient().when(zoneService.getZones()).thenReturn(List.of());
    }

    private static AlertResponse alert(long id, AlertType type, Severity severity) {
        return new AlertResponse(id, type, "ana", severity, -26.3, -48.8, List.of(), 0, 0, NOW, NOW.minusSeconds(id));
    }

    private static ZoneData zone(String id, RainData rain, RiverData river, TideData tide) {
        return new ZoneData(id, id, List.of(), rain, river, tide, null, OverallStatus.UNKNOWN, NOW);
    }

    private List<String> summaries() {
        return service.listRecentAlerts().stream().map(RecentAlertResponse::summary).toList();
    }

    @Test
    void userAlertsDescribeEachSeverityAndSkipNonUserTypes() {
        when(alertService.findAll(false, "recent")).thenReturn(List.of(
                alert(1, AlertType.USER, Severity.MODERATE),
                alert(2, AlertType.USER, Severity.SEVERE),
                alert(3, AlertType.USER, Severity.CRITICAL),
                alert(4, AlertType.CLIMATIC, Severity.CRITICAL)));

        assertThat(summaries()).containsExactly(
                "Alagamento moderado relatado por ana",
                "Alagamento grave relatado por ana",
                "Alagamento crítico relatado por ana");
    }

    @Test
    void climaticSummaryFallsBackFromRainToRiverToTide() {
        RainData noAverage = new RainData(RainWindow.of(null, null), RainWindow.of(null, null), List.of(),
                RainStatus.UNKNOWN, NOW);
        RainData nullWindow = new RainData(null, null, List.of(), RainStatus.UNKNOWN, NOW);
        when(zoneService.getAllZoneData()).thenReturn(List.of(
                zone("rain", new RainData(null, RainWindow.of(12.4, null), List.of(), RainStatus.NORMAL, NOW), null, null),
                zone("river", noAverage, new RiverData(1.5, null, RiverStatus.NORMAL, NOW), null),
                zone("tide", nullWindow, new RiverData(null, null, RiverStatus.UNKNOWN, NOW),
                        new TideData(1.2, NOW, "HIGH_TIDE")),
                zone("tide-only", null, null, new TideData(null, NOW, "UNKNOWN")),
                zone("nothing", null, null, null)));

        assertThat(summaries()).containsExactlyInAnyOrder(
                "Chuva em 24h: 12mm",
                "Vazão do rio: 1.5m³/s",
                "Maré: 1.2m",
                "Dados climáticos atualizados");
    }

    @Test
    void climaticAlertsWithoutUsableGeometryHaveNoCoordinates() {
        RiverData river = new RiverData(1.0, null, RiverStatus.NORMAL, NOW);
        when(zoneService.getAllZoneData()).thenReturn(List.of(
                zone("no-polygon", null, river, null),
                zone("empty-polygon", null, river, null),
                zone("empty-rings", null, river, null),
                zone("empty-ring", null, river, null),
                zone("unknown-zone", null, river, null)));
        when(zoneService.getZones()).thenReturn(List.of(
                new Zone("no-polygon", "x", null),
                new Zone("empty-polygon", "x", List.of()),
                new Zone("empty-rings", "x", List.of(List.of())),
                new Zone("empty-ring", "x", List.of(List.of(List.of())))));

        assertThat(service.listRecentAlerts()).hasSize(5).allSatisfy(item -> {
            assertThat(item.lat()).isNull();
            assertThat(item.lng()).isNull();
        });
    }
}
