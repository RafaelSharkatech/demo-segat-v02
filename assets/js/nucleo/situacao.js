// Situação por área crítica e por município: alerta, atividade estranha ou sem sinal. Com coleta velha ou fonte em falha,
// a tela não afirma a situação de agora: mostra a data e a hora da última atualização e a última situação em contorno.
// A regra é desta página, aplicada aos arquivos da coleta e às camadas da Funai. Os limiares vêm da configuração do recorte.

import { arquivo, camadaDoManifesto, estado, referencia } from './dados.js';
import { dataHoraSegundo, horasDesde, num } from './formato.js';
import { caixaDe, distanciaKm, pontoEmGeometria, pontoNaCaixa } from './geometria.js';

const PADRAO = { alerta_horas: 72, estranha_dias: 7, aldeia_km: 2, deter_dias: 30, coleta_velha_horas: 24 };
/** Limiares da regra. */
export const regra = () => ({ ...PADRAO, ...(estado.cfg?.situacao || {}) });

/** Ordem de gravidade. */
export const PESO = { alerta: 3, estranha: 2, 'sem-sinal': 1 };
export const NOME = { alerta: 'alerta', estranha: 'atividade estranha', 'sem-sinal': 'sem sinal' };
export const maisGrave = (a, b) => ((PESO[b] || 0) > (PESO[a] || 0) ? b : a);

/**
 * Resultado em uso. `semDado` não apaga a conta: com coleta velha ou fonte em falha, a tela mostra a última
 * situação conhecida só em contorno, com a data.
 */
export const situacao = {
  pronta: false,
  referencia: null,   // instante até o qual os períodos são contados
  semDado: null,      // null, ou { motivo: 'velha' | 'falha', texto }
  unidades: [],       // áreas críticas e municípios, nesta ordem
  assuntos: { embargos: 'sem-sinal', fogo: 'sem-sinal', territorios: 'sem-sinal' },
  geral: 'sem-sinal',
  itens: new Map(),   // terras, áreas em estudo e aldeias: chave → { estado, km72, km7, dentro72, dentro7 }
  termos: { alerta: 0, foco7: 0, deter: 0 }, // termos vigentes que contam nos indicadores, por sinal
  origemFunai: null,
};

const ouvintes = [];
/** Avisa quando a situação é recalculada (por exemplo, quando a consulta à Funai responde). */
export const aoMudarSituacao = (fn) => ouvintes.push(fn);

let base = null;          // arquivos lidos uma vez: cruzamento, situação dos termos, focos, limites
let funai = null;         // { tis, estudo, aldeias } em uso
let origemFunai = null;   // 'ao-vivo', 'copia' ou 'indisponivel'

const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
const diaBrasilia = (ms) => Math.floor((ms - 3 * 3600e3) / 86400e3);
export const chaveTi = (p) => `ti:${p.terrai_codigo ?? p.terrai_nome}`;
export const chaveEstudo = (p) => `est:${p.terrai_codigo ?? p.terrai_nome}`;
export const chaveAldeia = (p) => `ald:${p.cod_aldeia ?? p.nome_aldeia}`;

async function carregarBase(areas) {
  if (base) return base;
  const mf = camadaDoManifesto('focos');
  const geo = new Set(estado.cfg.focos.geoestacionarios);
  const ate = referencia().getTime();
  const r = regra();
  const desde = ate - 2 * r.estranha_dias * 86400e3;
  const [vigilancia, situacoes, municipios, ...meses] = await Promise.all([
    arquivo('embargos-vigilancia.json').catch(() => null),
    arquivo('embargos-situacao.json').catch(() => null),
    arquivo('limites/municipios.geojson').catch(() => null),
    ...(mf?.arquivos || []).slice(-2).map((c) => arquivo(c).catch(() => null)),
  ]);
  // focos de órbita polar dos dois últimos períodos de comparação: [lon, lat, ms, município, áreas]
  const focos = [];
  for (const d of meses) {
    if (!d) continue;
    for (const [la, lo, t, s, , m, a] of d.linhas) { const ms = t * 60000; if (ms >= desde && ms <= ate && !geo.has(d.satelites[s])) focos.push([lo, la, ms, m, a]); }
  }
  base = { vigilancia, situacoes, municipios, areas, focos, temFocos: !!mf && meses.some(Boolean) };
  return base;
}

/** Por que a tela não pode afirmar a situação de agora: coleta velha ou fonte da regra em falha. */
function motivoSemDado() {
  const r = regra();
  const camadas = ['focos', 'embargos', 'vigilancia', 'reincidencia'].map((id) => [id, camadaDoManifesto(id)]);
  const faltam = camadas.filter(([, c]) => !c).map(([id]) => id);
  if (faltam.length || !base?.vigilancia || !base?.temFocos) return { motivo: 'falha', texto: 'Falta arquivo da coleta de que a regra depende.' };
  const semData = camadas.filter(([, c]) => !c.coletado_em).map(([id]) => id);
  if (semData.length) return { motivo: 'falha', texto: `Falta a data da coleta de ${semData.join(', ')}.` };
  const falhas = camadas.filter(([, c]) => c.estado === 'falhou').map(([id]) => id);
  if (falhas.length) return { motivo: 'falha', texto: `A última coleta falhou em ${falhas.join(', ')}.` };
  if (origemFunai === 'indisponivel') return { motivo: 'falha', texto: 'A Funai não respondeu e não há cópia das terras e aldeias.' };
  const maisAntiga = camadas.map(([, c]) => c.coletado_em).sort()[0];
  const horas = horasDesde(maisAntiga);
  if (horas > r.coleta_velha_horas) {
    const dias = Math.round(horas / 24);
    return { motivo: 'velha', texto: horas < 48 ? `A última coleta tem ${Math.round(horas)} horas.` : `A última coleta tem ${dias} dias.` };
  }
  return null;
}

/** Recebe as camadas da Funai em uso (cópia ou consulta ao vivo) e refaz a conta. */
export function definirTerritorios(colecoes, origem) {
  funai = colecoes; origemFunai = origem;
  if (base) { calcular(); for (const fn of ouvintes) fn(); }
}
/** A consulta à Funai mudou de estado sem trocar os dados. */
export function definirOrigemFunai(origem) {
  origemFunai = origem;
  if (base) { calcular(); for (const fn of ouvintes) fn(); }
}

/** Lê os arquivos e faz a primeira conta. `areas`: limites das áreas críticas (GeoJSON), ou null. */
export async function prepararSituacao(areas) {
  await carregarBase(areas);
  calcular();
  for (const fn of ouvintes) fn();
  return situacao;
}

/** Situação de um termo de embargo, pelo cruzamento da coleta. null: sem polígono, fora de vigor ou sem cruzamento. */
export function estadoDoTermo(p) {
  if (!base?.vigilancia || p.sem_poligono || p.desembargo_data !== undefined) return null;
  const s = base.situacoes?.situacoes?.[p.chave];
  if (s === 'd' || s === 'c') return null;
  return estadoDoCruzamento(base.vigilancia.termos[p.chave]).estado;
}

function estadoDoCruzamento(t) {
  const r = regra(), refMs = situacao.referencia ?? referencia().getTime();
  const x = { estado: 'sem-sinal', foco: null, deter: false };
  if (!t) return x;
  if (t.uf) {
    const horas = (refMs - t.uf * 60000) / 3600e3;
    if (horas <= r.alerta_horas) { x.estado = 'alerta'; x.foco = 'alerta'; } else if (horas <= r.estranha_dias * 24) { x.estado = 'estranha'; x.foco = 'estranha'; }
  }
  if (t.ud && diaBrasilia(refMs) - Date.parse(`${t.ud}T00:00:00Z`) / 86400e3 <= r.deter_dias) { x.deter = true; x.estado = maisGrave(x.estado, 'estranha'); }
  return x;
}

function calcular() {
  const r = regra(), cfg = estado.cfg, ind = estado.indicadores;
  const refMs = referencia().getTime();
  situacao.referencia = refMs;
  const corte72 = refMs - r.alerta_horas * 3600e3, corte7 = refMs - r.estranha_dias * 86400e3;

  // unidades: áreas críticas (bit em `a`) e municípios (índice em `m`)
  const unidades = [
    ...cfg.areas_criticas.map((a, i) => ({ tipo: 'area', id: a.id, nome: a.nome, curto: a.curto || a.nome, faixa: a.limite !== 'oficial', tem: (m, bits) => !!(bits & (1 << i)), ind: ind?.areas?.find((x) => x.id === a.id) })),
    ...cfg.municipios.map((mu, i) => ({ tipo: 'municipio', id: String(mu.codigo), nome: mu.nome, curto: mu.nome, faixa: false, tem: (m) => m === i, ind: ind?.municipios?.find((x) => String(x.codigo) === String(mu.codigo)) })),
  ].map((u) => ({ ...u, estado: 'sem-sinal', motivos: [], focos: { h24: 0, d7: 0, anteriores: 0 }, aldeias: [] }));

  // ---- focos por unidade: 24 horas, período da regra e o período anterior de mesmo tamanho
  for (const [, , ms, m, a] of base.focos) {
    for (const u of unidades) {
      if (!u.tem(m, a)) continue;
      if (ms >= corte7) { u.focos.d7++; if (ms >= refMs - 86400e3) u.focos.h24++; } else u.focos.anteriores++;
    }
  }

  // ---- embargos vigentes com foco dentro ou alerta DETER recente
  const nasUnidades = (m, a) => unidades.filter((u) => u.tem(m, a));
  const emb = new Map(unidades.map((u) => [u, { alerta: [], foco7: [], deter: [] }]));
  const termos = { alerta: 0, foco7: 0, deter: 0 };
  for (const [chave, t] of Object.entries(base.vigilancia?.termos || {})) {
    if (t.m === undefined) continue; // arquivo de coleta anterior a esta regra: sem o lugar do termo
    const s = base.situacoes?.situacoes?.[chave];
    if (s === 'd' || s === 'c') continue;
    const x = estadoDoCruzamento(t);
    if (x.estado === 'sem-sinal') continue;
    if (t.m >= 0 || t.a) { if (x.foco === 'alerta') termos.alerta++; if (x.foco) termos.foco7++; if (x.deter) termos.deter++; }
    for (const u of nasUnidades(t.m, t.a)) {
      const e = emb.get(u);
      if (x.foco === 'alerta') e.alerta.push(t.p);
      if (x.foco) e.foco7.push(t.p);
      if (x.deter) e.deter.push(t.p);
    }
  }

  // ---- terras indígenas e aldeias
  const itens = new Map();
  const ter = new Map(unidades.map((u) => [u, { ti72: [], ti7: [], ald72: [], ald7: [] }]));
  if (funai) {
    const recentes = base.focos.filter((f) => f[2] >= corte7);
    for (const f of funai.tis?.features || []) {
      const cx = caixaDe(f.geometry), it = { estado: 'sem-sinal', dentro72: 0, dentro7: 0 };
      for (const [lo, la, ms, m, a] of recentes) {
        if (!pontoNaCaixa(lo, la, cx) || !pontoEmGeometria(lo, la, f.geometry)) continue;
        it.dentro7++;
        const em72 = ms >= corte72;
        if (em72) it.dentro72++;
        for (const u of nasUnidades(m, a)) { const t = ter.get(u); t.ti7.push([lo, la]); if (em72) t.ti72.push([lo, la]); }
      }
      it.estado = it.dentro72 ? 'alerta' : it.dentro7 ? 'estranha' : 'sem-sinal';
      itens.set(chaveTi(f.properties), it);
    }
    const perto = (lon, lat) => {
      const it = { estado: 'sem-sinal', km72: null, km7: null, foco: null };
      for (const [lo, la, ms] of recentes) {
        if (Math.abs(la - lat) > 0.5 || Math.abs(lo - lon) > 0.5) continue;
        const km = distanciaKm(lon, lat, lo, la);
        if (it.km7 === null || km < it.km7) { it.km7 = km; if (km <= r.aldeia_km) it.foco = [lo, la]; }
        if (ms >= corte72 && (it.km72 === null || km < it.km72)) it.km72 = km;
      }
      it.estado = it.km72 !== null && it.km72 <= r.aldeia_km ? 'alerta' : it.km7 !== null && it.km7 <= r.aldeia_km ? 'estranha' : 'sem-sinal';
      return it;
    };
    for (const f of funai.estudo?.features || []) { const [lon, lat] = f.geometry.coordinates; itens.set(chaveEstudo(f.properties), perto(lon, lat)); }
    const limites = [
      ...cfg.areas_criticas.map((a) => base.areas?.features.find((x) => x.properties.id === a.id)?.geometry || null),
      ...cfg.municipios.map((mu) => base.municipios?.features.find((x) => String(x.properties.codigo) === String(mu.codigo))?.geometry || null),
    ];
    for (const f of funai.aldeias?.features || []) {
      const [lon, lat] = f.geometry.coordinates, it = perto(lon, lat);
      itens.set(chaveAldeia(f.properties), it);
      unidades.forEach((u, i) => {
        if (!limites[i] || !pontoEmGeometria(lon, lat, limites[i])) return;
        u.aldeias.push(f);
        if (it.estado === 'sem-sinal') return;
        const t = ter.get(u);
        t.ald7.push(it.foco || [lon, lat]);
        if (it.estado === 'alerta') t.ald72.push(it.foco || [lon, lat]);
      });
    }
  }
  situacao.itens = itens;

  // ---- motivos e cor de cada unidade
  const assuntos = { embargos: 'sem-sinal', fogo: 'sem-sinal', territorios: 'sem-sinal' };
  const h = `${r.alerta_horas} h`, d = `${r.estranha_dias} dias`;
  for (const u of unidades) {
    const e = emb.get(u), t = ter.get(u), mot = [];
    const junta = (nivel, assunto, tipo, texto, pontos = [], n = 0) => mot.push({ nivel, assunto, tipo, texto, pontos, n });
    if (e.alerta.length) junta('alerta', 'embargos', 'embargo-foco', `Foco em área embargada nas últimas ${h} (${plural(e.alerta.length, 'termo', 'termos')})`, e.alerta, e.alerta.length);
    if (t.ti72.length) junta('alerta', 'territorios', 'ti-foco', `Foco dentro de terra indígena nas últimas ${h}`, t.ti72, t.ti72.length);
    if (t.ald72.length) junta('alerta', 'territorios', 'aldeia-foco', `Foco a até ${num(r.aldeia_km)} km de aldeia nas últimas ${h}`, t.ald72, t.ald72.length);
    if (e.foco7.length) junta('estranha', 'embargos', 'embargo-foco', `${plural(e.foco7.length, 'embargo', 'embargos')} com foco em ${d}`, e.foco7, e.foco7.length);
    if (e.deter.length) junta('estranha', 'embargos', 'embargo-deter', `${plural(e.deter.length, 'embargo cruzado', 'embargos cruzados')} por alerta DETER dos últimos ${r.deter_dias} dias`, e.deter, e.deter.length);
    if (t.ti7.length && !t.ti72.length) junta('estranha', 'territorios', 'ti-foco', `Foco dentro de terra indígena nos últimos ${d}`, t.ti7, t.ti7.length);
    if (t.ald7.length && !t.ald72.length) junta('estranha', 'territorios', 'aldeia-foco', `Foco a até ${num(r.aldeia_km)} km de aldeia nos últimos ${d}`, t.ald7, t.ald7.length);
    const retorno = u.ind?.reincidencia?.com_retorno_7d || 0;
    if (retorno) junta('estranha', 'fogo', 'reincidencia', `Fogo voltou a ${plural(retorno, 'lugar', 'lugares')} nos últimos ${d}`, [], retorno);
    if (u.focos.d7 > u.focos.anteriores) junta('estranha', 'fogo', 'alta', `Mais focos nos últimos ${d} do que nos ${r.estranha_dias} anteriores`, [], u.focos.d7);
    mot.sort((x, y) => PESO[y.nivel] - PESO[x.nivel]);
    u.motivos = mot;
    u.estado = mot.length ? mot[0].nivel : 'sem-sinal';
    for (const m of mot) assuntos[m.assunto] = maisGrave(assuntos[m.assunto], m.nivel);
  }

  situacao.unidades = unidades;
  situacao.termos = termos;
  situacao.origemFunai = origemFunai;
  situacao.assuntos = assuntos;
  situacao.geral = unidades.reduce((g, u) => maisGrave(g, u.estado), 'sem-sinal');
  situacao.semDado = motivoSemDado();
  situacao.pronta = true;
}

/** Situação de terra indígena, área em estudo ou aldeia, pela chave. */
export const estadoDoItem = (chave) => situacao.itens.get(chave) || null;

/** Data e hora, com segundos, da coleta até onde a situação em uso foi calculada. Sem data registrada, só um traço. */
export const ultimaAtualizacao = () => dataHoraSegundo(camadaDoManifesto('focos')?.coletado_em || estado.indicadores?.referencia || null);

/** Classe de tela de um estado: com dado em dia, cor cheia; com coleta velha ou fonte em falha, contorno da última situação. */
export function classeDoPonto(est) {
  if (!est) return 'pt nd';
  if (situacao.semDado) return est === 'sem-sinal' ? 'pt sd' : `pt oco ${est}`;
  return `pt ${est}`;
}
/** Nome do estado para leitor de tela e dica. */
export const nomeDoEstado = (est) => (!est ? 'fora da regra de cor' : situacao.semDado ? `${NOME[est]} · última atualização: ${ultimaAtualizacao()}` : NOME[est]);
