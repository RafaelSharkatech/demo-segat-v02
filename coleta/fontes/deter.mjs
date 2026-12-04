// Alertas DETER (INPE/TerraBrasilis) dentro da caixa do recorte.

import { areaHa } from '../../assets/js/nucleo/geometria.js';
import { agoraISO, arred, arredondarGeom, buscarJSON, gravarJSON, simplificarGeom } from '../lib/util.mjs';

const WFS = 'https://terrabrasilis.dpi.inpe.br/geoserver/deter-amz/ows';

export const CLASSES = {
  DESMATAMENTO_CR: 'Desmatamento com solo exposto',
  DESMATAMENTO_VEG: 'Desmatamento com vegetação',
  MINERACAO: 'Mineração',
  DEGRADACAO: 'Degradação',
  CICATRIZ_DE_QUEIMADA: 'Cicatriz de incêndio florestal',
  CS_DESORDENADO: 'Corte seletivo desordenado',
  CS_GEOMETRICO: 'Corte seletivo geométrico',
};

export async function coletar(recorte, classificador) {
  const { cfg } = recorte;
  const c = cfg.caixa;
  // No WFS 2.0.0 deste servidor a caixa vai em latitude, longitude. Na ordem inversa a resposta vem vazia, sem erro.
  const filtro = `BBOX(geom,${c.sul},${c.oeste},${c.norte},${c.leste}) AND view_date>='${cfg.deter.desde}'`;
  const url = `${WFS}?service=WFS&version=2.0.0&request=GetFeature&typeName=deter-amz:deter_amz&outputFormat=application/json&srsName=EPSG:4326&CQL_FILTER=${encodeURIComponent(filtro)}`;
  const r = await buscarJSON(url, { limiteMs: 300000 });
  if (!Array.isArray(r.features)) throw new Error('resposta do DETER sem feições');

  let maisRecente = '', degenerados = 0;
  const feicoes = [];
  for (const f of r.features) {
    if (!f.geometry) continue;
    const p = f.properties;
    // área medida na geometria original; o desenho é simplificado em cerca de 20 m (o alerta vem de imagem de 60 m)
    const area = areaHa(f.geometry);
    if (area < 0.005) { degenerados++; continue; } // lasca sem área, resto do corte por município
    const geometry = arredondarGeom(simplificarGeom(f.geometry, 0.0002), 4);
    const data = String(p.view_date || '').slice(0, 10);
    if (data > maisRecente) maisRecente = data;
    const { m, a } = classificador.geometria(geometry);
    feicoes.push({
      type: 'Feature',
      properties: {
        gid: p.gid, classe: p.classname, classe_nome: CLASSES[p.classname] || p.classname, data,
        sensor: p.sensor || null, satelite: p.satellite || null,
        municipio: p.municipality || null, uc: p.uc || null,
        area_ha: arred(area, 2),
        m, a, conta: m >= 0 || a > 0,
      },
      geometry,
    });
  }
  feicoes.sort((x, y) => y.properties.data.localeCompare(x.properties.data));
  await gravarJSON(recorte.arquivo('deter.geojson'), { type: 'FeatureCollection', features: feicoes });

  let base = null;
  try {
    const u = await buscarJSON(`${WFS}?service=WFS&version=2.0.0&request=GetFeature&typeName=deter-amz:updated_date&outputFormat=application/json`, { tentativas: 2 });
    base = u.features?.[0]?.properties?.updated_date || null;
  } catch { /* a data da base é complementar */ }

  return {
    estado: 'ok',
    coletado_em: agoraISO(),
    dado_mais_recente: maisRecente || null,
    base_atualizada_em: base,
    desde: cfg.deter.desde,
    contagem: { total: feicoes.length, conta: feicoes.filter((f) => f.properties.conta).length, descartados_sem_area: degenerados },
    fonte: 'INPE, DETER (TerraBrasilis)',
    endereco: WFS,
    licenca: 'CC BY-SA 4.0',
    nota: 'A camada pública traz alertas de 6,25 ha ou mais, divididos pelos limites de município e de unidade de conservação: um alerta que cruza um limite aparece como mais de um polígono, e a contagem é de polígonos.',
    arquivos: ['deter.geojson'],
  };
}
