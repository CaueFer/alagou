-- Notícias da Defesa Civil sem relação com chuva ou risco (obras, limpeza, campanhas) passam a ter
-- risco NONE em vez de ATTENTION; a reclassificação dos avisos já gravados é feita pela API no boot.
ALTER TABLE civil_defense_notice DROP CONSTRAINT civil_defense_notice_risk_level_check;

ALTER TABLE civil_defense_notice
    ADD CONSTRAINT civil_defense_notice_risk_level_check
        CHECK (risk_level IN ('NONE', 'ATTENTION', 'ALERT', 'EMERGENCY'));
