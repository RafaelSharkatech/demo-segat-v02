// Coleta das camadas que mudam: embargos, focos e alertas DETER, e cálculo dos indicadores.
//   node coletar.mjs                 todas
//   node coletar.mjs focos deter     só as citadas
// Cada fonte é independente: se uma falha, as outras seguem e o manifesto registra a falha,
// mantendo os dados da última coleta boa.

import * as deter from './fontes/deter.mjs';
import * as embargos from './fontes/embargos.mjs';
import * as focos from './fontes/focos.mjs';
import { calcular } from './indicadores.mjs';
import { carregarClassificador, carregarRecorte, registrar } from './lib/recorte.mjs';

const FONTES = { embargos, focos, deter };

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
    await registrar(recorte, id, entrada);
    console.log(`ok     ${id} · ${JSON.stringify(entrada.contagem)} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) {
    falhas++;
    await registrar(recorte, id, { estado: 'falhou', falha: String(e.message || e).slice(0, 300) });
    console.log(`FALHOU ${id} · ${e.message}`);
  }
}

try {
  const ind = await calcular(recorte);
  const f = ind.total.focos;
  console.log(`ok     indicadores · focos de referência 24 h/7 d/janela: ${f.referencia.h24}/${f.referencia.d7}/${f.referencia.janela} · DETER ${ind.total.deter.alertas} · embargos da crise ${ind.total.embargos.crise.termos}`);
} catch (e) {
  falhas++;
  console.log(`FALHOU indicadores · ${e.message}`);
}

if (falhas === lista.length + 1) process.exit(1);
