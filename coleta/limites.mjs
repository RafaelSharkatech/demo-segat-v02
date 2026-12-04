// Limites do recorte: municípios, áreas críticas e contexto do mapa (água, rodovias, sedes).
// Roda sob comando, não a cada coleta: esses limites mudam raramente.
//   node limites.mjs

import { execFileSync } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import polygonClipping from 'polygon-clipping';
import * as shapefile from 'shapefile';
import { areaHa, caixaDe, poligonosDe } from '../assets/js/nucleo/geometria.js';
import { carregarRecorte, registrar } from './lib/recorte.mjs';
import { agoraISO, arcgisConsulta, arcgisMeta, arred, arredondarGeom, buscar, buscarJSON, gravarJSON, lerJSON, simplificarLinha } from './lib/util.mjs';

const recorte = await carregarRecorte();
const { cfg } = recorte;
const fc = (features) => ({ type: 'FeatureCollection', features });
const multi = (geom) => ({ type: 'MultiPolygon', coordinates: poligonosDe(geom) });
const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

// ---------------------------------------------------------------- municípios do recorte (IBGE)

async function municipios() {
  const feicoes = [];
  for (const m of cfg.municipios) {
    const url = `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/${m.codigo}?formato=application/vnd.geo+json&qualidade=maxima`;
    const r = await buscarJSON(url);
    const geom = r.type === 'FeatureCollection' ? r.features[0].geometry : r.type === 'Feature' ? r.geometry : r;
    const g = arredondarGeom(multi(geom), 5);
    feicoes.push({ type: 'Feature', properties: { codigo: m.codigo, nome: m.nome, area_ha: arred(areaHa(g), 0) }, geometry: g });
    console.log(`  município ${m.nome}: ${Math.round(areaHa(g)).toLocaleString('pt-BR')} ha`);
  }
  await gravarJSON(recorte.arquivo('limites', 'municipios.geojson'), fc(feicoes));
  await registrar(recorte, 'municipios', {
    estado: 'ok', coletado_em: agoraISO(), contagem: feicoes.length,
    fonte: 'IBGE, malha municipal', endereco: 'https://servicodados.ibge.gov.br/api/v3/malhas/municipios/', licenca: 'não localizada',
  });
}

// ---------------------------------------------------------------- contexto do mapa (servidor do Ibama)

async function contexto() {
  const { caixa } = cfg;
  const partes = {};

  const ent = await arcgisConsulta('lim_mun_ibge_250k_2021', { caixa, campos: 'cd_mun,nm_mun', precisao: 4, tolerancia: 0.002 });
  partes.entorno = fc(ent.feicoes.map((f) => ({ type: 'Feature', properties: { codigo: f.properties.cd_mun, nome: f.properties.nm_mun }, geometry: f.geometry })));

  const agua = await arcgisConsulta('hid_massa_dagua_a', { caixa, campos: 'nome', precisao: 4, tolerancia: 0.003 });
  partes.agua = fc(agua.feicoes.filter((f) => f.geometry).map((f) => ({ type: 'Feature', properties: { nome: f.properties.nome || null }, geometry: f.geometry })));

  const rod = [];
  let creditoRod = '';
  for (const servico of ['tra_trecho_rodoviario_principal_l', 'tra_trecho_rodoviario_l']) {
    const r = await arcgisConsulta(servico, { caixa, precisao: 4, tolerancia: 0.0003 });
    creditoRod = r.meta.credito || creditoRod;
    for (const f of r.feicoes) {
      if (!f.geometry) continue;
      const p = f.properties;
      const principal = servico.includes('principal');
      const codigo = String(principal ? p.codigo_br : p.codigo_rod ?? '').trim();
      const jurisdicao = principal ? 'Federal' : String(p.jurisdicao ?? '').trim();
      const rotulo = principal ? `BR-${codigo}` : jurisdicao === 'Estadual' ? `PA-${codigo}` : 'Vicinal';
      rod.push({
        type: 'Feature',
        properties: { codigo, rotulo, jurisdicao, de: p.local_inic ?? null, ate: p.local_fim ?? null, principal },
        geometry: f.geometry,
      });
    }
  }
  partes.rodovias = fc(rod);

  const metaSedes = await arcgisMeta('sedes_municipais_ibge_250k_2016');
  const sedes = await arcgisConsulta('sedes_municipais_ibge_250k_2016', { caixa, precisao: 4 });
  const campoNome = metaSedes.campos.find((c) => /(^nome|^nm_|_nm$)/i.test(c)) || metaSedes.campos.find((c) => /nom/i.test(c));
  partes.sedes = fc(sedes.feicoes.filter((f) => f.geometry).map((f) => ({ type: 'Feature', properties: { nome: f.properties[campoNome] }, geometry: f.geometry })));

  for (const [nome, dado] of Object.entries(partes)) {
    await gravarJSON(recorte.arquivo('limites', `${nome}.geojson`), dado);
    console.log(`  contexto ${nome}: ${dado.features.length} feições`);
  }
  await registrar(recorte, 'contexto', {
    estado: 'ok', coletado_em: agoraISO(),
    contagem: Object.fromEntries(Object.entries(partes).map(([k, v]) => [k, v.features.length])),
    fonte: `Municípios e sedes: IBGE. Massas d'água: ${agua.meta.credito || 'crédito não informado'}. Rodovias: ${creditoRod || 'DNIT'}. Lidos no servidor do Ibama.`,
    endereco: 'https://pamgia.ibama.gov.br/server/rest/services/01_Publicacoes_Bases',
    licenca: 'não localizada para estas camadas',
  });
  return partes.rodovias;
}

// ---------------------------------------------------------------- faixa ao longo de rodovia

function capsula(a, b, r, n = 12) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const anel = [];
  for (let k = 0; k <= n; k++) { const t = ang - Math.PI / 2 + (Math.PI * k) / n; anel.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); }
  for (let k = 0; k <= n; k++) { const t = ang + Math.PI / 2 + (Math.PI * k) / n; anel.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); }
  anel.push(anel[0]);
  return [anel];
}

/** Faixa de larguraKm para cada lado de um conjunto de linhas [lon, lat]. Devolve MultiPolygon. */
function faixa(linhas, larguraKm) {
  let somaLat = 0, n = 0;
  for (const l of linhas) for (const p of l) { somaLat += p[1]; n++; }
  const kx = 111.32 * Math.cos(((somaLat / n) * Math.PI) / 180), ky = 110.57;
  const capsulas = [];
  for (const l of linhas) {
    const pts = simplificarLinha(l.map(([x, y]) => [x * kx, y * ky]), 0.25);
    for (let i = 0; i + 1 < pts.length; i++) capsulas.push(capsula(pts[i], pts[i + 1], larguraKm));
  }
  let uniao = [capsulas[0]];
  for (let i = 1; i < capsulas.length; i++) uniao = polygonClipping.union(uniao, capsulas[i]);
  return {
    type: 'MultiPolygon',
    coordinates: uniao.map((pol) => pol.map((anel) => simplificarLinha(anel, 0.05).map(([x, y]) => [x / kx, y / ky]))),
  };
}

// ---------------------------------------------------------------- CNUC (MMA) e reserva

async function cnuc(parte) {
  const dir = await mkdtemp(join(tmpdir(), 'cnuc-'));
  try {
    const zip = join(dir, 'cnuc.zip');
    const r = await buscar(parte.url, { limiteMs: 600000 });
    await pipeline(Readable.fromWeb(r.body), createWriteStream(zip));
    const extraido = join(dir, 'shp');
    execFileSync('unzip', ['-o', '-q', zip, '-d', extraido]);
    const nomes = await readdir(extraido);
    const shp = nomes.find((x) => x.endsWith('.shp') && !x.includes('pontos'));
    if (!shp) throw new Error('arquivo de polígonos não encontrado no zip do CNUC');
    const prj = await readFile(join(extraido, shp.replace(/\.shp$/, '.prj')), 'utf8').catch(() => '');
    if (/PROJCS/.test(prj)) throw new Error('CNUC em projeção não geográfica; conversão não implementada');
    const alvo = semAcento(parte.nome_contem);
    const achados = [];
    for (const encoding of ['utf-8', 'latin1']) {
      const fonte = await shapefile.open(join(extraido, shp), join(extraido, shp.replace(/\.shp$/, '.dbf')), { encoding });
      for (let item = await fonte.read(); !item.done; item = await fonte.read()) {
        const p = item.value.properties;
        if (Object.values(p).some((v) => typeof v === 'string' && semAcento(v).includes(alvo))) achados.push(item.value);
      }
      if (achados.length) break;
    }
    if (!achados.length) throw new Error(`nenhuma unidade com "${parte.nome_contem}" no CNUC`);
    return { feicoes: achados, origem: `CNUC/MMA, versão ${parte.versao}`, endereco: parte.url };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function cnucReserva(parte) {
  const { caixa } = cfg;
  const url = 'https://panorama.sipam.gov.br/geoserver/painel_do_fogo/wfs?service=WFS&version=2.0.0&request=GetFeature'
    + '&typeName=painel_do_fogo:mma_cnuc_unidade_conservacao_municipal&outputFormat=application/json&srsName=EPSG:4326'
    + `&bbox=${caixa.sul},${caixa.oeste},${caixa.norte},${caixa.leste},urn:ogc:def:crs:EPSG::4326`;
  const r = await buscarJSON(url);
  const alvo = semAcento(parte.nome_contem);
  const achados = (r.features || []).filter((f) => Object.values(f.properties).some((v) => typeof v === 'string' && semAcento(v).includes(alvo)));
  if (!achados.length) throw new Error('unidade não encontrada na cópia de reserva');
  return { feicoes: achados, origem: 'CNUC/MMA, lido na cópia do Painel do Fogo (Censipam)', endereco: 'https://panorama.sipam.gov.br/geoserver/painel_do_fogo/wfs' };
}

// ---------------------------------------------------------------- áreas críticas

async function areasCriticas(rodovias) {
  const funai = await lerJSON(recorte.arquivo('funai', 'tis_poligonais.geojson'));
  const feicoes = [];
  const origens = [];
  for (const area of cfg.areas_criticas) {
    const partes = [];
    for (const parte of area.partes) {
      let geoms = [], origem = parte.fonte;
      if (parte.tipo === 'ibama-arcgis') {
        const r = await arcgisConsulta(parte.servico, { where: parte.where, campos: r0(parte), precisao: 5, tolerancia: 0.0002 });
        geoms = r.feicoes.map((f) => f.geometry).filter(Boolean);
      } else if (parte.tipo === 'funai-copia') {
        if (!funai) throw new Error('cópia da Funai ausente em dados/<recorte>/funai/tis_poligonais.geojson');
        geoms = funai.features.filter((f) => parte.nomes.includes(f.properties.terrai_nome)).map((f) => f.geometry);
        if (geoms.length !== parte.nomes.length) throw new Error(`cópia da Funai sem alguma destas terras: ${parte.nomes.join(', ')}`);
        origem = `${parte.fonte}, cópia de ${cfg.funai.copia_de.split('-').reverse().join('/')}`;
      } else if (parte.tipo === 'cnuc') {
        let r;
        try { r = await cnuc(parte); } catch (e) {
          console.log(`  CNUC falhou (${e.message}); usando a cópia de reserva`);
          r = await cnucReserva(parte);
        }
        geoms = r.feicoes.map((f) => f.geometry);
        origem = r.origem;
      } else if (parte.tipo === 'faixa-rodovia') {
        const trechos = rodovias.features.filter((f) => !f.properties.principal && f.properties.codigo === parte.codigo_rod
          && !(parte.trechos_excluidos || []).some((x) => x.local_inic === f.properties.de));
        if (!trechos.length) throw new Error(`rodovia ${parte.codigo_rod} não encontrada`);
        const linhas = trechos.flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates));
        // a faixa é cortada pela caixa do recorte: fora dela não há dado coletado
        const c = cfg.caixa;
        const quadro = [[[c.oeste, c.sul], [c.leste, c.sul], [c.leste, c.norte], [c.oeste, c.norte], [c.oeste, c.sul]]];
        geoms = [{ type: 'MultiPolygon', coordinates: polygonClipping.intersection(faixa(linhas, parte.largura_km).coordinates, quadro) }];
        console.log(`  faixa: ${trechos.length} trechos da rodovia ${parte.codigo_rod}`);
      } else throw new Error(`tipo de parte desconhecido: ${parte.tipo}`);
      if (!geoms.length) throw new Error(`área ${area.id}: parte "${parte.rotulo}" sem geometria`);
      const coords = geoms.flatMap(poligonosDe);
      const g = { type: 'MultiPolygon', coordinates: coords };
      partes.push({ rotulo: parte.rotulo, fonte: origem, area_ha: arred(areaHa(g), 0), geom: g });
      origens.push(origem);
    }
    let uniao = partes[0].geom.coordinates;
    for (let i = 1; i < partes.length; i++) uniao = polygonClipping.union(uniao, partes[i].geom.coordinates);
    const geometry = arredondarGeom({ type: 'MultiPolygon', coordinates: uniao }, 5);
    const props = {
      id: area.id, nome: area.nome, curto: area.curto || area.nome, limite: area.limite, nota: area.nota || null,
      area_ha: arred(areaHa(geometry), 0), caixa: caixaDe(geometry).map((v) => arred(v, 4)),
      partes: partes.map(({ geom, ...resto }) => resto),
    };
    feicoes.push({ type: 'Feature', properties: props, geometry });
    console.log(`  área ${area.curto || area.nome}: ${props.area_ha.toLocaleString('pt-BR')} ha · ${partes.map((p) => p.fonte).join(' + ')}`);
  }
  await gravarJSON(recorte.arquivo('limites', 'areas-criticas.geojson'), fc(feicoes));
  await registrar(recorte, 'areas_criticas', {
    estado: 'ok', coletado_em: agoraISO(), contagem: feicoes.length,
    fonte: [...new Set(origens)].join(' · '),
    endereco: 'https://pamgia.ibama.gov.br/server/rest/services/01_Publicacoes_Bases · https://dados.mma.gov.br/dataset/unidadesdeconservacao · https://geoserver.funai.gov.br/geoserver/ows',
    licenca: 'CNUC/MMA: CC BY. Funai: reprodução permitida com citação da fonte. Demais: não localizada.',
  });
}

function r0(parte) {
  return parte.servico === 'assentamentos_incra' ? 'cd_sipra,nome_proje' : 'codigocnuc,nome';
}

console.log(`Limites do recorte ${cfg.nome}`);
await municipios();
const rodovias = await contexto();
await areasCriticas(rodovias);
console.log('Limites gravados.');
