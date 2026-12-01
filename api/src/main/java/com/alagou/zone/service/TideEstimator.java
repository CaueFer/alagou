package com.alagou.zone.service;

import com.alagou.officialdata.tide.TideExtreme;
import com.alagou.officialdata.tide.TideType;
import com.alagou.zone.dto.TideData;

import java.time.Instant;
import java.util.List;

/** Estima a maré atual a partir dos extremos (preamar e baixa-mar) previstos pelo WorldTides. */
public final class TideEstimator {

    private TideEstimator() {
    }

    public static TideData estimate(List<TideExtreme> extremes, Instant now) {
        if (extremes == null || extremes.isEmpty()) {
            return new TideData(null, now, "UNKNOWN");
        }

        TideExtreme nearest = null;
        TideExtreme previous = null;
        TideExtreme next = null;
        double minDiff = Double.MAX_VALUE;

        for (TideExtreme extreme : extremes) {
            double diff = Math.abs(extreme.dateTime().toEpochMilli() - now.toEpochMilli());
            if (diff < minDiff) {
                minDiff = diff;
                nearest = extreme;
            }
            if (!extreme.dateTime().isAfter(now) && (previous == null || extreme.dateTime().isAfter(previous.dateTime()))) {
                previous = extreme;
            }
            if (!extreme.dateTime().isBefore(now) && (next == null || extreme.dateTime().isBefore(next.dateTime()))) {
                next = extreme;
            }
        }

        String status = nearest != null && nearest.type() == TideType.HIGH ? "HIGH_TIDE" : "LOW_TIDE";
        Double currentHeight;
        if (previous != null && next != null && !previous.dateTime().equals(next.dateTime())) {
            currentHeight = interpolateHeight(previous, next, now);
        } else {
            // agora cai fora da janela de extremos buscada (borda do cache de 7 dias): sem um extremo
            // de cada lado não dá pra interpolar, então aproxima pelo mais próximo no tempo
            currentHeight = nearest != null ? nearest.heightMeters() : null;
        }
        return new TideData(currentHeight, now, status);
    }

    // Curva cosseno entre dois extremos consecutivos (aproximação da regra dos doze avos)
    private static double interpolateHeight(TideExtreme previous, TideExtreme next, Instant now) {
        double totalMillis = next.dateTime().toEpochMilli() - previous.dateTime().toEpochMilli();
        double elapsedMillis = now.toEpochMilli() - previous.dateTime().toEpochMilli();
        double fraction = elapsedMillis / totalMillis;
        return previous.heightMeters()
                + (next.heightMeters() - previous.heightMeters()) * (1 - Math.cos(Math.PI * fraction)) / 2;
    }
}
