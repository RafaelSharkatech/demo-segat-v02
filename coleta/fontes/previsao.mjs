// Previsão de vento e umidade da MET Norway (Locationforecast) para os pontos do recorte.
// Regras dos termos de uso, seguidas aqui:
//  - a chamada sai só do GitHub Actions, nunca do navegador nem de máquina de desenvolvimento;
//  - o cliente se identifica no cabeçalho User-Agent;
//  - coordenadas com no máximo quatro casas decimais;
//  - nova chamada só depois do prazo do cabeçalho Expires, e com If-Modified-Since;
//  - nada de chamada na hora cheia.

import { agoraISO, arred, gravarJSON, lerJSON } from '../lib/util.mjs';

const ENDERECO = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const CLIENTE = 'demo-segat-v02/2.0 github.com/RafaelSharkatech/demo-segat-v02';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (cabecalho) => (cabecalho && !Number.isNaN(Date.parse(cabecalho)) ? new Date(cabecalho).toISOString().replace(/\.\d+Z$/, 'Z') : null);

export async function coletar(recorte) {
  if (process.env.GITHUB_ACTIONS !== 'true') return null;
  const { cfg } = recorte;
  const anterior = await lerJSON(recorte.arquivo('previsao.json'));
  if (new Date().getUTCMinutes() === 0) await espera(90000);

  const pontos = [];
  const contagem = { pontos: cfg.previsao.pontos.length, chamadas: 0, novas: 0, sem_mudanca: 0, dentro_do_prazo: 0 };
  let atualizado = null;
  for (const p of cfg.previsao.pontos) {
    const lat = arred(p.lat, 4), lon = arred(p.lon, 4);
    const ant = anterior?.pontos?.find((x) => x.lat === lat && x.lon === lon);
    if (ant?.expira && Date.now() < Date.parse(ant.expira)) { pontos.push(ant); contagem.dentro_do_prazo++; continue; }
    const cabecalhos = { 'User-Agent': CLIENTE, 'Accept-Encoding': 'gzip' };
    if (ant?.modificado) cabecalhos['If-Modified-Since'] = new Date(ant.modificado).toUTCString();
    const r = await fetch(`${ENDERECO}?lat=${lat}&lon=${lon}`, { headers: cabecalhos, signal: AbortSignal.timeout(60000) });
    contagem.chamadas++;
    if (r.status === 304 && ant) { pontos.push({ ...ant, expira: iso(r.headers.get('expires')) || ant.expira }); contagem.sem_mudanca++; await espera(300); continue; }
    if (!r.ok) throw new Error(`MET Norway respondeu HTTP ${r.status} para ${p.nome}`);
    const j = await r.json();
    const serie = j.properties?.timeseries || [];
    if (!serie.length) throw new Error(`previsão vazia para ${p.nome}`);
    const limite = Date.now() + cfg.previsao.horas * 3600e3;
    const horas = [];
    for (const e of serie) {
      const d = e.data?.instant?.details;
      if (!d || Date.parse(e.time) > limite) continue;
      horas.push([e.time, arred(d.wind_speed, 1), Math.round(d.wind_from_direction), Math.round(d.relative_humidity), arred(d.air_temperature, 1)]);
    }
    const ponto = { nome: p.nome, lat, lon, atualizado_em: j.properties?.meta?.updated_at || null, modificado: iso(r.headers.get('last-modified')), expira: iso(r.headers.get('expires')), horas };
    if (ponto.atualizado_em && (!atualizado || ponto.atualizado_em > atualizado)) atualizado = ponto.atualizado_em;
    pontos.push(ponto);
    contagem.novas++;
    await espera(300);
  }
  atualizado ||= pontos.map((p) => p.atualizado_em).filter(Boolean).sort().at(-1) || null;

  await gravarJSON(recorte.arquivo('previsao.json'), {
    coletado_em: agoraISO(),
    atualizado_em: atualizado,
    colunas: ['hora UTC', 'vento em m/s', 'direção de onde vem o vento, em graus', 'umidade relativa em %', 'temperatura em °C'],
    pontos,
  });
  return {
    estado: 'ok',
    coletado_em: agoraISO(),
    dado_mais_recente: atualizado,
    contagem,
    fonte: 'MET Norway, Locationforecast 2.0 (previsão do Instituto Meteorológico da Noruega)',
    endereco: ENDERECO,
    licenca: 'CC BY 4.0 e NLOD 2.0',
    arquivos: ['previsao.json'],
  };
}
