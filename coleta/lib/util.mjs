import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const agoraISO = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch com tempo limite e novas tentativas. Devolve a Response (status 2xx) ou lança erro. */
export async function buscar(url, { tentativas = 3, limiteMs = 120000, ...opcoes } = {}) {
  let ultimo;
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(limiteMs) });
      if (r.ok) return r;
      ultimo = new Error(`HTTP ${r.status} em ${String(url).slice(0, 160)}`);
      if (r.status >= 400 && r.status < 500 && r.status !== 429) break;
    } catch (e) {
      ultimo = e;
    }
    await espera(1500 * (i + 1));
  }
  throw ultimo;
}

export async function buscarJSON(url, opcoes) {
  return (await buscar(url, opcoes)).json();
}

export async function lerJSON(caminho, padrao = null) {
  try {
    return JSON.parse(await readFile(caminho, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return padrao;
    throw e;
  }
}

export async function gravarJSON(caminho, objeto, { legivel = false } = {}) {
  await mkdir(dirname(caminho), { recursive: true });
  const tmp = caminho + '.tmp';
  await writeFile(tmp, JSON.stringify(objeto, null, legivel ? 2 : 0) + '\n');
  await rename(tmp, caminho);
}

/** Arredonda todas as coordenadas de uma geometria GeoJSON. */
export function arredondarGeom(geom, casas = 5) {
  if (!geom) return geom;
  const f = 10 ** casas;
  const anda = (v) => (typeof v[0] === 'number' ? [Math.round(v[0] * f) / f, Math.round(v[1] * f) / f] : v.map(anda));
  if (geom.type === 'GeometryCollection') return { ...geom, geometries: geom.geometries.map((g) => arredondarGeom(g, casas)) };
  return { type: geom.type, coordinates: anda(geom.coordinates) };
}

/** Simplifica uma linha (Douglas-Peucker), com tolerância na unidade das coordenadas. */
export function simplificarLinha(pts, tol) {
  if (pts.length < 3) return pts;
  const manter = new Uint8Array(pts.length);
  manter[0] = manter[pts.length - 1] = 1;
  const pilha = [[0, pts.length - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, comp = Math.hypot(dx, dy);
    let maior = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      // anel fechado: os extremos coincidem, então mede a distância ao ponto inicial
      const d = comp < 1e-12 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / comp;
      if (d > maior) { maior = d; idx = i; }
    }
    if (maior > tol) { manter[idx] = 1; pilha.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => manter[i]);
}

/** Simplifica Polygon ou MultiPolygon; anéis que degeneram são descartados. */
export function simplificarGeom(geom, tol) {
  const anel = (a) => { const s = simplificarLinha(a, tol); return s.length >= 4 ? s : null; };
  const poligono = (p) => { const ext = anel(p[0]); return ext ? [ext, ...p.slice(1).map(anel).filter(Boolean)] : null; };
  if (geom.type === 'Polygon') { const p = poligono(geom.coordinates); return p ? { type: 'Polygon', coordinates: p } : geom; }
  if (geom.type === 'MultiPolygon') { const ps = geom.coordinates.map(poligono).filter(Boolean); return ps.length ? { type: 'MultiPolygon', coordinates: ps } : geom; }
  return geom;
}

export const arred = (n, casas = 1) => {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
};

// ---------------------------------------------------------------- ArcGIS do Ibama

export const IBAMA = 'https://pamgia.ibama.gov.br/server/rest/services/01_Publicacoes_Bases';

const metaCache = new Map();

/** Número da primeira camada do serviço, campo de identificação e crédito. */
export async function arcgisMeta(servico) {
  if (metaCache.has(servico)) return metaCache.get(servico);
  const raiz = await buscarJSON(`${IBAMA}/${servico}/FeatureServer?f=json`);
  const camada = raiz.layers?.[0]?.id;
  if (camada === undefined) throw new Error(`serviço ${servico} sem camada`);
  const m = await buscarJSON(`${IBAMA}/${servico}/FeatureServer/${camada}?f=json`);
  const meta = {
    camada,
    campoId: m.objectIdField || m.fields?.find((c) => c.type === 'esriFieldTypeOID')?.name || 'objectid',
    credito: m.copyrightText || '',
    campos: (m.fields || []).map((c) => c.name),
    limite: m.maxRecordCount || 1000,
    endereco: `${IBAMA}/${servico}/FeatureServer/${camada}`,
  };
  metaCache.set(servico, meta);
  return meta;
}

/** Consulta de leitura, paginada, devolvendo todas as feições em GeoJSON (EPSG:4326). */
export async function arcgisConsulta(servico, { where = '1=1', caixa = null, campos = '*', precisao = 5, tolerancia = null } = {}) {
  const meta = await arcgisMeta(servico);
  const pagina = Math.min(meta.limite, 1000);
  const feicoes = [];
  for (let inicio = 0; ; inicio += pagina) {
    const p = new URLSearchParams({
      where,
      outFields: campos,
      outSR: '4326',
      geometryPrecision: String(precisao),
      orderByFields: meta.campoId,
      resultOffset: String(inicio),
      resultRecordCount: String(pagina),
      f: 'geojson',
    });
    if (tolerancia) p.set('maxAllowableOffset', String(tolerancia));
    if (caixa) {
      p.set('geometry', JSON.stringify({ xmin: caixa.oeste, ymin: caixa.sul, xmax: caixa.leste, ymax: caixa.norte, spatialReference: { wkid: 4674 } }));
      p.set('geometryType', 'esriGeometryEnvelope');
      p.set('inSR', '4674');
      p.set('spatialRel', 'esriSpatialRelIntersects');
    }
    const r = await buscarJSON(`${meta.endereco}/query?${p}`);
    if (r.error) throw new Error(`ArcGIS ${servico}: ${r.error.message}`);
    const lote = r.features || [];
    feicoes.push(...lote);
    const passou = r.exceededTransferLimit || r.properties?.exceededTransferLimit;
    if (lote.length < pagina && !passou) break;
    if (!lote.length) break;
  }
  return { feicoes, meta };
}
