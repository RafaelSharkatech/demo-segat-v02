// Reincidência de focos: células de cerca de 1 km que tiveram foco, ficaram alguns dias sem nenhum e voltaram a ter,
// dentro da janela de focos coletada. Só satélites de órbita polar. Roda depois da coleta de focos.
// Tamanho da célula e intervalo mínimo vêm da configuração do recorte.

import { agoraISO, arred, gravarJSON, lerJSON } from './lib/util.mjs';

const DIA_MS = 86400e3, FUSO_MS = 3 * 3600e3;
const diaNum = (ms) => Math.floor((ms - FUSO_MS) / DIA_MS); // número do dia no horário de Brasília
const dataDe = (dia) => new Date(dia * DIA_MS).toISOString().slice(0, 10);

/** Passo da grade em graus, para células de `km` de lado na latitude central da caixa. */
export function passoDaGrade(caixa, km) {
  const latCentro = (caixa.sul + caixa.norte) / 2;
  return { lat: km / 110.574, lon: km / (111.32 * Math.cos((latCentro * Math.PI) / 180)) };
}

export async function calcularReincidencia(recorte, classificador) {
  const { cfg } = recorte, r = cfg.focos.reincidencia, c = cfg.caixa;
  const manifesto = await lerJSON(recorte.arquivo('manifesto.json'));
  const mf = manifesto?.camadas?.focos;
  if (!mf) throw new Error('sem registro da coleta de focos');
  const ate = Date.parse(mf.coletado_em), desde = Date.parse(mf.janela.desde);
  const passo = passoDaGrade(c, r.celula_km);
  const colunas = Math.ceil((c.leste - c.oeste) / passo.lon);

  // por célula: quantos focos em cada dia
  const celulas = new Map();
  let focos = 0;
  for (const arq of mf.arquivos || []) {
    const dado = await lerJSON(recorte.arquivo(arq));
    if (!dado) continue;
    for (const [lat, lon, t] of dado.linhas) {
      const ms = t * 60000;
      if (ms < desde || ms > ate) continue;
      const i = Math.floor((lon - c.oeste) / passo.lon), j = Math.floor((lat - c.sul) / passo.lat);
      if (i < 0 || j < 0 || i >= colunas) continue;
      const chave = j * colunas + i, d = diaNum(ms);
      let dias = celulas.get(chave);
      if (!dias) celulas.set(chave, (dias = new Map()));
      dias.set(d, (dias.get(d) || 0) + 1);
      focos++;
    }
  }

  // episódio: sequência de dias com foco, separada da seguinte por pelo menos `intervalo_min_dias` dias inteiros sem foco
  const dia0 = diaNum(desde);
  const saida = [];
  for (const [chave, dias] of celulas) {
    const ordenados = [...dias.keys()].sort((x, y) => x - y);
    const episodios = [];
    for (const d of ordenados) {
      const ult = episodios.at(-1);
      if (ult && d - ult[1] - 1 < r.intervalo_min_dias) { ult[1] = d; ult[2] += dias.get(d); } else episodios.push([d, d, dias.get(d)]);
    }
    if (episodios.length < 2) continue;
    const i = chave % colunas, j = Math.floor(chave / colunas);
    const lon = c.oeste + (i + 0.5) * passo.lon, lat = c.sul + (j + 0.5) * passo.lat;
    const { m, a } = classificador.ponto(lon, lat);
    saida.push([arred(lat, 5), arred(lon, 5), m, a, episodios.map(([d0, d1, n]) => [d0 - dia0, d1 - dia0, n])]);
  }
  saida.sort((x, y) => y[4].at(-1)[0] - x[4].at(-1)[0] || y[4].length - x[4].length);

  await gravarJSON(recorte.arquivo('reincidencia.json'), {
    calculado_em: agoraISO(),
    referencia: mf.coletado_em,
    janela: { desde: mf.janela.desde, dias: mf.janela.dias },
    celula_km: r.celula_km, intervalo_min_dias: r.intervalo_min_dias,
    passo_graus: { lat: passo.lat, lon: passo.lon },
    dia0, dia0_data: dataDe(dia0),
    regra: `célula com foco de satélite de órbita polar, pelo menos ${r.intervalo_min_dias} dias inteiros sem nenhum foco e foco de novo, na janela`,
    colunas: ['lat do centro', 'lon do centro', 'municipio', 'areas', 'episódios: [dia inicial, dia final, focos], em dias a partir de dia0, horário de Brasília'],
    celulas: saida,
  });
  return {
    estado: 'ok',
    coletado_em: agoraISO(),
    dado_mais_recente: mf.dado_mais_recente,
    contagem: { celulas_com_foco: celulas.size, celulas_com_reincidencia: saida.length, contam: saida.filter((x) => x[2] >= 0 || x[3] > 0).length, focos_na_janela: focos },
    celula_km: r.celula_km, intervalo_min_dias: r.intervalo_min_dias, janela: mf.janela,
    fonte: mf.fonte, endereco: mf.endereco, licenca: mf.licenca,
    arquivos: ['reincidencia.json'],
  };
}
