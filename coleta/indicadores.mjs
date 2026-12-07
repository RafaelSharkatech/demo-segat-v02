// Contagens prontas para a visão geral: recorte, municípios e áreas críticas.
// O instante de referência é o da coleta: "24 h" quer dizer as 24 horas anteriores a ela.

import { dataBrasilia } from './lib/recorte.mjs';
import { agoraISO, arred, gravarJSON, lerJSON } from './lib/util.mjs';

const HORA_MIN = 60, DIA_MIN = 1440;

export async function calcular(recorte) {
  const { cfg } = recorte;
  const manifesto = await lerJSON(recorte.arquivo('manifesto.json'));
  // mesma referência que a página usa: a hora da coleta dos focos
  const agora = Date.parse(manifesto?.camadas?.focos?.coletado_em || '') || Date.now();
  const agoraMin = agora / 60000;
  const nMun = cfg.municipios.length, nAreas = cfg.areas_criticas.length;

  const nova = () => ({
    focos: { referencia: { h24: 0, d7: 0, janela: 0 }, polares: { h24: 0, d7: 0, janela: 0 }, pico: null, mais_recente: null },
    deter: { alertas: 0, area_ha: 0, por_classe: {} },
    embargos: {
      // nao_conferidos: termos da camada que ainda não constam na tabela de situação do Ibama
      crise: { termos: 0, area_ha: 0, sem_poligono: 0, com_foco: 0, com_alerta: 0, nao_conferidos: 0, por_tipo: {} },
      anteriores: { termos: 0, area_ha: 0, sem_poligono: 0, com_foco: 0, com_alerta: 0, nao_conferidos: 0 },
      fora_de_vigor_na_camada: 0, // desembargados ou cancelados que ainda constem na camada de polígonos
      desembargados: 0,           // desembargados na tabela do Ibama, com ponto dentro da caixa
    },
    reincidencia: { celulas: 0, com_retorno_7d: 0 }, // células com foco, intervalo sem foco e foco de novo
  });
  const unidades = { recorte: nova(), municipios: cfg.municipios.map(nova), areas: cfg.areas_criticas.map(nova) };
  const dias = { recorte: new Map(), municipios: cfg.municipios.map(() => new Map()), areas: cfg.areas_criticas.map(() => new Map()) };

  /** Chama fn(unidade, mapaDeDias) para cada unidade em que a feição conta. */
  const paraCada = (m, a, fn) => {
    if (m < 0 && !a) return;
    fn(unidades.recorte, dias.recorte);
    if (m >= 0 && m < nMun) fn(unidades.municipios[m], dias.municipios[m]);
    for (let i = 0; i < nAreas; i++) if (a & (1 << i)) fn(unidades.areas[i], dias.areas[i]);
  };

  // ---- focos (órbita polar)
  const janelaMin = cfg.focos.janela_dias * DIA_MIN;
  for (const arq of manifesto?.camadas?.focos?.arquivos || []) {
    const dado = await lerJSON(recorte.arquivo(arq));
    if (!dado) continue;
    const iRef = dado.satelites.indexOf(cfg.focos.satelite_referencia);
    for (const [, , t, s, , m, a] of dado.linhas) {
      const idade = agoraMin - t;
      if (idade > janelaMin || idade < 0) continue;
      const ref = s === iRef;
      const dia = dataBrasilia(t * 60000);
      paraCada(m, a, (u, mapa) => {
        const grupos = ref ? [u.focos.polares, u.focos.referencia] : [u.focos.polares];
        for (const g of grupos) {
          g.janela++;
          if (idade <= 7 * DIA_MIN) g.d7++;
          if (idade <= 24 * HORA_MIN) g.h24++;
        }
        if (!u.focos.mais_recente || t > u.focos.mais_recente) u.focos.mais_recente = t;
        const d = mapa.get(dia) || [0, 0];
        d[0]++; if (ref) d[1]++;
        mapa.set(dia, d);
      });
    }
  }
  const fecha = (u, mapa) => {
    let pico = null;
    for (const [dia, [pol, ref]] of mapa) if (!pico || pol > pico.polares) pico = { dia, polares: pol, referencia: ref };
    u.focos.pico = pico;
    u.focos.mais_recente = u.focos.mais_recente ? new Date(u.focos.mais_recente * 60000).toISOString().replace(/\.\d+Z$/, 'Z') : null;
    u.focos.serie = [...mapa.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([dia, [pol, ref]]) => [dia, pol, ref]);
  };
  fecha(unidades.recorte, dias.recorte);
  unidades.municipios.forEach((u, i) => fecha(u, dias.municipios[i]));
  unidades.areas.forEach((u, i) => fecha(u, dias.areas[i]));

  // ---- DETER
  const deter = await lerJSON(recorte.arquivo('deter.geojson'));
  for (const f of deter?.features || []) {
    const p = f.properties;
    paraCada(p.m, p.a, (u) => {
      u.deter.alertas++;
      u.deter.area_ha += p.area_ha;
      const c = (u.deter.por_classe[p.classe] ||= { nome: p.classe_nome, alertas: 0, area_ha: 0 });
      c.alertas++; c.area_ha += p.area_ha;
    });
  }

  // ---- embargos: só os vigentes entram nas contagens de termos
  const tabela = await lerJSON(recorte.arquivo('embargos-situacao.json'));
  const situacao = tabela?.situacoes || {};
  const vigilancia = (await lerJSON(recorte.arquivo('embargos-vigilancia.json')))?.termos || {};
  for (const [arquivo, grupo] of [['embargos-crise.geojson', 'crise'], ['embargos-anteriores.geojson', 'anteriores']]) {
    const dado = await lerJSON(recorte.arquivo(arquivo));
    for (const f of dado?.features || []) {
      const p = f.properties;
      const s = situacao[p.chave], v = vigilancia[p.chave];
      paraCada(p.m, p.a, (u) => {
        if (s === 'd' || s === 'c') { u.embargos.fora_de_vigor_na_camada++; return; }
        const g = u.embargos[grupo];
        g.termos++;
        if (tabela && !s) g.nao_conferidos++;
        if (v?.f) g.com_foco++;
        if (v?.d) g.com_alerta++;
        if (p.sem_poligono) g.sem_poligono++; else g.area_ha += p.area_poligono_ha || 0;
        if (g.por_tipo) g.por_tipo[p.tipo || 'não informado'] = (g.por_tipo[p.tipo || 'não informado'] || 0) + 1;
      });
    }
  }

  const desembargados = await lerJSON(recorte.arquivo('embargos-desembargados.geojson'));
  for (const f of desembargados?.features || []) paraCada(f.properties.m, f.properties.a, (u) => { u.embargos.desembargados++; });

  // ---- reincidência de focos
  const reinc = await lerJSON(recorte.arquivo('reincidencia.json'));
  if (reinc) {
    const diaRef = Math.floor((agora - 3 * 3600e3) / 86400e3) - reinc.dia0;
    for (const [, , m, a, episodios] of reinc.celulas) {
      const recente = episodios.at(-1)[0] >= diaRef - 6;
      paraCada(m, a, (u) => { u.reincidencia.celulas++; if (recente) u.reincidencia.com_retorno_7d++; });
    }
  }

  const arruma = (u) => {
    u.deter.area_ha = arred(u.deter.area_ha, 1);
    for (const c of Object.values(u.deter.por_classe)) c.area_ha = arred(c.area_ha, 1);
    u.embargos.crise.area_ha = arred(u.embargos.crise.area_ha, 1);
    u.embargos.anteriores.area_ha = arred(u.embargos.anteriores.area_ha, 1);
    // sem a tabela de situação nenhum termo foi conferido: o número não se aplica
    if (!tabela) { delete u.embargos.crise.nao_conferidos; delete u.embargos.anteriores.nao_conferidos; }
    return u;
  };

  const saida = {
    recorte: cfg.id,
    calculado_em: agoraISO(),
    referencia: new Date(agora).toISOString().replace(/\.\d+Z$/, 'Z'),
    regra: 'Só contam feições dentro dos municípios do recorte ou de uma das áreas críticas.',
    total: arruma(unidades.recorte),
    municipios: cfg.municipios.map((m, i) => ({ codigo: m.codigo, nome: m.nome, ...arruma(unidades.municipios[i]) })),
    areas: cfg.areas_criticas.map((a, i) => ({ id: a.id, nome: a.nome, ...arruma(unidades.areas[i]) })),
  };
  await gravarJSON(recorte.arquivo('indicadores.json'), saida);
  return saida;
}
