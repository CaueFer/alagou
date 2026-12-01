package com.alagou.feed;

import com.alagou.alert.AlertType;
import com.alagou.alert.dto.AlertResponse;
import com.alagou.alert.service.AlertService;
import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.civildefense.service.CivilDefenseNoticeService;
import com.alagou.zone.Zone;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import com.alagou.zone.dto.TideData;
import com.alagou.zone.dto.ZoneData;
import com.alagou.zone.service.ZoneService;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@Service
public class RecentAlertsService {

    private final AlertService alertService;
    private final CivilDefenseNoticeService civilDefenseNoticeService;
    private final ZoneService zoneService;

    public RecentAlertsService(
            AlertService alertService,
            CivilDefenseNoticeService civilDefenseNoticeService,
            ZoneService zoneService
    ) {
        this.alertService = alertService;
        this.civilDefenseNoticeService = civilDefenseNoticeService;
        this.zoneService = zoneService;
    }

    public List<RecentAlertResponse> listRecentAlerts() {
        List<RecentAlertResponse> items = new ArrayList<>();
        items.addAll(userAlerts());
        items.addAll(civilDefenseAlerts());
        items.addAll(climaticAlerts());
        items.sort(Comparator.comparing(RecentAlertResponse::emittedAt).reversed());
        return items;
    }

    private List<RecentAlertResponse> userAlerts() {
        return alertService.findAll(false, "recent").stream()
                .filter(alert -> alert.type() == AlertType.USER)
                .map(alert -> new RecentAlertResponse(
                        "user-" + alert.id(),
                        AlertType.USER,
                        userSummary(alert),
                        alert.lat(),
                        alert.lng(),
                        "Local do relato",
                        alert.creationDate(),
                        alert,
                        null,
                        null
                ))
                .toList();
    }

    private List<RecentAlertResponse> civilDefenseAlerts() {
        return civilDefenseNoticeService.listNotices().stream()
                .filter(notice -> notice.riskLevel() == CivilDefenseRiskLevel.EMERGENCY)
                .map(notice -> new RecentAlertResponse(
                        "civildefense-" + notice.id(),
                        AlertType.CIVIL_DEFENSE,
                        notice.title(),
                        null,
                        null,
                        "Joinville",
                        notice.publishedAt(),
                        null,
                        notice,
                        null
                ))
                .toList();
    }

    private List<RecentAlertResponse> climaticAlerts() {
        return zoneService.getAllZoneData().stream()
                .filter(this::hasClimaticData)
                .map(this::toClimaticAlert)
                .toList();
    }

    private boolean hasClimaticData(ZoneData zoneData) {
        return zoneData.rain() != null || zoneData.river() != null || zoneData.tide() != null;
    }

    private RecentAlertResponse toClimaticAlert(ZoneData zoneData) {
        Double lat = null;
        Double lng = null;
        Zone zone = zoneService.getZones().stream()
                .filter(z -> z.id().equals(zoneData.zoneId()))
                .findFirst()
                .orElse(null);
        if (zone != null) {
            double[] centroid = centroid(zone);
            if (centroid != null) {
                lat = centroid[0];
                lng = centroid[1];
            }
        }
        return new RecentAlertResponse(
                "climatic-" + zoneData.zoneId(),
                AlertType.CLIMATIC,
                climaticSummary(zoneData),
                lat,
                lng,
                zoneData.zoneName(),
                zoneData.lastUpdate(),
                null,
                null,
                zoneData
        );
    }

    private double[] centroid(Zone zone) {
        if (zone.polygon() == null || zone.polygon().isEmpty()
                || zone.polygon().get(0).isEmpty() || zone.polygon().get(0).get(0).isEmpty()) {
            return null;
        }
        List<List<Double>> ring = zone.polygon().get(0).get(0);
        double sumLat = 0;
        double sumLng = 0;
        for (List<Double> point : ring) {
            sumLng += point.get(0);
            sumLat += point.get(1);
        }
        return new double[]{sumLat / ring.size(), sumLng / ring.size()};
    }

    private String userSummary(AlertResponse alert) {
        String severityLabel = switch (alert.severity()) {
            case MODERATE -> "Alagamento moderado";
            case SEVERE -> "Alagamento grave";
            case CRITICAL -> "Alagamento crítico";
        };
        return severityLabel + " relatado por " + alert.username();
    }

    private String climaticSummary(ZoneData zoneData) {
        RainData rain = zoneData.rain();
        if (rain != null) {
            RainWindow window = rain.last24Hours();
            if (window != null && window.averageMm() != null) {
                return "Chuva em 24h: " + Math.round(window.averageMm()) + "mm";
            }
        }
        RiverData river = zoneData.river();
        if (river != null && river.dischargeCubicMetersPerSecond() != null) {
            return "Vazão do rio: " + river.dischargeCubicMetersPerSecond() + "m³/s";
        }
        TideData tide = zoneData.tide();
        if (tide != null && tide.currentHeightMeters() != null) {
            return "Maré: " + tide.currentHeightMeters() + "m";
        }
        return "Dados climáticos atualizados";
    }
}
