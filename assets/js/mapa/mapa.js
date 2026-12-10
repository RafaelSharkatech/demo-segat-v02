// Mapa, fundo neutro (sem imagem de terceiros), painel de camadas com rótulo por camada e legenda do que está ligado.

import { rotulo } from '../nucleo/catalogo.js';
import { arquivo, estado } from '../nucleo/dados.js';
import { esc } from '../nucleo/formato.js';
import { pontoRepresentativo } from '../nucleo/geometria.js';
import { explicar } from '../nucleo/janela.js';
import { registrar } from '../nucleo/registro.js';

const L = window.L;

export let mapa = null;
/** Renderizador único para as camadas clicáveis: com um canvas por painel, só o de cima recebe o clique. */
export let telaVetores = null;

const camadas = []; // { id, catalogo, nome, amostra, camada, ligada, extra, legenda, aoLigar }

const PAINEIS = ['contexto', 'limites', 'vetores', 'pontos', 'rotulos'];

/** Folga das vistas em relação à borda do mapa. O painel de camadas abre recolhido e não pede espaço próprio. */
export const FOLGA = { paddingTopLeft: [10, 10], paddingBottomRight: [10, 10] };

export function criarMapa() {
  const c = estado.cfg.caixa;
  const limites = L.latLngBounds([c.sul, c.oeste], [c.norte, c.leste]);
  mapa = L.map('mapEl', { zoomControl: true, attributionControl: true, minZoom: 6, maxZoom: 16, zoomSnap: 0.25, maxBounds: limites.pad(1.2) });
  mapa.attributionControl.setPrefix('');
  PAINEIS.forEach((nome, i) => {
    const p = mapa.createPane(nome);
    p.style.zIndex = 400 + i * 10;
    if (nome !== 'vetores') p.style.pointerEvents = 'none';
  });
  telaVetores = L.canvas({ pane: 'vetores', padding: 0.3, tolerance: 4 });
  mapa.fitBounds(limites, FOLGA);
  mapa.on('zoomend moveend resize layeradd', agendarRotulos);
  return mapa;
}

let camadaAgua = null;
/** Com imagem de satélite no fundo, a água desenhada some para não cobrir a imagem. */
export function aguaDesenhada(sim) {
  camadaAgua?.setStyle({ fillOpacity: sim ? 1 : 0 });
}

export function caixaDoRecorte() {
  const c = estado.cfg.caixa;
  return L.latLngBounds([c.sul, c.oeste], [c.norte, c.leste]);
}

// ---------------------------------------------------------------- fundo e limites

export async function montarFundo() {
  const svg = L.svg({ pane: 'contexto' });
  const [agua, entorno, rodovias, sedes] = await Promise.all(
    ['agua', 'entorno', 'rodovias', 'sedes'].map((n) => arquivo(`limites/${n}.geojson`).catch(() => null)),
  );
  const grupo = L.layerGroup();
  const base = { renderer: svg, interactive: false };
  if (agua) camadaAgua = L.geoJSON(agua, { ...base, style: { stroke: false, fillColor: '#1d3d49', fillOpacity: 1 } }).addTo(grupo);
  if (entorno) L.geoJSON(entorno, { ...base, style: { color: '#2c3a32', weight: 1, fill: false } }).addTo(grupo);
  if (rodovias) {
    L.geoJSON(rodovias, {
      ...base,
      style: (f) => ({ color: f.properties.principal ? '#8a7f63' : '#5d5a4c', weight: f.properties.principal ? 1.8 : 1.1, opacity: 0.9 }),
    }).addTo(grupo);
  }
  if (sedes) {
    for (const f of sedes.features) {
      const [lon, lat] = f.geometry.coordinates;
      L.circleMarker([lat, lon], { ...base, radius: 2.5, color: '#A7B3A9', weight: 1, fillColor: '#121815', fillOpacity: 1 })
        .bindTooltip(esc(f.properties.nome), { permanent: true, direction: 'right', offset: [4, 0], className: 'rot-sede', pane: 'rotulos' })
        .addTo(grupo);
    }
  }
  mapa.attributionControl.addAttribution("Fundo: IBGE e DNIT, lidos no servidor do Ibama");
  adicionarCamada({ id: 'contexto', catalogo: 'contexto', nome: 'Água, rodovias e sedes', amostra: { cor: '#1d3d49' }, camada: grupo, ligada: true });
}

const rotulosDeArea = [];
/**
 * Rótulo de área crítica que cairia sob o painel de camadas ou fora do mapa é puxado para o lado, no máximo até
 * metade da sua largura, para o texto continuar inteiro à vista.
 */
function acomodarRotulosDeArea() {
  const borda = mapa.getContainer().getBoundingClientRect();
  const painel = document.getElementById('camadas')?.getBoundingClientRect();
  for (const t of rotulosDeArea) {
    const e = t.getElement();
    if (!e || !mapa.hasLayer(t)) continue;
    t.options.offset = [0, 0]; t.update();
    const r = e.getBoundingClientRect();
    const sobPainel = painel && painel.width > 0 && r.top < painel.bottom && painel.top < r.bottom;
    const limite = Math.min(borda.right, sobPainel ? painel.left : Infinity) - 4;
    let dx = 0;
    if (r.right > limite) dx = -Math.min(r.right - limite, r.width / 2);
    else if (r.left < borda.left + 4) dx = Math.min(borda.left + 4 - r.left, r.width / 2);
    if (dx) { t.options.offset = [Math.round(dx), 0]; t.update(); }
  }
}

let rotulosPendentes = false;
/**
 * Depois de mudança de vista, de camada ou do painel, os rótulos fixos se acomodam uma vez por quadro.
 * Quem tem rótulos próprios ouve o evento 'rotulosacomodados' do mapa.
 */
function agendarRotulos() {
  if (rotulosPendentes || !mapa) return;
  rotulosPendentes = true;
  requestAnimationFrame(() => { rotulosPendentes = false; acomodarRotulosDeArea(); mapa.fire('rotulosacomodados'); });
}

export async function montarLimites() {
  const svg = L.svg({ pane: 'limites' });
  const mun = await arquivo('limites/municipios.geojson');
  const camadaMun = L.geoJSON(mun, { renderer: svg, interactive: false, style: { color: '#E6EBE4', weight: 1.6, opacity: 0.85, fill: false } });
  adicionarCamada({ id: 'municipios', catalogo: 'municipios', nome: 'Municípios do recorte', amostra: { cor: 'transparent', borda: '#E6EBE4' }, camada: camadaMun, ligada: true });

  const areas = await arquivo('limites/areas-criticas.geojson');
  const grupo = L.layerGroup();
  for (const f of areas.features) {
    const faixa = f.properties.limite !== 'oficial';
    desenhosDeArea.set(f.properties.id, { faixa, camada: L.geoJSON(f, { renderer: svg, interactive: false, style: estiloDeArea(faixa, null) }).addTo(grupo) });
    const p = pontoRepresentativo(f.geometry);
    const rotulo = L.tooltip({ permanent: true, direction: 'center', className: `rot-area${faixa ? ' faixa' : ''}`, pane: 'rotulos', interactive: true })
      .setLatLng([p[1], p[0]])
      .setContent(esc(f.properties.curto) + (faixa ? '<br>faixa de referência, não oficial' : ''))
      .addTo(grupo);
    rotulo.on('click', () => mapa.fire('areaescolhida', { id: f.properties.id }));
    rotulosDeArea.push(rotulo);
  }
  const temFaixa = areas.features.some((f) => f.properties.limite !== 'oficial');
  adicionarCamada({
    id: 'areas', catalogo: 'areas_criticas', nome: 'Áreas críticas', amostra: { cor: 'transparent', borda: COR_AREA }, camada: grupo, ligada: true,
    legenda: [{ cor: 'transparent', borda: `1px solid ${COR_AREA}`, texto: 'limite oficial' },
      ...(temFaixa ? [{ cor: 'transparent', borda: `1px dashed ${COR_AREA}`, texto: 'faixa de referência (não oficial)' }] : [])],
  });
  return areas;
}

const COR_AREA = '#C9D2CC';
const desenhosDeArea = new Map(); // id da área → { faixa, camada }
/** Estilo de uma área crítica: neutro, ou pintado pela situação ({ cor, cheio, tracejado, suave }). A faixa não oficial fica sempre tracejada. */
function estiloDeArea(faixa, pintura) {
  if (!pintura) return { color: COR_AREA, weight: 1.4, opacity: 0.8, dashArray: faixa ? '7 6' : null, fillColor: COR_AREA, fillOpacity: 0.03 };
  return { color: pintura.cor, weight: 2.5, opacity: pintura.suave ? 0.8 : 1, dashArray: faixa ? '7 6' : pintura.tracejado ? '4 5' : null, fillColor: pintura.cor, fillOpacity: !pintura.cheio ? 0 : pintura.suave ? 0.16 : 0.24 };
}
/** Pinta as áreas críticas: `de(id)` devolve { cor, cheio, tracejado, suave } ou null. Sem função, voltam ao traço neutro. */
export function pintarAreas(de) {
  for (const [id, d] of desenhosDeArea) d.camada.setStyle(estiloDeArea(d.faixa, de ? de(id) : null));
}

// ---------------------------------------------------------------- painel de camadas

export function adicionarCamada(def) {
  camadas.push(def);
  if (permitidas && !permitidas.includes(def.id) && def.ligada) { antesDaRestricao.set(def.id, true); def.ligada = false; }
  if (def.ligada) def.camada.addTo(mapa);
  desenharPainel();
  return def;
}

export const camadaPorId = (id) => camadas.find((c) => c.id === id);

let permitidas = null; // null: todas; senão, só as camadas desta lista aparecem no painel e no mapa
const antesDaRestricao = new Map();
/** Restringe o mapa a algumas camadas (visão agregada) ou libera todas. As demais saem do mapa e do painel. */
export function restringirCamadas(ids) {
  if (ids) {
    for (const c of camadas) if (!ids.includes(c.id)) { if (!antesDaRestricao.has(c.id)) antesDaRestricao.set(c.id, c.ligada); if (c.ligada) ligar(c.id, false); }
    permitidas = ids;
  } else {
    permitidas = null;
    for (const [id, estava] of antesDaRestricao) if (estava) ligar(id, true);
    antesDaRestricao.clear();
  }
  mapa?.closePopup();
  desenharPainel();
}

export function ligar(id, sim) {
  const c = camadaPorId(id);
  if (!c || c.ligada === sim) return;
  if (sim && permitidas && !permitidas.includes(id)) return;
  c.ligada = sim;
  if (sim) c.camada.addTo(mapa); else mapa.removeLayer(c.camada);
  c.aoLigar?.(sim);
  desenharPainel();
}

/** Ordem de exibição no painel: o que muda primeiro, o fundo por último. */
const ORDEM = ['embargos', 'inseridas', 'simulacao', 'queimada', 'focos', 'reincidencia', 'deter', 'territorios', 'aldeias', 'areas', 'municipios', 'contexto', 'imagem'];

export function desenharPainel() {
  const el = document.getElementById('camadas');
  if (!el) return;
  const fechado = el.classList.contains('fechado');
  const lista = camadas.filter((c) => !permitidas || permitidas.includes(c.id)).sort((a, b) => ORDEM.indexOf(a.id) - ORDEM.indexOf(b.id));
  const ligadas = lista.filter((c) => c.ligada).length;
  el.innerHTML = `<h4 role="button" tabindex="0" aria-expanded="${!fechado}"><span>Camadas · ${ligadas} ${ligadas === 1 ? 'ligada' : 'ligadas'}</span><span>${fechado ? '▸' : '▾'}</span></h4><div class="linhas">${lista.map((c) => {
    const r = rotulo(c.catalogo);
    const a = c.amostra || {};
    const extra = typeof c.extra === 'function' ? c.extra() : c.extra;
    const legenda = typeof c.legenda === 'function' ? c.legenda() : c.legenda;
    return `<div class="camada">
      <input type="checkbox" data-id="${c.id}" ${c.ligada ? 'checked' : ''} aria-label="mostrar ${esc(c.nome)}">
      <span class="sw${a.ponto ? ' ponto' : ''}" style="background:${a.cor || 'transparent'};${a.borda ? `border-color:${a.borda}` : ''}"></span>
      <span class="nome">${esc(c.nome)}
        <span class="rotulo ${r.classe === 'real' ? '' : r.classe}">${esc(r.texto)}</span>
        ${extra ? `<span class="extra">${esc(extra)}</span>` : ''}
        ${legenda?.length ? `<span class="sub-legenda">${legenda.map((i) => `<span><i class="${i.ponto ? 'r' : ''}" style="background:${i.cor};${i.borda ? `border:${i.borda}` : ''}"></i>${esc(i.texto)}</span>`).join('')}</span>` : ''}
      </span>
      <button class="ajuda" data-ajuda="${c.catalogo}" type="button" title="O que é real nesta camada" aria-label="Explicar ${esc(c.nome)}">?</button>
    </div>`;
  }).join('')}</div>`;
  desenharLegenda(lista);
  agendarRotulos();
}

/** Camadas de assunto, cuja legenda vai para o pé do mapa quando estão ligadas. */
const COM_LEGENDA = ['embargos', 'inseridas', 'simulacao', 'queimada', 'focos', 'reincidencia', 'deter', 'territorios', 'aldeias'];
let legendaPropria = null;
/** Troca a legenda do mapa por um conteúdo próprio (a tela de situação usa); com null, volta a das camadas ligadas. */
export function definirLegenda(html) { legendaPropria = html; desenharPainel(); }

function desenharLegenda(lista) {
  const el = document.getElementById('legenda');
  if (!el) return;
  const item = (i) => `<span><i class="${i.ponto ? 'r' : ''}" style="background:${i.cor};${i.borda ? `border:${i.borda}` : ''}"></i>${esc(i.texto)}</span>`;
  const das = lista.filter((c) => c.ligada && COM_LEGENDA.includes(c.id)).flatMap((c) => {
    const l = typeof c.legenda === 'function' ? c.legenda() : c.legenda;
    return l?.length ? l : [{ cor: c.amostra?.cor || 'transparent', borda: c.amostra?.borda ? `1px solid ${c.amostra.borda}` : null, ponto: c.amostra?.ponto, texto: c.nome.toLowerCase() }];
  });
  el.innerHTML = (legendaPropria || '') + das.map(item).join('');
  el.hidden = !el.innerHTML;
}

/** Camadas de assunto que cada tela liga ao abrir. As demais ficam como a pessoa deixou. */
const DA_TELA = { geral: [], embargos: ['embargos', 'focos'], fogo: ['focos'], queimada: ['queimada'], territorios: ['territorios', 'aldeias', 'focos'] };
const GERIDAS = ['embargos', 'focos', 'territorios', 'aldeias', 'queimada'];
export function camadasDaTela(tela) {
  const quer = DA_TELA[tela];
  if (!quer) return;
  for (const id of GERIDAS) ligar(id, quer.includes(id));
}

export function ligarPainel() {
  const el = document.getElementById('camadas');
  // o painel abre recolhido: os rótulos de fonte e data de cada camada aparecem ao abrir
  el.classList.add('fechado'); desenharPainel();
  L.DomEvent.disableClickPropagation(el);
  L.DomEvent.disableScrollPropagation(el);
  el.addEventListener('change', (e) => {
    const id = e.target.dataset?.id;
    if (!id) return;
    ligar(id, e.target.checked);
    registrar('CAMADA', `${camadaPorId(id).nome}: ${e.target.checked ? 'ligada' : 'desligada'}`, 'info');
  });
  el.addEventListener('click', (e) => {
    const ajuda = e.target.closest('[data-ajuda]');
    if (ajuda) { explicar(ajuda.dataset.ajuda); return; }
    if (e.target.closest('h4')) { el.classList.toggle('fechado'); desenharPainel(); }
  });
  el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('h4')) { e.preventDefault(); el.classList.toggle('fechado'); desenharPainel(); } });
}
