package com.alagou.zone.scheduler;

import com.alagou.civildefense.CivilDefenseNotice;
import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.civildefense.dao.CivilDefenseNoticeRepository;
import com.alagou.officialdata.openmeteo.OpenMeteoForecastClient;
import com.alagou.officialdata.rain.CemadenRainClient;
import com.alagou.officialdata.rain.CemadenRainReading;
import com.alagou.officialdata.rain.CemadenStation;
import com.alagou.officialdata.rain.ForecastRainReading;
import com.alagou.officialdata.rain.RainThresholds;
import com.alagou.officialdata.river.OpenMeteoFloodClient;
import com.alagou.officialdata.river.RiverDischargeReading;
import com.alagou.officialdata.tide.TideExtreme;
import com.alagou.officialdata.tide.TideType;
import com.alagou.officialdata.tide.WorldTidesClient;
import com.alagou.push.service.PushDispatchService;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.RainStatus;
import com.alagou.zone.RiverStatus;
import com.alagou.zone.Zone;
import com.alagou.zone.dto.CivilDefenseData;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import com.alagou.zone.dto.ZoneData;
import com.alagou.zone.service.ZoneService;
import com.alagou.zone.service.ZoneStatusClassifier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OfficialDataAggregationSchedulerTest {

    @Mock
    private ZoneService zoneService;

    @Mock
    private CemadenRainClient cemadenClient;

    @Mock
    private OpenMeteoForecastClient rainForecastClient;

    @Mock
    private OpenMeteoFloodClient floodClient;

    @Mock
    private WorldTidesClient tideClient;

    @Mock
    private CivilDefenseNoticeRepository civilDefenseRepository;

    @Mock
    private PushDispatchService pushDispatchService;

    private RainThresholds rainThresholds;
    private OfficialDataAggregationScheduler scheduler;

    @BeforeEach
    void setUp() {
        rainThresholds = new RainThresholds();
        rainThresholds.getLastHour().setAttention(10.0);
        rainThresholds.getLastHour().setAlert(20.0);
        rainThresholds.getLastHour().setCritical(30.0);
        rainThresholds.getLast24Hours().setAttention(50.0);
        rainThresholds.getLast24Hours().setAlert(80.0);
        rainThresholds.getLast24Hours().setCritical(100.0);
        rainThresholds.setStationRadiusKm(5.0);

        scheduler = new OfficialDataAggregationScheduler(zoneService, cemadenClient, rainForecastClient,
                floodClient, tideClient, civilDefenseRepository, rainThresholds,
                new ZoneStatusClassifier(rainThresholds), pushDispatchService);
    }

    private Zone zone(String id, double lat, double lng, boolean tideAffected) {
        List<List<List<List<Double>>>> polygon = List.of(List.of(List.of(
                List.of(lng, lat), List.of(lng, lat), List.of(lng, lat), List.of(lng, lat))));
        return new Zone(id, id, polygon, List.of(), null, tideAffected);
    }

    private void withZones(Zone... zones) {
        when(zoneService.getZones()).thenReturn(List.of(zones));
    }

    private void quietSources() {
        lenient().doReturn(List.of()).when(cemadenClient).fetchCityReadings();
        lenient().doReturn(null)
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());
        lenient().doReturn(new RiverDischargeReading(null, null, Instant.now()))
                .when(floodClient).fetchDischarge(anyDouble(), anyDouble());
        lenient().when(civilDefenseRepository.findByPublishedAtAfterOrderByPublishedAtDesc(any()))
                .thenReturn(List.of());
        lenient().when(zoneService.getLastKnownRainData(anyString())).thenReturn(
                new RainData(RainWindow.of(null, null), RainWindow.of(null, null), List.of(),
                        RainStatus.UNKNOWN, Instant.now()));
        lenient().when(zoneService.getLastKnownRiverData(anyString())).thenReturn(
                new RiverData(null, null, RiverStatus.UNKNOWN, Instant.now()));
        lenient().when(zoneService.getLastKnownCivilDefenseData(anyString())).thenReturn(
                new CivilDefenseData(CivilDefenseRiskLevel.NONE, List.of(), Instant.now()));
        lenient().when(zoneService.getZoneData(anyString())).thenReturn(Optional.empty());
    }

    private Map<String, ZoneData> runAggregation() {
        scheduler.aggregateOfficialData();
        ArgumentCaptor<ZoneData> captor = ArgumentCaptor.forClass(ZoneData.class);
        verify(zoneService, atLeastOnce()).updateZoneData(captor.capture());
        return captor.getAllValues().stream()
                .collect(Collectors.toMap(ZoneData::zoneId, Function.identity(), (a, b) -> b));
    }

    private CemadenRainReading reading(String name, double lat, double lng, Double mm1h, Double mm24h) {
        return new CemadenRainReading(new CemadenStation(name.hashCode(), name, lat, lng),
                mm1h, mm1h, mm24h, Instant.now());
    }

    @Test
    void tideStatusIsUnknownBeforeTideRefreshRuns() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();

        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.tide().status()).isEqualTo("UNKNOWN");
    }

    @Test
    void aggregationUsesNearestExtremeFromTheDailyRefresh() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();
        Instant now = Instant.now();
        when(tideClient.fetchExtremes(anyInt())).thenReturn(List.of(
                new TideExtreme(now.plusSeconds(600), 1.8, TideType.HIGH),
                new TideExtreme(now.plusSeconds(40000), 0.3, TideType.LOW)
        ));

        scheduler.refreshTideData();
        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.tide().status()).isEqualTo("HIGH_TIDE");
        assertThat(centro.tide().currentHeightMeters()).isEqualTo(1.8);
    }

    @Test
    void tideRefreshFailurePropagatesButKeepsLastKnownExtremes() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();
        Instant now = Instant.now();
        when(tideClient.fetchExtremes(anyInt()))
                .thenReturn(List.of(new TideExtreme(now.plusSeconds(600), 1.8, TideType.HIGH)))
                .thenThrow(new IllegalStateException("WorldTides fora do ar"));

        scheduler.refreshTideData();
        assertThatThrownBy(() -> scheduler.refreshTideData())
                .isInstanceOf(IllegalStateException.class);
        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.tide().currentHeightMeters()).isEqualTo(1.8);
    }

    @Test
    void tideHeightIsInterpolatedBetweenSurroundingExtremes() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();
        Instant now = Instant.now();
        when(tideClient.fetchExtremes(anyInt())).thenReturn(List.of(
                new TideExtreme(now.minusSeconds(3600), 0.3, TideType.LOW),
                new TideExtreme(now.plusSeconds(3600), 1.8, TideType.HIGH)
        ));

        scheduler.refreshTideData();
        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.tide().currentHeightMeters()).isEqualTo((0.3 + 1.8) / 2, within(0.01));
    }

    @Test
    void tideHeightMatchesExtremeExactlyAtItsOwnInstant() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();
        Instant now = Instant.now();
        when(tideClient.fetchExtremes(anyInt())).thenReturn(List.of(
                new TideExtreme(now.minusSeconds(3600), 0.3, TideType.LOW),
                new TideExtreme(now, 1.8, TideType.HIGH),
                new TideExtreme(now.plusSeconds(3600), 0.3, TideType.LOW)
        ));

        scheduler.refreshTideData();
        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.tide().currentHeightMeters()).isEqualTo(1.8, within(0.01));
    }

    @Test
    void assignsRainStationOnlyToZonesWithinRadius() {
        withZones(zone("centro", -26.30, -48.84, false), zone("oeste", -26.30, -48.99, false));
        quietSources();
        doReturn(List.of(
                reading("Centro", -26.301, -48.841, 1.0, 4.0),
                reading("Estrada Geral Salto I", -26.296, -48.988, 2.0, 8.0)
        )).when(cemadenClient).fetchCityReadings();

        Map<String, ZoneData> zones = runAggregation();

        assertThat(zones.get("centro").rain().stationNames()).containsExactly("Centro");
        assertThat(zones.get("oeste").rain().stationNames()).containsExactly("Estrada Geral Salto I");
    }

    @Test
    void assignsRainStationToEveryZoneWhoseCentroidIsWithinRadius() {
        withZones(zone("centro", -26.300, -48.845, false), zone("distrito-industrial", -26.270, -48.845, false));
        quietSources();
        doReturn(List.of(
                reading("Costa e Silva", -26.285, -48.845, 3.0, 12.0)
        )).when(cemadenClient).fetchCityReadings();

        Map<String, ZoneData> zones = runAggregation();

        assertThat(zones.get("centro").rain().stationNames()).containsExactly("Costa e Silva");
        assertThat(zones.get("distrito-industrial").rain().stationNames()).containsExactly("Costa e Silva");
    }

    @Test
    void fallsBackToNearestZoneWhenStationIsOutsideEveryRadius() {
        withZones(zone("centro", -26.30, -48.84, false), zone("pirabeiraba", -26.18, -48.91, false));
        quietSources();
        doReturn(List.of(
                reading("Pirabeiraba", -26.25, -48.90, 4.0, 16.0)
        )).when(cemadenClient).fetchCityReadings();

        Map<String, ZoneData> zones = runAggregation();

        assertThat(zones.get("pirabeiraba").rain().stationNames()).containsExactly("Pirabeiraba");
        assertThat(zones.get("centro").rain().stationNames()).isEmpty();
    }

    @Test
    void usesWorstStationAsMeasuredRainAndAveragesItWithForecast() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(List.of(
                reading("Centro", -26.301, -48.841, 4.0, 40.0),
                reading("Costa e Silva", -26.279, -48.865, 6.0, 60.0)
        )).when(cemadenClient).fetchCityReadings();
        doReturn(new ForecastRainReading(10.0, 30.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        RainData rain = runAggregation().get("centro").rain();

        assertThat(rain.lastHour().measuredMm()).isEqualTo(6.0);
        assertThat(rain.lastHour().forecastMm()).isEqualTo(10.0);
        assertThat(rain.lastHour().averageMm()).isEqualTo(8.0);
        assertThat(rain.last24Hours().measuredMm()).isEqualTo(60.0);
        assertThat(rain.last24Hours().averageMm()).isEqualTo(45.0);
    }

    @Test
    void averageFallsBackToTheSurvivingSourceWhenTheOtherIsMissing() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(List.of(
                reading("Centro", -26.301, -48.841, null, null)
        )).when(cemadenClient).fetchCityReadings();
        doReturn(new ForecastRainReading(12.0, 55.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        RainData rain = runAggregation().get("centro").rain();

        assertThat(rain.lastHour().measuredMm()).isNull();
        assertThat(rain.lastHour().averageMm()).isEqualTo(12.0);
        assertThat(rain.stationNames()).isEmpty();
    }

    @Test
    void classifiesRainStatusAtEachThreshold() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();

        doReturn(new ForecastRainReading(5.0, 5.0, Instant.now()),
                new ForecastRainReading(10.0, 5.0, Instant.now()),
                new ForecastRainReading(20.0, 5.0, Instant.now()),
                new ForecastRainReading(30.0, 5.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.NORMAL);
        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.ATTENTION);
        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.ALERT);
        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.CRITICAL);
    }

    @Test
    void rainStatusTakesTheWorstOfBothWindows() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new ForecastRainReading(1.0, 90.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.ALERT);
    }

    @Test
    void measuredRainAloneCanTriggerAlertEvenWhenTheForecastDoesNot() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(List.of(
                reading("Centro", -26.301, -48.841, 25.0, 25.0)
        )).when(cemadenClient).fetchCityReadings();
        doReturn(new ForecastRainReading(1.0, 1.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        RainData rain = runAggregation().get("centro").rain();

        assertThat(rain.lastHour().averageMm()).isEqualTo(13.0);
        assertThat(rain.status()).isEqualTo(RainStatus.ALERT);
    }

    @Test
    void classifiesRiverStatusFromTheForecastPeakRatio() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new RiverDischargeReading(1.0, 3.5, Instant.now()))
                .when(floodClient).fetchDischarge(anyDouble(), anyDouble());

        RiverData river = runAggregation().get("centro").river();

        assertThat(river.status()).isEqualTo(RiverStatus.ALERT);
        assertThat(river.dischargeCubicMetersPerSecond()).isEqualTo(1.0);
        assertThat(river.forecastPeakCubicMetersPerSecond()).isEqualTo(3.5);
    }

    @Test
    void riverStatusIsUnknownWithoutDischarge() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new RiverDischargeReading(null, null, Instant.now()))
                .when(floodClient).fetchDischarge(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").river().status()).isEqualTo(RiverStatus.UNKNOWN);
    }

    @Test
    void computesOverallStatusAsWorstSource() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new ForecastRainReading(12.0, 5.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());
        doReturn(List.of(notice(CivilDefenseRiskLevel.EMERGENCY)))
                .when(civilDefenseRepository).findByPublishedAtAfterOrderByPublishedAtDesc(any());

        assertThat(runAggregation().get("centro").overallStatus()).isEqualTo(OverallStatus.CRITICAL);
    }

    @Test
    void overallStatusIsUnknownWhenEverySourceIsUnknownOrAbsent() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();

        assertThat(runAggregation().get("centro").overallStatus()).isEqualTo(OverallStatus.UNKNOWN);
    }

    @Test
    void zoneWithoutAnyMeasurementIsNotReportedAsNormal() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(List.of()).when(civilDefenseRepository).findByPublishedAtAfterOrderByPublishedAtDesc(any());

        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.civilDefense().riskLevel()).isEqualTo(CivilDefenseRiskLevel.NONE);
        assertThat(centro.overallStatus()).isEqualTo(OverallStatus.UNKNOWN);
    }

    @Test
    void civilDefenseStillEscalatesAZoneWithoutMeasurements() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(List.of(notice(CivilDefenseRiskLevel.ALERT)))
                .when(civilDefenseRepository).findByPublishedAtAfterOrderByPublishedAtDesc(any());

        assertThat(runAggregation().get("centro").overallStatus()).isEqualTo(OverallStatus.ALERT);
    }

    @Test
    void reportsNormalOnceThereIsAMeasurement() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new ForecastRainReading(0.0, 0.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").overallStatus()).isEqualTo(OverallStatus.NORMAL);
    }

    @Test
    void aggregationFailsWhenARainSourceIsDown() {
        quietSources();
        doThrow(new IllegalStateException("CEMADEN fora do ar")).when(cemadenClient).fetchCityReadings();

        assertThatThrownBy(() -> scheduler.aggregateOfficialData())
                .isInstanceOf(IllegalStateException.class);
        verify(zoneService, never()).updateZoneData(any());
    }

    @Test
    void doesNotAttachTideToZonesNotAffectedByIt() {
        withZones(zone("oeste", -26.30, -48.99, false));
        quietSources();

        assertThat(runAggregation().get("oeste").tide()).isNull();
    }

    @Test
    void publishesClimaticPushWhenZoneStatusWorsensIntoCritical() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        lenient().when(zoneService.getZoneData("centro")).thenReturn(Optional.of(new ZoneData(
                "centro", "centro", List.of(), null, null, null, null, OverallStatus.ALERT, Instant.now())));
        doReturn(new ForecastRainReading(30.0, 5.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        scheduler.aggregateOfficialData();

        verify(pushDispatchService).publishClimatic("centro", OverallStatus.ALERT, OverallStatus.CRITICAL);
    }

    @Test
    void doesNotPublishClimaticPushWhenStatusDoesNotWorsen() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        lenient().when(zoneService.getZoneData("centro")).thenReturn(Optional.of(new ZoneData(
                "centro", "centro", List.of(), null, null, null, null, OverallStatus.CRITICAL, Instant.now())));
        doReturn(new ForecastRainReading(30.0, 5.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        scheduler.aggregateOfficialData();

        verify(pushDispatchService, never()).publishClimatic(anyString(), any(), any());
    }

    private Zone shapelessZone(String id) {
        return new Zone(id, id, null, List.of(), null, false);
    }

    @Test
    void zonesWithoutGeometryFallBackToLastKnownRainAndRiver() {
        Zone emptyRings = new Zone("vazia", "vazia", List.of(List.of()), List.of(), null, false);
        withZones(shapelessZone("sem-forma"), emptyRings);
        quietSources();

        Map<String, ZoneData> zones = runAggregation();

        assertThat(zones.get("sem-forma").rain().status()).isEqualTo(RainStatus.UNKNOWN);
        assertThat(zones.get("sem-forma").river().status()).isEqualTo(RiverStatus.UNKNOWN);
        verify(zoneService).getLastKnownRainData("sem-forma");
        verify(zoneService).getLastKnownRiverData("vazia");
        verify(floodClient, never()).fetchDischarge(anyDouble(), anyDouble());
    }

    @Test
    void stationsAreIgnoredWhenNoZoneHasACentroid() {
        withZones(shapelessZone("sem-forma"));
        quietSources();
        doReturn(List.of(reading("Centro", -26.301, -48.841, 1.0, 4.0))).when(cemadenClient).fetchCityReadings();

        assertThat(runAggregation().get("sem-forma").rain().stationNames()).isEmpty();
    }

    @Test
    void stationsSkipZonesWithoutCentroidWhenPickingTheNearest() {
        withZones(shapelessZone("sem-forma"), zone("centro", -26.30, -48.84, false), zone("longe", -27.5, -49.9, false));
        quietSources();
        doReturn(List.of(reading("Distante", -26.0, -48.5, 1.0, 4.0))).when(cemadenClient).fetchCityReadings();

        Map<String, ZoneData> zones = runAggregation();

        assertThat(zones.get("centro").rain().stationNames()).containsExactly("Distante");
        assertThat(zones.get("longe").rain().stationNames()).isEmpty();
    }

    @Test
    void worstStationReadingWinsRegardlessOfOrder() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(List.of(
                reading("A", -26.301, -48.841, 25.0, 4.0),
                reading("B", -26.302, -48.842, 5.0, null),
                reading("C", -26.303, -48.843, null, null)
        )).when(cemadenClient).fetchCityReadings();

        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.rain().lastHour().measuredMm()).isEqualTo(25.0);
        assertThat(centro.rain().stationNames()).containsExactly("A", "B");
    }

    @Test
    void forecastFailurePropagates() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doThrow(new IllegalStateException("down")).when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThatThrownBy(() -> scheduler.aggregateOfficialData())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Open-Meteo for zone centro");
    }

    @Test
    void floodFailurePropagates() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doThrow(new IllegalStateException("down")).when(floodClient).fetchDischarge(anyDouble(), anyDouble());

        assertThatThrownBy(() -> scheduler.aggregateOfficialData())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Open-Meteo Flood for zone centro");
    }

    @Test
    void civilDefenseFailurePropagates() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        when(civilDefenseRepository.findByPublishedAtAfterOrderByPublishedAtDesc(any()))
                .thenThrow(new IllegalStateException("db down"));

        assertThatThrownBy(() -> scheduler.aggregateOfficialData())
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Failed to fetch civil defense data");
    }

    @Test
    void riverCacheIsReusedWhileFresh() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();

        scheduler.aggregateOfficialData();
        scheduler.aggregateOfficialData();

        verify(floodClient, org.mockito.Mockito.times(1)).fetchDischarge(anyDouble(), anyDouble());
    }

    @Test
    void riverRatiosMapToAttentionAndAlertAndNonPositiveDischargeIsUnknown() {
        rainThresholds.setRiverAttentionRatio(2.0);
        rainThresholds.setRiverAlertRatio(3.0);
        withZones(zone("a", -26.30, -48.84, false), zone("b", -26.30, -48.99, false),
                zone("c", -26.50, -48.84, false), zone("d", -26.50, -48.99, false));
        quietSources();
        when(floodClient.fetchDischarge(anyDouble(), anyDouble())).thenReturn(
                new RiverDischargeReading(1.0, 3.5, Instant.now()),
                new RiverDischargeReading(1.0, 2.5, Instant.now()),
                new RiverDischargeReading(1.0, 1.0, Instant.now()),
                new RiverDischargeReading(0.0, 5.0, Instant.now()));

        Map<String, ZoneData> zones = runAggregation();

        assertThat(zones.get("a").river().status()).isEqualTo(RiverStatus.ALERT);
        assertThat(zones.get("a").overallStatus()).isEqualTo(OverallStatus.ALERT);
        assertThat(zones.get("b").river().status()).isEqualTo(RiverStatus.ATTENTION);
        assertThat(zones.get("b").overallStatus()).isEqualTo(OverallStatus.ATTENTION);
        assertThat(zones.get("c").river().status()).isEqualTo(RiverStatus.NORMAL);
        assertThat(zones.get("c").overallStatus()).isEqualTo(OverallStatus.NORMAL);
        assertThat(zones.get("d").river().status()).isEqualTo(RiverStatus.UNKNOWN);
    }

    @Test
    void riverWithCurrentButNoPeakIsUnknown() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        when(floodClient.fetchDischarge(anyDouble(), anyDouble()))
                .thenReturn(new RiverDischargeReading(1.0, null, Instant.now()));

        assertThat(runAggregation().get("centro").river().status()).isEqualTo(RiverStatus.UNKNOWN);
    }

    @Test
    void civilDefenseNoticesDriveRiskTitlesAndLastUpdate() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        CivilDefenseNotice emergency = notice(CivilDefenseRiskLevel.EMERGENCY);
        when(civilDefenseRepository.findByPublishedAtAfterOrderByPublishedAtDesc(any()))
                .thenReturn(List.of(emergency, notice(CivilDefenseRiskLevel.ATTENTION)));

        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.civilDefense().riskLevel()).isEqualTo(CivilDefenseRiskLevel.EMERGENCY);
        assertThat(centro.civilDefense().recentAlerts()).hasSize(2);
        assertThat(centro.civilDefense().lastUpdate()).isEqualTo(emergency.getPublishedAt());
        assertThat(centro.overallStatus()).isEqualTo(OverallStatus.CRITICAL);
    }

    @Test
    void informativeCivilDefenseNewsIsNotAnAlert() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        CivilDefenseNotice attention = notice(CivilDefenseRiskLevel.ATTENTION);
        when(civilDefenseRepository.findByPublishedAtAfterOrderByPublishedAtDesc(any()))
                .thenReturn(List.of(notice(CivilDefenseRiskLevel.NONE), attention));

        ZoneData centro = runAggregation().get("centro");

        assertThat(centro.civilDefense().riskLevel()).isEqualTo(CivilDefenseRiskLevel.ATTENTION);
        assertThat(centro.civilDefense().recentAlerts()).hasSize(1);
        assertThat(centro.civilDefense().lastUpdate()).isEqualTo(attention.getPublishedAt());
    }

    @Test
    void civilDefenseAttentionAlone() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        when(civilDefenseRepository.findByPublishedAtAfterOrderByPublishedAtDesc(any()))
                .thenReturn(List.of(notice(CivilDefenseRiskLevel.ATTENTION)));

        assertThat(runAggregation().get("centro").overallStatus()).isEqualTo(OverallStatus.ATTENTION);
    }

    @Test
    void incompleteThresholdsLeaveRainUnknown() {
        rainThresholds.getLastHour().setCritical(null);
        rainThresholds.getLast24Hours().setAlert(null);
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new ForecastRainReading(50.0, 500.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.UNKNOWN);
    }

    @Test
    void missingThresholdWindowsLeaveRainUnknown() {
        rainThresholds.setLastHour(null);
        rainThresholds.getLast24Hours().setAttention(null);
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new ForecastRainReading(50.0, 500.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").rain().status()).isEqualTo(RainStatus.UNKNOWN);
    }

    @Test
    void doesNotPushWhenStatusWorsensOnlyToAttention() {
        withZones(zone("centro", -26.30, -48.84, false));
        quietSources();
        doReturn(new ForecastRainReading(12.0, 0.0, Instant.now()))
                .when(rainForecastClient).fetchRain(anyDouble(), anyDouble());

        assertThat(runAggregation().get("centro").overallStatus()).isEqualTo(OverallStatus.ATTENTION);
        verify(pushDispatchService, never()).publishClimatic(anyString(), any(), any());
    }

    @Test
    void emptyTideRefreshKeepsUnknownTideAndPastOnlyExtremesUseTheNearest() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();
        Instant now = Instant.now();
        when(tideClient.fetchExtremes(anyInt())).thenReturn(List.of(), List.of(
                new TideExtreme(now.minusSeconds(7200), 1.1, TideType.HIGH),
                new TideExtreme(now.minusSeconds(3600), 0.4, TideType.LOW)));

        scheduler.refreshTideData();
        assertThat(runAggregation().get("centro").tide().status()).isEqualTo("UNKNOWN");

        scheduler.refreshTideData();
        ZoneData centro = runAggregation().get("centro");
        assertThat(centro.tide().status()).isEqualTo("LOW_TIDE");
        assertThat(centro.tide().currentHeightMeters()).isEqualTo(0.4);
    }

    @Test
    void futureOnlyExtremesUseTheNearest() {
        withZones(zone("centro", -26.30, -48.84, true));
        quietSources();
        Instant now = Instant.now();
        when(tideClient.fetchExtremes(anyInt())).thenReturn(List.of(
                new TideExtreme(now.plusSeconds(7200), 1.1, TideType.HIGH),
                new TideExtreme(now.plusSeconds(3600), 0.4, TideType.LOW)));

        scheduler.refreshTideData();

        assertThat(runAggregation().get("centro").tide().currentHeightMeters()).isEqualTo(0.4);
    }

    private CivilDefenseNotice notice(CivilDefenseRiskLevel riskLevel) {
        return new CivilDefenseNotice(1L, "Aviso", "resumo", "conteudo", "link", null,
                riskLevel, Instant.now(), Instant.now());
    }
}
