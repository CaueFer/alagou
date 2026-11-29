package com.alagou.push.config;

import com.alagou.push.PushCategory;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.rabbit.config.SimpleRabbitListenerContainerFactory;
import org.springframework.amqp.rabbit.connection.ConnectionFactory;
import org.springframework.amqp.rabbit.listener.SimpleMessageListenerContainer;
import org.springframework.amqp.support.converter.Jackson2JsonMessageConverter;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class PushConfigTest {

    private final PushRabbitConfig config = new PushRabbitConfig();

    @Test
    void declaresExchangesQueuesAndBindingsWithDeadLettering() {
        assertThat(config.pushEventsExchange().getName()).isEqualTo(PushRabbitConfig.EVENTS_EXCHANGE);
        assertThat(config.pushEventsExchange().isDurable()).isTrue();
        assertThat(config.pushEventsDeadLetterExchange().getName()).isEqualTo(PushRabbitConfig.DLX);
        assertThat(config.pushEventsDeadLetterQueue().getName()).isEqualTo(PushRabbitConfig.DLQ);

        Queue fanout = config.pushFanoutQueue();
        Queue send = config.pushSendQueue();
        assertThat(fanout.getArguments()).containsEntry("x-dead-letter-exchange", PushRabbitConfig.DLX);
        assertThat(send.getArguments()).containsEntry("x-dead-letter-exchange", PushRabbitConfig.DLX);

        Binding fanoutBinding = config.pushFanoutBinding();
        assertThat(fanoutBinding.getDestination()).isEqualTo(PushRabbitConfig.FANOUT_QUEUE);
        assertThat(fanoutBinding.getRoutingKey()).isEqualTo(PushRabbitConfig.EVENT_ROUTING_PATTERN);
        assertThat(config.pushSendBinding().getRoutingKey()).isEqualTo(PushRabbitConfig.SEND_ROUTING_KEY);
        assertThat(config.pushDeadLetterBinding().getExchange()).isEqualTo(PushRabbitConfig.DLX);
    }

    @Test
    void sendListenerFactoryUsesConfiguredConcurrencyAndRetries() {
        PushProperties properties = new PushProperties();
        properties.setSendConcurrency(0);
        properties.setMaxAttempts(3);
        Jackson2JsonMessageConverter converter = config.pushMessageConverter(new ObjectMapper());

        SimpleRabbitListenerContainerFactory factory =
                config.pushSendListenerContainerFactory(mock(ConnectionFactory.class), converter, properties);

        assertThat(ReflectionTestUtils.getField(factory, "concurrentConsumers")).isEqualTo(1);
        assertThat(ReflectionTestUtils.getField(factory, "maxConcurrentConsumers")).isEqualTo(1);
        assertThat(factory.getAdviceChain()).hasSize(1);

        SimpleMessageListenerContainer container = factory.createListenerContainer();
        assertThat(container).isNotNull();
    }

    @Test
    void propertiesBindFromConfigurationAndResolveTtlPerCategory() {
        Map<String, String> source = Map.ofEntries(
                Map.entry("app.push.enabled", "true"),
                Map.entry("app.push.vapid.public-key", "pub"),
                Map.entry("app.push.vapid.private-key", "priv"),
                Map.entry("app.push.vapid.subject", "mailto:x@y.z"),
                Map.entry("app.push.send-batch-size", "10"),
                Map.entry("app.push.subscription-page-size", "20"),
                Map.entry("app.push.daily-cap", "3"),
                Map.entry("app.push.climatic-cooldown-minutes", "30"),
                Map.entry("app.push.outbox-relay-ms", "1000"),
                Map.entry("app.push.max-attempts", "2"),
                Map.entry("app.push.send-concurrency", "4"),
                Map.entry("app.push.outbox-claim-size", "25"),
                Map.entry("app.push.ttl.nearby-seconds", "1"),
                Map.entry("app.push.ttl.climatic-seconds", "2"),
                Map.entry("app.push.ttl.civil-defense-seconds", "3"));

        PushProperties properties = new Binder(new MapConfigurationPropertySource(source))
                .bind("app.push", PushProperties.class).get();

        assertThat(properties.isEnabled()).isTrue();
        assertThat(properties.getVapid().getPublicKey()).isEqualTo("pub");
        assertThat(properties.getVapid().getPrivateKey()).isEqualTo("priv");
        assertThat(properties.getVapid().getSubject()).isEqualTo("mailto:x@y.z");
        assertThat(properties.getSendBatchSize()).isEqualTo(10);
        assertThat(properties.getSubscriptionPageSize()).isEqualTo(20);
        assertThat(properties.getDailyCap()).isEqualTo(3);
        assertThat(properties.getClimaticCooldownMinutes()).isEqualTo(30);
        assertThat(properties.getOutboxRelayMs()).isEqualTo(1000);
        assertThat(properties.getMaxAttempts()).isEqualTo(2);
        assertThat(properties.getSendConcurrency()).isEqualTo(4);
        assertThat(properties.getOutboxClaimSize()).isEqualTo(25);
        assertThat(properties.getTtl().forCategory(PushCategory.NEARBY)).isEqualTo(1);
        assertThat(properties.getTtl().forCategory(PushCategory.CLIMATIC)).isEqualTo(2);
        assertThat(properties.getTtl().forCategory(PushCategory.CIVIL_DEFENSE)).isEqualTo(3);
    }
}
