// Catálogo central das camadas: o que cada uma é, de onde vem e o que a tela pode dizer sobre ela.
// O rótulo visível no mapa, a janela de explicação e a janela de fontes saem daqui e do manifesto da coleta.

import { camadaDoManifesto, estado } from './dados.js';
import { dia, ha_tempo, horasDesde, quando, quandoCurto } from './formato.js';

const HORAS_DADO_VELHO = 24;

const nomesDosMunicipios = () => {
  const n = estado.cfg.municipios.map((m) => m.nome);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0];
};

export const CAMADAS = {
  municipios: {
    nome: 'Municípios do recorte',
    fonteCurta: 'IBGE',
    real: (m) => [
      `Limites de ${nomesDosMunicipios()}, da malha municipal do IBGE.`,
      `Lidos em ${quando(m.coletado_em)}.`,
    ],
  },

  areas_criticas: {
    nome: 'Áreas críticas',
    fonteCurta: 'MMA, Incra, ICMBio, Funai',
    real: (m) => {
      const linhas = [];
      for (const a of estado.cfg.areas_criticas) {
        if (a.limite !== 'oficial') continue;
        linhas.push(`${a.nome}: ${a.partes.map((p) => `${p.rotulo} (${p.fonte}${p.versao ? `, versão ${p.versao}` : ''})`).join('; ')}.`);
      }
      linhas.push(estado.cfg.referencia);
      linhas.push(`As terras indígenas vêm de uma cópia da Funai de ${dia(estado.cfg.funai.copia_de)}. Limites lidos em ${quando(m.coletado_em)}.`);
      return linhas;
    },
    simulacao: () => estado.cfg.areas_criticas.filter((a) => a.limite !== 'oficial').map((a) =>
      `${a.nome}: ${a.nota} O traçado da rodovia é dado real (DNIT); a faixa é um desenho desta página para permitir a contagem.`),
    falta: () => (estado.cfg.areas_criticas.some((a) => a.limite !== 'oficial') ? ['Limite oficial das áreas que hoje aparecem como faixa de referência.'] : []),
  },

  contexto: {
    nome: 'Água, rodovias e sedes',
    fonteCurta: 'IBGE e DNIT, via Ibama',
    real: (m) => [
      "Massas d'água, rodovias, sedes municipais e municípios vizinhos, lidos no servidor de mapas do Ibama.",
      m.fonte,
      `Lidos em ${quando(m.coletado_em)}.`,
    ],
  },

  focos: {
    nome: 'Focos de calor',
    fonteCurta: 'INPE',
    real: (m) => [
      'Focos de calor detectados por satélite e publicados pelo INPE (Programa Queimadas).',
      `Janela de ${m.janela?.dias ?? estado.cfg.focos.janela_dias} dias. Foco mais recente: ${quando(m.dado_mais_recente)}. Coleta: ${quando(m.coletado_em)}.`,
      `Satélite de referência: ${m.satelite_referencia} (AQUA, passagem da tarde), o que o INPE usa para comparar períodos. Os outros satélites de órbita polar aparecem à parte; as contagens não são somadas.`,
      'Satélites geoestacionários só entram por opção e só nas últimas 72 horas: o pixel deles é bem maior que o dos satélites de órbita polar.',
      'Um foco indica calor detectado pelo sensor. A posição tem a incerteza do tamanho do pixel: 375 m nos sensores VIIRS e cerca de 1 km nos demais.',
      'Os períodos (24 h, 7 dias) são contados até a hora da coleta, não até o momento em que a página é aberta.',
      'O satélite de referência passa uma vez à tarde e não cobre a área todos os dias. Por isso o indicador do dia usa o último dia completo, e a contagem de 24 horas corridas desse satélite pode ser zero.',
    ],
  },

  deter: {
    nome: 'Alertas DETER',
    fonteCurta: 'INPE',
    real: (m) => [
      `Alertas de supressão e degradação da vegetação do DETER (INPE), desde ${dia(m.desde)}.`,
      `Alerta mais recente no recorte: ${quando(m.dado_mais_recente)}. Base do INPE atualizada em ${quando(m.base_atualizada_em)}. Coleta: ${quando(m.coletado_em)}.`,
      m.nota,
      'O desenho dos polígonos foi simplificado em cerca de 20 m para a página. A área informada é a do polígono original.',
    ],
  },

  embargos: {
    nome: 'Embargos do Ibama',
    fonteCurta: 'Ibama',
    real: (m) => [
      'Polígonos dos termos de embargo publicados pelo Ibama, com número do termo, data, tipo de área e área.',
      `Termo mais recente no recorte: ${quando(m.dado_mais_recente)}. Coleta: ${quando(m.coletado_em)}.`,
      `A página abre só com os termos lavrados desde ${dia(m.corte_crise)}. Os anteriores aparecem pelos botões de período, em cinza, com a data real de cada um.`,
      'Nenhum dado pessoal é lido: nome, CPF, CNPJ e textos livres não são pedidos ao serviço.',
      'Termo marcado "sem polígono" tem a geometria derivada de um ponto, e não o limite da área embargada.',
    ],
    falta: () => ['Situação de desembargo de cada termo: a camada publicada não traz esse campo.'],
  },
};

/** Rótulo visível de uma camada: classe (real, aviso, falha) e texto curto. */
export function rotulo(id) {
  const def = CAMADAS[id];
  const m = camadaDoManifesto(id);
  if (!m) return { classe: 'falha', texto: 'indisponível · sem registro de coleta' };
  const atualizado = m.dado_mais_recente ? `até ${quandoCurto(m.dado_mais_recente)}` : `lido em ${quandoCurto(m.coletado_em).slice(0, 5)}`;
  if (m.estado === 'falhou') {
    return { classe: 'falha', texto: `dado real · ${def.fonteCurta} · ${atualizado} · a coleta de ${quandoCurto(m.falha_em)} falhou` };
  }
  const velho = m.dado_mais_recente !== undefined && horasDesde(m.coletado_em) > HORAS_DADO_VELHO;
  return {
    classe: velho ? 'aviso' : 'real',
    texto: `dado real · ${def.fonteCurta} · ${atualizado}${velho ? ` · coletado ${ha_tempo(m.coletado_em)}` : ''}`,
  };
}

/** Os três blocos da janela de explicação de uma camada. */
export function blocos(id) {
  const def = CAMADAS[id];
  const m = camadaDoManifesto(id) || {};
  const lista = (f) => (f ? f(m).filter(Boolean) : []);
  return { nome: def.nome, real: lista(def.real), simulacao: lista(def.simulacao), falta: lista(def.falta), manifesto: m };
}

/** Situação geral da coleta, para o selo do cabeçalho. */
export function situacaoGeral() {
  const camadas = Object.values(estado.manifesto?.camadas || {});
  const falhas = camadas.filter((c) => c.estado === 'falhou').length;
  const variaveis = ['focos', 'deter', 'embargos'].map(camadaDoManifesto).filter(Boolean);
  const maisAntiga = variaveis.map((c) => c.coletado_em).sort()[0];
  if (!maisAntiga) return { classe: 'err', texto: 'dados: sem coleta registrada' };
  if (falhas) return { classe: 'err', texto: `dados reais · ${falhas} fonte(s) com falha na última coleta` };
  const velho = horasDesde(maisAntiga) > HORAS_DADO_VELHO;
  return { classe: velho ? 'warn' : 'ok', texto: `dados reais · coleta de ${quandoCurto(maisAntiga)}${velho ? ` (${ha_tempo(maisAntiga)})` : ''}` };
}
