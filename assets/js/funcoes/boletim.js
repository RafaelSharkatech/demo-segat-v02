// Boletim por área crítica: texto de modelo fixo preenchido com as contagens da coleta, na tela e em PDF.
// Cada bloco leva a fonte e a data do dado. O PDF traz um mapa esquemático e o SHA-256 do conteúdo.

import { arquivo, camadaDoManifesto, estado, referencia } from '../nucleo/dados.js';
import { dia, esc, ha, num, quando } from '../nucleo/formato.js';
import { caixaDe, poligonosDe } from '../nucleo/geometria.js';
import { regras } from '../nucleo/perfil.js';
import { mostrar } from '../nucleo/janela.js';
import { avisar, registrar } from '../nucleo/registro.js';
import { distanciasDasTerras } from './territorios.js';

const NOMES_FAIXA = ['moderada-baixa', 'moderada-alta', 'alta'];
const pct = (parte, todo) => (todo > 0 ? `${num((100 * parte) / todo, 1)}%` : '—');
const pad = (n) => String(n).padStart(2, '0');
const poligonos = (n) => `${num(n)} ${n === 1 ? 'polígono' : 'polígonos'}`;
/** Partes da data no horário de Brasília. */
const brasilia = (d) => { const x = new Date(d.getTime() - 3 * 3600e3); return { ano: x.getUTCFullYear(), mes: pad(x.getUTCMonth() + 1), dia: pad(x.getUTCDate()), hora: pad(x.getUTCHours()), min: pad(x.getUTCMinutes()) }; };

/** Trecho da fonte dos embargos: quantos termos da área ainda não constam na tabela de situação. */
function naoConstam(crise = 0, anteriores = 0) {
  const n = crise + anteriores;
  return n ? ` · ${num(n)} ${n === 1 ? 'termo da área ainda não consta' : 'termos da área ainda não constam'} na tabela` : '';
}

/** Ressalva de uma fonte: sem registro, ou com a última coleta falha. */
function ressalva(m) {
  if (!m) return 'Fonte indisponível nesta coleta.';
  if (m.estado === 'falhou') return `A coleta de ${quando(m.falha_em)} falhou. Os números abaixo são da coleta anterior, de ${quando(m.coletado_em)}.`;
  return null;
}

/** Monta o conteúdo do boletim de uma área. Tudo vem dos arquivos da coleta; nada é calculado aqui além de porcentagens. */
export async function conteudoDoBoletim(idArea, agora = new Date()) {
  const { cfg, indicadores: ind } = estado;
  const i = cfg.areas_criticas.findIndex((a) => a.id === idArea);
  if (i < 0) throw new Error(`área ${idArea} não existe no recorte`);
  const def = cfg.areas_criticas[i], a = ind?.areas?.[i];
  const limites = await arquivo('limites/areas-criticas.geojson').catch(() => null);
  const feicao = limites?.features.find((f) => f.properties.id === idArea) || null;
  const qm = camadaDoManifesto('queimada') ? await arquivo('queimada/resumo.json').catch(() => null) : null;
  const mFocos = camadaDoManifesto('focos'), mDeter = camadaDoManifesto('deter'), mEmb = camadaDoManifesto('embargos'), mSit = camadaDoManifesto('desembargos'), mAreas = camadaDoManifesto('areas_criticas');
  const corte = cfg.embargos.corte_crise, dias = cfg.focos.janela_dias;
  const b = brasilia(agora);
  const faixa = def.limite && def.limite !== 'oficial';
  const secoes = [];

  secoes.push({
    titulo: 'Área',
    linhas: [
      faixa ? `${def.nome}. ${def.nota}` : `${def.nome}. Limite oficial: ${def.partes.map((p) => `${p.rotulo} (${p.fonte}${p.versao ? `, versão ${p.versao}` : ''})`).join('; ')}.`,
      feicao ? `Área: ${ha(feicao.properties.area_ha)}${faixa ? ', pela faixa de referência' : ''}.` : null,
      `Recorte ${cfg.nome} (${cfg.uf}). ${cfg.referencia}`,
    ].filter(Boolean),
    fonte: mAreas ? `Limites lidos em ${quando(mAreas.coletado_em)}` : 'Limites indisponíveis',
    aviso: ressalva(mAreas),
  });

  if (!a) {
    secoes.push({ titulo: 'Contagens', linhas: [], fonte: '', aviso: 'Indicadores indisponíveis: o arquivo da coleta não foi encontrado.' });
  } else {
    const f = a.focos;
    secoes.push({
      titulo: 'Focos de calor',
      linhas: !mFocos ? [] : [
        `Últimas 24 horas até a coleta: ${num(f.referencia.h24)} no satélite de referência e ${num(f.polares.h24)} em todos os satélites de órbita polar.`,
        `Últimos 7 dias: ${num(f.referencia.d7)} no satélite de referência e ${num(f.polares.d7)} em todos os de órbita polar.`,
        `Últimos ${dias} dias: ${num(f.referencia.janela)} no satélite de referência e ${num(f.polares.janela)} em todos os de órbita polar.`,
        f.pico ? `Dia com mais focos nos ${dias} dias: ${dia(f.pico.dia)}, com ${num(f.pico.polares)} em todos os de órbita polar e ${num(f.pico.referencia)} no de referência.` : `Nenhum foco na área nos últimos ${dias} dias.`,
        f.mais_recente ? `Foco mais recente na área: ${quando(f.mais_recente)}.` : null,
        'As contagens por satélite não se somam: um mesmo fogo pode ser visto por mais de um satélite.',
      ].filter(Boolean),
      fonte: mFocos ? `INPE, Programa Queimadas · satélite de referência ${mFocos.satelite_referencia} · dado até ${quando(mFocos.dado_mais_recente)} · coleta de ${quando(mFocos.coletado_em)}` : '',
      aviso: ressalva(mFocos),
    });

    const mRei = camadaDoManifesto('reincidencia');
    if (mRei && a.reincidencia) {
      secoes.push({
        titulo: 'Reincidência de focos',
        linhas: [
          a.reincidencia.celulas ? `Células de cerca de ${num(mRei.celula_km)} km com foco, pelo menos ${mRei.intervalo_min_dias} dias inteiros sem foco e foco de novo, nos últimos ${dias} dias: ${num(a.reincidencia.celulas)}. Com retorno nos 7 dias anteriores à coleta: ${num(a.reincidencia.com_retorno_7d)}.`
            : `Nenhuma célula com reincidência de focos na área nos últimos ${dias} dias.`,
          'Dias sem foco podem ser céu encoberto ou horário sem passagem de satélite: sem dado de combate, não se distingue fogo que voltou de fogo contínuo que o satélite não viu.',
        ],
        fonte: `INPE, Programa Queimadas, satélites de órbita polar · células calculadas por esta página · dado até ${quando(mRei.dado_mais_recente)} · cálculo de ${quando(mRei.coletado_em)}`,
        aviso: ressalva(mRei),
      });
    }

    const d = a.deter;
    secoes.push({
      titulo: 'Alertas DETER',
      linhas: !mDeter ? [] : [
        d.alertas ? `Desde ${dia(mDeter.desde)}: ${poligonos(d.alertas)} de alerta, somando ${ha(d.area_ha)}.` : `Desde ${dia(mDeter.desde)}: nenhum alerta na área.`,
        ...Object.values(d.por_classe).sort((x, y) => y.area_ha - x.area_ha).map((c) => `${c.nome}: ${poligonos(c.alertas)}, ${ha(c.area_ha)}.`),
        'A contagem é de polígonos: um alerta que cruza limite de município ou de unidade de conservação vem dividido.',
      ],
      fonte: mDeter ? `INPE, DETER (TerraBrasilis) · alerta mais recente no recorte em ${quando(mDeter.dado_mais_recente)} · base atualizada em ${quando(mDeter.base_atualizada_em)} · coleta de ${quando(mDeter.coletado_em)}` : '',
      aviso: ressalva(mDeter),
    });

    const e = a.embargos;
    const tipos = Object.entries(e.crise.por_tipo || {}).sort((x, y) => y[1] - x[1]).map(([t, n]) => `${t} ${num(n)}`).join('; ');
    secoes.push({
      titulo: 'Embargos do Ibama',
      linhas: !mEmb ? [] : [
        e.crise.termos ? `Termos vigentes lavrados desde ${dia(corte)}: ${num(e.crise.termos)}, com ${ha(e.crise.area_ha)} em polígonos${e.crise.sem_poligono ? ` e ${num(e.crise.sem_poligono)} sem polígono` : ''}.` : `Termos vigentes lavrados desde ${dia(corte)}: nenhum na área.`,
        e.crise.nao_conferidos ? `Desses, ${num(e.crise.nao_conferidos)} ainda ${e.crise.nao_conferidos === 1 ? 'não consta' : 'não constam'} na tabela de situação do Ibama, que é atualizada uma vez por dia: a vigência ${e.crise.nao_conferidos === 1 ? 'dele' : 'deles'} não foi conferida.` : null,
        tipos ? `Por tipo de área: ${tipos}.` : null,
        e.crise.com_foco === undefined || !e.crise.termos ? null : `Desses, com foco de calor dentro do polígono em dia posterior ao do embargo: ${num(e.crise.com_foco)}. Cruzados por alerta DETER posterior: ${num(e.crise.com_alerta)}.`,
        `Termos vigentes anteriores a ${dia(corte)}: ${num(e.anteriores.termos)}, com ${ha(e.anteriores.area_ha)} em polígonos${e.anteriores.com_foco === undefined ? '' : `; ${num(e.anteriores.com_foco)} com foco dentro do polígono nos últimos ${dias} dias`}.`,
        mSit && e.desembargados !== undefined ? `Termos desembargados com ponto na área, pela tabela do Ibama: ${num(e.desembargados)}. Não entram nas contagens acima.` : null,
      ].filter(Boolean),
      fonte: mEmb ? `Ibama, termos de embargo · termo mais recente no recorte em ${quando(mEmb.dado_mais_recente)} · coleta de ${quando(mEmb.coletado_em)}${mSit ? ` · situação conferida na tabela de ${quando(mSit.dado_mais_recente)}${naoConstam(e.crise.nao_conferidos, e.anteriores.nao_conferidos)}` : ' · situação dos termos não conferida'}` : '',
      aviso: ressalva(mEmb) || (mSit?.estado === 'falhou' ? `A leitura da tabela de situação de ${quando(mSit.falha_em)} falhou; vale a conferência anterior.` : null),
    });

    const u = qm?.areas.find((x) => x.id === idArea);
    if (u) {
      const p = qm.periodo, r = cfg.queimada;
      secoes.push({
        titulo: 'Índice de queimada',
        linhas: [
          `Imagens Sentinel-2 de ${dia(p.antes[0])} a ${dia(p.antes[1])} (antes) e de ${dia(p.depois[0])} a ${dia(p.depois[1])} (depois).`,
          `Com dado válido nas duas datas: ${ha(u.valida_ha)} de ${ha(u.total_ha)} (${pct(u.valida_ha, u.total_ha)}). Sem dado, por nuvem, sombra ou faixa sem imagem: ${ha(u.sem_dado_ha)} (${pct(u.sem_dado_ha, u.total_ha)}).`,
          `Classificada como queimada: ${ha(u.queimada_ha)}, ou ${pct(u.queimada_ha, u.valida_ha)} da área válida. Por faixa do índice: ${u.por_classe_ha.map((v, k) => `${NOMES_FAIXA[k]} ${ha(v)}`).join('; ')}.`,
          `Dentro de polígono embargado antes de ${dia(p.antes[0])}: ${ha(u.queimada_em_embargo_anterior_ha)}. Dentro de polígono embargado a partir dessa data: ${ha(u.queimada_em_embargo_posterior_ha)}.`,
          `Índice alto que não foi contado: ${ha(u.indice_alto_sem_foco_ha)} sem foco de calor a até ${r.raio_foco_km} km${qm.metodo.exigir_vegetacao_antes ? `; ${ha(u.indice_alto_sem_vegetacao_antes_ha)} onde não havia vegetação na imagem de antes` : ''}.`,
        ],
        fonte: 'Copernicus Sentinel-2 (ESA) e focos do INPE · índice calculado por esta página; não é produto oficial de área queimada e não foi validado em campo',
        aviso: ressalva(camadaDoManifesto('queimada')),
      });
    }
  }

  // terras indígenas da área: distância até o foco mais próximo, com a origem do dado da Funai
  const nomesTi = (def.partes || []).filter((p) => p.tipo === 'funai-copia').flatMap((p) => p.nomes || []);
  const ter = nomesTi.length ? await distanciasDasTerras(nomesTi).catch(() => null) : null;
  if (ter?.terras.length) {
    const dist = (x) => (x.km === null ? 'nenhum foco no recorte' : x.dentro ? `${num(x.dentro)} ${x.dentro === 1 ? 'foco' : 'focos'} dentro da terra` : `foco mais próximo a ${num(x.km, 1)} km da borda`);
    const mTer = camadaDoManifesto('territorios');
    secoes.push({
      titulo: 'Terras indígenas',
      linhas: [
        `Distâncias contadas até a coleta dos focos, de ${quando(mFocos?.coletado_em)}.`,
        ...ter.terras.map((t) => `${t.nome} (${t.fase || 'fase não informada'}; ${t.etnia || 'etnia não informada'}). Últimas 24 horas até a coleta: ${dist(t.h24)}. Últimos 7 dias: ${dist(t.d7)}.`),
      ],
      fonte: `Funai, ${ter.origem?.origem === 'ao-vivo' ? `consultada por esta página em ${quando(ter.origem.quando.toISOString())}` : `cópia de ${dia(mTer?.copia_de)}`} · focos do INPE, satélites de órbita polar, até ${quando(mFocos?.dado_mais_recente)}`,
      aviso: ter.origem?.origem === 'copia' ? `A consulta à Funai falhou; os limites são os da cópia de ${dia(mTer?.copia_de)}.` : null,
    });
  }

  const notas = [
    'Os números descrevem dados públicos de satélite e de órgãos federais. Não indicam autoria nem descumprimento de embargo: isso depende de apuração em campo.',
    'Um foco indica calor detectado por satélite. A posição tem a incerteza do tamanho do pixel: 375 m nos sensores VIIRS e cerca de 1 km nos demais.',
    faixa ? 'Esta área não tem limite oficial publicado. As contagens usam a faixa de referência descrita acima.' : null,
    ind ? `Contagens feitas até a coleta de ${quando(ind.referencia)}, horário de Brasília. ${ind.regra}` : null,
    'Texto de modelo fixo, preenchido com as contagens da coleta.',
  ].filter(Boolean);

  const c = {
    numero: `BOL-${idArea.toUpperCase()}-${b.ano}${b.mes}${b.dia}-${b.hora}${b.min}`,
    emitido_em: agora.toISOString().replace(/\.\d+Z$/, 'Z'),
    emitido: `${b.dia}/${b.mes}/${b.ano} ${b.hora}:${b.min}`,
    area: { id: idArea, nome: def.nome, curto: def.curto || def.nome, faixa },
    recorte: `${cfg.nome} · ${cfg.uf}`,
    secoes, notas,
  };
  c.hash = await sha256(JSON.stringify({ numero: c.numero, emitido_em: c.emitido_em, area: c.area, recorte: c.recorte, secoes, notas }));
  return c;
}

async function sha256(texto) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ mapa esquemático

/** Desenha limite da área, embargos vigentes e focos dos últimos 7 dias. Devolve o canvas. */
async function mapaEsquematico(idArea, largura = 1500, altura = 700) {
  const cfg = estado.cfg;
  const [limites, municipios, crise, anteriores] = await Promise.all([
    arquivo('limites/areas-criticas.geojson'), arquivo('limites/municipios.geojson').catch(() => null),
    arquivo('embargos-crise.geojson').catch(() => null), arquivo('embargos-anteriores.geojson').catch(() => null),
  ]);
  const situacao = await arquivo('embargos-situacao.json').catch(() => null);
  const vigente = (f) => { const s = situacao?.situacoes?.[f.properties.chave]; return s !== 'd' && s !== 'c'; };
  const feicao = limites.features.find((f) => f.properties.id === idArea);
  const cx = caixaDe(feicao.geometry);
  const mx = (cx[2] - cx[0]) * 0.06, my = (cx[3] - cx[1]) * 0.06;
  let o = cx[0] - mx, l = cx[2] + mx, s = cx[1] - my, n = cx[3] + my;
  // mesma escala nos dois eixos: completa a caixa para a proporção do desenho
  const cosLat = Math.cos((((s + n) / 2) * Math.PI) / 180);
  let k = Math.min(largura / ((l - o) * cosLat), altura / (n - s));
  const sobraX = largura / k / cosLat - (l - o), sobraY = altura / k - (n - s);
  o -= sobraX / 2; l += sobraX / 2; s -= sobraY / 2; n += sobraY / 2;
  const X = (lon) => (lon - o) * cosLat * k, Y = (lat) => (n - lat) * k;

  const tela = document.createElement('canvas'); tela.width = largura; tela.height = altura;
  const g = tela.getContext('2d');
  g.fillStyle = '#f4f5f1'; g.fillRect(0, 0, largura, altura);
  const caminho = (geom) => { g.beginPath(); for (const pol of poligonosDe(geom)) for (const anel of pol) { anel.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); } };
  const cruzaVista = (geom) => { const b = caixaDe(geom); return b[0] <= l && b[2] >= o && b[1] <= n && b[3] >= s; };

  if (municipios) { g.strokeStyle = '#9aa39b'; g.lineWidth = 1.5; for (const f of municipios.features) { caminho(f.geometry); g.stroke(); } }
  const faixa = feicao.properties.limite !== 'oficial';
  caminho(feicao.geometry); g.fillStyle = faixa ? 'rgba(232,163,61,.10)' : 'rgba(111,167,123,.16)'; g.fill('evenodd');
  const desenhaEmbargos = (fc, preenche, traco) => {
    let nPol = 0;
    for (const f of fc?.features || []) {
      if (!vigente(f) || !cruzaVista(f.geometry)) continue;
      if (f.properties.sem_poligono) { const b = caixaDe(f.geometry); g.beginPath(); g.arc(X((b[0] + b[2]) / 2), Y((b[1] + b[3]) / 2), 4, 0, 7); g.fillStyle = traco; g.fill(); continue; }
      caminho(f.geometry); g.fillStyle = preenche; g.fill('evenodd'); g.strokeStyle = traco; g.lineWidth = 1.2; g.stroke(); nPol++;
    }
    return nPol;
  };
  desenhaEmbargos(anteriores, 'rgba(120,126,121,.35)', '#6b716c');
  desenhaEmbargos(crise, 'rgba(212,85,58,.6)', '#b03a22');

  // focos de órbita polar dos últimos 7 dias
  const mf = camadaDoManifesto('focos');
  let nFocos = 0;
  if (mf) {
    const ate = referencia().getTime(), desde = ate - 7 * 86400e3, geo = new Set(cfg.focos.geoestacionarios);
    g.fillStyle = '#e8791d'; g.strokeStyle = '#5b2a05'; g.lineWidth = 0.8;
    for (const caminhoArq of (mf.arquivos || []).slice(-2)) {
      const dado = await arquivo(caminhoArq).catch(() => null);
      if (!dado) continue;
      for (const [la, lo, t, sat] of dado.linhas) {
        const ms = t * 60000;
        if (ms < desde || ms > ate || lo < o || lo > l || la < s || la > n || geo.has(dado.satelites[sat])) continue;
        g.beginPath(); g.arc(X(lo), Y(la), 3.2, 0, 7); g.fill(); g.stroke(); nFocos++;
      }
    }
  }
  caminho(feicao.geometry); g.strokeStyle = faixa ? '#b9770e' : '#2f7d47'; g.lineWidth = 4; g.setLineDash(faixa ? [14, 9] : []); g.stroke(); g.setLineDash([]);

  // escala gráfica e norte
  const kmPorPx = 111.32 / k, alvo = [1, 2, 5, 10, 20, 50, 100].find((v) => v / kmPorPx > 110) || 100;
  const lx = 30, ly = altura - 30, comp = alvo / kmPorPx;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(lx - 10, ly - 30, comp + 20, 44);
  g.strokeStyle = '#222'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + comp, ly); g.moveTo(lx, ly - 7); g.lineTo(lx, ly + 7); g.moveTo(lx + comp, ly - 7); g.lineTo(lx + comp, ly + 7); g.stroke();
  g.fillStyle = '#222'; g.font = '20px sans-serif'; g.textAlign = 'center'; g.fillText(`${alvo} km`, lx + comp / 2, ly - 10);
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(largura - 62, 14, 48, 56);
  g.fillStyle = '#222'; g.font = 'bold 22px sans-serif'; g.fillText('N', largura - 38, 62);
  g.beginPath(); g.moveTo(largura - 38, 18); g.lineTo(largura - 48, 40); g.lineTo(largura - 28, 40); g.closePath(); g.fill();
  return { tela, nFocos, faixa };
}

// ------------------------------------------------------------------ PDF

let biblioteca = null;
function carregarPDF() {
  if (!biblioteca) {
    biblioteca = new Promise((ok, falha) => {
      if (window.jspdf?.jsPDF) { ok(window.jspdf.jsPDF); return; }
      const s = document.createElement('script');
      s.src = 'assets/vendor/jspdf/jspdf.umd.min.js';
      s.onload = () => (window.jspdf?.jsPDF ? ok(window.jspdf.jsPDF) : falha(new Error('biblioteca de PDF não carregou')));
      s.onerror = () => falha(new Error('biblioteca de PDF não carregou'));
      document.head.appendChild(s);
    });
    biblioteca.catch(() => { biblioteca = null; });
  }
  return biblioteca;
}

/** As fontes padrão do PDF não têm alguns sinais usados na tela. */
const paraPDF = (t) => String(t).replace(/−/g, '-').replace(/≥/g, '>=').replace(/[“”]/g, '"').replace(/’/g, "'").replace(/…/g, '...');

/** Gera o PDF do boletim. Com salvar = false, devolve os bytes em vez de baixar o arquivo. */
export async function gerarPDF(c, { salvar = true } = {}) {
  const JsPDF = await carregarPDF();
  const doc = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
  const M = 15, L = 210 - 2 * M, FIM = 280;
  let y = M;
  const escreve = (texto, { tam = 9.5, estilo = 'normal', cor = [30, 34, 31], recuo = 0, depois = 1.2 } = {}) => {
    doc.setFont('helvetica', estilo); doc.setFontSize(tam); doc.setTextColor(...cor);
    const linhas = doc.splitTextToSize(paraPDF(texto), L - recuo), alt = tam * 0.42;
    for (const l of linhas) { if (y + alt > FIM) { doc.addPage(); y = M; } doc.text(l, M + recuo, y + alt * 0.8); y += alt; }
    y += depois;
  };

  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(47, 125, 71);
  doc.text('IA Geoespacial para Preservação', M, y + 3);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90, 96, 91);
  doc.text(c.numero, 210 - M, y + 3, { align: 'right' });
  y += 8;
  escreve('Boletim por área crítica', { tam: 16, estilo: 'bold', depois: 1 });
  escreve(c.area.nome, { tam: 13, estilo: 'bold', cor: c.area.faixa ? [150, 96, 10] : [47, 125, 71], depois: 1 });
  escreve(`Recorte ${c.recorte} · emitido em ${c.emitido}, horário de Brasília`, { tam: 9, cor: [90, 96, 91], depois: 3 });

  const { tela, nFocos, faixa } = await mapaEsquematico(c.area.id);
  const altMapa = (L * tela.height) / tela.width;
  doc.addImage(tela.toDataURL('image/png'), 'PNG', M, y, L, altMapa);
  doc.setDrawColor(150, 156, 152); doc.rect(M, y, L, altMapa);
  y += altMapa + 2;
  escreve(`Mapa esquemático. ${faixa ? 'Tracejado laranja: faixa de referência da área (não é limite oficial).' : 'Verde: limite da área.'} Vermelho: embargos vigentes lavrados desde ${dia(estado.cfg.embargos.corte_crise)}. Cinza: embargos vigentes anteriores. `
    + `Pontos laranja: ${num(nFocos)} focos de satélites de órbita polar nos 7 dias anteriores à coleta, na área do desenho. Linhas finas: limites municipais.`, { tam: 8, cor: [90, 96, 91], depois: 3 });

  for (const s of c.secoes) {
    if (y + 18 > FIM) { doc.addPage(); y = M; }
    escreve(s.titulo, { tam: 11, estilo: 'bold', depois: 0.8 });
    if (s.aviso) escreve(s.aviso, { tam: 9, estilo: 'bold', cor: [176, 58, 34] });
    for (const l of s.linhas) escreve(l, { recuo: 2 });
    if (s.fonte) escreve(`Fonte: ${s.fonte}.`, { tam: 8, estilo: 'italic', cor: [90, 96, 91], recuo: 2 });
    y += 2;
  }
  if (y + 20 > FIM) { doc.addPage(); y = M; }
  escreve('Leitura dos números', { tam: 11, estilo: 'bold', depois: 0.8 });
  for (const n of c.notas) escreve(n, { tam: 9, recuo: 2 });
  y += 2;
  if (y + 16 > FIM) { doc.addPage(); y = M; }
  doc.setDrawColor(150, 156, 152); doc.line(M, y, 210 - M, y); y += 3;
  escreve(`SHA-256 do conteúdo: ${c.hash}`, { tam: 8, estilo: 'normal', cor: [30, 34, 31], depois: 0.6 });
  escreve('O hash identifica o conteúdo deste boletim. Não é assinatura digital.', { tam: 8, cor: [90, 96, 91] });

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110, 116, 111);
    doc.text('Sharkatech · IA Geoespacial para Preservação', M, 290);
    doc.text(`${c.numero} · página ${p} de ${total}`, 210 - M, 290, { align: 'right' });
  }
  if (!salvar) return doc.output('arraybuffer');
  doc.save(`${c.numero}.pdf`);
  return null;
}

// ------------------------------------------------------------------ tela

export async function abrirBoletim(idArea) {
  if (!regras().boletim) { avisar('Boletim indisponível', 'Esta visão não inclui o boletim por área.', 'err'); registrar('BOLETIM', 'pedido recusado: a visão não inclui boletim', 'warn'); return; }
  let c;
  try { c = await conteudoDoBoletim(idArea); } catch (e) {
    avisar('Boletim indisponível', String(e.message || e), 'err');
    registrar('BOLETIM', `falha ao montar: ${e.message}`, 'err');
    return;
  }
  const html = `<h2>Boletim por área crítica</h2>
    <div class="sub"><b>${esc(c.area.nome)}</b>${c.area.faixa ? ' <span class="selo aviso">faixa de referência · não é limite oficial</span>' : ''}<br>Recorte ${esc(c.recorte)} · ${esc(c.numero)} · emitido em ${esc(c.emitido)}, horário de Brasília</div>
    ${c.secoes.map((s) => `<div class="bloco bol"><h3>${esc(s.titulo)}</h3>${s.aviso ? `<p class="aviso-bol">${esc(s.aviso)}</p>` : ''}${s.linhas.length ? `<ul>${s.linhas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}${s.fonte ? `<div class="meta">Fonte: ${esc(s.fonte)}.</div>` : ''}</div>`).join('')}
    <div class="bloco bol"><h3>Leitura dos números</h3><ul>${c.notas.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>
    <div class="meta">SHA-256 do conteúdo: <span class="hash">${esc(c.hash)}</span><br>O hash identifica o conteúdo deste boletim. Não é assinatura digital.</div>
    <div class="acoes"><button type="button" id="bolPdf">Baixar PDF</button></div>
    <div class="meta">O PDF traz este texto, um mapa esquemático da área e o mesmo hash.</div>`;
  mostrar(html);
  registrar('BOLETIM', `${c.numero} · ${c.area.curto} · aberto na tela`, 'info');
  document.getElementById('bolPdf').addEventListener('click', async (e) => {
    const botao = e.currentTarget;
    botao.disabled = true; botao.textContent = 'Gerando o PDF…';
    try {
      await gerarPDF(c);
      registrar('BOLETIM', `${c.numero} · PDF gerado · SHA-256 ${c.hash.slice(0, 16)}…`, 'ok');
      botao.textContent = 'PDF gerado';
    } catch (erro) {
      avisar('PDF não gerado', String(erro.message || erro), 'err');
      registrar('BOLETIM', `${c.numero} · falha ao gerar o PDF: ${erro.message}`, 'err');
      botao.textContent = 'Baixar PDF'; botao.disabled = false;
    }
  });
}
