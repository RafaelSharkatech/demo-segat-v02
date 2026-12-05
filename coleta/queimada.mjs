// Índice espectral de queimada (dNBR) e imagens Sentinel-2 do recorte. Roda sob comando, não a cada coleta:
//   node queimada.mjs              usa as cenas já escolhidas (dados/<recorte>/queimada/cenas.json), ou busca se não houver
//   node queimada.mjs --nova-busca refaz a escolha das cenas
//   node queimada.mjs --so-cenas   só escolhe e lista as cenas
// CACHE_CENAS=<pasta> guarda as bandas lidas, para repetir o cálculo sem baixar de novo.
//
// Método: para cada pixel, NBR = (B8A − B12) / (B8A + B12) antes e depois; dNBR = NBR antes − NBR depois.
// Conta como queimado o pixel com dNBR no limiar ou acima, válido nas duas datas e com foco de calor
// de satélite de órbita polar a até o raio configurado, entre as duas datas. Se a configuração pedir, o pixel
// também precisa ser vegetação na imagem de antes: solo que já estava exposto não conta como vegetação queimada.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fromUrl } from 'geotiff';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import proj4 from 'proj4';
import { lerCSV } from './fontes/focos.mjs';
import { criarGrade, preencher } from './lib/grade.mjs';
import { carregarRecorte, registrar } from './lib/recorte.mjs';
import { agoraISO, arred, buscar, gravarJSON, lerJSON } from './lib/util.mjs';

const STAC = 'https://earth-search.aws.element84.com/v1/search';
const LADO = 5490; // pixels de 20 m por quadro
// máscara de cena (SCL): 0 sem dado, 1 saturado, 2 área escura, 3 sombra de nuvem, 4 vegetação, 5 sem vegetação,
// 6 água, 7 não classificado, 8 e 9 nuvem, 10 cirro, 11 neve
const VALIDO_ANTES = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0];
const VALIDO_DEPOIS = [0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 0, 0]; // cicatriz recente pode sair como "água" ou "área escura"
const LIMPO = [0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 0, 1];         // para as imagens: sem nuvem nem sombra
const CL = { SEM_DADO: 0, VALIDO: 1, Q1: 2, Q2: 3, Q3: 4, SEM_FOCO: 5, AGUA: 6, SEM_VEGETACAO: 7, FORA: 255 };
const ehValido = (c) => (c >= CL.VALIDO && c <= CL.SEM_FOCO) || c === CL.SEM_VEGETACAO;

const args = new Set(process.argv.slice(2));
const recorte = await carregarRecorte();
const { cfg } = recorte;
const q = cfg.queimada;
const pastaQ = recorte.arquivo('queimada');
const cache = process.env.CACHE_CENAS || null;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ------------------------------------------------------------------ escolha das cenas

async function buscarCenas() {
  const c = cfg.caixa;
  const itens = [];
  for (const periodo of ['antes', 'depois']) {
    let corpo = { collections: ['sentinel-2-l2a'], bbox: [c.oeste, c.sul, c.leste, c.norte], datetime: `${q[periodo].de}T00:00:00Z/${q[periodo].ate}T23:59:59Z`, limit: 200 };
    let url = STAC;
    for (let pagina = 0; pagina < 20 && url; pagina++) {
      const j = await (await buscar(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })).json();
      for (const f of j.features || []) itens.push({ periodo, f });
      const prox = (j.links || []).find((l) => l.rel === 'next');
      url = prox?.href || null; corpo = prox?.body || corpo;
    }
  }
  const quadros = {};
  for (const { periodo, f } of itens) {
    const p = f.properties, a = f.assets;
    const quadro = String(p['grid:code'] || '').replace('MGRS-', '');
    const t = a.nir08['proj:transform'];
    if (!quadro || !t) continue;
    (quadros[quadro] ||= { epsg: p['proj:epsg'] || Number(String(p['proj:code'] || '').replace('EPSG:', '')), origem: [t[2], t[5]], passo: t[0], antes: [], depois: [] })[periodo].push({
      id: f.id, data: p.datetime.slice(0, 10), nuvem: arred(p['eo:cloud_cover'], 1), sem_dado: arred(p['s2:nodata_pixel_percentage'] ?? 0, 1),
      orbita: p['sat:relative_orbit'] ?? `sd${Math.round((p['s2:nodata_pixel_percentage'] ?? 0) / 20)}`, satelite: p.platform, versao: p['s2:processing_baseline'],
      deslocamento_ja_aplicado: p['earthsearch:boa_offset_applied'] === true,
      bandas: { nir08: a.nir08.href, swir22: a.swir22.href, scl: a.scl.href, red: a.red.href, visual: a.visual.href },
    });
  }
  // por quadro e período: a melhor cena de cada órbita primeiro (para cobrir as faixas sem dado), depois as seguintes
  const nota = (c) => (100 - c.sem_dado) * (100 - c.nuvem);
  for (const [nome, qd] of Object.entries(quadros)) {
    for (const periodo of ['antes', 'depois']) {
      const porOrbita = new Map();
      for (const c of qd[periodo].filter((x) => x.nuvem <= q.nuvem_maxima && x.sem_dado < 99).sort((x, y) => nota(y) - nota(x))) {
        if (!porOrbita.has(c.orbita)) porOrbita.set(c.orbita, []);
        porOrbita.get(c.orbita).push(c);
      }
      const filas = [...porOrbita.values()], escolhidas = [];
      for (let rodada = 0; escolhidas.length < q.cenas_por_quadro[periodo] && filas.some((f) => f.length > rodada); rodada++) {
        for (const f of filas) if (f[rodada] && escolhidas.length < q.cenas_por_quadro[periodo]) escolhidas.push(f[rodada]);
      }
      qd[periodo] = escolhidas;
    }
    if (!qd.antes.length || !qd.depois.length) { log(`quadro ${nome}: sem cena em um dos períodos; fica fora`); delete quadros[nome]; }
  }
  return { escolhido_em: agoraISO(), criterio: `até ${q.cenas_por_quadro.antes} cenas antes e ${q.cenas_por_quadro.depois} depois por quadro, nuvem de até ${q.nuvem_maxima}%, a melhor de cada órbita primeiro`, quadros };
}

let cenas = args.has('--nova-busca') ? null : await lerJSON(join(pastaQ, 'cenas.json'));
if (!cenas) { cenas = await buscarCenas(); await gravarJSON(join(pastaQ, 'cenas.json'), cenas, { legivel: true }); }
for (const [nome, qd] of Object.entries(cenas.quadros)) {
  for (const p of ['antes', 'depois']) log(`${nome} ${p}:`, qd[p].map((c) => `${c.data.slice(5)} ${c.satelite?.slice(-2) || ''} nuvem ${c.nuvem}% sem dado ${c.sem_dado}%`).join(' | '));
}
const todas = Object.values(cenas.quadros).flatMap((qd) => [...qd.antes, ...qd.depois]);
if (todas.some((c) => !c.deslocamento_ja_aplicado)) throw new Error('há cena sem o deslocamento de refletância já aplicado; o cálculo supõe valor = refletância × 10000');
if (args.has('--so-cenas')) process.exit(0);

// ------------------------------------------------------------------ leitura das bandas

/**
 * Cena com faixa sem dado pode vir em arquivo esparso: os blocos vazios não existem, e a leitura da imagem inteira falha.
 * Aqui a imagem é lida bloco a bloco; bloco vazio ou ilegível fica com zero, que é o valor de "sem dado".
 */
async function lerPorBlocos(img, Tipo) {
  const l = img.getWidth(), a = img.getHeight(), bl = img.getTileWidth(), ba = img.getTileHeight(), amostras = img.getSamplesPerPixel();
  const saida = new Tipo(l * a * amostras);
  const nx = Math.ceil(l / bl), ny = Math.ceil(a / ba);
  const tamanhos = img.fileDirectory.TileByteCounts;
  const blocos = [];
  for (let by = 0; by < ny; by++) for (let bx = 0; bx < nx; bx++) if (!(tamanhos && tamanhos.length === nx * ny && tamanhos[by * nx + bx] === 0)) blocos.push([bx, by]);
  let lidos = 0;
  for (let i = 0; i < blocos.length; i += 8) {
    await Promise.all(blocos.slice(i, i + 8).map(async ([bx, by]) => {
      const x0 = bx * bl, y0 = by * ba, x1 = Math.min(l, x0 + bl), y1 = Math.min(a, y0 + ba);
      let parte;
      try { parte = await img.readRasters({ window: [x0, y0, x1, y1], interleave: true }); } catch { return; }
      const larg = (x1 - x0) * amostras;
      for (let y = y0; y < y1; y++) saida.set(parte.subarray((y - y0) * larg, (y - y0 + 1) * larg), (y * l + x0) * amostras);
      lidos++;
    }));
  }
  if (!lidos) throw new Error('nenhum bloco legível');
  return saida;
}

async function lerBanda(cena, banda, nivel) {
  const arq = cache && join(cache, `${cena.id}-${banda}-${nivel}.bin`);
  const Tipo = banda === 'scl' || banda === 'visual' ? Uint8Array : Uint16Array;
  if (arq && existsSync(arq)) { const b = await readFile(arq); return new Tipo(b.buffer, b.byteOffset, b.byteLength / Tipo.BYTES_PER_ELEMENT); }
  let ultimo;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    try {
      const tiff = await fromUrl(cena.bandas[banda]);
      const img = await tiff.getImage(nivel);
      if (img.getWidth() !== LADO) throw new Error(`${banda} nível ${nivel} com ${img.getWidth()} px de lado; esperado ${LADO}`);
      let dado;
      try { dado = await img.readRasters({ interleave: true }); } catch { dado = await lerPorBlocos(img, Tipo); }
      if (arq) { await mkdir(cache, { recursive: true }); await writeFile(arq, Buffer.from(dado.buffer, dado.byteOffset, dado.byteLength)); }
      return dado;
    } catch (e) { ultimo = e; await new Promise((r) => setTimeout(r, 3000 * (tentativa + 1))); }
  }
  throw new Error(`falha ao ler ${banda} de ${cena.id}: ${ultimo.message}`);
}
/** Bandas de uma cena na grade de 20 m do quadro: B8A, B12 e máscara no nível 0; vermelho e cor natural no nível de 20 m. */
const lerCena = async (cena) => {
  const [nir, swir, scl, red, visual] = await Promise.all([lerBanda(cena, 'nir08', 0), lerBanda(cena, 'swir22', 0), lerBanda(cena, 'scl', 0), lerBanda(cena, 'red', 1), lerBanda(cena, 'visual', 1)]);
  return { nir, swir, scl, red, visual };
};

// ------------------------------------------------------------------ grades e focos

const G = criarGrade(cfg.caixa, q.zoom_indice);            // índice
const fator = 2 ** (q.zoom_indice - q.zoom_imagem);
if (fator !== 2) throw new Error('as imagens são geradas um nível de zoom abaixo do índice');
const L2 = G.l / 2, A2 = G.a / 2;                          // imagens
log(`grade do índice: ${G.l} × ${G.a} px no zoom ${G.z} (${arred(G.haPorLinha[G.a >> 1] * 10000, 0)} m² por pixel no meio)`);

const datasAntes = Object.values(cenas.quadros).flatMap((qd) => qd.antes.map((c) => c.data)).sort();
const datasDepois = Object.values(cenas.quadros).flatMap((qd) => qd.depois.map((c) => c.data)).sort();
const periodo = { antes: [datasAntes[0], datasAntes.at(-1)], depois: [datasDepois[0], datasDepois.at(-1)] };

/** Marca os pixels a até o raio de um foco de órbita polar ocorrido entre a primeira cena "antes" e a última "depois". */
async function focosProximos() {
  const perto = new Uint8Array(G.l * G.a);
  const geo = new Set(cfg.focos.geoestacionarios);
  const t0 = Date.parse(`${periodo.antes[0]}T00:00:00Z`), t1 = Date.parse(`${periodo.depois[1]}T23:59:59Z`);
  const raioM = q.raio_foco_km * 1000, lado = 40075016.685578488 / (256 * 2 ** G.z);
  let n = 0;
  const meses = [];
  for (let d = new Date(Date.UTC(+periodo.antes[0].slice(0, 4), +periodo.antes[0].slice(5, 7) - 1, 1)); d.getTime() <= t1; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) meses.push(d.toISOString().slice(0, 7).replace('-', ''));
  const origem = [];
  for (const mes of meses) {
    const url = `https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/mensal/Brasil/focos_mensal_br_${mes}.csv`;
    await lerCSV(url, cfg.caixa, (f) => {
      if (geo.has(f.sat)) return;
      const t = Date.parse(f.quando.replace(' ', 'T') + 'Z');
      if (!(t >= t0 && t <= t1)) return;
      n++;
      const cx = G.px(f.lon), cy = G.py(f.lat), r = raioM / (lado * Math.cos((f.lat * Math.PI) / 180));
      for (let y = Math.max(0, Math.ceil(cy - r - 0.5)); y <= Math.min(G.a - 1, Math.floor(cy + r - 0.5)); y++) {
        const dx = Math.sqrt(r * r - (y + 0.5 - cy) ** 2);
        const xa = Math.max(0, Math.ceil(cx - dx - 0.5)), xb = Math.min(G.l - 1, Math.floor(cx + dx - 0.5));
        if (xa <= xb) perto.fill(1, y * G.l + xa, y * G.l + xb + 1);
      }
    });
    origem.push(url);
    log(`focos de ${mes}: acumulado ${n}`);
  }
  return { perto, n, origem };
}

// ------------------------------------------------------------------ composição por quadro

const classe = new Uint8Array(G.l * G.a).fill(CL.FORA);
for (let y = G.cy0; y <= G.cy1; y++) classe.fill(CL.SEM_DADO, y * G.l + G.cx0, y * G.l + G.cx1 + 1);
const imagens = {}, feito = {};
for (const p of ['antes', 'depois']) { imagens[p] = { natural: new Uint8Array(L2 * A2 * 3), falsa: new Uint8Array(L2 * A2 * 3) }; feito[p] = new Uint8Array(L2 * A2); }
// falsa cor: vermelho = B12, verde = B8A, azul = B04, cada uma esticada até um teto de refletância
const ESTICA = { swir: 3500, nir: 5000, red: 2000 };
const TABELA = Object.fromEntries(Object.entries(ESTICA).map(([k, teto]) => { const t = new Uint8Array(65536); for (let v = 0; v < 65536; v++) t[v] = Math.round(255 * Math.min(1, v / teto) ** (1 / 1.5)); return [k, t]; }));

// cor natural: a composição do Copernicus é escura sobre floresta; uma curva de brilho fixa clareia sem estourar
const CLAREIA = new Uint8Array(256); for (let v = 0; v < 256; v++) CLAREIA[v] = Math.max(1, Math.round(255 * (v / 255) ** (1 / 1.4)));

const { perto, n: nFocos, origem: origemFocos } = await focosProximos();
const [t1, t2, t3] = q.classes_dnbr;

for (const [nome, qd] of Object.entries(cenas.quadros)) {
  proj4.defs(`EPSG:${qd.epsg}`, `+proj=utm +zone=${qd.epsg % 100} ${qd.epsg >= 32700 ? '+south ' : ''}+datum=WGS84 +units=m +no_defs`);
  const paraUTM = proj4('EPSG:4326', `EPSG:${qd.epsg}`).forward, paraGeo = proj4(`EPSG:${qd.epsg}`, 'EPSG:4326').forward;
  const [E0, N0] = qd.origem, passo = qd.passo;
  // janela do quadro na grade, limitada à caixa do recorte
  let wx0 = Infinity, wy0 = Infinity, wx1 = -Infinity, wy1 = -Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const [lon, lat] = paraGeo([E0 + (i / 8) * LADO * passo, N0 - (j / 8) * LADO * passo]);
    wx0 = Math.min(wx0, G.px(lon)); wx1 = Math.max(wx1, G.px(lon)); wy0 = Math.min(wy0, G.py(lat)); wy1 = Math.max(wy1, G.py(lat));
  }
  wx0 = Math.max(G.cx0, Math.floor(wx0)) & ~1; wy0 = Math.max(G.cy0, Math.floor(wy0)) & ~1;
  wx1 = Math.min(G.cx1, Math.ceil(wx1)) | 1; wy1 = Math.min(G.cy1, Math.ceil(wy1)) | 1;
  if (wx1 >= G.l) wx1 = G.l - 1; if (wy1 >= G.a) wy1 = G.a - 1;
  const wl = wx1 - wx0 + 1, wa = wy1 - wy0 + 1;
  if (wl <= 0 || wa <= 0) { log(`quadro ${nome}: fora da caixa`); continue; }
  log(`quadro ${nome}: janela ${wl} × ${wa} px`);

  // para cada pixel da janela, o índice do pixel de 20 m do quadro (ou -1). A conversão exata é feita a cada 64 px e interpolada.
  const idx = new Int32Array(wl * wa).fill(-1);
  const P = 64, nx = Math.ceil(wl / P) + 1, ny = Math.ceil(wa / P) + 1;
  const nE = new Float64Array(nx * ny), nN = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [e, n] = paraUTM([G.lon(wx0 + i * P), G.lat(wy0 + j * P)]); nE[j * nx + i] = e; nN[j * nx + i] = n; }
  for (let y = 0; y < wa; y++) {
    const j = Math.floor(y / P), fy = (y - j * P) / P;
    for (let x = 0; x < wl; x++) {
      const i = Math.floor(x / P), fx = (x - i * P) / P, a = j * nx + i;
      const e = (nE[a] * (1 - fx) + nE[a + 1] * fx) * (1 - fy) + (nE[a + nx] * (1 - fx) + nE[a + nx + 1] * fx) * fy;
      const n = (nN[a] * (1 - fx) + nN[a + 1] * fx) * (1 - fy) + (nN[a + nx] * (1 - fx) + nN[a + nx + 1] * fx) * fy;
      const col = Math.floor((e - E0) / passo), lin = Math.floor((N0 - n) / passo);
      if (col >= 0 && col < LADO && lin >= 0 && lin < LADO) idx[y * wl + x] = lin * LADO + col;
    }
  }

  const banda = { antes: { nir: new Uint16Array(wl * wa), swir: new Uint16Array(wl * wa), ok: new Uint8Array(wl * wa) }, depois: { nir: new Uint16Array(wl * wa), swir: new Uint16Array(wl * wa), ok: new Uint8Array(wl * wa) } };
  for (const p of ['antes', 'depois']) {
    const valido = p === 'antes' ? VALIDO_ANTES : VALIDO_DEPOIS, b = banda[p];
    for (const cena of qd[p]) {
      const t0 = Date.now();
      const c = await lerCena(cena);
      // índice: primeiro pixel válido entre as cenas, na ordem da escolha
      let novos = 0;
      for (let k = 0; k < idx.length; k++) {
        if (b.ok[k]) continue;
        const i = idx[k]; if (i < 0) continue;
        const s = c.scl[i];
        if (p === 'antes' && s === 6) { b.ok[k] = 2; novos++; continue; } // água antes do fogo: fica fora do índice
        if (!valido[s] || c.nir[i] + c.swir[i] === 0) continue;
        b.nir[k] = c.nir[i]; b.swir[k] = c.swir[i]; b.ok[k] = s === 4 ? 1 : 3; novos++; // 1: vegetação; 3: válido sem vegetação
      }
      // imagens: cada pixel é a média de 2 × 2 pixels da grade do índice; pixel limpo tem prioridade sobre pixel com nuvem
      const nat = imagens[p].natural, fal = imagens[p].falsa, f = feito[p];
      for (let y = 0; y < wa; y += 2) {
        for (let x = 0; x < wl; x += 2) {
          const d = ((wy0 + y) >> 1) * L2 + ((wx0 + x) >> 1);
          if (f[d] === 2) continue;
          let nd = 0, nl = 0, r = 0, g = 0, bl = 0, sw = 0, ni = 0, re = 0;
          for (const k of [y * wl + x, y * wl + x + 1, (y + 1) * wl + x, (y + 1) * wl + x + 1]) {
            const i = idx[k]; if (i < 0) continue;
            const s = c.scl[i]; if (s === 0) continue;
            nd++; if (LIMPO[s]) nl++;
            r += c.visual[i * 3]; g += c.visual[i * 3 + 1]; bl += c.visual[i * 3 + 2]; sw += c.swir[i]; ni += c.nir[i]; re += c.red[i];
          }
          if (!nd) continue;
          const estado = nl === 4 ? 2 : 1;
          if (estado <= f[d]) continue;
          nat[d * 3] = CLAREIA[Math.round(r / nd)]; nat[d * 3 + 1] = CLAREIA[Math.round(g / nd)]; nat[d * 3 + 2] = CLAREIA[Math.round(bl / nd)];
          fal[d * 3] = Math.max(1, TABELA.swir[Math.round(sw / nd)]); fal[d * 3 + 1] = Math.max(1, TABELA.nir[Math.round(ni / nd)]); fal[d * 3 + 2] = Math.max(1, TABELA.red[Math.round(re / nd)]);
          f[d] = estado;
        }
      }
      log(`  ${p} ${cena.id}: ${novos} pixels novos no índice · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  }

  // classe de cada pixel; onde dois quadros se sobrepõem vale o primeiro que tiver dado
  const A = banda.antes, D = banda.depois;
  for (let y = 0; y < wa; y++) {
    for (let x = 0; x < wl; x++) {
      const k = y * wl + x, g = (wy0 + y) * G.l + wx0 + x;
      if (classe[g] !== CL.SEM_DADO) continue;
      if (A.ok[k] === 2) { classe[g] = CL.AGUA; continue; }
      if (!A.ok[k] || !D.ok[k]) continue;
      const d = (A.nir[k] - A.swir[k]) / (A.nir[k] + A.swir[k]) - (D.nir[k] - D.swir[k]) / (D.nir[k] + D.swir[k]);
      classe[g] = d < t1 ? CL.VALIDO : !perto[g] ? CL.SEM_FOCO : q.exigir_vegetacao_antes && A.ok[k] !== 1 ? CL.SEM_VEGETACAO : d >= t3 ? CL.Q3 : d >= t2 ? CL.Q2 : CL.Q1;
    }
  }
}

// ------------------------------------------------------------------ contagens por município, área crítica e embargo

const mun = new Uint8Array(G.l * G.a).fill(255), areasBits = new Uint8Array(G.l * G.a), emb = new Uint8Array(G.l * G.a);
const municipios = await lerJSON(recorte.arquivo('limites', 'municipios.geojson'));
const criticas = await lerJSON(recorte.arquivo('limites', 'areas-criticas.geojson'));
cfg.municipios.forEach((m, i) => { const f = municipios.features.find((x) => String(x.properties.codigo) === String(m.codigo)); if (f) preencher(G, f.geometry, (y, xa, xb) => mun.fill(i, y * G.l + xa, y * G.l + xb + 1)); });
cfg.areas_criticas.forEach((a, i) => { const f = criticas.features.find((x) => x.properties.id === a.id); if (f) preencher(G, f.geometry, (y, xa, xb) => { for (let x = xa; x <= xb; x++) areasBits[y * G.l + x] |= 1 << i; }); });

// embargo lavrado antes da primeira imagem "antes" (bit 1) ou a partir dela (bit 2), e a conta por termo
const corteEmbargo = periodo.antes[0];
const porTermo = {};
for (const arq of ['embargos-crise.geojson', 'embargos-anteriores.geojson']) {
  for (const f of (await lerJSON(recorte.arquivo(arq)))?.features || []) {
    const p = f.properties;
    if (p.sem_poligono || !p.data) continue;
    const bit = p.data < corteEmbargo ? 1 : 2;
    let queimada = 0, valida = 0, total = 0;
    preencher(G, f.geometry, (y, xa, xb) => {
      const ha = G.haPorLinha[y];
      for (let x = xa; x <= xb; x++) {
        const g = y * G.l + x, c = classe[g];
        if (c === CL.FORA) continue;
        emb[g] |= bit; total += ha;
        if (ehValido(c)) valida += ha;
        if (c >= CL.Q1 && c <= CL.Q3) queimada += ha;
      }
    });
    if (total > 0) porTermo[p.chave] = [arred(queimada, 2), arred(valida, 2), arred(total, 2)];
  }
}

const nova = () => ({ total_ha: 0, valida_ha: 0, sem_dado_ha: 0, agua_ha: 0, queimada_ha: 0, por_classe_ha: [0, 0, 0], indice_alto_sem_foco_ha: 0, indice_alto_sem_vegetacao_antes_ha: 0, queimada_em_embargo_anterior_ha: 0, queimada_em_embargo_posterior_ha: 0, embargo_anterior_valida_ha: 0, embargo_posterior_valida_ha: 0 });
const unidades = { recorte: nova(), municipios: cfg.municipios.map(nova), areas: cfg.areas_criticas.map(nova) };
for (let y = G.cy0; y <= G.cy1; y++) {
  const ha = G.haPorLinha[y];
  for (let x = G.cx0; x <= G.cx1; x++) {
    const g = y * G.l + x, m = mun[g], a = areasBits[g];
    if (m === 255 && !a) continue;
    const c = classe[g], e = emb[g];
    const soma = (u) => {
      u.total_ha += ha;
      if (c === CL.SEM_DADO) u.sem_dado_ha += ha;
      else if (c === CL.AGUA) u.agua_ha += ha;
      else {
        u.valida_ha += ha;
        if (e & 1) u.embargo_anterior_valida_ha += ha; else if (e & 2) u.embargo_posterior_valida_ha += ha;
        if (c === CL.SEM_FOCO) u.indice_alto_sem_foco_ha += ha;
        else if (c === CL.SEM_VEGETACAO) u.indice_alto_sem_vegetacao_antes_ha += ha;
        else if (c >= CL.Q1) {
          u.queimada_ha += ha; u.por_classe_ha[c - CL.Q1] += ha;
          if (e & 1) u.queimada_em_embargo_anterior_ha += ha; else if (e & 2) u.queimada_em_embargo_posterior_ha += ha;
        }
      }
    };
    soma(unidades.recorte);
    if (m !== 255) soma(unidades.municipios[m]);
    for (let i = 0; i < cfg.areas_criticas.length; i++) if (a & (1 << i)) soma(unidades.areas[i]);
  }
}
// Conferência com um produto de referência: as cicatrizes de incêndio florestal do DETER (INPE) detectadas depois das imagens "antes".
// Não é validação: o DETER mapeia cicatriz em floresta, com outro sensor e outra área mínima.
const cicatrizes = { poligonos: 0, na_grade_ha: 0, valida_ha: 0, queimada_ha: 0, indice_alto_sem_foco_ha: 0, indice_alto_sem_vegetacao_antes_ha: 0, de: periodo.antes[1], ate: periodo.depois[1] };
for (const f of (await lerJSON(recorte.arquivo('deter.geojson')))?.features || []) {
  const p = f.properties;
  if (p.classe !== 'CICATRIZ_DE_QUEIMADA' || !(p.data > cicatrizes.de && p.data <= cicatrizes.ate)) continue;
  cicatrizes.poligonos++;
  preencher(G, f.geometry, (y, xa, xb) => {
    const ha = G.haPorLinha[y];
    for (let x = xa; x <= xb; x++) {
      const c = classe[y * G.l + x];
      if (c === CL.FORA) continue;
      cicatrizes.na_grade_ha += ha;
      if (ehValido(c)) cicatrizes.valida_ha += ha;
      if (c >= CL.Q1 && c <= CL.Q3) cicatrizes.queimada_ha += ha; else if (c === CL.SEM_FOCO) cicatrizes.indice_alto_sem_foco_ha += ha; else if (c === CL.SEM_VEGETACAO) cicatrizes.indice_alto_sem_vegetacao_antes_ha += ha;
    }
  });
}
for (const k of ['na_grade_ha', 'valida_ha', 'queimada_ha', 'indice_alto_sem_foco_ha', 'indice_alto_sem_vegetacao_antes_ha']) cicatrizes[k] = arred(cicatrizes[k], 1);

// para os testes: a grade de classes inteira, fora do repositório
if (cache) await writeFile(join(cache, `classes-z${G.z}-${G.l}x${G.a}.bin`), classe);

const arruma = (u) => { for (const k of Object.keys(u)) u[k] = Array.isArray(u[k]) ? u[k].map((v) => arred(v, 1)) : arred(u[k], 1); return u; };

// ------------------------------------------------------------------ ladrilhos

const COR = { [CL.Q1]: [255, 196, 0, 235], [CL.Q2]: [255, 106, 0, 240], [CL.Q3]: [214, 0, 110, 245], [CL.SEM_DADO]: [150, 156, 152, 110] };
const VAZIO = PNG.sync.write(Object.assign(new PNG({ width: 256, height: 256 }), { data: Buffer.alloc(256 * 256 * 4) }), { colorType: 6 });
let nMascara = 0, bytesMascara = 0;
await rm(join(pastaQ, 'mascara'), { recursive: true, force: true });
for (let z = G.z; z >= q.zoom_minimo; z--) {
  const f = 2 ** (G.z - z);
  for (let ty = G.ty0 >> (G.z - z); ty <= G.ty1 >> (G.z - z); ty++) {
    for (let tx = G.tx0 >> (G.z - z); tx <= G.tx1 >> (G.z - z); tx++) {
      const dado = Buffer.alloc(256 * 256 * 4);
      let tem = false;
      for (let py = 0; py < 256; py++) {
        for (let px = 0; px < 256; px++) {
          // bloco f × f da grade do índice que este pixel cobre
          const gx = (tx * 256 + px) * f - G.x0, gy = (ty * 256 + py) * f - G.y0;
          let maior = 0, queimados = 0, semDado = 0, n = 0;
          for (let dy = 0; dy < f; dy++) {
            const yy = gy + dy; if (yy < 0 || yy >= G.a) continue;
            for (let dx = 0; dx < f; dx++) {
              const xx = gx + dx; if (xx < 0 || xx >= G.l) continue;
              const c = classe[yy * G.l + xx];
              if (c === CL.FORA) continue;
              n++;
              if (c >= CL.Q1 && c <= CL.Q3) { queimados++; if (c > maior) maior = c; } else if (c === CL.SEM_DADO) semDado++;
            }
          }
          if (!n) continue;
          let cor = null, alfa = 1;
          if (queimados) { cor = COR[maior]; alfa = f === 1 ? 1 : Math.min(1, 0.3 + 0.7 * Math.sqrt(queimados / n)); } else if (semDado * 2 > n) cor = COR[CL.SEM_DADO];
          if (!cor) continue;
          const o = (py * 256 + px) * 4;
          dado[o] = cor[0]; dado[o + 1] = cor[1]; dado[o + 2] = cor[2]; dado[o + 3] = Math.round(cor[3] * alfa);
          tem = true;
        }
      }
      const png = tem ? PNG.sync.write(Object.assign(new PNG({ width: 256, height: 256 }), { data: dado }), { colorType: 6 }) : VAZIO;
      const pasta = join(pastaQ, 'mascara', String(z), String(tx));
      await mkdir(pasta, { recursive: true });
      await writeFile(join(pasta, `${ty}.png`), png);
      nMascara++; bytesMascara += png.length;
    }
  }
  log(`máscara, zoom ${z}: acumulado ${nMascara} ladrilhos, ${(bytesMascara / 1048576).toFixed(1)} MB`);
}

const pastaImg = recorte.arquivo('imagens');
await rm(pastaImg, { recursive: true, force: true });
const tamanhoImg = {};
for (const p of ['antes', 'depois']) {
  for (const tipo of ['natural', 'falsa']) {
    let nivel = { l: L2, a: A2, d: imagens[p][tipo] }, n = 0, bytes = 0;
    for (let z = q.zoom_imagem; z >= q.zoom_minimo; z--) {
      const dz = G.z - z, ox = G.x0 >> dz, oy = G.y0 >> dz; // canto da grade neste zoom
      // ladrilhos que tocam a caixa: todos são gravados, mesmo sem dado, para a página não pedir arquivo que não existe
      const faixaX = [(G.x0 + G.cx0) >> (dz + 8), (G.x0 + G.cx1) >> (dz + 8)], faixaY = [(G.y0 + G.cy0) >> (dz + 8), (G.y0 + G.cy1) >> (dz + 8)];
      for (let ty = G.ty0 >> dz; ty <= G.ty1 >> dz; ty++) {
        for (let tx = G.tx0 >> dz; tx <= G.tx1 >> dz; tx++) {
          const rgba = Buffer.alloc(256 * 256 * 4, 255);
          let tem = false;
          for (let py = 0; py < 256; py++) {
            const yy = ty * 256 + py - oy; if (yy < 0 || yy >= nivel.a) { rgba.fill(0, py * 1024, py * 1024 + 1024); continue; }
            for (let px = 0; px < 256; px++) {
              const xx = tx * 256 + px - ox, o = (py * 256 + px) * 4;
              if (xx < 0 || xx >= nivel.l) { rgba[o] = rgba[o + 1] = rgba[o + 2] = 0; continue; }
              const s = (yy * nivel.l + xx) * 3;
              rgba[o] = nivel.d[s]; rgba[o + 1] = nivel.d[s + 1]; rgba[o + 2] = nivel.d[s + 2];
              if (nivel.d[s] | nivel.d[s + 1] | nivel.d[s + 2]) tem = true;
            }
          }
          if (!tem && (tx < faixaX[0] || tx > faixaX[1] || ty < faixaY[0] || ty > faixaY[1])) continue;
          const jpg = jpeg.encode({ data: rgba, width: 256, height: 256 }, 82).data;
          const pasta = join(pastaImg, `${p}-${tipo}`, String(z), String(tx));
          await mkdir(pasta, { recursive: true });
          await writeFile(join(pasta, `${ty}.jpg`), jpg);
          n++; bytes += jpg.length;
        }
      }
      // nível seguinte: média de 2 × 2, ignorando pixel sem dado. A grade pode começar em pixel ímpar do nível de baixo.
      const ox2 = G.x0 >> (dz + 1), oy2 = G.y0 >> (dz + 1);
      const l2 = Math.ceil((ox + nivel.l) / 2) - ox2, a2 = Math.ceil((oy + nivel.a) / 2) - oy2, d2 = new Uint8Array(l2 * a2 * 3);
      for (let y = 0; y < a2; y++) for (let x = 0; x < l2; x++) {
        let r = 0, g = 0, b = 0, k = 0;
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          const sx = (ox2 + x) * 2 + dx - ox, sy = (oy2 + y) * 2 + dy - oy;
          if (sx < 0 || sy < 0 || sx >= nivel.l || sy >= nivel.a) continue;
          const s = (sy * nivel.l + sx) * 3;
          if (!(nivel.d[s] | nivel.d[s + 1] | nivel.d[s + 2])) continue;
          r += nivel.d[s]; g += nivel.d[s + 1]; b += nivel.d[s + 2]; k++;
        }
        if (k) { const o = (y * l2 + x) * 3; d2[o] = Math.max(1, r / k); d2[o + 1] = Math.max(1, g / k); d2[o + 2] = Math.max(1, b / k); }
      }
      nivel = { l: l2, a: a2, d: d2 };
    }
    tamanhoImg[`${p}-${tipo}`] = { ladrilhos: n, mb: arred(bytes / 1048576, 1) };
    log(`imagem ${p}-${tipo}: ${n} ladrilhos, ${(bytes / 1048576).toFixed(1)} MB`);
  }
}

// ------------------------------------------------------------------ resumo e manifesto

const semImagem = (p) => { let n = 0, t = 0; for (let y = G.cy0 >> 1; y <= G.cy1 >> 1; y++) for (let x = G.cx0 >> 1; x <= G.cx1 >> 1; x++) { t++; if (feito[p][y * L2 + x] !== 2) n++; } return arred((100 * n) / t, 1); };
const resumo = {
  recorte: cfg.id, calculado_em: agoraISO(),
  metodo: {
    indice: 'dNBR = NBR antes − NBR depois, com NBR = (B8A − B12) / (B8A + B12), bandas de 20 m do Sentinel-2 L2A',
    regra: `conta como queimado o pixel com dNBR de ${t1} ou mais, válido nas duas datas${q.exigir_vegetacao_antes ? ', classificado como vegetação na imagem de antes' : ''} e com foco de calor de satélite de órbita polar a até ${q.raio_foco_km} km, entre ${periodo.antes[0]} e ${periodo.depois[1]}`,
    classes_dnbr: q.classes_dnbr, raio_foco_km: q.raio_foco_km, exigir_vegetacao_antes: !!q.exigir_vegetacao_antes,
    mascara_de_cena: 'antes: vegetação, sem vegetação, área escura e não classificado; água fica fora. Depois: as mesmas, mais água. Nuvem, sombra de nuvem, cirro e saturado ficam sem dado',
    composicao: 'primeiro pixel válido entre as cenas escolhidas de cada quadro, na ordem da lista',
    grade: `Web Mercator, zoom ${G.z}, pixel de cerca de ${arred(Math.sqrt(G.haPorLinha[G.a >> 1] * 10000), 1)} m`,
    embargo_anterior: `termo com data anterior a ${corteEmbargo}, a primeira imagem "antes"`,
  },
  periodo, focos_usados: nFocos, focos_origem: origemFocos,
  cenas: Object.fromEntries(Object.entries(cenas.quadros).map(([nome, qd]) => [nome, Object.fromEntries(['antes', 'depois'].map((p) => [p, qd[p].map((c) => ({ id: c.id, data: c.data, nuvem: c.nuvem, sem_dado: c.sem_dado }))]))])),
  imagem_com_nuvem_ou_sem_dado_pct: { antes: semImagem('antes'), depois: semImagem('depois') },
  comparacao_com_cicatrizes_do_deter: cicatrizes,
  total: arruma(unidades.recorte),
  municipios: cfg.municipios.map((m, i) => ({ codigo: m.codigo, nome: m.nome, ...arruma(unidades.municipios[i]) })),
  areas: cfg.areas_criticas.map((a, i) => ({ id: a.id, nome: a.nome, ...arruma(unidades.areas[i]) })),
  ladrilhos: { mascara: { zoom: [q.zoom_minimo, G.z], n: nMascara, mb: arred(bytesMascara / 1048576, 1) }, imagens: { zoom: [q.zoom_minimo, q.zoom_imagem], ...tamanhoImg } },
  limites_dos_ladrilhos: { oeste: cfg.caixa.oeste, sul: cfg.caixa.sul, leste: cfg.caixa.leste, norte: cfg.caixa.norte },
};
await gravarJSON(join(pastaQ, 'resumo.json'), resumo, { legivel: true });
await gravarJSON(join(pastaQ, 'embargos.json'), { calculado_em: resumo.calculado_em, campos: '[hectares classificados como queimados, hectares com dado válido, hectares do polígono na grade]', periodo, termos: porTermo });

const fonte = 'Copernicus Sentinel-2 L2A (ESA), lido no Earth Search (Element 84)';
const licenca = 'Dado Copernicus: uso livre, com atribuição';
await registrar(recorte, 'queimada', { estado: 'ok', coletado_em: agoraISO(), dado_mais_recente: `${periodo.depois[1]}T23:59:59Z`, periodo, contagem: { quadros: Object.keys(cenas.quadros).length, cenas: todas.length, focos: nFocos }, fonte, endereco: STAC, licenca, arquivos: ['queimada/resumo.json', 'queimada/embargos.json', 'queimada/cenas.json'] });
await registrar(recorte, 'imagem', { estado: 'ok', coletado_em: agoraISO(), dado_mais_recente: `${periodo.antes[1]}T23:59:59Z`, periodo, contagem: tamanhoImg, fonte, endereco: STAC, licenca });
const u = resumo.total;
log(`recorte: ${u.valida_ha} ha válidos de ${u.total_ha} · sem dado ${u.sem_dado_ha} · água ${u.agua_ha} · queimada ${u.queimada_ha} (${u.por_classe_ha.join(' / ')}) · índice alto sem foco ${u.indice_alto_sem_foco_ha} · sem vegetação antes ${u.indice_alto_sem_vegetacao_antes_ha} · em embargo anterior ${u.queimada_em_embargo_anterior_ha} · posterior ${u.queimada_em_embargo_posterior_ha}`);
