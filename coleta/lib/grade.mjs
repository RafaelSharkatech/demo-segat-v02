// Grade de pixels na projeção do mapa (Web Mercator), alinhada aos ladrilhos de um nível de zoom.
// Tudo que vira imagem ou contagem de área no índice de queimada é calculado nesta grade.

import { haDoPixelDoMapa } from '../../assets/js/nucleo/geometria.js';

const rad = (g) => (g * Math.PI) / 180;

export const mundo = (z) => 256 * 2 ** z;
export const xDeLon = (lon, z) => ((lon + 180) / 360) * mundo(z);
export const yDeLat = (lat, z) => { const s = Math.sin(rad(lat)); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * mundo(z); };
export const lonDeX = (x, z) => (x / mundo(z)) * 360 - 180;
export const latDeY = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / mundo(z)))) * 180) / Math.PI;

/** Grade que cobre a caixa, no zoom dado. x0, y0: pixel do mundo no canto noroeste; l, a: largura e altura em pixels. */
export function criarGrade(caixa, z) {
  const tx0 = Math.floor(xDeLon(caixa.oeste, z) / 256), tx1 = Math.floor(xDeLon(caixa.leste, z) / 256);
  const ty0 = Math.floor(yDeLat(caixa.norte, z) / 256), ty1 = Math.floor(yDeLat(caixa.sul, z) / 256);
  const g = { z, tx0, ty0, tx1, ty1, x0: tx0 * 256, y0: ty0 * 256, l: (tx1 - tx0 + 1) * 256, a: (ty1 - ty0 + 1) * 256 };
  // pixels cujo centro cai dentro da caixa
  g.cx0 = Math.max(0, Math.ceil(xDeLon(caixa.oeste, z) - g.x0 - 0.5));
  g.cx1 = Math.min(g.l - 1, Math.floor(xDeLon(caixa.leste, z) - g.x0 - 0.5));
  g.cy0 = Math.max(0, Math.ceil(yDeLat(caixa.norte, z) - g.y0 - 0.5));
  g.cy1 = Math.min(g.a - 1, Math.floor(yDeLat(caixa.sul, z) - g.y0 - 0.5));
  g.lon = (px) => lonDeX(g.x0 + px + 0.5, z);
  g.lat = (py) => latDeY(g.y0 + py + 0.5, z);
  g.px = (lon) => xDeLon(lon, z) - g.x0;
  g.py = (lat) => yDeLat(lat, z) - g.y0;
  // área de um pixel em hectares, por linha
  g.haPorLinha = new Float64Array(g.a);
  for (let y = 0; y < g.a; y++) g.haPorLinha[y] = haDoPixelDoMapa(g.lat(y), z);
  return g;
}

/**
 * Percorre os pixels cujo centro cai dentro de um Polygon ou MultiPolygon (regra par-ímpar, furos descontados).
 * Chama fn(y, xInicial, xFinal) para cada trecho de linha, com os extremos incluídos.
 */
export function preencher(grade, geom, fn) {
  const poligonos = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  for (const pol of poligonos) {
    const arestas = [];
    let ymin = Infinity, ymax = -Infinity;
    for (const anel of pol) {
      let ax = grade.px(anel[0][0]), ay = grade.py(anel[0][1]);
      for (let i = 1; i < anel.length; i++) {
        const bx = grade.px(anel[i][0]), by = grade.py(anel[i][1]);
        if (ay !== by) { arestas.push(ay < by ? [ay, by, ax, (bx - ax) / (by - ay)] : [by, ay, bx, (ax - bx) / (ay - by)]); ymin = Math.min(ymin, ay, by); ymax = Math.max(ymax, ay, by); }
        ax = bx; ay = by;
      }
    }
    if (!arestas.length) continue;
    arestas.sort((p, q) => p[0] - q[0]);
    const y0 = Math.max(0, Math.ceil(ymin - 0.5)), y1 = Math.min(grade.a - 1, Math.floor(ymax - 0.5));
    let inicio = 0;
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5, xs = [];
      // as arestas estão em ordem de início; pula as primeiras que já terminaram acima desta linha
      while (inicio < arestas.length && arestas[inicio][1] <= yc) inicio++;
      for (let i = inicio; i < arestas.length; i++) {
        const e = arestas[i];
        if (e[0] > yc) break;
        if (e[1] > yc) xs.push(e[2] + (yc - e[0]) * e[3]);
      }
      if (xs.length < 2) continue;
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(grade.l - 1, Math.floor(xs[k + 1] - 0.5));
        if (xa <= xb) fn(y, xa, xb);
      }
    }
  }
}
