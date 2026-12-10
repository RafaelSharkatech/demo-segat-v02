// Vigilância de embargo: para cada polígono embargado, focos de calor dentro dele depois da data do termo
// e alertas DETER posteriores que o cruzam. Roda depois das fontes, sobre os arquivos já gravados.

import polygonClipping from 'polygon-clipping';
import { areaHa, caixaDe, caixasCruzam, geometriasCruzam, poligonosDe, pontoEmPoligono, pontoNaCaixa, pontoRepresentativo } from '../assets/js/nucleo/geometria.js';
import { agoraISO, arred, gravarJSON, lerJSON } from './lib/util.mjs';

const DIA_MS = 86400e3, FUSO_MS = 3 * 3600e3;
/** Número do dia no horário de Brasília. */
const diaNum = (ms) => Math.floor((ms - FUSO_MS) / DIA_MS);
const diaNumDe = (data) => Date.parse(`${data}T00:00:00Z`) / DIA_MS;
const multi = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

export async function cruzar(recorte) {
  const { cfg } = recorte;
  const manifesto = await lerJSON(recorte.arquivo('manifesto.json'));
  const mf = manifesto?.camadas?.focos;
  if (!mf) throw new Error('sem registro da coleta de focos');
  const referencia = Date.parse(mf.coletado_em);
  const desde = Date.parse(mf.janela.desde);
  const v375 = new Set(cfg.focos.sensores_375m || []);
  // o desenho dos alertas é simplificado em cerca de 20 m: sobreposição menor que o mínimo não é contada
  const minimaHa = cfg.deter.sobreposicao_minima_ha ?? 0;

  // focos de órbita polar da janela, em vetores: grupo 0 = satélite de referência, 1 = sensores de 375 m, 2 = demais
  const lon = [], lat = [], minuto = [], grupo = [], dia = [];
  const grupos = { referencia: [cfg.focos.satelite_referencia], sensores_375m: new Set(), demais: new Set() };
  for (const arq of mf.arquivos || []) {
    const dado = await lerJSON(recorte.arquivo(arq));
    if (!dado) continue;
    const g = dado.satelites.map((s) => (s === cfg.focos.satelite_referencia ? 0 : v375.has(s) ? 1 : 2));
    dado.satelites.forEach((s, i) => { if (g[i] === 1) grupos.sensores_375m.add(s); else if (g[i] === 2) grupos.demais.add(s); });
    for (const [la, lo, t, s] of dado.linhas) {
      const ms = t * 60000;
      if (ms < desde || ms > referencia) continue;
      lon.push(lo); lat.push(la); minuto.push(t); grupo.push(g[s]); dia.push(diaNum(ms));
    }
  }

  const deter = (await lerJSON(recorte.arquivo('deter.geojson')))?.features || [];
  const alertas = deter.map((f) => ({ geom: f.geometry, caixa: caixaDe(f.geometry), dia: diaNumDe(f.properties.data), data: f.properties.data }));

  const termos = {};
  const resumo = { com_poligono: 0, com_foco: 0, com_alerta: 0, falhas_de_geometria: 0 };
  for (const arq of ['embargos-crise.geojson', 'embargos-anteriores.geojson']) {
    const fc = await lerJSON(recorte.arquivo(arq));
    for (const f of fc?.features || []) {
      const p = f.properties;
      if (p.sem_poligono || !p.data) continue;
      resumo.com_poligono++;
      const cx = caixaDe(f.geometry), diaEmbargo = diaNumDe(p.data);
      // cada parte do polígono com a sua caixa: um termo pode ter muitas partes espalhadas
      const partes = poligonosDe(f.geometry).map((pl) => ({ pl, caixa: caixaDe({ type: 'Polygon', coordinates: pl }) }));
      const dentro = (x, y) => partes.some((pt) => pontoNaCaixa(x, y, pt.caixa) && pontoEmPoligono(x, y, pt.pl));

      // focos dentro do polígono, em dia posterior ao do embargo
      const n = [0, 0, 0];
      let ultimo = 0;
      for (let i = 0; i < lon.length; i++) {
        if (lon[i] < cx[0] || lon[i] > cx[2] || lat[i] < cx[1] || lat[i] > cx[3] || dia[i] <= diaEmbargo) continue;
        if (!dentro(lon[i], lat[i])) continue;
        n[grupo[i]]++;
        if (minuto[i] > ultimo) ultimo = minuto[i];
      }

      // alertas DETER posteriores ao embargo que cruzam o polígono, com a área de sobreposição
      let nAlertas = 0, sobreposta = 0, ultimoAlerta = '';
      for (const al of alertas) {
        if (al.dia <= diaEmbargo || !caixasCruzam(al.caixa, cx)) continue;
        if (!geometriasCruzam(f.geometry, al.geom)) continue; // teste barato antes da interseção, que é cara
        try {
          const inter = polygonClipping.intersection(multi(f.geometry), multi(al.geom));
          const ha = inter.length ? areaHa({ type: 'MultiPolygon', coordinates: inter }) : 0;
          if (ha < minimaHa || ha === 0) continue;
          nAlertas++;
          sobreposta += ha;
          if (al.data > ultimoAlerta) ultimoAlerta = al.data;
        } catch {
          resumo.falhas_de_geometria++;
        }
      }

      if (n[0] + n[1] + n[2] === 0 && nAlertas === 0) continue;
      const t = {};
      if (n[0] + n[1] + n[2] > 0) { t.f = n; t.uf = ultimo; resumo.com_foco++; }
      if (nAlertas) { t.d = [nAlertas, arred(sobreposta, 2)]; t.ud = ultimoAlerta; resumo.com_alerta++; }
      // onde o termo conta e um ponto dentro dele: a tela de situação usa os dois sem carregar os polígonos
      t.m = p.m; t.a = p.a; t.p = pontoRepresentativo(f.geometry).map((x) => arred(x, 5));
      termos[p.chave] = t;
    }
  }

  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
  await gravarJSON(recorte.arquivo('embargos-vigilancia.json'), {
    calculado_em: agoraISO(),
    referencia: iso(referencia),
    focos_desde: iso(desde),
    deter_desde: cfg.deter.desde,
    sobreposicao_minima_ha: minimaHa,
    grupos: { referencia: grupos.referencia, sensores_375m: [...grupos.sensores_375m].sort(), demais: [...grupos.demais].sort() },
    campos: { f: 'focos dentro do polígono em dia posterior ao do embargo: [satélite de referência, sensores de 375 m, demais de órbita polar]', uf: 'minuto UTC do foco mais recente', d: '[alertas DETER posteriores que cruzam o polígono, hectares sobrepostos]', ud: 'data do alerta DETER mais recente entre esses', m: 'índice do município do recorte, ou -1', a: 'áreas críticas, um bit por área', p: 'ponto dentro do polígono: [longitude, latitude]' },
    resumo,
    termos,
  });
  return resumo;
}
