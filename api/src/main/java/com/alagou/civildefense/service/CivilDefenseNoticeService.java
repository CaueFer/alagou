package com.alagou.civildefense.service;

import com.alagou.civildefense.CivilDefenseNotice;
import com.alagou.civildefense.CivilDefenseRiskLevel;
import com.alagou.civildefense.dao.CivilDefenseNoticeRepository;
import com.alagou.civildefense.dto.CivilDefenseNoticeResponse;
import com.alagou.officialdata.civildefense.CivilDefenseNewsClient;
import com.alagou.officialdata.civildefense.CivilDefenseNewsItem;
import com.alagou.push.service.PushDispatchService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Service
public class CivilDefenseNoticeService {

    private static final String SEARCH_KEYWORD = "alagamento";
    private static final int SEARCH_LIMIT = 20;
    private static final int MAX_RESULTS = 200;

    private static final Logger log = LoggerFactory.getLogger(CivilDefenseNoticeService.class);

    private final CivilDefenseNoticeRepository repository;
    private final CivilDefenseNewsClient client;
    private final PushDispatchService pushDispatchService;
    private final CivilDefenseRiskClassifier classifier;

    public CivilDefenseNoticeService(CivilDefenseNoticeRepository repository,
                                     CivilDefenseNewsClient client,
                                     PushDispatchService pushDispatchService,
                                     CivilDefenseRiskClassifier classifier) {
        this.repository = repository;
        this.client = client;
        this.pushDispatchService = pushDispatchService;
        this.classifier = classifier;
    }

    // A ingestão pula avisos já gravados, então uma mudança na regra de classificação só chegaria
    // aos avisos novos; no boot, os gravados são reclassificados. Sem push: não são avisos novos
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void reclassifyStoredNotices() {
        int changed = 0;
        for (CivilDefenseNotice notice : repository.findAll()) {
            CivilDefenseRiskLevel level = classifier.classify(notice.getTitle());
            if (level != notice.getRiskLevel()) {
                notice.setRiskLevel(level);
                repository.save(notice);
                changed++;
            }
        }
        if (changed > 0) {
            log.info("Reclassified risk level of {} civil defense notices", changed);
        }
    }

    public List<CivilDefenseNoticeResponse> listNotices() {
        return repository.findAllByOrderByPublishedAtDesc(PageRequest.of(0, MAX_RESULTS)).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public void ingestNotices() {
        List<CivilDefenseNewsItem> items = client.searchRecent(SEARCH_KEYWORD, SEARCH_LIMIT);
        for (CivilDefenseNewsItem item : items) {
            Optional<CivilDefenseNotice> existing = repository.findByExternalId(item.id());
            if (existing.isPresent()) {
                backfillThumbnail(existing.get(), item.thumbnailUrl());
                continue;
            }

            CivilDefenseNotice notice = new CivilDefenseNotice(
                    item.id(),
                    item.title(),
                    item.excerpt(),
                    item.content(),
                    item.link(),
                    item.thumbnailUrl(),
                    classifier.classify(item.title()),
                    item.publishedAt(),
                    Instant.now()
            );
            repository.save(notice);

            if (notice.getRiskLevel() == CivilDefenseRiskLevel.EMERGENCY) {
                pushDispatchService.publishCivilDefenseEmergency(notice);
            }
        }
    }

    private void backfillThumbnail(CivilDefenseNotice notice, String thumbnailUrl) {
        if (notice.getThumbnailUrl() == null && thumbnailUrl != null) {
            notice.setThumbnailUrl(thumbnailUrl);
            repository.save(notice);
        }
    }

    private CivilDefenseNoticeResponse toResponse(CivilDefenseNotice notice) {
        return new CivilDefenseNoticeResponse(
                notice.getId(),
                notice.getTitle(),
                notice.getExcerpt(),
                notice.getContent(),
                notice.getLink(),
                notice.getThumbnailUrl(),
                notice.getRiskLevel(),
                notice.getPublishedAt()
        );
    }
}
