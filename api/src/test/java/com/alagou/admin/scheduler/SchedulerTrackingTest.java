package com.alagou.admin.scheduler;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.reflect.MethodSignature;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SchedulerTrackingTest {

    private final SchedulerExecutionTracker tracker = new SchedulerExecutionTracker();
    private final SchedulerTrackingAspect aspect = new SchedulerTrackingAspect(tracker);

    static class SampleJob {
    }

    private static ProceedingJoinPoint joinPoint() {
        ProceedingJoinPoint joinPoint = mock(ProceedingJoinPoint.class);
        MethodSignature signature = mock(MethodSignature.class);
        when(joinPoint.getSignature()).thenReturn(signature);
        when(signature.getDeclaringType()).thenReturn(SampleJob.class);
        when(signature.getName()).thenReturn("run");
        return joinPoint;
    }

    @Test
    void trackerCountsSuccessesAndFailuresAndKeepsHistory() {
        assertThat(tracker.getInfo("job")).isNull();

        tracker.recordFailure("job", 5, new RuntimeException("first"));
        SchedulerExecutionInfo afterFailure = tracker.getInfo("job");
        assertThat(afterFailure.runCount()).isEqualTo(1);
        assertThat(afterFailure.failureCount()).isEqualTo(1);
        assertThat(afterFailure.lastSuccessAt()).isNull();
        assertThat(afterFailure.lastErrorMessage()).isEqualTo("first");

        tracker.recordSuccess("job", 7);
        SchedulerExecutionInfo afterSuccess = tracker.getInfo("job");
        assertThat(afterSuccess.runCount()).isEqualTo(2);
        assertThat(afterSuccess.failureCount()).isEqualTo(1);
        assertThat(afterSuccess.lastErrorMessage()).isEqualTo("first");
        assertThat(afterSuccess.lastSuccessAt()).isNotNull();
        assertThat(afterSuccess.lastDurationMs()).isEqualTo(7);

        tracker.recordFailure("job", 9, new RuntimeException("second"));
        SchedulerExecutionInfo afterSecondFailure = tracker.getInfo("job");
        assertThat(afterSecondFailure.runCount()).isEqualTo(3);
        assertThat(afterSecondFailure.failureCount()).isEqualTo(2);
        assertThat(afterSecondFailure.lastSuccessAt()).isEqualTo(afterSuccess.lastSuccessAt());

        tracker.recordSuccess("fresh", 1);
        SchedulerExecutionInfo fresh = tracker.getInfo("fresh");
        assertThat(fresh.runCount()).isEqualTo(1);
        assertThat(fresh.failureCount()).isZero();
        assertThat(fresh.lastErrorAt()).isNull();

        assertThat(tracker.snapshot()).containsOnlyKeys("job", "fresh");
    }

    @Test
    void aspectRecordsSuccessfulExecutions() throws Throwable {
        ProceedingJoinPoint joinPoint = joinPoint();
        when(joinPoint.proceed()).thenReturn("done");

        assertThat(aspect.trackExecution(joinPoint)).isEqualTo("done");

        assertThat(tracker.getInfo("SampleJob.run").runCount()).isEqualTo(1);
        assertThat(tracker.getInfo("SampleJob.run").failureCount()).isZero();
    }

    @Test
    void aspectRecordsAndRethrowsFailures() throws Throwable {
        ProceedingJoinPoint joinPoint = joinPoint();
        when(joinPoint.proceed()).thenThrow(new IllegalStateException("boom"));

        assertThatThrownBy(() -> aspect.trackExecution(joinPoint)).hasMessage("boom");

        assertThat(tracker.getInfo("SampleJob.run").failureCount()).isEqualTo(1);
        assertThat(tracker.getInfo("SampleJob.run").lastErrorMessage()).isEqualTo("boom");
    }

    @Test
    void catalogListsEveryScheduledJob() {
        assertThat(ScheduledJobCatalog.jobs()).hasSize(5)
                .allSatisfy(job -> assertThat(job.cadence()).isPositive());
    }
}
