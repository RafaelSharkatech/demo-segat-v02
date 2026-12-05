// Coleta das camadas que mudam: embargos, focos, alertas DETER e situação dos embargos; depois, cruzamentos e indicadores.
//   node coletar.mjs                 todas
//   node coletar.mjs focos deter     só as citadas
// Cada fonte é independente: se uma falha, as outras seguem e o manifesto registra a falha,
// mantendo os dados da última coleta boa.

import * as deter from './fontes/deter.mjs';
import * as desembargos from './fontes/desembargos.mjs';
import * as embargos from './fontes/embargos.mjs';
import * as focos from './fontes/focos.mjs';
import * as previsao from './fontes/previsao.mjs';
import { calcular } from './indicadores.mjs';
import { carregarClassificador, carregarRecorte, registrar } from './lib/recorte.mjs';
import { agoraISO } from './lib/util.mjs';
import { calcularReincidencia } from './reincidencia.mjs';
import { cruzar } from './vigilancia.mjs';

// a situação dos embargos lê os arquivos gravados pela coleta de embargos, por isso vem depois
const FONTES = { embargos, focos, deter, desembargos, previsao };

const recorte = await carregarRecorte();
const classificador = await carregarClassificador(recorte);
const pedidas = process.argv.slice(2).filter((a) => a in FONTES);
const lista = pedidas.length ? pedidas : Object.keys(FONTES);

console.log(`Coleta do recorte ${recorte.cfg.nome}: ${lista.join(', ')}`);
let falhas = 0;
for (const id of lista) {
  const t0 = Date.now();
  try {
    const entrada = await FONTES[id].coletar(recorte, classificador);
    if (entrada === null) { console.log(`pulada ${id} · só é coletada no GitHub Actions`); continue; }
    await registrar(recorte, id, entrada);
    console.log(`ok     ${id} · ${JSON.stringify(entrada.contagem)} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) {
    falhas++;
    await registrar(recorte, id, { estado: 'falhou', falha: String(e.message || e).slice(0, 300) });
    console.log(`FALHOU ${id} · ${e.message}`);
  }
}

try {
  const r = await cruzar(recorte);
  await registrar(recorte, 'vigilancia', { estado: 'ok', coletado_em: agoraISO(), contagem: r, arquivos: ['embargos-vigilancia.json'] });
  console.log(`ok     vigilância · ${JSON.stringify(r)}`);
} catch (e) {
  falhas++;
  await registrar(recorte, 'vigilancia', { estado: 'falhou', falha: String(e.message || e).slice(0, 300) });
  console.log(`FALHOU vigilância · ${e.message}`);
}

try {
  const r = await calcularReincidencia(recorte, classificador);
  await registrar(recorte, 'reincidencia', r);
  console.log(`ok     reincidência · ${JSON.stringify(r.contagem)}`);
} catch (e) {
  falhas++;
  await registrar(recorte, 'reincidencia', { estado: 'falhou', falha: String(e.message || e).slice(0, 300) });
  console.log(`FALHOU reincidência · ${e.message}`);
}

try {
  const ind = await calcular(recorte);
  const f = ind.total.focos;
  console.log(`ok     indicadores · focos de referência 24 h/7 d/janela: ${f.referencia.h24}/${f.referencia.d7}/${f.referencia.janela} · DETER ${ind.total.deter.alertas} · embargos da crise ${ind.total.embargos.crise.termos}`);
} catch (e) {
  falhas++;
  console.log(`FALHOU indicadores · ${e.message}`);
}

if (falhas === lista.length + 3) process.exit(1);
