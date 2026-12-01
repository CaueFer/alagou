package com.alagou.zone.service;

import com.alagou.officialdata.rain.RainThresholds;
import com.alagou.officialdata.river.RiverDischargeReading;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.RainStatus;
import com.alagou.zone.RiverStatus;
import com.alagou.zone.dto.CivilDefenseData;
import com.alagou.zone.dto.RainData;
import com.alagou.zone.dto.RainWindow;
import com.alagou.zone.dto.RiverData;
import org.springframework.stereotype.Component;

/**
 * Regras de classificação do status de uma zona: chuva, vazão do rio e o status geral que combina
 * essas fontes com o aviso da Defesa Civil.
 */
@Component
public class ZoneStatusClassifier {

    private final RainThresholds rainThresholds;

    public ZoneStatusClassifier(RainThresholds rainThresholds) {
        this.rainThresholds = rainThresholds;
    }

    public RainStatus classifyRain(RainWindow lastHour, RainWindow last24Hours) {
        RainStatus fromLastHour = classifyWindow(lastHour, rainThresholds.getLastHour());
        RainStatus fromLast24Hours = classifyWindow(last24Hours, rainThresholds.getLast24Hours());
        return rainRank(fromLastHour) >= rainRank(fromLast24Hours) ? fromLastHour : fromLast24Hours;
    }

    // O CEMADEN mede chuva de verdade no pluviômetro; a Open-Meteo modela chuva em grade e pode não
    // captar um evento convectivo localizado. Classificar pela média das duas fontes (RainWindow.averageMm,
    // mantido só para exibição) diluía uma leitura medida real perto do limiar até parecer normal, então a
    // classificação usa o pior status entre as duas fontes, no mesmo padrão "pior vence" já usado entre
    // lastHour e last24Hours logo acima
    private RainStatus classifyWindow(RainWindow window, RainThresholds.Window thresholds) {
        if (window == null || thresholds == null
                || thresholds.getAttention() == null || thresholds.getAlert() == null
                || thresholds.getCritical() == null) {
            return RainStatus.UNKNOWN;
        }

        RainStatus fromMeasured = classifyValue(window.measuredMm(), thresholds);
        RainStatus fromForecast = classifyValue(window.forecastMm(), thresholds);
        return rainRank(fromMeasured) >= rainRank(fromForecast) ? fromMeasured : fromForecast;
    }

    private static RainStatus classifyValue(Double value, RainThresholds.Window thresholds) {
        if (value == null) {
            return RainStatus.UNKNOWN;
        }
        if (value >= thresholds.getCritical()) return RainStatus.CRITICAL;
        if (value >= thresholds.getAlert()) return RainStatus.ALERT;
        if (value >= thresholds.getAttention()) return RainStatus.ATTENTION;
        return RainStatus.NORMAL;
    }

    // A vazão do GloFAS é modelo de grade, sem calibração local: um limiar absoluto em m³/s não
    // teria significado para Joinville. A classificação usa a razão entre o pico previsto e a
    // vazão de hoje, que mede tendência de subida e independe da escala do rio
    public RiverStatus classifyRiver(RiverDischargeReading reading) {
        Double current = reading.dischargeCubicMetersPerSecond();
        Double peak = reading.forecastPeakCubicMetersPerSecond();
        if (current == null || peak == null || current <= 0) {
            return RiverStatus.UNKNOWN;
        }

        double ratio = peak / current;
        if (ratio >= rainThresholds.getRiverAlertRatio()) return RiverStatus.ALERT;
        if (ratio >= rainThresholds.getRiverAttentionRatio()) return RiverStatus.ATTENTION;
        return RiverStatus.NORMAL;
    }

    public OverallStatus classifyOverall(RainData rain, RiverData river, CivilDefenseData civilDefense) {
        int worst = overallRank(OverallStatus.UNKNOWN);

        if (rain != null) {
            int rank = switch (rain.status()) {
                case CRITICAL -> overallRank(OverallStatus.CRITICAL);
                case ALERT -> overallRank(OverallStatus.ALERT);
                case ATTENTION -> overallRank(OverallStatus.ATTENTION);
                case NORMAL -> overallRank(OverallStatus.NORMAL);
                case UNKNOWN -> overallRank(OverallStatus.UNKNOWN);
            };
            if (rank > worst) worst = rank;
        }

        if (river != null) {
            int rank = switch (river.status()) {
                case ALERT -> overallRank(OverallStatus.ALERT);
                case ATTENTION -> overallRank(OverallStatus.ATTENTION);
                case NORMAL -> overallRank(OverallStatus.NORMAL);
                case UNKNOWN -> overallRank(OverallStatus.UNKNOWN);
            };
            if (rank > worst) worst = rank;
        }

        if (civilDefense != null) {
            int rank = switch (civilDefense.riskLevel()) {
                case EMERGENCY -> overallRank(OverallStatus.CRITICAL);
                case ALERT -> overallRank(OverallStatus.ALERT);
                case ATTENTION -> overallRank(OverallStatus.ATTENTION);
                case NONE -> overallRank(OverallStatus.NORMAL);
            };
            if (rank > worst) worst = rank;
        }

        // "Sem aviso da Defesa Civil" não é evidência de que a zona está bem: sem nenhuma medição
        // de chuva ou vazão, pintar a zona de NORMAL no mapa afirmaria uma segurança não verificada
        boolean measured = (rain != null && rain.status() != RainStatus.UNKNOWN)
                || (river != null && river.status() != RiverStatus.UNKNOWN);
        if (!measured && worst <= overallRank(OverallStatus.NORMAL)) {
            return OverallStatus.UNKNOWN;
        }

        return switch (worst) {
            case 4 -> OverallStatus.CRITICAL;
            case 3 -> OverallStatus.ALERT;
            case 2 -> OverallStatus.ATTENTION;
            case 1 -> OverallStatus.NORMAL;
            default -> OverallStatus.UNKNOWN;
        };
    }

    public static boolean worsened(OverallStatus before, OverallStatus after) {
        return overallRank(after) > overallRank(before);
    }

    private static int overallRank(OverallStatus status) {
        return switch (status) {
            case NORMAL -> 1;
            case ATTENTION -> 2;
            case ALERT -> 3;
            case CRITICAL -> 4;
            case UNKNOWN -> 0;
        };
    }

    private static int rainRank(RainStatus status) {
        return switch (status) {
            case NORMAL -> 1;
            case ATTENTION -> 2;
            case ALERT -> 3;
            case CRITICAL -> 4;
            case UNKNOWN -> 0;
        };
    }
}
