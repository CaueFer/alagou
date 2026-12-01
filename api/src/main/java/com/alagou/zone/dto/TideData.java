package com.alagou.zone.dto;

import java.time.Instant;

public record TideData(
        Double currentHeightMeters,
        Instant lastUpdate,
        String status
) {}
