package com.alagou.civildefense.service;

import com.alagou.civildefense.CivilDefenseRiskLevel;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;

import static org.assertj.core.api.Assertions.assertThat;

class CivilDefenseRiskClassifierTest {

    private final CivilDefenseRiskClassifier classifier = new CivilDefenseRiskClassifier();

    // Títulos reais publicados pela Prefeitura de Joinville (busca por "alagamento")
    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            Com extensão equivalente a 114 campos de futebol, sistema de drenagem sustentável no Vila Nova faz de Joinville referência | NONE
            Prefeitura de Joinville entrega 64 ruas pavimentadas e duas praças no bairro Vila Nova | NONE
            Prefeitura entrega pacote de obras de drenagem, pavimentação sustentável e praças | NONE
            Após retirada de mais de 90 toneladas de resíduos, área na zona Leste de Joinville volta a ser alvo de descarte | NONE
            Prefeitura recolhe quase 92 toneladas de lixo em limpeza na zona Leste de Joinville | NONE
            Secretaria de Meio Ambiente promove programação em alusão ao Dia Nacional da Árvore em Joinville | NONE
            Saúde e Defesa Civil reúnem hospitais de Joinville para compartilhar ações de prevenção ao El Niño | NONE
            Cuidados com os animais fazem parte da preparação para o El Niño em Joinville | NONE
            Medidas de prevenção em casa podem reduzir riscos durante ocorrências do El Niño em Joinville | NONE
            Equipes das Vigilâncias promovem segunda ação de prevenção em áreas suscetíveis a alagamentos | NONE
            O que é o Plancon da Defesa Civil de Joinville e como agir em cada estágio | NONE
            O que é o El Niño e como Joinville está se preparando para os possíveis efeitos do fenômeno | NONE
            Prefeitura promove evento de integração no Parque da Cidade | NONE
            Defesa Civil de Joinville altera Plancon para o nível amarelo e monitora risco de temporais | ATTENTION
            Defesa Civil eleva Plano de Contingência para o nível Amarelo em Joinville devido à chuva intensa | ATTENTION
            Prefeitura de Joinville atualiza ocorrências relacionadas ao temporal de sexta-feira | ATTENTION
            Defesa Civil de Joinville atende ocorrências após temporal | ATTENTION
            Defesa Civil monitora risco de temporais entre esta terça e quarta-feira em Joinville | ATTENTION
            Chuvas previstas para o fim de semana | ATTENTION
            Defesa Civil de Joinville eleva Plancon para nível laranja após temporal nesta sexta-feira | ALERT
            Defesa Civil de Joinville eleva Plancon para estágio laranja devido à chuva intensa | ALERT
            Defesa Civil de Joinville atende ocorrências e permanece em alerta devido ao vento e maré alta | ALERT
            Defesa Civil alerta para possibilidade de temporais com chuva intensa entre sexta e sábado | ALERT
            Defesa Civil eleva Plancon e alerta para risco de deslizamentos e alagamentos pontuais | ALERT
            Rua interditada após transbordamento do rio Cachoeira | ALERT
            Defesa Civil eleva Plancon para o estágio vermelho em Joinville | EMERGENCY
            Prefeitura decreta situação de emergência por causa das chuvas | EMERGENCY
            Estado de Emergencia decretado | EMERGENCY
            Famílias recebem orientação para evacuação de áreas de risco | EMERGENCY
            """)
    void classifiesRealNoticeTitles(String title, CivilDefenseRiskLevel expected) {
        assertThat(classifier.classify(title)).isEqualTo(expected);
    }

    @ParameterizedTest
    @NullAndEmptySource
    void blankTitlesHaveNoRisk(String title) {
        assertThat(classifier.classify(title)).isEqualTo(CivilDefenseRiskLevel.NONE);
    }
}
