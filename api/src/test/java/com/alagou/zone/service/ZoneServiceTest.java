package com.alagou.zone.service;

import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.RainStatus;
import com.alagou.zone.RiverStatus;
import com.alagou.zone.Zone;
import com.alagou.zone.ZoneSnapshot;
import com.alagou.zone.dao.ZoneSnapshotRepository;
import com.alagou.zone.dto.CivilDefenseData;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import com.alagou.zone.dto.TideData;
import com.alagou.zone.dto.ZoneData;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ZoneServiceTest {

    @Mock
    private ZoneSnapshotRepository snapshotRepository;

    private ZoneService zoneService;

    @BeforeEach
    void setUp() {
        when(snapshotRepository.findAll()).thenReturn(List.of());
        ObjectMapper objectMapper = JsonMapper.builder()
                .addModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .build();
        zoneService = new ZoneService(objectMapper, snapshotRepository);
        zoneService.loadZones();
    }

    @Test
    void shouldLoadZonesFromJson() {
        List<Zone> zones = zoneService.getZones();

        assertFalse(zones.isEmpty());
        assertEquals(8, zones.size());

        Zone centro = zones.stream()
                .filter(z -> z.id().equals("centro"))
                .findFirst()
                .orElseThrow();

        assertEquals("Centro", centro.name());
        assertNotNull(centro.polygon());
        assertFalse(centro.polygon().isEmpty());
        assertNull(centro.riverPoint());
        assertTrue(centro.tideAffected());
        assertFalse(centro.neighborhoods().isEmpty());
    }

    @Test
    void shouldLoadNonTideAffectedZone() {
        Zone oeste = zoneService.getZones().stream()
                .filter(z -> z.id().equals("oeste"))
                .findFirst()
                .orElseThrow();

        assertFalse(oeste.tideAffected());
        assertNull(oeste.riverPoint());
    }

    @Test
    void shouldLoadRiverPointOverrideForZoneWithoutGridRiverCell() {
        Zone leste = zoneService.getZones().stream()
                .filter(z -> z.id().equals("leste"))
                .findFirst()
                .orElseThrow();

        assertNotNull(leste.riverPoint());
        assertEquals(-26.23, leste.riverPoint().latitude());
        assertEquals(-48.83, leste.riverPoint().longitude());
        assertEquals(leste.riverPoint(), leste.riverSamplingPoint());
    }

    @Test
    void shouldLoadMultiPolygonZones() {
        Zone norte = zoneService.getZones().stream()
                .filter(z -> z.id().equals("norte"))
                .findFirst()
                .orElseThrow();

        assertFalse(norte.polygon().isEmpty());
        assertEquals(2, norte.polygon().size());
        for (List<List<List<Double>>> polygon : norte.polygon()) {
            assertFalse(polygon.isEmpty());
            List<List<Double>> exterior = polygon.get(0);
            assertEquals(exterior.get(0), exterior.get(exterior.size() - 1));
        }
    }

    @Test
    void shouldUpdateAndGetZoneData() {
        ZoneData data = new ZoneData(
                "centro",
                "Centro",
                List.of(List.of(List.of(List.of(-48.8550, -26.2950)))),
                new RainData(RainWindow.of(4.0, 6.0), RainWindow.of(40.0, 60.0), List.of("Centro"),
                        RainStatus.ATTENTION, Instant.now()),
                new RiverData(0.47, 1.2, RiverStatus.NORMAL, Instant.now()),
                new TideData(1.5, Instant.now(), "HIGH_TIDE"),
                new CivilDefenseData(CivilDefenseRiskLevel.ALERT, List.of("Alerta teste"), Instant.now()),
                OverallStatus.ALERT,
                Instant.now()
        );

        zoneService.updateZoneData(data);

        List<ZoneData> allData = zoneService.getAllZoneData();
        assertFalse(allData.isEmpty());
        assertEquals("centro", allData.get(0).zoneId());
        verify(snapshotRepository).save(any(ZoneSnapshot.class));
    }

    @Test
    void shouldReturnUnknownRiverDataForZoneWithoutSnapshot() {
        RiverData river = zoneService.getLastKnownRiverData("norte");

        assertEquals(RiverStatus.UNKNOWN, river.status());
        assertNull(river.dischargeCubicMetersPerSecond());
    }

    @Test
    void shouldReturnUnknownRainDataForZoneWithoutSnapshot() {
        RainData rain = zoneService.getLastKnownRainData("norte");

        assertEquals(RainStatus.UNKNOWN, rain.status());
        assertTrue(rain.stationNames().isEmpty());
    }

    @Test
    void shouldReturnNoneCivilDefenseForZoneWithoutSnapshot() {
        CivilDefenseData civilDefense = zoneService.getLastKnownCivilDefenseData("norte");

        assertEquals(CivilDefenseRiskLevel.NONE, civilDefense.riskLevel());
    }
}