package com.alagou.civildefense.service;

import com.alagou.civildefense.CivilDefenseRiskLevel;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Classifica o nível de risco de uma notícia da Defesa Civil a partir do título.
 *
 * <p>A busca no site da Prefeitura traz também notícias sem risco nenhum (obras de drenagem,
 * limpeza, campanhas, explicações sobre o Plancon). Antes, tudo o que não batia com palavras de
 * alerta virava ATTENTION; como o mapa usa o maior risco das últimas 24h da Defesa Civil, uma
 * notícia de obra pintava todas as zonas de "Atenção". Agora só há risco quando o título fala de
 * um evento climático ou do nível do Plancon, e notícias informativas ficam em NONE.
 */
@Component
public class CivilDefenseRiskClassifier {

    private static final Pattern DIACRITICS = Pattern.compile("\\p{M}+");

    // Plano de Contingência (Plancon): a cor do estágio é o sinal mais confiável do risco oficial
    private static final Pattern PLANCON_RED = Pattern.compile("(plancon|nivel|estagio)\\b.*\\bvermelho");
    private static final Pattern PLANCON_ORANGE = Pattern.compile("(plancon|nivel|estagio)\\b.*\\blaranja");
    private static final Pattern PLANCON_YELLOW = Pattern.compile("(plancon|nivel|estagio)\\b.*\\bamarelo");

    // Cada palavra casa só no início de uma palavra do título ("vento" não casa com "evento")
    private static final Pattern EMERGENCY = startOfWord(List.of(
            "emergencia", "calamidade", "evacua", "critico"));
    private static final Pattern ALERT = startOfWord(List.of(
            "alerta", "perigo", "interdi", "bloqueio", "deslizamento", "desabrigad", "desalojad",
            "transbord"));
    private static final Pattern HAZARD = startOfWord(List.of(
            "chuva", "temporal", "temporais", "tempestade", "alagamento", "alagad", "enchente",
            "inundac", "inundad", "vendaval", "vento", "granizo", "ciclone", "mare alta", "ressaca",
            "cheia", "risco", "ocorrencia"));
    // Notícias de prevenção e de obras citam chuva e alagamento sem anunciar um evento em curso
    private static final Pattern INFORMATIVE = Pattern.compile("^o que e\\b|"
            + startOfWord(List.of("prevencao", "preparacao", "preparando", "como agir", "saiba",
                    "entrega", "obras", "inaugura", "pavimenta", "drenagem", "limpeza", "residuos", "lixo")).pattern());

    public CivilDefenseRiskLevel classify(String title) {
        if (title == null || title.isBlank()) {
            return CivilDefenseRiskLevel.NONE;
        }
        String text = normalize(title);

        if (PLANCON_RED.matcher(text).find() || EMERGENCY.matcher(text).find()) {
            return CivilDefenseRiskLevel.EMERGENCY;
        }
        if (PLANCON_ORANGE.matcher(text).find() || ALERT.matcher(text).find()) {
            return CivilDefenseRiskLevel.ALERT;
        }
        if (PLANCON_YELLOW.matcher(text).find()) {
            return CivilDefenseRiskLevel.ATTENTION;
        }
        if (HAZARD.matcher(text).find() && !INFORMATIVE.matcher(text).find()) {
            return CivilDefenseRiskLevel.ATTENTION;
        }
        return CivilDefenseRiskLevel.NONE;
    }

    private static String normalize(String value) {
        String decomposed = Normalizer.normalize(value, Normalizer.Form.NFD);
        return DIACRITICS.matcher(decomposed).replaceAll("").toLowerCase(Locale.ROOT);
    }

    private static Pattern startOfWord(List<String> keywords) {
        return Pattern.compile("\\b(?:" + String.join("|", keywords) + ")");
    }
}
