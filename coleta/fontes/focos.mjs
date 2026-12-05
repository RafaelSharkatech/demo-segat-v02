// Focos de calor do INPE dentro da caixa do recorte.
// Mês fechado é processado uma vez e reaproveitado; a cada coleta só o mês corrente é refeito.

import { agoraISO, buscar, gravarJSON, lerJSON } from '../lib/util.mjs';

const BASE = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv';
const DIA = 86400e3;
const MARGEM_FECHAMENTO_DIAS = 2; // um mês só é dado como fechado dois dias depois de acabar

const mesDe = (d) => d.toISOString().slice(0, 7);
const pad = (n) => String(n).padStart(2, '0');

/** Lê um CSV do INPE em fluxo e chama fn(colunas) só para as linhas dentro da caixa. */
export async function lerCSV(url, caixa, fn) {
  const r = await buscar(url, { limiteMs: 900000 });
  const dec = new TextDecoder('utf-8');
  let resto = '', idx = null, linhas = 0;
  const trata = (linha) => {
    if (!linha) return;
    const c = linha.split(',');
    if (!idx) {
      idx = Object.fromEntries(c.map((nome, i) => [nome.trim(), i]));
      for (const campo of ['id', 'lat', 'lon', 'data_hora_gmt', 'satelite', 'frp']) if (!(campo in idx)) throw new Error(`CSV sem a coluna ${campo}`);
      return;
    }
    linhas++;
    const lat = +c[idx.lat], lon = +c[idx.lon];
    if (lat < caixa.sul || lat > caixa.norte || lon < caixa.oeste || lon > caixa.leste) return;
    fn({ id: c[idx.id], lat, lon, quando: c[idx.data_hora_gmt], sat: c[idx.satelite].trim(), frp: c[idx.frp] });
  };
  for await (const pedaco of r.body) {
    const texto = resto + dec.decode(pedaco, { stream: true });
    const partes = texto.split('\n');
    resto = partes.pop();
    for (const l of partes) trata(l.trimEnd());
  }
  trata(resto.trimEnd());
  return { linhas, modificado: r.headers.get('last-modified') };
}

async function existe(url) {
  try { await buscar(url, { method: 'HEAD', tentativas: 1, limiteMs: 30000 }); return true; } catch { return false; }
}

export async function coletar(recorte, classificador) {
  const { cfg } = recorte;
  const agora = new Date();
  const inicio = new Date(agora.getTime() - cfg.focos.janela_dias * DIA);
  const geo = new Set(cfg.focos.geoestacionarios);
  const limiteGeo = agora.getTime() - cfg.focos.geoestacionarios_horas * 3600e3;

  // meses que tocam a janela
  const meses = [];
  for (let d = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1)); d <= agora; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) meses.push(mesDe(d));

  const arquivos = [], geoRecentes = [];
  const satGeo = [];
  let maisRecente = 0;
  const contagem = { polares_na_janela: 0, referencia_na_janela: 0, geoestacionarios_recentes: 0 };
  const satelites = new Set();

  for (const mes of meses) {
    const caminho = recorte.arquivo('focos', `${mes}.json`);
    const [ano, m] = mes.split('-').map(Number);
    const fimDoMes = Date.UTC(ano, m, 1); // primeiro instante do mês seguinte
    const fechado = agora.getTime() > fimDoMes + MARGEM_FECHAMENTO_DIAS * DIA;
    let dado = await lerJSON(caminho);

    if (!(dado && dado.fechado && fechado)) {
      const sats = [], linhas = [], vistos = new Set();
      const junta = (f) => {
        if (vistos.has(f.id)) return;
        vistos.add(f.id);
        const t = Date.parse(f.quando.replace(' ', 'T') + 'Z');
        if (Number.isNaN(t)) return;
        if (geo.has(f.sat)) {
          if (t >= limiteGeo) {
            let s = satGeo.indexOf(f.sat); if (s < 0) s = satGeo.push(f.sat) - 1;
            const { m: mu, a } = classificador.ponto(f.lon, f.lat);
            geoRecentes.push([+f.lat.toFixed(4), +f.lon.toFixed(4), Math.round(t / 60000), s, f.frp === '' ? null : +(+f.frp).toFixed(1), mu, a]);
          }
          return;
        }
        let s = sats.indexOf(f.sat); if (s < 0) s = sats.push(f.sat) - 1;
        const { m: mu, a } = classificador.ponto(f.lon, f.lat);
        linhas.push([+f.lat.toFixed(4), +f.lon.toFixed(4), Math.round(t / 60000), s, f.frp === '' ? null : +(+f.frp).toFixed(1), mu, a]);
      };
      const urlMes = `${BASE}/mensal/Brasil/focos_mensal_br_${mes.replace('-', '')}.csv`;
      const origem = [];
      if (await existe(urlMes)) { const r = await lerCSV(urlMes, cfg.caixa, junta); origem.push({ url: urlMes, modificado: r.modificado }); }
      if (!fechado) {
        // o arquivo mensal fecha na véspera; os diários de ontem e de hoje completam
        for (const atras of [1, 0]) {
          const d = new Date(agora.getTime() - atras * DIA);
          if (mesDe(d) !== mes) continue;
          const urlDia = `${BASE}/diario/Brasil/focos_diario_br_${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}.csv`;
          if (await existe(urlDia)) { const r = await lerCSV(urlDia, cfg.caixa, junta); origem.push({ url: urlDia, modificado: r.modificado }); }
        }
      }
      if (!origem.length) throw new Error(`nenhum arquivo de focos disponível para ${mes}`);
      linhas.sort((x, y) => x[2] - y[2]);
      dado = { mes, fechado, coletado_em: agoraISO(), satelites: sats, colunas: ['lat', 'lon', 'minuto_utc', 'satelite', 'frp', 'municipio', 'areas'], origem, linhas };
      await gravarJSON(caminho, dado);
      console.log(`  focos ${mes}: ${linhas.length} de órbita polar na caixa${fechado ? ' (mês fechado)' : ''}`);
    } else {
      console.log(`  focos ${mes}: reaproveitado (mês fechado, ${dado.linhas.length} focos)`);
    }

    arquivos.push(`focos/${mes}.json`);
    const iRef = dado.satelites.indexOf(cfg.focos.satelite_referencia);
    dado.satelites.forEach((s) => satelites.add(s));
    const minInicio = inicio.getTime() / 60000;
    for (const l of dado.linhas) {
      if (l[2] * 60000 > maisRecente) maisRecente = l[2] * 60000;
      if (l[2] < minInicio) continue;
      contagem.polares_na_janela++;
      if (l[3] === iRef) contagem.referencia_na_janela++;
    }
  }

  geoRecentes.sort((x, y) => x[2] - y[2]);
  for (const l of geoRecentes) if (l[2] * 60000 > maisRecente) maisRecente = l[2] * 60000;
  contagem.geoestacionarios_recentes = geoRecentes.length;
  await gravarJSON(recorte.arquivo('focos', 'geoestacionarios-recentes.json'), {
    horas: cfg.focos.geoestacionarios_horas, coletado_em: agoraISO(), satelites: satGeo,
    colunas: ['lat', 'lon', 'minuto_utc', 'satelite', 'frp', 'municipio', 'areas'], linhas: geoRecentes,
  });

  return {
    estado: 'ok',
    coletado_em: agoraISO(),
    dado_mais_recente: maisRecente ? new Date(maisRecente).toISOString().replace(/\.\d+Z$/, 'Z') : null,
    janela: { desde: inicio.toISOString().replace(/\.\d+Z$/, 'Z'), dias: cfg.focos.janela_dias },
    contagem,
    satelites: [...satelites].sort(),
    satelite_referencia: cfg.focos.satelite_referencia,
    fonte: 'INPE, Programa Queimadas (focos de calor)',
    endereco: `${BASE}/`,
    licenca: 'não localizada; publicado pelo INPE como dado aberto',
    arquivos,
    arquivo_geoestacionarios: 'focos/geoestacionarios-recentes.json',
  };
}
