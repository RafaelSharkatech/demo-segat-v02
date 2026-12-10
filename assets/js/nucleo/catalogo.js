// Catálogo central das camadas: o que cada uma é, de onde vem e o que a tela pode dizer sobre ela.
// O rótulo visível no mapa, a janela de explicação e a janela de fontes saem daqui e do manifesto da coleta.

import { camadaDoManifesto, estado } from './dados.js';
import { dia, diaCurto, ha_tempo, hora, horasDesde, num, quando, quandoCurto } from './formato.js';

const HORAS_DADO_VELHO = 24;

/** Intervalo de datas curto: "30/08 a 09/09". */
export const intervalo = (par) => (par ? (par[0] === par[1] ? diaCurto(par[0]) : `${diaCurto(par[0])} a ${diaCurto(par[1])}`) : '—');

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

  reincidencia: {
    nome: 'Reincidência de focos',
    fonteCurta: 'INPE',
    real: (m) => [
      `Células de cerca de ${m.celula_km} km que tiveram foco de calor, ficaram pelo menos ${m.intervalo_min_dias} dias inteiros sem nenhum foco e voltaram a ter, nos ${m.janela?.dias ?? estado.cfg.focos.janela_dias} dias da janela de focos.`,
      'Só satélites de órbita polar. Os dias são contados no horário de Brasília. A tela mostra as datas de cada sequência e os dias sem foco entre elas.',
      `Das ${num(m.contagem.celulas_com_foco)} células com foco na caixa do recorte, ${num(m.contagem.celulas_com_reincidencia)} tiveram reincidência; ${num(m.contagem.contam)} delas ficam nos municípios e áreas que contam.`,
      `Foco mais recente: ${quando(m.dado_mais_recente)}. Cálculo de ${quando(m.coletado_em)}.`,
      'O tamanho da célula e o intervalo mínimo são escolhas desta página, sobre os focos publicados pelo INPE. A posição de um foco tem a incerteza do pixel (375 m a 1 km), então um fogo na borda de uma célula pode aparecer na vizinha.',
      'Dias sem foco não provam que o fogo acabou: podem ser céu encoberto ou horário sem passagem de satélite.',
    ],
    falta: () => ['Dado de combate ao fogo: sem ele não se distingue fogo que voltou de fogo contínuo que o satélite não viu.'],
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
    real: (m) => {
      const t = camadaDoManifesto('desembargos'), c = t?.contagem;
      const f = estado.cfg.focos, d = estado.cfg.deter;
      return [
        'Polígonos dos termos de embargo publicados pelo Ibama, com número do termo, data, tipo de área e área.',
        `Termo mais recente no recorte: ${quando(m.dado_mais_recente)}. Coleta: ${quando(m.coletado_em)}.`,
        `A página abre só com os termos vigentes lavrados desde ${dia(m.corte_crise)}. Os anteriores aparecem pelos botões de período, em cinza, com a data real de cada um.`,
        c ? `Situação de cada termo conferida na tabela de dados abertos do Ibama atualizada em ${quando(t.dado_mais_recente)}: dos ${num(c.termos_na_camada)} termos da camada, ${num(c.vigentes)} constam como vigentes, ${num(c.desembargados_na_camada)} como desembargados e ${num(c.cancelados_na_camada)} como cancelados${c.nao_encontrados ? `; ${num(c.nao_encontrados)} ainda não constam na tabela, que é atualizada uma vez por dia, e aparecem com a vigência não conferida` : ''}.`
          : 'A situação dos termos (vigente, desembargado ou cancelado) não foi conferida nesta coleta.',
        c ? `A camada de polígonos traz os termos vigentes. Os ${num(c.desembargados_fora_da_camada)} desembargados do recorte estão só na tabela, com coordenada de ponto: entram pelo botão "Desembargados" e nunca na visão inicial.` : null,
        'Vigilância: para cada polígono, focos de calor do INPE dentro dele em dia posterior ao do embargo, e alertas DETER posteriores que o cruzam, com a área de sobreposição.',
        `Os focos cobrem os últimos ${f.janela_dias} dias e os alertas, desde ${dia(d.desde)}. Para termo mais antigo, a contagem é a da janela consultada, não a de todo o tempo desde o embargo.`,
        'Os focos saem em três contagens que não se somam: satélite de referência, sensores de 375 m e demais de órbita polar. Satélites geoestacionários ficam fora: o pixel deles é maior que a maioria dos polígonos embargados.',
        d.sobreposicao_minima_ha ? `Sobreposição com alerta menor que ${String(d.sobreposicao_minima_ha).replace('.', ',')} ha não é contada: o desenho dos alertas é simplificado em cerca de 20 m.` : null,
        'Nenhum dado pessoal é lido: da camada e da tabela só vêm número do termo, datas, município, área, tipo de área, situação e coordenada. Nome, CPF, CNPJ e textos livres não são lidos.',
        'Termo marcado "sem polígono" tem a geometria derivada de um ponto, e não o limite da área embargada; fica fora do cruzamento e das contas de área.',
      ];
    },
    falta: () => ['Confirmação em campo de que o foco dentro do polígono é descumprimento do embargo: o foco indica calor detectado por satélite, com incerteza de posição do tamanho do pixel.'],
  },

  imagem: {
    nome: 'Imagem de satélite',
    fonteCurta: 'Sentinel-2 (Copernicus)',
    // imagem gerada sob comando, com data própria: o rótulo mostra as datas das cenas, e não a idade da coleta
    textoData: (m) => `cenas de ${intervalo(m.periodo?.antes)} e de ${intervalo(m.periodo?.depois)}`,
    real: (m) => [
      'Imagens do satélite Sentinel-2, do programa Copernicus (ESA), nível L2A, lidas no catálogo Earth Search.',
      `"Antes": cenas de ${dia(m.periodo.antes[0])} a ${dia(m.periodo.antes[1])}. "Depois": cenas de ${dia(m.periodo.depois[0])} a ${dia(m.periodo.depois[1])}. A lista das cenas, com identificador e data, está na tela Queimada.`,
      'Cada ponto da imagem vem da primeira cena sem nuvem naquele ponto. Onde nenhuma cena estava limpa, fica a melhor disponível, com nuvem ou fumaça.',
      'Cor natural: composição pronta do Copernicus, com uma curva fixa de brilho para clarear a floresta. Falsa cor: infravermelho de ondas curtas (B12), infravermelho próximo (B8A) e vermelho (B04); atravessa melhor a fumaça e destaca a cicatriz de queimada.',
      'Na tela a imagem tem cerca de 38 m por pixel. O dado original tem 10 m e 20 m.',
      `Não foi usada imagem posterior a ${dia(m.periodo.depois[1])}: as cenas seguintes disponíveis estavam cobertas de nuvem.`,
    ],
  },

  queimada: {
    nome: 'Índice de queimada',
    fonteCurta: 'Sentinel-2 e focos do INPE',
    textoData: (m) => `índice calculado nesta página · imagens de ${intervalo([m.periodo?.antes?.[0], m.periodo?.depois?.[1]])}`,
    real: (m) => {
      const q = estado.cfg.queimada;
      return [
        'Índice espectral de queimada (dNBR): diferença entre o índice NBR de antes e de depois do fogo, com NBR = (B8A − B12) / (B8A + B12), nas bandas de 20 m do Sentinel-2.',
        `Imagens de antes: ${dia(m.periodo.antes[0])} a ${dia(m.periodo.antes[1])}. De depois: ${dia(m.periodo.depois[0])} a ${dia(m.periodo.depois[1])}.`,
        `Um pixel conta como queimado quando: o dNBR é de ${String(q.classes_dnbr[0]).replace('.', ',')} ou mais; o pixel é válido nas duas datas (sem nuvem, sombra de nuvem ou faixa sem imagem);${q.exigir_vegetacao_antes ? ' era vegetação na imagem de antes, pela máscara de cena do próprio Sentinel-2;' : ''} e há foco de calor do INPE, de satélite de órbita polar, a até ${q.raio_foco_km} km, entre as duas datas.`,
        'As duas últimas condições existem porque colheita, preparo de solo e corte raso também derrubam o índice. O que tem índice alto sem foco próximo, ou em solo que já estava exposto, é informado à parte e não entra na área queimada.',
        `As faixas (${q.classes_dnbr.map((v) => String(v).replace('.', ',')).join('; ')}) são as classes de dNBR propostas pelo USGS, na tabela publicada pela UN-SPIDER: moderada-baixa, moderada-alta e alta. A faixa "baixa" (0,10 a 0,27) fica fora.`,
        'Água na imagem de antes fica fora do índice. O cinza no mapa marca onde não houve dado válido nas duas datas.',
        'O índice é uma conta desta página sobre dado real. Não é produto oficial de área queimada de nenhum órgão.',
      ];
    },
    falta: () => ['Validação do índice contra verificação em campo ou contra produto de área queimada de referência; as faixas do USGS não foram calibradas para a vegetação do recorte.'],
  },

  territorios: {
    nome: 'Terras indígenas e áreas em estudo',
    fonteCurta: 'Funai',
    rotuloVivo: (m) => rotuloFunai(m),
    real: (m) => textoFunai(m, [
      'Terras indígenas (polígonos) e áreas em estudo (pontos) publicadas pela Funai dentro do recorte, com nome, etnia e fase do processo.',
      'Área em estudo aparece como o ponto oficial da Funai. Não há polígono oficial publicado para ela, e nenhum limite é desenhado.',
      'Para cada uma, a distância até o foco de calor de órbita polar mais próximo nas últimas 24 horas e nos últimos 7 dias antes da coleta, e quantos focos caíram dentro da terra. A distância é medida da borda do polígono, ou do ponto.',
    ]),
  },

  aldeias: {
    nome: 'Aldeias',
    fonteCurta: 'Funai',
    manifesto: 'territorios',
    rotuloVivo: (m) => rotuloFunai(m),
    real: (m) => textoFunai(m, [
      'Aldeias cadastradas pela Funai dentro do recorte, com nome, município e data do cadastro.',
      m?.aldeia_mais_recente ? `O cadastro de aldeia mais recente no recorte é de ${dia(m.aldeia_mais_recente)}: a camada da Funai não é atualizada com frequência.` : null,
      'A coordenada de cada aldeia é pública na Funai. Conforme o perfil, a página mostra a coordenada completa, ou arredondada a duas casas decimais (cerca de 1 km, com o ponto desenhado na posição arredondada), ou não mostra as aldeias.',
    ]),
    simulacao: () => ['Nada no dado é simulado. O arredondamento da coordenada é um comportamento desta tela, não uma mudança no dado da Funai.'],
  },

  // Conta derivada do índice de queimada e dos embargos: usa o registro de geração do índice.
  cobertura: {
    nome: 'Cobertura do embargo',
    fonteCurta: 'Sentinel-2, focos do INPE e embargos do Ibama',
    manifesto: 'queimada',
    textoData: (m) => `conta desta página · imagens de ${intervalo([m.periodo?.antes?.[0], m.periodo?.depois?.[1]])}`,
    real: (m) => [
      'A área que o índice de queimada classificou como queimada, separada pela posição em relação aos polígonos de embargo vigentes do Ibama: dentro de polígono embargado antes das imagens, dentro de polígono embargado depois, ou fora de polígono embargado.',
      `Imagens de ${dia(m.periodo.antes[0])} a ${dia(m.periodo.depois[1])}. "Embargado antes": termo com data anterior a ${dia(m.periodo.antes[0])}, a primeira imagem. Onde dois termos se sobrepõem, vale o mais antigo.`,
      'As porcentagens usam só a área com dado válido nas duas datas. Onde havia nuvem, sombra ou faixa sem imagem, não há conta.',
      'Entram os termos vigentes com polígono. Termo sem polígono e termo desembargado ficam de fora.',
      'Para cada termo, o balão e a lista mostram a área classificada como queimada dentro do polígono e a área com dado válido.',
      'A regra do índice (limiar, focos, vegetação na imagem de antes) está na janela da camada "Índice de queimada". A conta é desta página; não é método oficial de nenhum órgão.',
      'Os números descrevem onde o índice marcou queimada. Não dizem quem queimou, nem em que dia, nem se houve descumprimento de embargo.',
    ],
    falta: () => ['Apuração em campo da autoria e da data da queima dentro de cada polígono embargado, e validação do índice.'],
  },

  previsao: {
    nome: 'Previsão de vento e umidade',
    fonteCurta: 'MET Norway',
    real: (m) => [
      'Previsão de vento (velocidade e direção) e de umidade relativa da MET Norway, o instituto meteorológico da Noruega, para sete pontos do recorte.',
      `Modelo atualizado em ${quando(m.dado_mais_recente)}. Coletada em ${quando(m.coletado_em)}.`,
      'A previsão é coletada pela rotina de coleta, não pelo navegador de quem abre a página, como pedem os termos de uso da fonte.',
      'É usada só como entrada da simulação de avanço.',
    ],
  },

  // A área simulada não é dado: o rótulo é fixo.
  simulacao: {
    nome: 'Simulação de avanço',
    rotuloFixo: { classe: 'sim', texto: 'simulação ilustrativa, não validada' },
    real: () => [
      `O ponto de partida: o centro de um agrupamento de focos de calor do INPE, de satélites de órbita polar, das ${estado.cfg.simulacao.focos_horas} horas antes da coleta. O agrupamento é feito por esta página, juntando focos a até ${String(estado.cfg.simulacao.agrupamento_km).replace('.', ',')} km um do outro.`,
      'O vento e a umidade, quando vêm da previsão da MET Norway para o ponto de previsão mais próximo e a hora escolhida. A tela diz a hora, o ponto e a distância. Quando o valor é mexido à mão, a tela diz "valor ajustado à mão".',
      'As aldeias e terras indígenas listadas como dentro da área simulada são as da Funai; o que é simulado é a área, não elas.',
    ],
    simulacao: () => [
      'A área desenhada. É uma elipse calculada só com vento e umidade: não considera tipo de vegetação, relevo, rios ou estradas que barrem o fogo, e parte de um ponto, não do contorno real do fogo.',
      'O vento e a umidade de uma só hora são aplicados às 24 e às 48 horas simuladas, sem variação ao longo do dia. A taxa de avanço sai de uma fórmula simples desta página, não de um modelo de propagação validado. A simulação mostra como os dados se encadeiam; não serve para orientar decisão em campo.',
    ],
    falta: () => ['Modelo de propagação com combustível, relevo e validação contra incêndios passados.'],
  },

  // Travas da tela de governança: interruptores de tela, com rótulo fixo de simulação.
  travas: {
    nome: 'Travas de governança',
    rotuloFixo: { classe: 'sim', texto: 'simulação · interruptores desta tela' },
    real: () => ['Nada nesta lista é dado ou controle em funcionamento.'],
    simulacao: () => [
      'As travas são interruptores desta tela. Ligar ou desligar uma delas muda só o que a tela mostra e gera uma linha na trilha; nada é bloqueado, retido ou enviado.',
      'Elas mostram os controles previstos para um serviço em operação.',
    ],
    falta: () => ['Aplicação das travas onde os dados são guardados e processados.'],
  },

  // Área desenhada ou carregada por quem usa a página. Não vem de fonte nenhuma: o rótulo é fixo e não passa pelo manifesto.
  inseridas: {
    nome: 'Áreas inseridas nesta sessão',
    rotuloFixo: { classe: 'sim', texto: 'inserido pelo usuário nesta sessão · não é termo de embargo do Ibama' },
    real: () => [
      'Os focos de calor do INPE e os alertas DETER cruzados com a área, pelas mesmas regras da vigilância dos embargos do Ibama: foco em dia posterior à data informada e alerta posterior que cruza a área.',
      'A conta é feita nesta página, sobre os dados da última coleta.',
    ],
    simulacao: () => [
      'A área: foi desenhada, colada ou carregada por quem usa a página. Não é termo de embargo do Ibama.',
      'Ela não é salva: some ao recarregar a página. Não entra nos indicadores do recorte.',
    ],
    falta: () => ['Termo de embargo lavrado e publicado pelo Ibama para a área.'],
  },

  desembargos: {
    nome: 'Situação dos embargos (tabela)',
    fonteCurta: 'Ibama',
    real: (m) => [
      'Tabela de termos de embargo dos dados abertos do Ibama, de onde vem a situação de cada termo: vigente, desembargado ou cancelado.',
      `Tabela atualizada em ${quando(m.dado_mais_recente)}. Lida em ${quando(m.coletado_em)}.`,
      m.nota,
      'A tabela traz nome e CPF ou CNPJ nas mesmas linhas. Essas colunas não são lidas nem gravadas.',
    ],
  },
};

/** Rótulo das camadas da Funai: diz se o dado foi consultado agora ou se é a cópia datada. */
function rotuloFunai(m) {
  const f = estado.funai, copia = m?.copia_de ? `cópia de ${diaCurto(m.copia_de)}` : 'cópia';
  if (f?.origem === 'ao-vivo') return { classe: 'real', texto: `dado real · Funai · consultado agora, às ${hora(f.quando).slice(0, 5)}` };
  if (f?.origem === 'copia') return { classe: 'aviso', texto: `dado real · Funai · ${copia} · a consulta à Funai falhou` };
  if (f?.origem === 'indisponivel') return { classe: 'falha', texto: 'indisponível · Funai não respondeu e não há cópia' };
  return { classe: 'real', texto: `dado real · Funai · ${copia} · consultando a Funai` };
}
function textoFunai(m, linhas) {
  const f = estado.funai;
  return [
    ...linhas,
    f?.origem === 'ao-vivo' ? `Consultado direto na Funai por esta página, às ${hora(f.quando).slice(0, 5)}.`
      : f?.origem === 'copia' ? `A consulta à Funai falhou agora (${f.motivo}). A tela mostra a cópia de ${dia(m?.copia_de)}.`
        : `Cópia de ${dia(m?.copia_de)}, enquanto a consulta à Funai não responde.`,
    m?.dado_mais_recente ? `Na cópia, a atualização mais recente de terra indígena é de ${dia(m.dado_mais_recente)}.` : null,
  ];
}

/** Rótulo visível de uma camada: classe (real, aviso, falha, sim) e texto curto. */
export function rotulo(id) {
  const def = CAMADAS[id];
  if (def?.rotuloFixo) return def.rotuloFixo;
  const m = camadaDoManifesto(def?.manifesto || id);
  const vivo = def?.rotuloVivo?.(m);
  if (vivo) return vivo;
  if (!m) return { classe: 'falha', texto: 'indisponível · sem registro de coleta' };
  const atualizado = def.textoData ? def.textoData(m) : m.dado_mais_recente ? `até ${quandoCurto(m.dado_mais_recente)}` : `lido em ${quandoCurto(m.coletado_em).slice(0, 5)}`;
  if (m.estado === 'falhou') {
    return { classe: 'falha', texto: `dado real · ${def.fonteCurta} · ${atualizado} · a coleta de ${quandoCurto(m.falha_em)} falhou` };
  }
  const velho = !def.textoData && m.dado_mais_recente !== undefined && horasDesde(m.coletado_em) > HORAS_DADO_VELHO;
  return {
    classe: velho ? 'aviso' : 'real',
    texto: `dado real · ${def.fonteCurta} · ${atualizado}${velho ? ` · coletado ${ha_tempo(m.coletado_em)}` : ''}`,
  };
}

/** Os três blocos da janela de explicação de uma camada. */
export function blocos(id) {
  const def = CAMADAS[id];
  const m = camadaDoManifesto(def.manifesto || id) || {};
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
