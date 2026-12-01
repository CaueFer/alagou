package com.alagou.zone.scheduler;

import com.alagou.civildefense.CivilDefenseNotice;
import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.civildefense.dao.CivilDefenseNoticeRepository;
import com.alagou.officialdata.openmeteo.OpenMeteoForecastClient;
import com.alagou.officialdata.rain.CemadenRainClient;
import com.alagou.officialdata.rain.CemadenRainReading;
import com.alagou.officialdata.rain.ForecastRainReading;
import com.alagou.officialdata.rain.RainThresholds;
import com.alagou.officialdata.river.OpenMeteoFloodClient;
import com.alagou.officialdata.river.RiverDischargeReading;
import com.alagou.officialdata.tide.TideExtreme;
import com.alagou.officialdata.tide.WorldTidesClient;
import com.alagou.push.service.PushDispatchService;
import com.alagou.zone.GeoPoint;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.RainStatus;
import com.alagou.zone.Zone;
import com.alagou.zone.dto.CivilDefenseData;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import com.alagou.zone.dto.TideData;
import com.alagou.zone.dto.ZoneData;
import com.alagou.zone.service.TideEstimator;
import com.alagou.zone.service.ZoneService;
import com.alagou.zone.service.ZoneStatusClassifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Busca os dados oficiais (CEMADEN, Open-Meteo, Open-Meteo Flood, WorldTides e avisos da Defesa Civil),
 * monta o {@link ZoneData} de cada zona e dispara push quando o status geral piora para alerta ou crítico.
 * As regras de classificação ficam em {@link ZoneStatusClassifier} e o cálculo da maré em {@link TideEstimator}.
 */
@Component
public class OfficialDataAggregationScheduler {

    private static final Logger log = LoggerFactory.getLogger(OfficialDataAggregationScheduler.class);
    private static final int TIDE_FORECAST_DAYS = 7;
    private static final Duration RIVER_CACHE_TTL = Duration.ofHours(1);

    private final ZoneService zoneService;
    private final CemadenRainClient cemadenClient;
    private final OpenMeteoForecastClient rainForecastClient;
    private final OpenMeteoFloodClient floodClient;
    private final WorldTidesClient tideClient;
    private final CivilDefenseNoticeRepository civilDefenseRepository;
    private final RainThresholds rainThresholds;
    private final ZoneStatusClassifier statusClassifier;
    private final PushDispatchService pushDispatchService;

    private final Map<String, RiverData> riverCache = new HashMap<>();
    private Instant riverCacheLoadedAt;

    private volatile List<TideExtreme> cachedTideExtremes;

    public OfficialDataAggregationScheduler(
            ZoneService zoneService,
            CemadenRainClient cemadenClient,
            OpenMeteoForecastClient rainForecastClient,
            OpenMeteoFloodClient floodClient,
            WorldTidesClient tideClient,
            CivilDefenseNoticeRepository civilDefenseRepository,
            RainThresholds rainThresholds,
            ZoneStatusClassifier statusClassifier,
            PushDispatchService pushDispatchService
    ) {
        this.zoneService = zoneService;
        this.cemadenClient = cemadenClient;
        this.rainForecastClient = rainForecastClient;
        this.floodClient = floodClient;
        this.tideClient = tideClient;
        this.civilDefenseRepository = civilDefenseRepository;
        this.rainThresholds = rainThresholds;
        this.statusClassifier = statusClassifier;
        this.pushDispatchService = pushDispatchService;
    }

    @Scheduled(fixedRate = 15, timeUnit = TimeUnit.MINUTES)
    public void aggregateOfficialData() {
        log.info("Starting official data aggregation");

        Map<String, List<CemadenRainReading>> measuredRainByZone = fetchMeasuredRainByZone();
        refreshRiverCacheIfStale();
        TideData tide = TideEstimator.estimate(cachedTideExtremes, Instant.now());
        CivilDefenseData civilDefense = fetchCivilDefenseData();

        for (Zone zone : zoneService.getZones()) {
            RainData rain = buildRainData(zone, measuredRainByZone.getOrDefault(zone.id(), List.of()));
            RiverData river = riverCache.containsKey(zone.id())
                    ? riverCache.get(zone.id())
                    : zoneService.getLastKnownRiverData(zone.id());
            CivilDefenseData zoneCivilDefense = civilDefense != null
                    ? civilDefense
                    : zoneService.getLastKnownCivilDefenseData(zone.id());
            TideData zoneTide = zone.tideAffected() ? tide : null;
            OverallStatus overallStatus = statusClassifier.classifyOverall(rain, river, zoneCivilDefense);

            OverallStatus previousStatus = zoneService.getZoneData(zone.id())
                    .map(ZoneData::overallStatus)
                    .orElse(OverallStatus.UNKNOWN);

            ZoneData data = new ZoneData(
                    zone.id(),
                    zone.name(),
                    zone.polygon(),
                    rain,
                    river,
                    zoneTide,
                    zoneCivilDefense,
                    overallStatus,
                    Instant.now()
            );
            zoneService.updateZoneData(data);

            if (ZoneStatusClassifier.worsened(previousStatus, overallStatus)
                    && (overallStatus == OverallStatus.ALERT || overallStatus == OverallStatus.CRITICAL)) {
                pushDispatchService.publishClimatic(zone.id(), previousStatus, overallStatus);
            }
        }

        log.info("Official data aggregation completed");
    }

    @Scheduled(initialDelay = 0, fixedRate = 1, timeUnit = TimeUnit.DAYS)
    public void refreshTideData() {
        log.info("Refreshing tide forecast from WorldTides");
        try {
            List<TideExtreme> extremes = tideClient.fetchExtremes(TIDE_FORECAST_DAYS);
            if (!extremes.isEmpty()) {
                cachedTideExtremes = extremes;
            }
        } catch (Exception e) {
            log.error("Failed to refresh tide forecast from WorldTides", e);
            throw new IllegalStateException("Failed to refresh tide forecast from WorldTides", e);
        }
    }

    // --- Chuva (CEMADEN medido + Open-Meteo previsto) ---

    private Map<String, List<CemadenRainReading>> fetchMeasuredRainByZone() {
        Map<String, List<CemadenRainReading>> byZone = new HashMap<>();
        try {
            for (CemadenRainReading reading : cemadenClient.fetchCityReadings()) {
                for (Zone zone : zonesForStation(reading.station().latitude(), reading.station().longitude())) {
                    byZone.computeIfAbsent(zone.id(), id -> new ArrayList<>()).add(reading);
                }
            }
        } catch (Exception e) {
            log.error("Failed to fetch rain data from CEMADEN", e);
            throw new IllegalStateException("Failed to fetch rain data from CEMADEN", e);
        }
        return byZone;
    }

    private RainData buildRainData(Zone zone, List<CemadenRainReading> measured) {
        GeoPoint centroid = zone.centroid();

        ForecastRainReading forecast = null;
        if (centroid != null) {
            try {
                forecast = rainForecastClient.fetchRain(centroid.latitude(), centroid.longitude());
            } catch (Exception e) {
                log.error("Failed to fetch rain forecast from Open-Meteo for zone {}", zone.id(), e);
                throw new IllegalStateException("Failed to fetch rain forecast from Open-Meteo for zone " + zone.id(), e);
            }
        }

        if (measured.isEmpty() && forecast == null) {
            return zoneService.getLastKnownRainData(zone.id());
        }

        RainWindow lastHour = RainWindow.of(
                worst(measured.stream().map(CemadenRainReading::accumulated1hMm).toList()),
                forecast != null ? forecast.accumulated1hMm() : null
        );
        RainWindow last24Hours = RainWindow.of(
                worst(measured.stream().map(CemadenRainReading::accumulated24hMm).toList()),
                forecast != null ? forecast.accumulated24hMm() : null
        );
        List<String> stationNames = measured.stream()
                .filter(reading -> reading.accumulated1hMm() != null || reading.accumulated24hMm() != null)
                .map(reading -> reading.station().name())
                .sorted()
                .toList();

        RainStatus status = statusClassifier.classifyRain(lastHour, last24Hours);
        return new RainData(lastHour, last24Hours, stationNames, status, Instant.now());
    }

    private List<Zone> zonesForStation(double latitude, double longitude) {
        List<Zone> withinRadius = new ArrayList<>();
        Zone nearest = null;
        double nearestDistance = Double.MAX_VALUE;

        for (Zone zone : zoneService.getZones()) {
            GeoPoint centroid = zone.centroid();
            if (centroid == null) {
                continue;
            }
            double distance = distanceKm(latitude, longitude, centroid.latitude(), centroid.longitude());
            if (distance <= rainThresholds.getStationRadiusKm()) {
                withinRadius.add(zone);
            }
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearest = zone;
            }
        }

        if (withinRadius.isEmpty() && nearest != null) {
            withinRadius.add(nearest);
        }
        return withinRadius;
    }

    private static double distanceKm(double latitude1, double longitude1, double latitude2, double longitude2) {
        double deltaLatitude = Math.toRadians(latitude2 - latitude1);
        double deltaLongitude = Math.toRadians(longitude2 - longitude1);
        double a = Math.sin(deltaLatitude / 2) * Math.sin(deltaLatitude / 2)
                + Math.cos(Math.toRadians(latitude1)) * Math.cos(Math.toRadians(latitude2))
                * Math.sin(deltaLongitude / 2) * Math.sin(deltaLongitude / 2);
        return 6371.0 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // Uma zona pode ter mais de um pluviômetro do CEMADEN atribuído (station-radius-km=5.0 pode
    // cobrir mais de um centroide). Fazer média entre as estações diluiria uma chuva forte real e
    // localizada em uma delas até parecer normal, no mesmo padrão "pior vence" usado na
    // classificação entre medido e previsto
    private static Double worst(List<Double> values) {
        Double worst = null;
        for (Double value : values) {
            if (value != null && (worst == null || value > worst)) {
                worst = value;
            }
        }
        return worst;
    }

    // --- Rio (Open-Meteo Flood, cache de 1 hora) ---

    private void refreshRiverCacheIfStale() {
        if (riverCacheLoadedAt != null && riverCacheLoadedAt.isAfter(Instant.now().minus(RIVER_CACHE_TTL))) {
            return;
        }

        boolean anySucceeded = false;
        for (Zone zone : zoneService.getZones()) {
            GeoPoint samplingPoint = zone.riverSamplingPoint();
            if (samplingPoint == null) {
                continue;
            }
            try {
                RiverDischargeReading reading = floodClient.fetchDischarge(samplingPoint.latitude(), samplingPoint.longitude());
                riverCache.put(zone.id(), new RiverData(
                        reading.dischargeCubicMetersPerSecond(),
                        reading.forecastPeakCubicMetersPerSecond(),
                        statusClassifier.classifyRiver(reading),
                        reading.observedAt()
                ));
                anySucceeded = true;
            } catch (Exception e) {
                log.error("Failed to fetch river discharge from Open-Meteo Flood for zone {}", zone.id(), e);
                throw new IllegalStateException("Failed to fetch river discharge from Open-Meteo Flood for zone " + zone.id(), e);
            }
        }

        if (anySucceeded) {
            riverCacheLoadedAt = Instant.now();
        }
    }

    // --- Defesa Civil (avisos das últimas 24 horas) ---

    private CivilDefenseData fetchCivilDefenseData() {
        try {
            Instant since = Instant.now().minusSeconds(86400);
            // Notícias informativas (risco NONE) não são avisos: não entram no status nem na lista da zona
            List<CivilDefenseNotice> notices = civilDefenseRepository.findByPublishedAtAfterOrderByPublishedAtDesc(since).stream()
                    .filter(notice -> notice.getRiskLevel() != CivilDefenseRiskLevel.NONE)
                    .toList();

            List<String> recentAlerts = notices.stream()
                    .map(CivilDefenseNotice::getTitle)
                    .limit(5)
                    .toList();

            CivilDefenseRiskLevel riskLevel = notices.stream()
                    .map(CivilDefenseNotice::getRiskLevel)
                    .max(Comparator.comparingInt(CivilDefenseRiskLevel::ordinal))
                    .orElse(CivilDefenseRiskLevel.NONE);

            Instant lastUpdate = notices.isEmpty() ? Instant.now() : notices.get(0).getPublishedAt();

            return new CivilDefenseData(riskLevel, recentAlerts, lastUpdate);
        } catch (Exception e) {
            log.error("Failed to fetch civil defense data", e);
            throw new IllegalStateException("Failed to fetch civil defense data", e);
        }
    }
}
