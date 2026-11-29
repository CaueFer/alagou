package com.alagou.zone;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class JoinvilleBoundaryTest {

    @Test
    void containsDowntownJoinville() {
        assertThat(JoinvilleBoundary.contains(-26.3044, -48.8456)).isTrue();
    }

    @Test
    void containsWesternRuralJoinvilleOutsideTheOldBoundingBox() {
        assertThat(JoinvilleBoundary.contains(-26.17, -49.10)).isTrue();
    }

    @Test
    void rejectsNeighbouringCities() {
        assertThat(JoinvilleBoundary.contains(-26.4847, -49.0663)).isFalse();
        assertThat(JoinvilleBoundary.contains(-26.2439, -48.6386)).isFalse();
        assertThat(JoinvilleBoundary.contains(-26.9194, -49.0661)).isFalse();
    }
}
