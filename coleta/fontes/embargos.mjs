// Termos de embargo do Ibama dentro da caixa do recorte.
// Só os campos abaixo são pedidos ao serviço. Campos com nome, CPF, CNPJ ou texto livre não são lidos.

import { areaHa } from '../../assets/js/nucleo/geometria.js';
import { dataBrasilia } from '../lib/recorte.mjs';
import { agoraISO, arcgisConsulta, arred, gravarJSON } from '../lib/util.mjs';

const SERVICO = 'adm_embargos_ibama_a';
const CAMPOS = 'seq_tad,num_tad,serie_tad,dat_embargo,municipio,qtd_area_embargada,tipo_area,origem_geom';

export function periodoDe(data, periodos) {
  if (!data) return 'sem-data';
  for (const p of periodos) if ((!p.desde || data >= p.desde) && (!p.ate || data <= p.ate)) return p.id;
  return 'sem-data';
}

export async function coletar(recorte, classificador) {
  const { cfg } = recorte;
  const { feicoes, meta } = await arcgisConsulta(SERVICO, { caixa: cfg.caixa, campos: CAMPOS, precisao: 5 });
  const corte = cfg.embargos.corte_crise;
  const crise = [], anteriores = [];
  let semGeometria = 0, maisRecente = 0;
  const porPeriodo = {};

  for (const f of feicoes) {
    if (!f.geometry) { semGeometria++; continue; }
    const p = f.properties;
    const ms = typeof p.dat_embargo === 'number' ? p.dat_embargo : null;
    const data = ms ? dataBrasilia(ms) : null;
    if (ms && ms > maisRecente) maisRecente = ms;
    const { m, a } = classificador.geometria(f.geometry);
    const semPoligono = p.origem_geom === 'Ponto';
    const periodo = periodoDe(data, cfg.embargos.periodos);
    porPeriodo[periodo] = (porPeriodo[periodo] || 0) + 1;
    const termo = [p.num_tad, p.serie_tad].filter((x) => x !== null && x !== undefined && String(x).trim() !== '').join('-') || null;
    const saida = {
      type: 'Feature',
      properties: {
        seq: p.seq_tad,
        termo,
        // chave única do termo: o identificador do Ibama; termo eletrônico vem com identificador zero e usa o número do termo
        chave: p.seq_tad ? `s${p.seq_tad}` : `t${termo}`,
        data,
        periodo,
        municipio: p.municipio || null,
        tipo: p.tipo_area || null,
        area_declarada_ha: typeof p.qtd_area_embargada === 'number' ? arred(p.qtd_area_embargada, 2) : null,
        area_poligono_ha: semPoligono ? null : arred(areaHa(f.geometry), 2),
        sem_poligono: semPoligono,
        m, a, conta: m >= 0 || a > 0,
      },
      geometry: f.geometry,
    };
    (data && data >= corte ? crise : anteriores).push(saida);
  }

  const ordena = (x, y) => String(y.properties.data).localeCompare(String(x.properties.data));
  crise.sort(ordena); anteriores.sort(ordena);
  await gravarJSON(recorte.arquivo('embargos-crise.geojson'), { type: 'FeatureCollection', features: crise });
  await gravarJSON(recorte.arquivo('embargos-anteriores.geojson'), { type: 'FeatureCollection', features: anteriores });

  return {
    estado: 'ok',
    coletado_em: agoraISO(),
    dado_mais_recente: maisRecente ? new Date(maisRecente).toISOString().replace(/\.\d+Z$/, 'Z') : null,
    contagem: { total: crise.length + anteriores.length, crise: crise.length, anteriores: anteriores.length, sem_geometria: semGeometria, por_periodo: porPeriodo },
    corte_crise: corte,
    fonte: `Ibama, termos de embargo (${meta.credito || 'IBAMA/CENIMA'})`,
    endereco: meta.endereco,
    licenca: 'ODbL (catálogo de dados abertos do Ibama)',
    nota: 'A camada publicada não tem campo de desembargo. A situação de cada termo é conferida na tabela de dados abertos do Ibama.',
    arquivos: ['embargos-crise.geojson', 'embargos-anteriores.geojson'],
  };
}
