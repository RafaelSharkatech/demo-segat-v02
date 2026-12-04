// Situação dos termos de embargo na tabela de dados abertos do Ibama: vigente, desembargado ou cancelado.
// A tabela traz nome e CPF/CNPJ nas mesmas linhas. Só as colunas de COLUNAS são lidas;
// as demais são descartadas caractere a caractere, sem virar texto, e nada da tabela é gravado em disco além do resultado.

import { lerColunasCSV } from '../lib/csv.mjs';
import { agoraISO, arred, buscar, gravarJSON, lerJSON } from '../lib/util.mjs';

const ENDERECO = 'https://stibamadadosabertosprd.blob.core.windows.net/dados-abertos/dados/TERMOS_DE_EMBARGO/TERMO_EMBARGO/termo_de_embargo.csv';
const COLUNAS = ['SEQ_TAD', 'NUM_TAD', 'SER_TAD', 'SIT_CANCELADO', 'SIT_DESEMBARGO', 'TIPO_DESEMBARGO', 'DAT_DESEMBARGO',
  'DAT_EMBARGO', 'MUNICIPIO', 'NUM_LONGITUDE_TAD', 'NUM_LATITUDE_TAD', 'QTD_AREA_EMBARGADA', 'TIPO_AREA'];

const numero = (s) => (s === '' ? NaN : Number(String(s).replace(',', '.')));
const diaDe = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

export async function coletar(recorte, classificador) {
  const { cfg } = recorte;
  const cx = cfg.caixa;

  // termos que estão na camada de polígonos, pela chave de ligação com a tabela
  const porSeq = new Map(), porTermo = new Map(), periodoDe = new Map();
  for (const arq of ['embargos-crise.geojson', 'embargos-anteriores.geojson']) {
    const fc = await lerJSON(recorte.arquivo(arq));
    if (!fc) throw new Error(`${arq} ausente: a coleta de embargos precisa rodar antes`);
    for (const f of fc.features) {
      const p = f.properties;
      periodoDe.set(p.chave, p.periodo);
      if (p.seq) porSeq.set(String(p.seq), p.chave); else if (p.termo) porTermo.set(String(p.termo), p.chave);
    }
  }

  const situacoes = {}, detalhes = {}, pontos = [];
  const contagem = { termos_na_camada: periodoDe.size, vigentes: 0, desembargados_na_camada: 0, cancelados_na_camada: 0, nao_encontrados: 0,
    desembargados_fora_da_camada: 0, cancelados_fora_da_camada: 0 };

  const r = await buscar(ENDERECO, { limiteMs: 900000 });
  const { registros } = await lerColunasCSV(r.body, {
    colunas: COLUNAS,
    aoRegistro: ([seq, num, ser, cancelado, desembargo, tipoDes, datDes, datEmb, municipio, lon, lat, area, tipoArea]) => {
      const termo = [num, ser].filter((x) => x.trim() !== '').join('-');
      const situacao = desembargo === 'S' ? 'desembargado' : cancelado === 'S' ? 'cancelado' : 'vigente';
      const chave = seq !== '' && seq !== '0' ? porSeq.get(seq) : porTermo.get(termo);
      if (chave) {
        situacoes[chave] = situacao[0]; // v, d ou c
        if (situacao === 'desembargado') detalhes[chave] = { data: diaDe(datDes), tipo: tipoDes || null };
        return;
      }
      if (situacao === 'vigente') return;
      const x = numero(lon), y = numero(lat);
      if (!(x >= cx.oeste && x <= cx.leste && y >= cx.sul && y <= cx.norte)) return;
      if (situacao === 'cancelado') { contagem.cancelados_fora_da_camada++; return; }
      const { m, a } = classificador.ponto(x, y);
      const ha = numero(area);
      pontos.push({
        type: 'Feature',
        properties: {
          termo: termo || null,
          data: diaDe(datEmb),
          desembargo_data: diaDe(datDes),
          desembargo_tipo: tipoDes || null,
          municipio: municipio || null,
          tipo: tipoArea || null,
          area_declarada_ha: Number.isFinite(ha) ? arred(ha, 2) : null,
          m, a, conta: m >= 0 || a > 0,
        },
        geometry: { type: 'Point', coordinates: [arred(x, 5), arred(y, 5)] },
      });
    },
  });

  const foraDeVigorPorPeriodo = {};
  for (const [chave, periodo] of periodoDe) {
    const s = situacoes[chave];
    if (!s) { contagem.nao_encontrados++; continue; }
    if (s === 'v') { contagem.vigentes++; continue; }
    if (s === 'd') contagem.desembargados_na_camada++; else contagem.cancelados_na_camada++;
    foraDeVigorPorPeriodo[periodo] = (foraDeVigorPorPeriodo[periodo] || 0) + 1;
  }
  contagem.desembargados_fora_da_camada = pontos.length;
  if (registros < 1000) throw new Error(`tabela com ${registros} registros: leitura incompleta`);

  const tabelaDe = r.headers.get('last-modified');
  const atualizada = tabelaDe ? new Date(tabelaDe).toISOString().replace(/\.\d+Z$/, 'Z') : null;
  pontos.sort((x, y) => String(y.properties.desembargo_data).localeCompare(String(x.properties.desembargo_data)));
  await gravarJSON(recorte.arquivo('embargos-situacao.json'), {
    tabela_atualizada_em: atualizada, lido_em: agoraISO(),
    legenda: { v: 'vigente', d: 'desembargado', c: 'cancelado' },
    fora_de_vigor_por_periodo: foraDeVigorPorPeriodo,
    situacoes, detalhes,
  });
  await gravarJSON(recorte.arquivo('embargos-desembargados.geojson'), { type: 'FeatureCollection', features: pontos });

  return {
    estado: 'ok',
    coletado_em: agoraISO(),
    dado_mais_recente: atualizada,
    contagem: { ...contagem, registros_na_tabela: registros },
    fonte: 'Ibama, dados abertos: Fiscalização, termo de embargo (tabela)',
    endereco: ENDERECO,
    licenca: '"Outra (Aberta)", conforme o catálogo de dados abertos do Ibama',
    colunas_lidas: COLUNAS,
    nota: 'Ligação com a camada de polígonos pelo identificador do termo; termo eletrônico, sem identificador, liga pelo número do termo.',
    arquivos: ['embargos-situacao.json', 'embargos-desembargados.geojson'],
  };
}
