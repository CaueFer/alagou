package com.alagou.zone.service;

import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.zone.GeoPoint;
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
import com.alagou.zone.dto.ZoneData;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.doThrow;

class ZoneSnapshotTest {

    private static final Instant NOW = Instant.parse("2026-09-20T15:00:00Z");

    private final ObjectMapper objectMapper = JsonMapper.builder()
            .addModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build();
    private final ZoneSnapshotRepository repository = mock(ZoneSnapshotRepository.class);

    private static ZoneData data(String id, RainData rain, RiverData river, CivilDefenseData civilDefense) {
        return new ZoneData(id, id, List.of(), rain, river, null, civilDefense, OverallStatus.NORMAL, NOW);
    }

    @Test
    void snapshotsAreRestoredOnStartupAndBrokenOnesAreSkipped() throws Exception {
        RiverData river = new RiverData(2.0, 3.0, RiverStatus.ATTENTION, NOW);
        RainData rain = new RainData(RainWindow.of(1.0, 2.0), RainWindow.of(3.0, 4.0), List.of("A"),
                RainStatus.NORMAL, NOW);
        CivilDefenseData civilDefense = new CivilDefenseData(CivilDefenseRiskLevel.ALERT, List.of("x"), NOW);
        String payload = objectMapper.writeValueAsString(data("centro", rain, river, civilDefense));
        when(repository.findAll()).thenReturn(List.of(
                new ZoneSnapshot("centro", payload, NOW),
                new ZoneSnapshot("oeste", "{not json", NOW)));

        ZoneService service = new ZoneService(objectMapper, repository);
        service.loadZones();

        assertThat(service.getAllZoneData()).extracting(ZoneData::zoneId).containsExactly("centro");
        assertThat(service.getLastKnownRiverData("centro")).isEqualTo(river);
        assertThat(service.getLastKnownRainData("centro")).isEqualTo(rain);
        assertThat(service.getLastKnownCivilDefenseData("centro")).isEqualTo(civilDefense);
    }

    @Test
    void lastKnownDataFallsBackWhenTheSnapshotLacksThatSource() {
        when(repository.findAll()).thenReturn(List.of());
        ZoneService service = new ZoneService(objectMapper, repository);
        service.updateZoneData(data("centro", null, null, null));

        assertThat(service.getLastKnownRiverData("centro").status()).isEqualTo(RiverStatus.UNKNOWN);
        assertThat(service.getLastKnownRainData("centro").status()).isEqualTo(RainStatus.UNKNOWN);
        assertThat(service.getLastKnownCivilDefenseData("centro").riskLevel()).isEqualTo(CivilDefenseRiskLevel.NONE);
    }

    @Test
    void updatePersistsTheSnapshotAndSurvivesSerializationErrors() throws Exception {
        ZoneService service = new ZoneService(objectMapper, repository);
        service.updateZoneData(data("centro", null, null, null));

        ArgumentCaptor<ZoneSnapshot> saved = ArgumentCaptor.forClass(ZoneSnapshot.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getZoneId()).isEqualTo("centro");
        assertThat(saved.getValue().getPayload()).contains("\"zoneId\":\"centro\"");
        assertThat(saved.getValue().getUpdatedAt()).isEqualTo(NOW);

        ObjectMapper failing = spy(objectMapper);
        doThrow(new JsonProcessingException("boom") {}).when(failing).writeValueAsString(any());
        ZoneSnapshotRepository untouched = mock(ZoneSnapshotRepository.class);
        ZoneService failingService = new ZoneService(failing, untouched);

        failingService.updateZoneData(data("oeste", null, null, null));

        assertThat(failingService.getZoneData("oeste")).isPresent();
        verify(untouched, never()).save(any());
    }

    @Test
    void zoneGeometryHelpers() {
        Zone empty = new Zone("x", "x", List.of(List.of(), List.of(List.of())));
        assertThat(empty.centroid()).isNull();
        assertThat(new Zone("x", "x", null).riverSamplingPoint()).isNull();

        GeoPoint river = new GeoPoint(-26.2, -48.7);
        Zone withRiver = new Zone("x", "x", List.of(), List.of(), river, false);
        assertThat(withRiver.riverSamplingPoint()).isEqualTo(river);
    }
}
