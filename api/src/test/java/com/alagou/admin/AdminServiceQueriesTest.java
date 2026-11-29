package com.alagou.admin;

import com.alagou.admin.dto.AdminAlertResponse;
import com.alagou.admin.dto.AdminOverviewResponse;
import com.alagou.admin.dto.ApiStatusResponse;
import com.alagou.admin.dto.SchedulerStatusResponse;
import com.alagou.admin.scheduler.SchedulerExecutionInfo;
import com.alagou.admin.scheduler.SchedulerExecutionTracker;
import com.alagou.alert.Alert;
import com.alagou.alert.AlertType;
import com.alagou.alert.Severity;
import com.alagou.alert.dao.AlertRepository;
import com.alagou.civildefense.dao.CivilDefenseNoticeRepository;
import com.alagou.clearreport.dao.ClearReportRepository;
import com.alagou.confirmation.dao.ConfirmationRepository;
import com.alagou.presence.PresenceService;
import com.alagou.repository.UsuarioRepository;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.PrecisionModel;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.test.util.ReflectionTestUtils;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminServiceQueriesTest {

    @Mock private UsuarioRepository usuarioRepository;
    @Mock private AlertRepository alertRepository;
    @Mock private ConfirmationRepository confirmationRepository;
    @Mock private ClearReportRepository clearReportRepository;
    @Mock private CivilDefenseNoticeRepository civilDefenseNoticeRepository;
    @Mock private PresenceService presenceService;
    @Mock private SchedulerExecutionTracker schedulerExecutionTracker;
    @Mock private DataSource dataSource;

    private AdminService service;

    @BeforeEach
    void setUp() {
        service = newService(false);
    }

    private AdminService newService(boolean pushEnabled) {
        return new AdminService(usuarioRepository, alertRepository, confirmationRepository,
                clearReportRepository, civilDefenseNoticeRepository, presenceService,
                schedulerExecutionTracker, dataSource, "1.2.3", pushEnabled);
    }

    private static Alert alert(long id, List<String> photos) {
        Alert alert = new Alert(AlertType.USER, "maria", Severity.SEVERE,
                new GeometryFactory(new PrecisionModel(), 4326).createPoint(new Coordinate(-48.8, -26.3)),
                photos, Instant.parse("2026-09-20T18:00:00Z"), Instant.parse("2026-09-20T15:00:00Z"));
        ReflectionTestUtils.setField(alert, "id", id);
        return alert;
    }

    @Test
    void overviewAggregatesAllCounters() {
        when(usuarioRepository.count()).thenReturn(10L);
        when(usuarioRepository.countByGoogleIdIsNotNull()).thenReturn(6L);
        when(usuarioRepository.countByPasswordHashIsNotNull()).thenReturn(4L);
        when(presenceService.countActiveUsers()).thenReturn(3L);
        when(alertRepository.count()).thenReturn(20L);
        when(alertRepository.countByActiveTrue()).thenReturn(5L);
        when(alertRepository.countByExpirationDateBefore(any())).thenReturn(15L);
        when(alertRepository.countAlertsByType()).thenReturn(List.<Object[]>of(new Object[]{AlertType.USER, 12L}));
        when(alertRepository.countAlertsBySeverity()).thenReturn(List.<Object[]>of(new Object[]{Severity.CRITICAL, 7}));
        when(confirmationRepository.count()).thenReturn(30L);
        when(clearReportRepository.count()).thenReturn(2L);
        when(civilDefenseNoticeRepository.count()).thenReturn(8L);

        AdminOverviewResponse overview = service.overview();

        assertThat(overview.totalUsers()).isEqualTo(10);
        assertThat(overview.googleAccounts()).isEqualTo(6);
        assertThat(overview.passwordAccounts()).isEqualTo(4);
        assertThat(overview.activeUsers()).isEqualTo(3);
        assertThat(overview.totalAlerts()).isEqualTo(20);
        assertThat(overview.activeAlerts()).isEqualTo(5);
        assertThat(overview.expiredAlerts()).isEqualTo(15);
        assertThat(overview.alertsByType()).containsExactlyEntriesOf(java.util.Map.of("USER", 12L));
        assertThat(overview.alertsBySeverity()).containsExactlyEntriesOf(java.util.Map.of("CRITICAL", 7L));
        assertThat(overview.totalConfirmations()).isEqualTo(30);
        assertThat(overview.totalClearReports()).isEqualTo(2);
        assertThat(overview.totalCivilDefenseNotices()).isEqualTo(8);
    }

    @Test
    @SuppressWarnings("unchecked")
    void listAlertsMapsAlertsAndAppliesAllFilters() {
        when(alertRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(alert(42L, List.of("a.webp", "b.webp")))));
        when(confirmationRepository.countByAlertId(42L)).thenReturn(4L);
        when(clearReportRepository.countByAlertId(42L)).thenReturn(1L);

        List<AdminAlertResponse> result = service.listAlerts(true, AlertType.USER, Severity.SEVERE, "old", 500);

        assertThat(result).singleElement().satisfies(response -> {
            assertThat(response.id()).isEqualTo(42L);
            assertThat(response.photoUrls()).containsExactly("/uploads/photos/a.webp", "/uploads/photos/b.webp");
            assertThat(response.lat()).isEqualTo(-26.3);
            assertThat(response.lng()).isEqualTo(-48.8);
            assertThat(response.confirmationCount()).isEqualTo(4);
            assertThat(response.clearReportCount()).isEqualTo(1);
        });

        ArgumentCaptor<Specification<Alert>> spec = ArgumentCaptor.forClass(Specification.class);
        ArgumentCaptor<Pageable> page = ArgumentCaptor.forClass(Pageable.class);
        verify(alertRepository).findAll(spec.capture(), page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(200);
        assertThat(page.getValue().getSort().getOrderFor("creationDate").getDirection()).isEqualTo(Sort.Direction.ASC);

        Root<Alert> root = mock(Root.class);
        CriteriaQuery<?> query = mock(CriteriaQuery.class);
        CriteriaBuilder builder = mock(CriteriaBuilder.class);
        Path<Object> path = mock(Path.class);
        Predicate predicate = mock(Predicate.class);
        when(root.get(anyString())).thenReturn(path);
        when(builder.equal(any(), any(Object.class))).thenReturn(predicate);
        when(builder.and(any(Predicate.class), any(Predicate.class))).thenReturn(predicate);

        spec.getValue().toPredicate(root, query, builder);

        verify(root).get("active");
        verify(root).get("type");
        verify(root).get("severity");
        verify(builder, times(3)).equal(any(), any(Object.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void listAlertsUsesDefaultsWithoutFilters() {
        when(alertRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        assertThat(service.listAlerts(null, null, null, null, null)).isEmpty();
        service.listAlerts(null, null, null, "new", 0);

        ArgumentCaptor<Pageable> page = ArgumentCaptor.forClass(Pageable.class);
        verify(alertRepository, times(2)).findAll(any(Specification.class), page.capture());
        assertThat(page.getAllValues().get(0).getPageSize()).isEqualTo(50);
        assertThat(page.getAllValues().get(0).getSort().getOrderFor("creationDate").getDirection())
                .isEqualTo(Sort.Direction.DESC);
        assertThat(page.getAllValues().get(1).getPageSize()).isEqualTo(1);
    }

    @Test
    void publicTimelineUsesTheCurrentClock() {
        when(alertRepository.findTimelineRowsSince(any())).thenReturn(List.of());

        assertThat(service.alertTimeline(2)).hasSize(2);
    }

    @Test
    void timelineIgnoresRowsOutsideTheRequestedWindow() {
        when(alertRepository.findTimelineRowsSince(any())).thenReturn(List.<Object[]>of(
                new Object[]{Instant.parse("2026-01-01T12:00:00Z"), Severity.SEVERE, AlertType.USER}));

        assertThat(service.alertTimeline(2, Instant.parse("2026-09-20T15:00:00Z")))
                .allSatisfy(point -> assertThat(point.total()).isZero());
    }

    @Test
    void listSchedulersHidesThePushRelayWhenPushIsDisabled() {
        List<SchedulerStatusResponse> jobs = service.listSchedulers();

        assertThat(jobs).extracting(SchedulerStatusResponse::id).doesNotContain("PushOutboxRelay.relayPending");
        assertThat(jobs).allSatisfy(job -> {
            assertThat(job.status()).isEqualTo("NEVER_RAN");
            assertThat(job.nextExpectedRunAt()).isNull();
            assertThat(job.runCount()).isZero();
        });
    }

    @Test
    void listSchedulersReportsEveryStatus() {
        Instant now = Instant.now();
        Instant recent = now.minusSeconds(60);
        Instant old = now.minus(Duration.ofDays(10));

        // OK: ran recently without errors
        when(schedulerExecutionTracker.getInfo("AlertExpirationScheduler.expireOverdueAlerts"))
                .thenReturn(new SchedulerExecutionInfo(recent, recent, null, null, 12, 3, 0));
        // FAILING: error after the last success
        when(schedulerExecutionTracker.getInfo("OfficialDataAggregationScheduler.aggregateOfficialData"))
                .thenReturn(new SchedulerExecutionInfo(recent, old, recent, "boom", 5, 4, 1));
        // FAILING: error and never succeeded
        when(schedulerExecutionTracker.getInfo("OfficialDataAggregationScheduler.refreshTideData"))
                .thenReturn(new SchedulerExecutionInfo(recent, null, recent, "boom", 5, 1, 1));
        // LATE: an old error was later fixed, but the job has not run for too long
        when(schedulerExecutionTracker.getInfo("CivilDefenseNoticeScheduler.ingestNotices"))
                .thenReturn(new SchedulerExecutionInfo(old, old, old.minusSeconds(10), "old", 5, 9, 1));
        // NEVER_RAN, but with a recorded success (next run derived from the success)
        when(schedulerExecutionTracker.getInfo("PushOutboxRelay.relayPending"))
                .thenReturn(new SchedulerExecutionInfo(null, recent, null, null, 0, 0, 0));

        List<SchedulerStatusResponse> jobs = newService(true).listSchedulers();

        assertThat(jobs).extracting(SchedulerStatusResponse::status)
                .containsExactly("OK", "FAILING", "FAILING", "LATE", "NEVER_RAN");
        assertThat(jobs.get(0).nextExpectedRunAt()).isEqualTo(recent.plus(Duration.ofMinutes(5)));
        assertThat(jobs.get(0).runCount()).isEqualTo(3);
        assertThat(jobs.get(1).lastErrorMessage()).isEqualTo("boom");
        assertThat(jobs.get(4).nextExpectedRunAt()).isEqualTo(recent.plusSeconds(5));
    }

    @Test
    void statusIsUpWhenTheDatabaseAnswers() throws SQLException {
        when(dataSource.getConnection()).thenReturn(mock(Connection.class));

        ApiStatusResponse status = service.status();

        assertThat(status.status()).isEqualTo("UP");
        assertThat(status.database()).isEqualTo("UP");
        assertThat(status.version()).isEqualTo("1.2.3");
        assertThat(status.uptimeSeconds()).isGreaterThanOrEqualTo(0);
    }

    @Test
    void statusIsDownWhenTheDatabaseFails() throws SQLException {
        when(dataSource.getConnection()).thenThrow(new SQLException("offline"));

        ApiStatusResponse status = service.status();

        assertThat(status.status()).isEqualTo("DOWN");
        assertThat(status.database()).isEqualTo("DOWN");
    }
}
