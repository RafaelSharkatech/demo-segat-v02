// Funções de geometria sobre GeoJSON, em [longitude, latitude].
// Usadas pela página e pela coleta.

const RAIO_M = 6371008.8;
const rad = (g) => (g * Math.PI) / 180;

// Área no elipsoide WGS-84: a latitude é convertida em latitude autálica e a conta é feita
// na esfera de mesma área. Na esfera comum a área sai cerca de 0,45% maior nesta latitude.
const E2 = 0.00669437999014;
const RAIO_AUTALICO_M = 6371007.1809;
const QA = E2 / 3 + (31 * E2 ** 2) / 180 + (59 * E2 ** 3) / 560;
const QB = (17 * E2 ** 2) / 360 + (61 * E2 ** 3) / 1260;
const QC = (383 * E2 ** 3) / 45360;
const senoAutalico = (latGraus) => {
  const f = rad(latGraus);
  return Math.sin(f - QA * Math.sin(2 * f) + QB * Math.sin(4 * f) - QC * Math.sin(6 * f));
};

/** Lista de polígonos (cada um: [anel externo, ...furos]) de um Polygon ou MultiPolygon. */
export function poligonosDe(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(poligonosDe);
  return [];
}

/** Caixa [oeste, sul, leste, norte] de qualquer geometria. */
export function caixaDe(geom) {
  const c = [Infinity, Infinity, -Infinity, -Infinity];
  for (const v of verticesDe(geom)) {
    if (v[0] < c[0]) c[0] = v[0];
    if (v[1] < c[1]) c[1] = v[1];
    if (v[0] > c[2]) c[2] = v[0];
    if (v[1] > c[3]) c[3] = v[1];
  }
  return c;
}

export function caixasCruzam(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function pontoNaCaixa(x, y, c) {
  return x >= c[0] && x <= c[2] && y >= c[1] && y <= c[3];
}

export function pontoEmAnel(x, y, anel) {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const xi = anel[i][0], yi = anel[i][1], xj = anel[j][0], yj = anel[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Polígono com furos: dentro do anel externo e fora de todos os furos. */
export function pontoEmPoligono(x, y, poligono) {
  if (!pontoEmAnel(x, y, poligono[0])) return false;
  for (let i = 1; i < poligono.length; i++) if (pontoEmAnel(x, y, poligono[i])) return false;
  return true;
}

export function pontoEmGeometria(x, y, geom) {
  for (const p of poligonosDe(geom)) if (pontoEmPoligono(x, y, p)) return true;
  return false;
}

/** Área de um anel no elipsoide, em m². */
function areaAnelM2(anel) {
  let n = anel.length;
  if (n > 1 && anel[0][0] === anel[n - 1][0] && anel[0][1] === anel[n - 1][1]) n--;
  if (n < 3) return 0;
  let soma = 0;
  for (let i = 0; i < n; i++) {
    const ant = anel[(i + n - 1) % n], atual = anel[i], prox = anel[(i + 1) % n];
    soma += (rad(prox[0]) - rad(ant[0])) * senoAutalico(atual[1]);
  }
  return Math.abs((soma * RAIO_AUTALICO_M * RAIO_AUTALICO_M) / 2);
}

/** Área em hectares de Polygon ou MultiPolygon, descontados os furos. */
export function areaHa(geom) {
  let m2 = 0;
  for (const p of poligonosDe(geom)) {
    m2 += areaAnelM2(p[0]);
    for (let i = 1; i < p.length; i++) m2 -= areaAnelM2(p[i]);
  }
  return m2 / 10000;
}

export function distanciaKm(lon1, lat1, lon2, lat2) {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return (2 * RAIO_M * Math.asin(Math.sqrt(a))) / 1000;
}

/** Todos os vértices de uma geometria, como [lon, lat]. */
export function* verticesDe(geom) {
  if (!geom) return;
  if (geom.type === 'Point') { yield geom.coordinates; return; }
  if (geom.type === 'GeometryCollection') { for (const g of geom.geometries) yield* verticesDe(g); return; }
  const anda = function* (v) {
    if (typeof v[0] === 'number') yield v;
    else for (const x of v) yield* anda(x);
  };
  yield* anda(geom.coordinates);
}

/**
 * Área em hectares de um pixel de ladrilho do mapa (Web Mercator) na latitude e no zoom dados.
 * O pixel encolhe com o cosseno da latitude; e, como a projeção do mapa trata a Terra como esfera,
 * no elipsoide WGS-84 ele é um pouco mais curto no sentido norte-sul.
 */
export function haDoPixelDoMapa(latGraus, zoom) {
  const lado = 40075016.685578488 / (256 * 2 ** zoom), f = rad(latGraus), s2 = Math.sin(f) ** 2;
  return ((lado * Math.cos(f)) ** 2 * (1 - E2)) / (1 - E2 * s2) ** 2 / 10000;
}

/** Verdadeiro se os segmentos p1-p2 e p3-p4 se cruzam. */
export function segmentosCruzam(p1, p2, p3, p4) {
  const lado = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = lado(p3, p4, p1), d2 = lado(p3, p4, p2), d3 = lado(p1, p2, p3), d4 = lado(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Verdadeiro se alguma borda de um anel fechado cruza outra borda do mesmo anel. */
export function anelSeCruza(anel) {
  const n = anel.length - 1; // o último ponto repete o primeiro
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // bordas vizinhas pelo fechamento
      if (segmentosCruzam(anel[i], anel[i + 1], anel[j], anel[j + 1])) return true;
    }
  }
  return false;
}

/** Verdadeiro se dois polígonos (ou multipolígonos) têm área em comum: vértice de um dentro do outro, ou bordas que se cruzam. */
export function geometriasCruzam(a, b) {
  if (!a || !b) return false;
  const ca = caixaDe(a), cb = caixaDe(b);
  if (!caixasCruzam(ca, cb)) return false;
  // só o que toca a caixa comum às duas pode cruzar
  const c = [Math.max(ca[0], cb[0]), Math.max(ca[1], cb[1]), Math.min(ca[2], cb[2]), Math.min(ca[3], cb[3])];
  const aneisA = poligonosDe(a).flat(), aneisB = poligonosDe(b).flat();
  for (const anel of aneisA) for (const v of anel) if (pontoNaCaixa(v[0], v[1], c) && pontoEmGeometria(v[0], v[1], b)) return true;
  for (const anel of aneisB) for (const v of anel) if (pontoNaCaixa(v[0], v[1], c) && pontoEmGeometria(v[0], v[1], a)) return true;
  const segmentos = (aneis) => {
    const s = [];
    for (const anel of aneis) {
      for (let i = 1; i < anel.length; i++) {
        const p = anel[i - 1], q = anel[i];
        if (Math.max(p[0], q[0]) < c[0] || Math.min(p[0], q[0]) > c[2] || Math.max(p[1], q[1]) < c[1] || Math.min(p[1], q[1]) > c[3]) continue;
        s.push(p, q);
      }
    }
    return s;
  };
  const sa = segmentos(aneisA), sb = segmentos(aneisB);
  for (let i = 0; i < sa.length; i += 2) for (let j = 0; j < sb.length; j += 2) if (segmentosCruzam(sa[i], sa[i + 1], sb[j], sb[j + 1])) return true;
  return false;
}

/** Um ponto que cai dentro da geometria: centro do maior anel externo, ou um vértice se o centro cair fora. */
export function pontoRepresentativo(geom) {
  if (!geom) return null;
  if (geom.type === 'Point') return geom.coordinates;
  const pols = poligonosDe(geom);
  if (!pols.length) {
    for (const v of verticesDe(geom)) return v;
    return null;
  }
  let maior = pols[0], maiorArea = -1;
  for (const p of pols) {
    const a = areaAnelM2(p[0]);
    if (a > maiorArea) { maiorArea = a; maior = p; }
  }
  const anel = maior[0];
  let sx = 0, sy = 0, n = 0;
  for (const v of anel) { sx += v[0]; sy += v[1]; n++; }
  const c = [sx / n, sy / n];
  return pontoEmPoligono(c[0], c[1], maior) ? c : anel[0];
}
