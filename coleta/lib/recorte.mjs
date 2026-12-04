import { join } from 'node:path';
import { caixaDe, pontoEmGeometria, pontoNaCaixa, pontoRepresentativo, verticesDe } from '../../assets/js/nucleo/geometria.js';
import { RAIZ, agoraISO, gravarJSON, lerJSON } from './util.mjs';

export async function carregarRecorte(id = process.env.RECORTE || 'baixo-tapajos') {
  const cfg = await lerJSON(join(RAIZ, 'recortes', `${id}.json`));
  if (!cfg) throw new Error(`recorte ${id} não encontrado em recortes/`);
  const pasta = join(RAIZ, 'dados', cfg.id);
  return { cfg, pasta, arquivo: (...p) => join(pasta, ...p) };
}

/** Grava a entrada de uma camada no manifesto, preservando as outras. */
export async function registrar(recorte, id, entrada) {
  const caminho = recorte.arquivo('manifesto.json');
  const m = (await lerJSON(caminho)) || { recorte: recorte.cfg.id, camadas: {} };
  const anterior = m.camadas[id];
  if (entrada.estado === 'falhou' && anterior) {
    // mantém os dados da última coleta boa e anota a falha
    m.camadas[id] = { ...anterior, estado: 'falhou', falha_em: agoraISO(), falha: entrada.falha };
  } else {
    m.camadas[id] = entrada;
  }
  m.gerado_em = agoraISO();
  await gravarJSON(caminho, m, { legivel: true });
  return m;
}

/**
 * Classificador: diz em que município do recorte e em que áreas críticas um ponto ou polígono cai.
 * m = índice do município em cfg.municipios (ou -1); a = máscara de bits das áreas, na ordem de cfg.areas_criticas.
 */
export async function carregarClassificador(recorte) {
  const mun = await lerJSON(recorte.arquivo('limites', 'municipios.geojson'));
  const areas = await lerJSON(recorte.arquivo('limites', 'areas-criticas.geojson'));
  if (!mun || !areas) throw new Error('limites ausentes: rode "node limites.mjs" antes da coleta');
  const prepara = (fc, ordem, chave) =>
    ordem.map((id) => {
      const f = fc.features.find((x) => String(x.properties[chave]) === String(id));
      return f ? { geom: f.geometry, caixa: caixaDe(f.geometry) } : null;
    });
  const municipios = prepara(mun, recorte.cfg.municipios.map((m) => m.codigo), 'codigo');
  const criticas = prepara(areas, recorte.cfg.areas_criticas.map((a) => a.id), 'id');

  function ponto(lon, lat) {
    let m = -1, a = 0;
    for (let i = 0; i < municipios.length; i++) {
      const x = municipios[i];
      if (x && pontoNaCaixa(lon, lat, x.caixa) && pontoEmGeometria(lon, lat, x.geom)) { m = i; break; }
    }
    for (let i = 0; i < criticas.length; i++) {
      const x = criticas[i];
      if (x && pontoNaCaixa(lon, lat, x.caixa) && pontoEmGeometria(lon, lat, x.geom)) a |= 1 << i;
    }
    return { m, a };
  }

  /** Polígono: município pelo ponto representativo; área crítica se o ponto representativo ou algum vértice cair nela. */
  function geometria(geom) {
    const rep = pontoRepresentativo(geom);
    if (!rep) return { m: -1, a: 0 };
    const r = ponto(rep[0], rep[1]);
    for (let i = 0; i < criticas.length; i++) {
      const x = criticas[i];
      if (!x || r.a & (1 << i)) continue;
      for (const v of verticesDe(geom)) {
        if (pontoNaCaixa(v[0], v[1], x.caixa) && pontoEmGeometria(v[0], v[1], x.geom)) { r.a |= 1 << i; break; }
      }
    }
    return r;
  }

  return { ponto, geometria };
}

/** Data (AAAA-MM-DD) no horário de Brasília a partir de milissegundos UTC. */
export const dataBrasilia = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
