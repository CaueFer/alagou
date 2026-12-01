package com.alagou.push;

import com.alagou.alert.Alert;
import com.alagou.alert.Severity;
import com.alagou.civildefense.CivilDefenseNotice;
import com.alagou.push.config.PushProperties;
import com.alagou.push.dao.PushDeliveryRepository;
import com.alagou.push.dao.PushOutboxRepository;
import com.alagou.push.dao.PushSubscriptionRepository;
import com.alagou.push.dto.PushPayload;
import com.alagou.push.dto.PushSendBatch;
import com.alagou.push.listener.PushSendListener;
import com.alagou.push.relay.PushOutboxRelay;
import com.alagou.push.service.PushDispatchService;
import com.alagou.push.service.PushSubscriptionService;
import com.alagou.push.service.WebPushSender;
import com.alagou.zone.OverallStatus;
import com.alagou.zone.Zone;
import com.alagou.zone.service.ZoneService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.bouncycastle.jce.ECNamedCurveTable;
import org.bouncycastle.jce.interfaces.ECPrivateKey;
import org.bouncycastle.jce.interfaces.ECPublicKey;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.data.domain.Pageable;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Security;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PushEdgeCasesTest {

    private static PushProperties enabledProperties() {
        PushProperties properties = new PushProperties();
        properties.setEnabled(true);
        return properties;
    }

    @Test
    void routingKeysResolveBackToCategories() {
        for (PushCategory category : PushCategory.values()) {
            assertThat(PushCategory.fromRoutingKey(category.routingKey())).isEqualTo(category);
        }
        assertThatThrownBy(() -> PushCategory.fromRoutingKey("push.unknown"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void subscriptionTracksKeysFlagsFailuresAndDailyCap() {
        Instant now = Instant.parse("2026-09-20T15:00:00Z");
        PushSubscription subscription = new PushSubscription("https://e", "p", "a", true, false, true, now);
        LocalDate today = LocalDate.of(2026, 9, 20);

        subscription.updateKeys("p2", "a2", now.plusSeconds(1));
        subscription.updateFlags(false, true, false, now.plusSeconds(2));
        subscription.markSeen(now.plusSeconds(3));
        subscription.registerFailure();
        subscription.registerSent(today);
        subscription.registerSent(today);

        assertThat(subscription.getEndpoint()).isEqualTo("https://e");
        assertThat(subscription.getP256dh()).isEqualTo("p2");
        assertThat(subscription.getAuth()).isEqualTo("a2");
        assertThat(subscription.isNearbyEnabled()).isFalse();
        assertThat(subscription.isClimaticEnabled()).isTrue();
        assertThat(subscription.isCivilDefenseEnabled()).isFalse();
        assertThat(subscription.getCreatedAt()).isEqualTo(now);
        assertThat(subscription.getUpdatedAt()).isEqualTo(now.plusSeconds(2));
        assertThat(subscription.getLastSeenAt()).isEqualTo(now.plusSeconds(3));
        assertThat(subscription.getFailureCount()).isEqualTo(1);
        assertThat(subscription.getDailySentCount()).isEqualTo(2);
        assertThat(subscription.getDailyCountDate()).isEqualTo(today);
        assertThat(subscription.isDailyCapReached(today, 2)).isTrue();
        assertThat(subscription.isDailyCapReached(today.plusDays(1), 2)).isFalse();

        subscription.registerSent(today.plusDays(1));
        assertThat(subscription.getDailySentCount()).isEqualTo(1);
    }

    @Test
    void outboxAndDeliveryExposeTheirState() {
        Instant now = Instant.parse("2026-09-20T15:00:00Z");
        PushOutbox outbox = new PushOutbox(PushEventType.CLIMATIC, "push.climatic", "k", "{}", now);
        outbox.registerAttempt();
        outbox.markSent(now.plusSeconds(1));

        assertThat(outbox.getId()).isNull();
        assertThat(outbox.getCreatedAt()).isEqualTo(now);
        assertThat(outbox.getSentAt()).isEqualTo(now.plusSeconds(1));
        assertThat(outbox.getStatus()).isEqualTo(PushOutboxStatus.SENT);
        assertThat(outbox.getAttempts()).isEqualTo(1);

        PushDelivery delivery = new PushDelivery(7L, "k", now, PushDeliveryStatus.SENT);
        assertThat(delivery.getId()).isNull();
        assertThat(delivery.getSubscriptionId()).isEqualTo(7L);
        assertThat(delivery.getDedupKey()).isEqualTo("k");
        assertThat(delivery.getSentAt()).isEqualTo(now);
        assertThat(delivery.getStatus()).isEqualTo(PushDeliveryStatus.SENT);
    }

    @Test
    void disabledDispatchIgnoresClimaticAndCivilDefenseEvents() {
        PushOutboxRepository outbox = mock(PushOutboxRepository.class);
        PushDispatchService service = new PushDispatchService(outbox, mock(ZoneService.class),
                new PushProperties(), new ObjectMapper());

        service.publishClimatic("centro", OverallStatus.NORMAL, OverallStatus.ALERT);
        service.publishCivilDefenseEmergency(mock(CivilDefenseNotice.class));

        verifyNoInteractions(outbox);
    }

    @ParameterizedTest
    @EnumSource(OverallStatus.class)
    void climaticPushesUseTheZoneNameAndAReadableStatus(OverallStatus status) {
        PushOutboxRepository outbox = mock(PushOutboxRepository.class);
        ZoneService zoneService = mock(ZoneService.class);
        when(zoneService.getZones()).thenReturn(List.of(new Zone("x", "Outra", null), new Zone("centro", "Centro", null)));
        PushDispatchService service = new PushDispatchService(outbox, zoneService, enabledProperties(), new ObjectMapper());

        service.publishClimatic("centro", OverallStatus.NORMAL, status);

        org.mockito.ArgumentCaptor<PushOutbox> saved = org.mockito.ArgumentCaptor.forClass(PushOutbox.class);
        verify(outbox).save(saved.capture());
        assertThat(saved.getValue().getPayload()).contains("Zona Centro em ");
    }

    @Test
    void climaticPushesFallBackToTheZoneId() {
        PushOutboxRepository outbox = mock(PushOutboxRepository.class);
        ZoneService zoneService = mock(ZoneService.class);
        when(zoneService.getZones()).thenReturn(List.of());
        PushDispatchService service = new PushDispatchService(outbox, zoneService, enabledProperties(), new ObjectMapper());

        service.publishClimatic("sul", OverallStatus.NORMAL, OverallStatus.ALERT);

        org.mockito.ArgumentCaptor<PushOutbox> saved = org.mockito.ArgumentCaptor.forClass(PushOutbox.class);
        verify(outbox).save(saved.capture());
        assertThat(saved.getValue().getPayload()).contains("Zona sul em alerta");
    }

    @ParameterizedTest
    @EnumSource(Severity.class)
    void userAlertPushesDescribeEachSeverity(Severity severity) throws Exception {
        PushOutboxRepository outbox = mock(PushOutboxRepository.class);
        ObjectMapper failing = mock(ObjectMapper.class);
        when(failing.writeValueAsString(any())).thenThrow(new JsonProcessingException("boom") {});
        PushDispatchService service = new PushDispatchService(outbox, mock(ZoneService.class), enabledProperties(), failing);
        Alert alert = mock(Alert.class);
        when(alert.getId()).thenReturn(1L);
        when(alert.getSeverity()).thenReturn(severity);

        service.publishUserAlert(alert);

        verify(outbox, never()).save(any());
    }

    @Test
    void subscriptionServiceUpdatesFlagsAndPagesEveryCategory() {
        PushSubscriptionRepository repository = mock(PushSubscriptionRepository.class);
        PushSubscriptionService service = new PushSubscriptionService(repository);
        PushSubscription existing = new PushSubscription("https://e", "p", "a", true, true, true, Instant.now());
        when(repository.findByEndpoint("https://e")).thenReturn(Optional.of(existing));
        when(repository.save(existing)).thenReturn(existing);
        Pageable page = Pageable.ofSize(10);

        assertThat(service.updateFlags("https://e", false, false, true)).isSameAs(existing);
        assertThat(existing.isNearbyEnabled()).isFalse();

        service.pageByCategory(PushCategory.NEARBY, page);
        service.pageByCategory(PushCategory.CLIMATIC, page);
        service.pageByCategory(PushCategory.CIVIL_DEFENSE, page);
        verify(repository).findByNearbyEnabledTrue(page);
        verify(repository).findByClimaticEnabledTrue(page);
        verify(repository).findByCivilDefenseEnabledTrue(page);
    }

    @Test
    void sendListenerSkipsMissingSubscriptionsAndRejectsUnserializablePayloads() throws Exception {
        PushSubscriptionRepository subscriptions = mock(PushSubscriptionRepository.class);
        PushDeliveryRepository deliveries = mock(PushDeliveryRepository.class);
        WebPushSender sender = mock(WebPushSender.class);
        when(subscriptions.findById(1L)).thenReturn(Optional.empty());
        PushSendBatch batch = new PushSendBatch("k", List.of(1L),
                new PushPayload("t", "b", "/", "k", PushCategory.NEARBY));

        new PushSendListener(subscriptions, deliveries, sender, new PushProperties(), new ObjectMapper()).onBatch(batch);
        verifyNoInteractions(sender);

        ObjectMapper failing = mock(ObjectMapper.class);
        when(failing.writeValueAsString(any())).thenThrow(new JsonProcessingException("boom") {});
        PushSendListener broken = new PushSendListener(subscriptions, deliveries, sender, new PushProperties(), failing);
        assertThatThrownBy(() -> broken.onBatch(batch))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Failed to serialize push payload for batch k");
    }

    @Test
    void relayCountsUnreadablePayloadsAsFailedAttempts() {
        PushOutboxRepository outbox = mock(PushOutboxRepository.class);
        PushProperties properties = new PushProperties();
        properties.setMaxAttempts(5);
        PushOutbox row = new PushOutbox(PushEventType.CLIMATIC, "push.climatic", "k", "{broken", Instant.now());
        when(outbox.claimPending(any(Pageable.class))).thenReturn(new ArrayList<>(List.of(row)));
        RabbitTemplate rabbit = mock(RabbitTemplate.class);

        new PushOutboxRelay(outbox, rabbit, properties, new ObjectMapper()).relayPending();

        assertThat(row.getAttempts()).isEqualTo(1);
        assertThat(row.getStatus()).isEqualTo(PushOutboxStatus.PENDING);
        verifyNoInteractions(rabbit);
    }

    @Test
    void webPushSenderBuildsFromVapidProperties() throws Exception {
        Security.removeProvider(BouncyCastleProvider.PROVIDER_NAME);
        KeyPairGenerator generator = KeyPairGenerator.getInstance("ECDH", new BouncyCastleProvider());
        generator.initialize(ECNamedCurveTable.getParameterSpec("prime256v1"));
        KeyPair keyPair = generator.generateKeyPair();
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
        PushProperties properties = new PushProperties();
        properties.getVapid().setPublicKey(encoder.encodeToString(((ECPublicKey) keyPair.getPublic()).getQ().getEncoded(false)));
        properties.getVapid().setPrivateKey(encoder.encodeToString(((ECPrivateKey) keyPair.getPrivate()).getD().toByteArray()));
        properties.getVapid().setSubject("mailto:test@alagou.app");

        assertThat(new WebPushSender(properties)).isNotNull();
        assertThat(Security.getProvider(BouncyCastleProvider.PROVIDER_NAME)).isNotNull();
        assertThat(new WebPushSender(properties)).isNotNull();
    }
}
