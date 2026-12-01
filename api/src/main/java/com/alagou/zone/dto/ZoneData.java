package com.alagou.zone.dto;

import com.alagou.zone.OverallStatus;

import java.time.Instant;
import java.util.List;

public record ZoneData(
        String zoneId,
        String zoneName,
        List<List<List<List<Double>>>> polygon,
        RainData rain,
        RiverData river,
        TideData tide,
        CivilDefenseData civilDefense,
        OverallStatus overallStatus,
        Instant lastUpdate
) {}
