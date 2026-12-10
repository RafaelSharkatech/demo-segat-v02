// Área inserida por quem usa a página: desenhada no mapa, colada como coordenadas ou carregada de arquivo.
// Ela é cruzada com focos e alertas pelas mesmas regras da vigilância dos embargos do Ibama.
// Não é salva, não é termo do Ibama e não entra nos indicadores: o rótulo vai no mapa, na lista e no balão.

import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, ha, num, quandoCurto } from '../nucleo/formato.js';
import { anelSeCruza, areaHa, caixaDe, caixasCruzam, geometriasCruzam, haDoPixelDoMapa, poligonosDe, pontoEmPoligono, pontoNaCaixa, pontoRepresentativo } from '../nucleo/geometria.js';
import { avisar, registrar } from '../nucleo/registro.js';
import { FOLGA, adicionarCamada, camadaPorId, desenharPainel, ligar, mapa, telaVetores } from '../mapa/mapa.js';
import { mostrarJanelaInteira } from './fogo.js';

const L = window.L;
const COR = '#F5A3C7';
const ROTULO = 'inserido pelo usuário nesta sessão · não é termo de embargo do Ibama';
const MAX_LADRILHOS_INDICE = 120;
const MAX_AREAS = 10, MAX_VERTICES = 20000, MAX_ARQUIVO = 5 * 1024 * 1024, MAX_VERTICES_TESTE_BORDA = 2000;
const DIA_MS = 86400e3, FUSO_MS = 3 * 3600e3;

const areas = []; // { id, nome, data, geom, areaHa, parcial, cruz, estado, grupo }
const grupo = L.layerGroup();
let seq = 0, desenho = null, biblioteca = null;

const el = (id) => document.getElementById(id);
const arred6 = (v) => Math.round(v * 1e6) / 1e6;
const hojeBrasilia = () => new Date(Date.now() - FUSO_MS).toISOString().slice(0, 10);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
const multi = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

class Recusa extends Error {}

// ------------------------------------------------------------------ leitura das três formas de entrada

/** Fecha, limpa e confere um anel de [lon, lat]. */
function arrumarAnel(pts) {
  const anel = [];
  for (const p of pts) {
    const x = Number(p[0]), y = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Recusa('Há coordenada que não é número.');
    if (Math.abs(x) > 180 || Math.abs(y) > 90) throw new Recusa('As coordenadas precisam estar em graus decimais (WGS-84): longitude entre -180 e 180, latitude entre -90 e 90.');
    const q = [arred6(x), arred6(y)];
    const ant = anel[anel.length - 1];
    if (!ant || ant[0] !== q[0] || ant[1] !== q[1]) anel.push(q);
  }
  if (anel.length > 1 && anel[0][0] === anel[anel.length - 1][0] && anel[0][1] === anel[anel.length - 1][1]) anel.pop();
  if (anel.length < 3) throw new Recusa('Um polígono precisa de pelo menos três vértices diferentes.');
  anel.push([...anel[0]]);
  return anel;
}

/** Monta a geometria a partir de uma lista de polígonos (cada um: [anel externo, ...furos]). */
function montarGeometria(poligonos) {
  const limpos = poligonos.map((pl) => pl.map(arrumarAnel));
  if (!limpos.length) throw new Recusa('Não há polígono para inserir.');
  const vertices = limpos.flat().reduce((s, a) => s + a.length, 0);
  if (vertices > MAX_VERTICES) throw new Recusa(`A área tem ${num(vertices)} vértices; o limite é ${num(MAX_VERTICES)}. Simplifique o desenho antes de carregar.`);
  if (vertices <= MAX_VERTICES_TESTE_BORDA && limpos.some((pl) => pl.some(anelSeCruza))) throw new Recusa('As bordas do polígono se cruzam. Refaça o contorno sem cruzar as linhas.');
  return limpos.length === 1 ? { type: 'Polygon', coordinates: limpos[0] } : { type: 'MultiPolygon', coordinates: limpos };
}

/** Texto colado: um vértice por linha, "latitude, longitude". Aceita ponto ou vírgula decimal. */
export function lerTexto(texto) {
  const pares = [];
  const linhas = texto.replace(/−/g, '-').replace(/°/g, '').split(/\r?\n/);
  linhas.forEach((bruta, i) => {
    const l = bruta.trim();
    if (!l) return;
    let partes;
    if (l.includes(';')) partes = l.split(';');
    else {
      partes = l.split(/\s+/).map((s) => s.replace(/[,;]$/, '')).filter(Boolean);
      if (partes.length === 1) {
        const p = partes[0].split(',');
        partes = p.length === 4 ? [`${p[0]}.${p[1]}`, `${p[2]}.${p[3]}`] : p;
      }
    }
    const numeros = partes.map((s) => Number(s.trim().replace(',', '.')));
    if (numeros.length !== 2 || numeros.some((n) => !Number.isFinite(n))) throw new Recusa(`Linha ${i + 1}: não consegui ler "${l.slice(0, 40)}". Use um vértice por linha, no formato latitude, longitude.`);
    pares.push(numeros);
  });
  if (pares.length < 3) throw new Recusa('Informe pelo menos três vértices, um por linha.');
  // ordem esperada: latitude, longitude. Se só a ordem inversa cai no recorte, inverte e avisa.
  const c = estado.cfg.caixa;
  const naCaixa = (lat, lon) => lat >= c.sul && lat <= c.norte && lon >= c.oeste && lon <= c.leste;
  const direto = pares.filter(([a, b]) => naCaixa(a, b)).length, invertido = pares.filter(([a, b]) => naCaixa(b, a)).length;
  const inverter = invertido > direto;
  return { poligonos: [[pares.map(([a, b]) => (inverter ? [a, b] : [b, a]))]], aviso: inverter ? 'As coordenadas foram lidas como longitude, latitude, porque só nessa ordem caem no recorte.' : null };
}

function poligonosDoGeoJSON(obj) {
  if (!obj || typeof obj !== 'object') return [];
  if (obj.type === 'FeatureCollection') return (obj.features || []).flatMap(poligonosDoGeoJSON);
  if (obj.type === 'Feature') return poligonosDoGeoJSON(obj.geometry);
  if (obj.type === 'GeometryCollection') return (obj.geometries || []).flatMap(poligonosDoGeoJSON);
  if (obj.type === 'Polygon') return [obj.coordinates];
  if (obj.type === 'MultiPolygon') return obj.coordinates;
  return [];
}

export function lerGeoJSON(texto) {
  let obj;
  try { obj = JSON.parse(texto); } catch { throw new Recusa('O arquivo não é um GeoJSON válido.'); }
  const sr = obj?.crs?.properties?.name;
  if (sr && !/CRS84|4326/i.test(sr)) throw new Recusa(`O arquivo declara o sistema de coordenadas ${String(sr).slice(0, 40)}. Só graus decimais em WGS-84 são aceitos.`);
  const poligonos = poligonosDoGeoJSON(obj);
  if (!poligonos.length) throw new Recusa('O arquivo não tem polígono. Pontos e linhas não servem como área.');
  return { poligonos, aviso: null };
}

export function lerKML(texto) {
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Recusa('O arquivo não é um KML válido.');
  const coords = (no) => (no?.textContent || '').trim().split(/\s+/).filter(Boolean).map((t) => t.split(',').slice(0, 2).map(Number));
  const primeiro = (no, nome) => no.getElementsByTagNameNS('*', nome)[0];
  const poligonos = [...doc.getElementsByTagNameNS('*', 'Polygon')].map((pl) => {
    const externo = primeiro(pl, 'outerBoundaryIs');
    if (!externo) throw new Recusa('Há polígono sem contorno externo no arquivo KML.');
    const furos = [...pl.getElementsByTagNameNS('*', 'innerBoundaryIs')].map((f) => coords(primeiro(f, 'coordinates')));
    return [coords(primeiro(externo, 'coordinates')), ...furos];
  });
  if (!poligonos.length) throw new Recusa('O arquivo KML não tem polígono. Pontos e linhas não servem como área.');
  return { poligonos, aviso: null };
}

// ------------------------------------------------------------------ cruzamento, pelas regras da coleta

function carregarBiblioteca() {
  if (!biblioteca) {
    biblioteca = new Promise((ok, falha) => {
      if (window.polygonClipping) { ok(window.polygonClipping); return; }
      const s = document.createElement('script');
      s.src = 'assets/vendor/polygon-clipping/polygon-clipping.umd.min.js';
      s.onload = () => (window.polygonClipping ? ok(window.polygonClipping) : falha(new Error('biblioteca de interseção não carregou')));
      s.onerror = () => falha(new Error('biblioteca de interseção não carregou'));
      document.head.appendChild(s);
    });
    biblioteca.catch(() => { biblioteca = null; });
  }
  return biblioteca;
}

/**
 * Focos de órbita polar dentro da área em dia posterior ao da data, e alertas DETER posteriores que a cruzam.
 * Mesmas regras de coleta/vigilancia.mjs: três grupos de satélite que não se somam e sobreposição mínima por alerta.
 */
export async function cruzar(geom, data) {
  const { cfg } = estado;
  const mf = camadaDoManifesto('focos');
  if (!mf) throw new Error('sem registro da coleta de focos');
  const desde = Date.parse(mf.janela.desde), ate = Date.parse(mf.coletado_em);
  const v375 = new Set(cfg.focos.sensores_375m || []);
  const diaData = Date.parse(`${data}T00:00:00Z`) / DIA_MS;
  const cx = caixaDe(geom);
  const partes = poligonosDe(geom).map((pl) => ({ pl, caixa: caixaDe({ type: 'Polygon', coordinates: pl }) }));

  const n = [0, 0, 0];
  let ultimo = 0;
  for (const caminho of mf.arquivos || []) {
    const dado = await arquivo(caminho);
    const g = dado.satelites.map((s) => (s === cfg.focos.satelite_referencia ? 0 : v375.has(s) ? 1 : 2));
    for (const [la, lo, t, s] of dado.linhas) {
      if (lo < cx[0] || lo > cx[2] || la < cx[1] || la > cx[3]) continue;
      const ms = t * 60000;
      if (ms < desde || ms > ate || Math.floor((ms - FUSO_MS) / DIA_MS) <= diaData) continue;
      if (!partes.some((pt) => pontoNaCaixa(lo, la, pt.caixa) && pontoEmPoligono(lo, la, pt.pl))) continue;
      n[g[s]]++;
      if (t > ultimo) ultimo = t;
    }
  }

  const md = camadaDoManifesto('deter');
  let d = null, semArea = false;
  if (md) {
    const minima = cfg.deter.sobreposicao_minima_ha ?? 0;
    const fc = await arquivo('deter.geojson');
    const pc = await carregarBiblioteca().catch(() => null);
    let alertas = 0, sobreposta = 0;
    for (const al of fc.features) {
      if (!(al.properties.data > data) || !caixasCruzam(caixaDe(al.geometry), cx) || !geometriasCruzam(geom, al.geometry)) continue;
      if (!pc) { alertas++; semArea = true; continue; }
      try {
        const inter = pc.intersection(multi(geom), multi(al.geometry));
        const h = inter.length ? areaHa({ type: 'MultiPolygon', coordinates: inter }) : 0;
        if (h < minima || h === 0) continue;
        alertas++; sobreposta += h;
      } catch { /* geometria que a biblioteca não resolve: o alerta fica fora da conta */ }
    }
    d = [alertas, semArea ? null : Math.round(sobreposta * 100) / 100];
  }
  return { f: n, uf: ultimo, d, focosDesde: new Date(desde - FUSO_MS).toISOString().slice(0, 10), deterDesde: md?.desde || cfg.deter.desde };
}

/**
 * Área classificada como queimada dentro da geometria, lida dos ladrilhos do índice no último nível de zoom.
 * A transparência de cada pixel do ladrilho guarda a classe: 235, 240 e 245 são as três faixas de queimada; 110 é "sem dado válido".
 * Devolve null se o índice não existe, { grande } se a área pede ladrilhos demais, ou as áreas em hectares.
 */
export async function queimadaNaArea(geom) {
  const res = await arquivo('queimada/resumo.json').catch(() => null);
  if (!res) return null;
  const z = res.ladrilhos.mascara.zoom[1], N = 256 * 2 ** z, lim = res.limites_dos_ladrilhos;
  const X = (lon) => ((lon + 180) / 360) * N;
  const Y = (lat) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N; };
  const latDe = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;
  const cx = caixaDe(geom);
  const o = Math.max(cx[0], lim.oeste), l = Math.min(cx[2], lim.leste), s = Math.max(cx[1], lim.sul), n = Math.min(cx[3], lim.norte);
  if (o >= l || s >= n) return { queimada_ha: 0, sem_dado_ha: 0, na_grade_ha: 0 };
  const tx0 = Math.floor(X(o) / 256), tx1 = Math.floor(X(l) / 256), ty0 = Math.floor(Y(n) / 256), ty1 = Math.floor(Y(s) / 256);
  const total = (tx1 - tx0 + 1) * (ty1 - ty0 + 1);
  if (total > MAX_LADRILHOS_INDICE) return { grande: true, ladrilhos: total };
  // pixels cujo centro cai na caixa do recorte
  const px0 = Math.ceil(X(lim.oeste) - 0.5), px1 = Math.floor(X(lim.leste) - 0.5), py0 = Math.ceil(Y(lim.norte) - 0.5), py1 = Math.floor(Y(lim.sul) - 0.5);
  const aneis = poligonosDe(geom).map((pl) => pl.map((anel) => anel.map((p) => [X(p[0]), Y(p[1])])));
  const tela = document.createElement('canvas'); tela.width = tela.height = 256;
  const ctx = tela.getContext('2d', { willReadFrequently: true });
  const r = { queimada_ha: 0, sem_dado_ha: 0, na_grade_ha: 0, periodo: res.periodo };
  // um ladrilho que falha é pedido mais uma vez antes de a conta ser dada como indisponível
  const ladrilho = (tx, ty, vez = 0) => new Promise((ok, falha) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => (vez ? falha(new Error('ladrilho do índice não carregou')) : setTimeout(() => ladrilho(tx, ty, 1).then(ok, falha), 500));
    im.src = `${estado.base}/queimada/mascara/${z}/${tx}/${ty}.png${vez ? '?de-novo' : ''}`;
  });
  const pedidos = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      // trechos de cada linha do ladrilho que ficam dentro do polígono (regra par-ímpar, furos descontados)
      const linhas = [];
      for (let py = 0; py < 256; py++) {
        const y = ty * 256 + py, yc = y + 0.5, trechos = [];
        if (y >= py0 && y <= py1) {
          for (const pol of aneis) {
            const xs = [];
            for (const anel of pol) for (let i = 1; i < anel.length; i++) { const a = anel[i - 1], b = anel[i]; if (a[1] > yc !== b[1] > yc) xs.push(a[0] + ((yc - a[1]) * (b[0] - a[0])) / (b[1] - a[1])); }
            xs.sort((p, q2) => p - q2);
            for (let k = 0; k + 1 < xs.length; k += 2) {
              const xa = Math.max(tx * 256, px0, Math.ceil(xs[k] - 0.5)), xb = Math.min(tx * 256 + 255, px1, Math.floor(xs[k + 1] - 0.5));
              if (xa <= xb) trechos.push(xa - tx * 256, xb - tx * 256);
            }
          }
        }
        linhas.push(trechos);
      }
      if (linhas.every((t) => !t.length)) continue;
      const imagem = ladrilho(tx, ty); // os ladrilhos são pedidos todos de uma vez
      imagem.catch(() => {});          // a falha é tratada abaixo, quando chega a vez deste ladrilho
      pedidos.push({ ty, linhas, imagem });
    }
  }
  for (const { ty, linhas, imagem } of pedidos) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.drawImage(await imagem, 0, 0);
    const d = ctx.getImageData(0, 0, 256, 256).data;
    for (let py = 0; py < 256; py++) {
      const t = linhas[py];
      if (!t.length) continue;
      const ha = haDoPixelDoMapa(latDe(ty * 256 + py + 0.5), z);
      for (let k = 0; k < t.length; k += 2) {
        for (let px = t[k]; px <= t[k + 1]; px++) {
          const a = d[(py * 256 + px) * 4 + 3];
          r.na_grade_ha += ha;
          if (a === 235 || a === 240 || a === 245) r.queimada_ha += ha; else if (a === 110) r.sem_dado_ha += ha;
        }
      }
    }
  }
  return r;
}

// ------------------------------------------------------------------ tela

function textoCruzamento(a) {
  if (a.estado === 'calculando') return '<span class="nada">Cruzando com focos e alertas…</span>';
  if (a.estado === 'falhou') return `<span class="nada">Cruzamento indisponível: ${esc(a.falha)}</span>`;
  const c = a.cruz;
  const jf = a.data < c.focosDesde ? `na janela consultada, desde ${dia(c.focosDesde)}` : `depois de ${dia(a.data)}`;
  const jd = a.data < c.deterDesde ? `na janela consultada, desde ${dia(c.deterDesde)}` : `depois de ${dia(a.data)}`;
  const total = c.f[0] + c.f[1] + c.f[2];
  const sep = '<br>';
  let h = total
    ? `<b>Focos dentro da área, ${esc(jf)}</b>${sep}${num(c.f[0])} no satélite de referência · ${num(c.f[1])} nos sensores de 375 m · ${num(c.f[2])} nos demais${sep}mais recente em ${esc(quandoCurto(new Date(c.uf * 60000).toISOString()))}${sep}<a href="#" class="ver-focos">Mostrar no mapa os focos dos ${estado.cfg.focos.janela_dias} dias</a>`
    : `<span class="nada">Nenhum foco dentro da área, ${esc(jf)}.</span>`;
  h += sep;
  if (!c.d) h += '<span class="nada">Alertas DETER indisponíveis nesta coleta.</span>';
  else if (c.d[0]) h += `<b>Alertas DETER que cruzam a área, ${esc(jd)}</b>${sep}${plural(c.d[0], 'alerta', 'alertas')}${c.d[1] === null ? ' · área sobreposta não calculada' : ` · ${esc(ha(c.d[1]))} sobrepostos`}`;
  else h += `<span class="nada">Nenhum alerta DETER cruzando a área, ${esc(jd)}.</span>`;
  const q = a.queimada;
  if (q?.grande) h += `${sep}<span class="nada">Índice de queimada: a área é grande demais para esta conta na página (${num(q.ladrilhos)} ladrilhos; o limite é ${MAX_LADRILHOS_INDICE}).</span>`;
  else if (q?.falha) h += `${sep}<span class="nada">Índice de queimada indisponível para esta área.</span>`;
  else if (q) {
    h += `${sep}<b>Índice de queimada, imagens de ${esc(dia(q.periodo.antes[0]))} a ${esc(dia(q.periodo.depois[1]))}</b>${sep}`
      + `${esc(ha(q.queimada_ha))} classificados como queimados · ${esc(ha(q.sem_dado_ha))} sem dado válido, de ${esc(ha(q.na_grade_ha))}${sep}`
      + '<span class="nada">O índice compara duas datas fixas de imagem; não depende da data informada.</span>';
  }
  return h;
}

const balao = (a) => `<b class="titulo">${esc(a.nome)}</b><span class="selo sim">${esc(ROTULO)}</span><br>`
  + `Data informada: ${esc(dia(a.data))}<br>Área: ${esc(ha(a.areaHa))}`
  + (a.parcial ? '<br>Parte da área está fora do recorte; fora dele não há dados coletados.' : '')
  + `<div class="cruz">${textoCruzamento(a)}</div>`;

function desenharLista() {
  const lista = el('insLista');
  if (!areas.length) { lista.innerHTML = ''; return; }
  lista.innerHTML = areas.map((a) => `<div class="inserida" data-id="${a.id}">
      <div class="nome"><span>${esc(a.nome)}</span><span>${esc(dia(a.data))} · ${esc(ha(a.areaHa))}</span></div>
      <div class="selo sim">${esc(ROTULO)}</div>
      ${a.parcial ? '<div class="nada">Parte da área está fora do recorte; fora dele não há dados coletados.</div>' : ''}
      <div class="cruz">${textoCruzamento(a)}</div>
      <div class="acoes"><button type="button" data-ver>Ver no mapa</button><button type="button" data-remover>Remover</button></div>
    </div>`).join('')
    + '<div class="muted">Estas áreas não são salvas: somem ao recarregar a página. Não entram nos indicadores do recorte.</div>';
}

function garantirCamada() {
  if (camadaPorId('inseridas')) { ligar('inseridas', true); return; }
  adicionarCamada({
    id: 'inseridas', catalogo: 'inseridas', nome: 'Áreas inseridas nesta sessão',
    amostra: { cor: 'rgba(245,163,199,.2)', borda: COR }, camada: grupo, ligada: true,
    extra: () => `${plural(areas.length, 'área', 'áreas')} · não salvas`,
    vazia: () => areas.length === 0, // sem área nenhuma, a camada não entra na legenda do mapa
  });
}

function irPara(a) {
  const c = caixaDe(a.geom);
  mapa.flyToBounds(L.latLngBounds([c[1], c[0]], [c[3], c[2]]).pad(0.6), { ...FOLGA, duration: 0.7, maxZoom: 14 });
}

function erro(msg) {
  el('insErro').textContent = msg || '';
  if (msg) registrar('ÁREA INSERIDA', `recusada: ${msg}`, 'warn');
}

/** Confere, põe no mapa e cruza. Lança Recusa com a mensagem para a tela quando a área não serve. */
async function inserir({ poligonos, aviso }, origem) {
  if (areas.length >= MAX_AREAS) throw new Recusa(`O limite é de ${MAX_AREAS} áreas por sessão. Remova uma para inserir outra.`);
  const hoje = hojeBrasilia();
  const data = el('insData').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Recusa('Informe a data de referência.');
  if (data > hoje) throw new Recusa('A data de referência não pode ser futura.');
  const geom = montarGeometria(poligonos);
  const c = estado.cfg.caixa, cx = caixaDe(geom);
  if (!caixasCruzam(cx, [c.oeste, c.sul, c.leste, c.norte])) throw new Recusa(`A área está fora do recorte ${estado.cfg.nome}: não há focos nem alertas coletados para ela.`);
  const area = areaHa(geom);
  if (!(area >= 0.01)) throw new Recusa('A área é menor que 0,01 hectare.');

  const a = {
    id: ++seq, nome: el('insNome').value.trim().slice(0, 60) || `Área ${seq}`, data, geom, areaHa: area,
    parcial: cx[0] < c.oeste || cx[2] > c.leste || cx[1] < c.sul || cx[3] > c.norte,
    estado: 'calculando', cruz: null, grupo: L.layerGroup(),
  };
  const rep = pontoRepresentativo(geom);
  L.geoJSON({ type: 'Feature', geometry: geom }, {
    renderer: telaVetores, style: { color: COR, weight: 2.5, dashArray: '8 5', fillColor: COR, fillOpacity: 0.14 },
  }).bindPopup(() => balao(a)).addTo(a.grupo);
  // o rótulo fica dentro do mapa, sobre a área, para sair em qualquer captura de tela
  L.tooltip({ permanent: true, direction: 'center', className: 'rot-inserida', pane: 'rotulos' })
    .setLatLng([rep[1], rep[0]])
    .setContent(`<b>${esc(a.nome)}</b><br>inserido pelo usuário · não é embargo do Ibama`)
    .addTo(a.grupo);
  a.grupo.addTo(grupo);
  areas.push(a);
  garantirCamada();
  erro('');
  el('insNome').value = '';
  desenharLista(); desenharPainel(); irPara(a);
  registrar('ÁREA INSERIDA', `${a.nome} · ${origem} · ${ha(area)} · data ${dia(data)} · não é termo do Ibama`, 'info');
  if (aviso) avisar('Área inserida', aviso, '', 9000);

  try {
    a.cruz = await cruzar(geom, data);
    a.queimada = await queimadaNaArea(geom).catch(() => ({ falha: true }));
    a.estado = 'pronto';
    const f = a.cruz.f;
    registrar('ÁREA INSERIDA', `${a.nome}: focos ${num(f[0])} ref. · ${num(f[1])} de 375 m · ${num(f[2])} demais · ${a.cruz.d ? plural(a.cruz.d[0], 'alerta DETER', 'alertas DETER') : 'alertas indisponíveis'}`, 'ok');
  } catch (e) {
    a.estado = 'falhou'; a.falha = String(e.message || e);
    registrar('ÁREA INSERIDA', `${a.nome}: cruzamento falhou: ${a.falha}`, 'err');
  }
  if (areas.includes(a)) desenharLista();
  return a;
}

function remover(id) {
  const i = areas.findIndex((a) => a.id === id);
  if (i < 0) return;
  const [a] = areas.splice(i, 1);
  grupo.removeLayer(a.grupo);
  desenharLista(); desenharPainel();
  registrar('ÁREA INSERIDA', `${a.nome} removida`, 'info');
}

async function tentar(leitura, origem) {
  try { await inserir(leitura(), origem); return true; } catch (e) {
    if (!(e instanceof Recusa)) console.error(e);
    erro(e instanceof Recusa ? e.message : `Não foi possível inserir a área: ${e.message || e}`);
    return false;
  }
}

// ------------------------------------------------------------------ desenho no mapa

function atualizarDesenho() {
  const d = desenho;
  d.camada.clearLayers();
  const ll = d.pontos.map((p) => [p[1], p[0]]);
  if (ll.length > 1) L.polyline(ll.length > 2 ? [...ll, ll[0]] : ll, { pane: 'rotulos', color: COR, weight: 2, dashArray: '6 4', interactive: false }).addTo(d.camada);
  ll.forEach((p, i) => L.circleMarker(p, { pane: 'rotulos', radius: i === 0 ? 6 : 4, color: '#121815', weight: 1, fillColor: COR, fillOpacity: 1, interactive: false }).addTo(d.camada));
  el('insPontos').textContent = `${plural(d.pontos.length, 'vértice', 'vértices')}${d.pontos.length < 3 ? ' · marque pelo menos três' : ' · clique no primeiro ou em Concluir'}`;
  el('insConcluir').disabled = d.pontos.length < 3;
  el('insDesfazer').disabled = !d.pontos.length;
}

function pararDesenho() {
  if (!desenho) return;
  const cont = mapa.getContainer();
  cont.removeEventListener('pointerdown', desenho.aoApertar, true);
  cont.removeEventListener('click', desenho.aoClicar, true);
  cont.removeEventListener('dblclick', desenho.aoClicarDuas, true);
  document.removeEventListener('keydown', desenho.aoTeclar);
  cont.classList.remove('desenhando');
  mapa.removeLayer(desenho.camada);
  mapa.doubleClickZoom.enable();
  desenho = null;
  el('insDesenho').hidden = true;
  document.querySelector('#insModos [data-modo="desenhar"]').classList.remove('on');
}

async function concluirDesenho() {
  if (!desenho || desenho.pontos.length < 3) return;
  const pontos = desenho.pontos;
  if (await tentar(() => ({ poligonos: [[pontos]], aviso: null }), 'desenhada no mapa')) pararDesenho();
}

function iniciarDesenho() {
  if (desenho) { pararDesenho(); return; }
  el('insColar').hidden = true; erro('');
  const cont = mapa.getContainer();
  let apertou = null;
  desenho = {
    pontos: [], camada: L.layerGroup().addTo(mapa),
    aoApertar: (e) => { apertou = [e.clientX, e.clientY]; },
    // o clique é pego antes do mapa, para não abrir balão de outra camada nem mover a vista
    aoClicar: (e) => {
      if (e.target.closest('.leaflet-control')) return;
      e.stopPropagation(); e.preventDefault();
      if (apertou && Math.hypot(e.clientX - apertou[0], e.clientY - apertou[1]) > 6) return; // foi arrasto do mapa
      const ll = mapa.mouseEventToLatLng(e);
      if (desenho.pontos.length >= 3) {
        const p0 = mapa.latLngToContainerPoint([desenho.pontos[0][1], desenho.pontos[0][0]]);
        if (p0.distanceTo(mapa.mouseEventToContainerPoint(e)) < 12) { concluirDesenho(); return; }
      }
      desenho.pontos.push([arred6(ll.lng), arred6(ll.lat)]);
      atualizarDesenho();
    },
    aoClicarDuas: (e) => { if (!e.target.closest('.leaflet-control')) { e.stopPropagation(); e.preventDefault(); } },
    aoTeclar: (e) => { if (e.key === 'Escape' && !el('janela').open) pararDesenho(); },
  };
  cont.addEventListener('pointerdown', desenho.aoApertar, true);
  cont.addEventListener('click', desenho.aoClicar, true);
  cont.addEventListener('dblclick', desenho.aoClicarDuas, true);
  document.addEventListener('keydown', desenho.aoTeclar);
  cont.classList.add('desenhando');
  mapa.doubleClickZoom.disable();
  mapa.closePopup();
  el('insDesenho').hidden = false;
  document.querySelector('#insModos [data-modo="desenhar"]').classList.add('on');
  atualizarDesenho();
  registrar('ÁREA INSERIDA', 'desenho no mapa iniciado', 'info');
}

// ------------------------------------------------------------------ montagem

async function lerArquivo(arq) {
  if (arq.size > MAX_ARQUIVO) { erro(`O arquivo tem ${num(arq.size / 1048576, 1)} MB; o limite é ${MAX_ARQUIVO / 1048576} MB.`); return; }
  const texto = await arq.text();
  const kml = /\.kml$/i.test(arq.name) || /^\s*<\?xml|^\s*<kml/i.test(texto);
  await tentar(() => (kml ? lerKML(texto) : lerGeoJSON(texto)), `arquivo ${kml ? 'KML' : 'GeoJSON'}`);
}

export function montarAreaInserida() {
  const corte = estado.cfg.embargos.corte_crise;
  el('insData').value = corte;
  el('insData').max = hojeBrasilia();
  el('insAjudaData').textContent = `Contam os focos e alertas posteriores a essa data. Padrão: ${dia(corte)}.`;

  el('insModos').addEventListener('click', (e) => {
    const modo = e.target.closest('[data-modo]')?.dataset.modo;
    if (modo === 'desenhar') iniciarDesenho();
    if (modo === 'colar') { pararDesenho(); erro(''); el('insColar').hidden = !el('insColar').hidden; if (!el('insColar').hidden) el('insTexto').focus(); }
    if (modo === 'arquivo') { pararDesenho(); el('insColar').hidden = true; erro(''); el('insArquivo').click(); }
  });
  el('insConcluir').addEventListener('click', concluirDesenho);
  el('insDesfazer').addEventListener('click', () => { if (desenho) { desenho.pontos.pop(); atualizarDesenho(); } });
  el('insCancelar').addEventListener('click', pararDesenho);
  el('insUsarTexto').addEventListener('click', async () => {
    const texto = el('insTexto').value;
    if (await tentar(() => lerTexto(texto), 'coordenadas coladas')) { el('insTexto').value = ''; el('insColar').hidden = true; }
  });
  el('insArquivo').addEventListener('change', async (e) => {
    const arq = e.target.files[0];
    e.target.value = '';
    if (arq) await lerArquivo(arq);
  });
  el('insLista').addEventListener('click', (e) => {
    const item = e.target.closest('.inserida');
    if (!item) return;
    const a = areas.find((x) => x.id === +item.dataset.id);
    if (!a) return;
    if (e.target.closest('.ver-focos')) { e.preventDefault(); mostrarJanelaInteira(); irPara(a); return; }
    if (e.target.closest('[data-remover]')) remover(a.id);
    else if (e.target.closest('[data-ver]')) { ligar('inseridas', true); irPara(a); }
  });
}
