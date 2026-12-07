// Simulação de avanço do fogo. O que é real: o ponto de partida (agrupamento de focos do INPE) e, quando vêm da previsão,
// o vento e a umidade (MET Norway). O que é simulado: a área, uma elipse calculada só com vento e umidade.
// O rótulo "simulação ilustrativa, não validada" fica sempre à vista, no cartão e sobre a área no mapa.

import { arquivo, camadaDoManifesto, estado, referencia } from '../nucleo/dados.js';
import { dataHoraCurta, esc, ha, ha_tempo, horasDesde, num } from '../nucleo/formato.js';
import { areaHa, distanciaKm, geometriasCruzam, pontoEmGeometria } from '../nucleo/geometria.js';
import { registrar } from '../nucleo/registro.js';
import { FOLGA, adicionarCamada, camadaPorId, desenharPainel, ligar, mapa, telaVetores } from '../mapa/mapa.js';
import { dadosFunai } from './territorios.js';

const L = window.L;
const COR = '#C46BB0', ROTULO = 'simulação ilustrativa, não validada';
const grupo = L.layerGroup(), grupoAgrupamentos = L.layerGroup().addTo(grupo), grupoArea = L.layerGroup().addTo(grupo);
let agrupamentos = [], previsao = null, escolhido = -1, origemDosValores = 'mao', ultima = null;

const el = (id) => document.getElementById(id);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;

// ------------------------------------------------------------------ o que é real: focos agrupados e previsão

/** Junta em agrupamentos os focos de órbita polar das últimas horas que estão a até `km` um do outro. */
export async function agrupar() {
  const cfg = estado.cfg, mf = camadaDoManifesto('focos');
  if (!mf) return [];
  const ate = referencia().getTime(), desde = ate - cfg.simulacao.focos_horas * 3600e3, geo = new Set(cfg.focos.geoestacionarios), km = cfg.simulacao.agrupamento_km;
  const pts = [];
  for (const caminho of (mf.arquivos || []).slice(-2)) {
    const d = await arquivo(caminho).catch(() => null);
    if (!d) continue;
    for (const [la, lo, t, s] of d.linhas) { const ms = t * 60000; if (ms >= desde && ms <= ate && !geo.has(d.satelites[s])) pts.push([lo, la, ms]); }
  }
  // grade com células do tamanho do raio: só os vizinhos de célula precisam ser comparados
  const passoLat = km / 110.574, passoLon = km / (111.32 * Math.cos(((cfg.caixa.sul + cfg.caixa.norte) / 2) * Math.PI / 180));
  const pai = pts.map((_, i) => i), raiz = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const celulas = new Map();
  pts.forEach(([lo, la], i) => {
    const cx = Math.floor(lo / passoLon), cy = Math.floor(la / passoLat);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of celulas.get(`${cx + dx}_${cy + dy}`) || []) if (distanciaKm(lo, la, pts[j][0], pts[j][1]) <= km) pai[raiz(i)] = raiz(j);
    const k = `${cx}_${cy}`; if (!celulas.has(k)) celulas.set(k, []); celulas.get(k).push(i);
  });
  const grupos = new Map();
  pts.forEach((p, i) => { const r = raiz(i); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(p); });
  return [...grupos.values()].map((g) => ({
    n: g.length, lon: g.reduce((s, p) => s + p[0], 0) / g.length, lat: g.reduce((s, p) => s + p[1], 0) / g.length, ultimo: Math.max(...g.map((p) => p[2])),
  })).sort((a, b) => b.n - a.n || b.ultimo - a.ultimo);
}

/** Ponto de previsão mais próximo e as horas ainda válidas (com pelo menos 3 horas entre uma e outra, até 48 horas à frente). */
export function horasDePrevisao(lon, lat, agoraMs = Date.now()) {
  if (!previsao?.pontos?.length) return null;
  const ponto = previsao.pontos.map((p) => ({ p, km: distanciaKm(lon, lat, p.lon, p.lat) })).sort((a, b) => a.km - b.km)[0];
  const inicio = Math.floor(agoraMs / 3600e3) * 3600e3;
  // a fonte traz hora a hora no começo e de 6 em 6 horas no fim do prazo: fica uma hora a cada 3, ou a seguinte que houver
  let ultima = -Infinity;
  const horas = ponto.p.horas.filter((h) => { const t = Date.parse(h[0]); if (t < inicio || t > inicio + 48 * 3600e3 || t - ultima < 3 * 3600e3) return false; ultima = t; return true; });
  return { ponto: ponto.p, km: ponto.km, horas };
}

// ------------------------------------------------------------------ o que é simulado: a elipse

/** Elipse de avanço a partir de um ponto. Conta geométrica simples: só vento (km/h, direção de onde vem) e umidade (%). */
export function elipse(lon, lat, horas, dir, vel, umi) {
  const taxa = 90 * (1 + vel / 12) * (1 - umi / 100) ** 1.8;   // metros por hora na frente do fogo
  const frente = taxa * horas;                                  // metros
  const razao = Math.min(1 + 0.08 * vel, 6);                    // comprimento sobre largura
  const tras = frente / (razao * 3);
  const a = (frente + tras) / 2, b = (frente + tras) / razao / 2, desloc = (frente - tras) / 2;
  const rumo = (((dir + 180) % 360) * Math.PI) / 180;           // o vento vem de `dir`; o fogo avança para o lado oposto
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110574;
  const anel = [];
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * 2 * Math.PI, x = desloc + a * Math.cos(t), y = b * Math.sin(t);
    anel.push([lon + (x * Math.sin(rumo) + y * Math.cos(rumo)) / kx, lat + (x * Math.cos(rumo) - y * Math.sin(rumo)) / ky]);
  }
  const geom = { type: 'Polygon', coordinates: [anel] };
  return { geom, taxa_m_h: taxa, frente_km: frente / 1000, area_ha: areaHa(geom) };
}

/** Índice da hora de menor umidade entre as das próximas 24 horas. */
export function horaMaisSeca(horas) {
  const limite = Date.parse(horas[0][0]) + 24 * 3600e3;
  let melhor = 0;
  horas.forEach((h, i) => { if (Date.parse(h[0]) <= limite && h[3] < horas[melhor][3]) melhor = i; });
  return melhor;
}

export const ultimaSimulacao = () => ultima;

// ------------------------------------------------------------------ tela

/** "coletada em 05/12 03:10", com a idade quando a coleta tem mais de um dia. */
function coletaDaPrevisao() {
  const iso = previsao?.coletado_em;
  if (!iso) return '';
  return `coletada em ${dataHoraCurta(iso)}${horasDesde(iso) > 24 ? ` (${ha_tempo(iso)})` : ''}`;
}

function garantirCamada() {
  if (camadaPorId('simulacao')) { ligar('simulacao', true); return; }
  adicionarCamada({
    id: 'simulacao', catalogo: 'simulacao', nome: 'Simulação de avanço', amostra: { cor: 'rgba(196,107,176,.25)', borda: COR }, camada: grupo, ligada: true,
    legenda: [{ cor: 'rgba(196,107,176,.35)', borda: `2px solid ${COR}`, texto: 'área simulada em 24 h' }, { cor: 'rgba(196,107,176,.12)', borda: `1px dashed ${COR}`, texto: 'em 48 h' }, { ponto: true, cor: 'transparent', borda: `2px solid ${COR}`, texto: 'agrupamento de focos (dado real)' }],
  });
}

function valores() { return { dir: +el('simDir').value, vel: +el('simVel').value, umi: +el('simUmi').value }; }
function mostrarValores() {
  const v = valores();
  el('simDirV').textContent = `${v.dir}°`; el('simVelV').textContent = `${v.vel} km/h`; el('simUmiV').textContent = `${v.umi} %`;
}

function aplicarPrevisao() {
  const a = agrupamentos[escolhido], op = el('simHora').selectedOptions[0];
  if (!a || !op?.dataset.h) { origemDosValores = 'mao'; el('simOrigem').textContent = previsao ? 'Valores ajustados à mão.' : 'Sem previsão disponível: os valores são ajustados à mão.'; return; }
  const h = JSON.parse(op.dataset.h), p = horasDePrevisao(a.lon, a.lat);
  el('simDir').value = h[2]; el('simVel').value = Math.round(h[1] * 3.6); el('simUmi').value = h[3];
  mostrarValores();
  origemDosValores = { hora: h[0], ponto: p.ponto.nome, km: p.km };
  const coleta = coletaDaPrevisao();
  el('simOrigem').innerHTML = `Vento e umidade: <b>previsão de ${esc(dataHoraCurta(h[0]))}</b> · MET Norway${coleta ? ` · <span class="${horasDesde(previsao.coletado_em) > 24 ? 'velha' : ''}">${esc(coleta)}</span>` : ''} · ponto ${esc(p.ponto.nome)}, a ${num(p.km, 0)} km do ponto de partida. A hora que vem escolhida é a de menor umidade prevista nas próximas 24 horas; o valor dela é aplicado a todo o período simulado.`;
}

function preencherHoras() {
  const a = agrupamentos[escolhido], sel = el('simHora');
  const p = a ? horasDePrevisao(a.lon, a.lat) : null;
  if (!p || !p.horas.length) {
    sel.innerHTML = '<option value="">ajuste manual</option>'; sel.disabled = true;
    el('simAviso').textContent = !previsao ? 'A previsão de vento e umidade não está disponível nesta coleta. A simulação usa só os valores ajustados à mão.'
      : a ? `A previsão ${coletaDaPrevisao() || 'coletada'} já venceu: não cobre mais as próximas horas. A simulação usa só os valores ajustados à mão.` : '';
  } else {
    sel.disabled = false; el('simAviso').textContent = '';
    sel.innerHTML = p.horas.map((h) => `<option data-h='${JSON.stringify(h)}'>${esc(dataHoraCurta(h[0]))} · ${Math.round(h[1] * 3.6)} km/h · ${h[3]} %</option>`).join('') + '<option value="">ajuste manual</option>';
    // padrão: a hora de menor umidade prevista nas próximas 24 horas, que é quando o fogo mais avança
    sel.selectedIndex = horaMaisSeca(p.horas);
  }
  aplicarPrevisao();
}

function selecionar(i) {
  escolhido = i;
  el('simPartida').value = String(i);
  agrupamentos.forEach((a, k) => a.marca?.setStyle({ weight: k === i ? 4 : 2, fillOpacity: k === i ? 0.5 : 0.15 }));
  preencherHoras();
  el('simSimular').disabled = i < 0;
}

function limpar() {
  grupoArea.clearLayers(); ultima = null;
  el('simResultado').innerHTML = ''; el('simLimpar').disabled = true;
}

function simular() {
  const a = agrupamentos[escolhido];
  if (!a) return;
  garantirCamada();
  const v = valores(), e24 = elipse(a.lon, a.lat, 24, v.dir, v.vel, v.umi), e48 = elipse(a.lon, a.lat, 48, v.dir, v.vel, v.umi);
  grupoArea.clearLayers();
  L.geoJSON(e48.geom, { renderer: telaVetores, interactive: false, style: { color: COR, weight: 1.5, dashArray: '5 4', fillColor: COR, fillOpacity: 0.12 } }).addTo(grupoArea);
  L.geoJSON(e24.geom, { renderer: telaVetores, interactive: false, style: { color: COR, weight: 2.5, fillColor: COR, fillOpacity: 0.3 } }).addTo(grupoArea);
  // o rótulo fica dentro do mapa, colado ao topo da área, para sair em qualquer captura de tela sem esconder a área
  const topo = e48.geom.coordinates[0].reduce((m, p) => (p[1] > m[1] ? p : m));
  L.tooltip({ permanent: true, direction: 'top', offset: [0, -4], className: 'rot-simulacao', pane: 'rotulos' }).setLatLng([topo[1], topo[0]]).setContent('<b>SIMULAÇÃO ILUSTRATIVA</b><br>não validada').addTo(grupoArea);

  const funai = dadosFunai();
  const aldeias = funai ? funai.aldeias.features.filter((f) => pontoEmGeometria(f.geometry.coordinates[0], f.geometry.coordinates[1], e48.geom)).map((f) => f.properties.nome_aldeia) : null;
  const terras = funai ? funai.tis.features.filter((f) => geometriasCruzam(e48.geom, f.geometry)).map((f) => f.properties.terrai_nome) : null;
  const estudo = funai ? funai.estudo.features.filter((f) => pontoEmGeometria(f.geometry.coordinates[0], f.geometry.coordinates[1], e48.geom)).map((f) => f.properties.terrai_nome) : null;
  ultima = { partida: { lon: a.lon, lat: a.lat, focos: a.n }, ...v, origem: origemDosValores, e24, e48, aldeias, terras, estudo };

  const coleta = coletaDaPrevisao();
  const origem = origemDosValores === 'mao' ? 'valor ajustado à mão' : `previsão de ${dataHoraCurta(origemDosValores.hora)}${coleta ? `, ${coleta}` : ''}, ponto ${origemDosValores.ponto}`;
  const lista = (x) => (x === null ? 'dado da Funai indisponível' : x.length ? `${num(x.length)}: ${x.join('; ')}` : 'nenhuma');
  el('simResultado').innerHTML = `<div class="selo sim">${ROTULO}</div><dl class="kv">`
    + `<dt>Ponto de partida (dado real)</dt><dd>centro de ${plural(a.n, 'foco', 'focos')}</dd>`
    + `<dt>Vento e umidade usados</dt><dd>de ${v.dir}° · ${v.vel} km/h · ${v.umi} %</dd>`
    + `<dt>Origem desses valores</dt><dd>${esc(origem)}</dd>`
    + `<dt>Taxa de avanço simulada</dt><dd>${num(e24.taxa_m_h, 0)} m/h</dd>`
    + `<dt>Área simulada em 24 h</dt><dd>${esc(ha(e24.area_ha))} · frente a ${num(e24.frente_km, 1)} km</dd>`
    + `<dt>Área simulada em 48 h</dt><dd>${esc(ha(e48.area_ha))} · frente a ${num(e48.frente_km, 1)} km</dd>`
    + `<dt>Aldeias dentro da área simulada de 48 h</dt><dd>${esc(lista(aldeias))}</dd>`
    + `<dt>Terras indígenas tocadas pela área simulada</dt><dd>${esc(lista(terras))}</dd>`
    + (estudo?.length ? `<dt>Áreas em estudo dentro da área simulada</dt><dd>${esc(lista(estudo))}</dd>` : '')
    + '</dl>' + (e48.area_ha < 1 ? '<div class="muted">Com esse vento e essa umidade a conta quase não avança: a área simulada é menor que 1 hectare e mal aparece no mapa.</div>' : '')
    + '<div class="muted">A elipse não considera vegetação, relevo, rios nem estradas, e parte de um ponto, não do contorno real do fogo. Não serve para orientar decisão em campo.</div>';
  el('simLimpar').disabled = false;
  mapa.flyToBounds(L.geoJSON(e48.geom).getBounds().pad(1.2), { ...FOLGA, duration: 0.7, maxZoom: 15 });
  desenharPainel();
  registrar('SIMULAÇÃO', `ilustrativa, não validada · ${plural(a.n, 'foco', 'focos')} · vento de ${v.dir}° a ${v.vel} km/h · umidade ${v.umi}% (${origem}) · 24 h ${ha(e24.area_ha)} · 48 h ${ha(e48.area_ha)}`, 'info');
}

export async function montarSimulacao() {
  previsao = camadaDoManifesto('previsao') ? await arquivo('previsao.json').catch(() => null) : null;
  agrupamentos = await agrupar();
  const horas = estado.cfg.simulacao.focos_horas, km = String(estado.cfg.simulacao.agrupamento_km).replace('.', ',');
  el('simPartidaNota').textContent = `${plural(agrupamentos.length, 'agrupamento', 'agrupamentos')} de focos de órbita polar nas ${horas} horas antes da coleta (focos a até ${km} km um do outro). O ponto de partida é o centro do agrupamento.`;
  const MAX = 60;
  el('simPartida').innerHTML = '<option value="-1">escolha um agrupamento de focos</option>'
    + agrupamentos.slice(0, MAX).map((a, i) => `<option value="${i}">${plural(a.n, 'foco', 'focos')} · até ${esc(dataHoraCurta(new Date(a.ultimo).toISOString()))} · ${a.lat.toFixed(2)}, ${a.lon.toFixed(2)}</option>`).join('');
  agrupamentos.slice(0, MAX).forEach((a, i) => {
    a.marca = L.circleMarker([a.lat, a.lon], { renderer: telaVetores, radius: Math.min(14, 5 + Math.sqrt(a.n)), color: COR, weight: 2, fillColor: COR, fillOpacity: 0.15 })
      .bindTooltip(`agrupamento de ${plural(a.n, 'foco', 'focos')} (dado real)`).on('click', () => { selecionar(i); registrar('SIMULAÇÃO', `ponto de partida: agrupamento de ${plural(a.n, 'foco', 'focos')}`, 'info'); }).addTo(grupoAgrupamentos);
  });
  el('simPartida').addEventListener('change', (e) => {
    const i = +e.target.value;
    if (i >= 0) { garantirCamada(); mapa.flyTo([agrupamentos[i].lat, agrupamentos[i].lon], Math.max(mapa.getZoom(), 11), { duration: 0.6 }); }
    selecionar(i);
  });
  el('simHora').addEventListener('change', aplicarPrevisao);
  for (const id of ['simDir', 'simVel', 'simUmi']) {
    el(id).addEventListener('input', () => {
      mostrarValores(); origemDosValores = 'mao';
      el('simOrigem').innerHTML = 'Vento e umidade: <b>valor ajustado à mão</b>.';
      if (el('simHora').value !== '') el('simHora').value = '';
    });
  }
  el('simSimular').addEventListener('click', simular);
  el('simLimpar').addEventListener('click', () => { limpar(); registrar('SIMULAÇÃO', 'área simulada removida do mapa', 'info'); });
  mostrarValores(); preencherHoras();
}
