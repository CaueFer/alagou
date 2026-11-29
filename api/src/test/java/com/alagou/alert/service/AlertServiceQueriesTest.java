package com.alagou.alert.service;

import com.alagou.alert.Alert;
import com.alagou.alert.AlertType;
import com.alagou.alert.Severity;
import com.alagou.alert.dao.AlertRepository;
import com.alagou.alert.dto.AlertResponse;
import com.alagou.clearreport.dao.ClearReportRepository;
import com.alagou.confirmation.dao.ConfirmationRepository;
import com.alagou.exception.ResourceNotFoundException;
import com.alagou.push.service.PushDispatchService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.PrecisionModel;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AlertServiceQueriesTest {

    @Mock private AlertRepository repository;
    @Mock private PhotoStorageService photoStorage;
    @Mock private ConfirmationRepository confirmationRepository;
    @Mock private ClearReportRepository clearReportRepository;
    @Mock private PushDispatchService pushDispatchService;

    private AlertService service;

    @BeforeEach
    void setUp() {
        service = new AlertService(repository, photoStorage, confirmationRepository, clearReportRepository,
                pushDispatchService);
    }

    private static Alert alert(long id) {
        Alert alert = new Alert(AlertType.USER, "ana", Severity.SEVERE,
                new GeometryFactory(new PrecisionModel(), 4326).createPoint(new Coordinate(-48.8, -26.3)),
                List.of("p.jpg"), Instant.now(), Instant.now());
        ReflectionTestUtils.setField(alert, "id", id);
        return alert;
    }

    private void saveReturnsInput() {
        when(repository.save(any(Alert.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void criticalUserAlertsArePushedAndPhotosAreStored() {
        saveReturnsInput();
        List<MultipartFile> photos = new ArrayList<>();
        photos.add(null);
        photos.add(new MockMultipartFile("photos", new byte[0]));
        photos.add(new MockMultipartFile("photos", "a.jpg", "image/jpeg", new byte[]{1}));
        when(photoStorage.store(photos)).thenReturn(List.of("x.jpg"));

        AlertResponse response = service.create(AlertType.USER, "ana", Severity.CRITICAL, -26.3, -48.8, photos);

        assertThat(response.photoUrls()).containsExactly("/uploads/photos/x.jpg");
        assertThat(response.lat()).isEqualTo(-26.3);
        verify(pushDispatchService).publishUserAlert(any(Alert.class));
    }

    @Test
    void nonUserAlertsAreNeverPushed() {
        saveReturnsInput();
        when(photoStorage.store(null)).thenReturn(List.of());

        service.create(AlertType.CLIMATIC, "ana", Severity.CRITICAL, -26.3, -48.8, null);

        verifyNoInteractions(pushDispatchService);
    }

    @Test
    void findAllFiltersByExpirationAndOrder() {
        when(repository.findByExpirationDateBefore(any(), any())).thenReturn(List.of(alert(1L)));
        when(repository.findByActiveTrueAndExpirationDateGreaterThanEqual(any(), any())).thenReturn(List.of(alert(2L)));
        when(confirmationRepository.countByAlertIdIn(anyList())).thenReturn(List.of());
        when(clearReportRepository.countByAlertIdIn(anyList())).thenReturn(List.of());

        List<AlertResponse> expired = service.findAll(true, "old");
        List<AlertResponse> active = service.findAll(false, "recent");

        assertThat(expired).extracting(AlertResponse::id).containsExactly(1L);
        assertThat(expired.get(0).confirmationCount()).isZero();
        assertThat(active).extracting(AlertResponse::id).containsExactly(2L);

        ArgumentCaptor<Pageable> page = ArgumentCaptor.forClass(Pageable.class);
        verify(repository).findByExpirationDateBefore(any(), page.capture());
        assertThat(page.getValue().getSort().getOrderFor("creationDate").getDirection()).isEqualTo(Sort.Direction.ASC);
    }

    @Test
    void findByIdReturnsTheAlertWithItsCounts() {
        when(repository.findById(3L)).thenReturn(Optional.of(alert(3L)));
        when(confirmationRepository.countByAlertId(3L)).thenReturn(5L);
        when(clearReportRepository.countByAlertId(3L)).thenReturn(1L);

        AlertResponse response = service.findById(3L);

        assertThat(response.confirmationCount()).isEqualTo(5);
        assertThat(response.clearReportCount()).isEqualTo(1);
    }

    @Test
    void findByIdFailsForUnknownAlerts() {
        when(repository.findById(eq(9L))).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.findById(9L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Alert not found: 9");
    }
}
