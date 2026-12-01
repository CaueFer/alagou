package com.alagou.zone.dto;

import com.alagou.zone.RiverStatus;

import java.time.Instant;

public record RiverData(
        Double dischargeCubicMetersPerSecond,
        Double forecastPeakCubicMetersPerSecond,
        RiverStatus status,
        Instant lastUpdate
) {}
