// Reincidência de focos: células de cerca de 1 km com foco, um intervalo sem foco e foco de novo.
// O cálculo é da coleta (coleta/reincidencia.mjs); aqui as células são mostradas com as datas de cada sequência.

import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, num } from '../nucleo/formato.js';
import { avisar, registrar } from '../nucleo/registro.js';
import { FOLGA, adicionarCamada, ligar, mapa, telaVetores } from '../mapa/mapa.js';

const L = window.L;
const COR = '#35D0E8', MAX_LISTA = 100;
const grupo = L.layerGroup();
let dado = null, carga = null, celulas = [];

const el = (id) => document.getElementById(id);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
const dataDe = (deslocamento) => new Date((dado.dia0 + deslocamento) * 86400e3).toISOString().slice(0, 10);
const intervaloDe = ([d0, d1]) => (d0 === d1 ? dia(dataDe(d0)) : `${dia(dataDe(d0)).slice(0, 5)} a ${dia(dataDe(d1))}`);
const ondeDe = (m, a) => {
  const cfg = estado.cfg, onde = [];
  if (m >= 0) onde.push(cfg.municipios[m].nome);
  cfg.areas_criticas.forEach((x, i) => { if (a & (1 << i)) onde.push(x.curto || x.nome); });
  return onde;
};

function balao(c) {
  const [lat, lon, m, a, ep] = c.linha, onde = ondeDe(m, a);
  let h = `<b class="titulo">Reincidência de focos</b><span class="selo">célula de cerca de ${num(dado.celula_km)} km · ${plural(ep.length, 'sequência', 'sequências')}</span><br>`;
  ep.forEach((e, i) => {
    if (i) h += `<span class="nada">${plural(e[0] - ep[i - 1][1] - 1, 'dia', 'dias')} sem foco na célula</span><br>`;
    h += `${i + 1}ª sequência: ${esc(intervaloDe(e))} · ${plural(e[2], 'foco', 'focos')}<br>`;
  });
  h += `Centro da célula: ${lat.toFixed(4)}, ${lon.toFixed(4)}<br>`
    + (onde.length ? `Conta em: ${esc(onde.join(' · '))}` : 'Fora dos municípios e áreas do recorte; não conta nos indicadores')
    + '<div class="cruz vazio">Dias sem foco podem ser céu encoberto ou horário sem passagem de satélite. Sem dado de combate, não se distingue fogo que voltou de fogo contínuo que o satélite não viu.</div>';
  return h;
}

function carregar() {
  if (!carga) {
    carga = arquivo('reincidencia.json').then((d) => {
      dado = d;
      const pl = d.passo_graus.lat / 2, po = d.passo_graus.lon / 2;
      const diaRef = Math.floor((Date.parse(d.referencia) - 3 * 3600e3) / 86400e3) - d.dia0;
      celulas = d.celulas.map((linha) => {
        const [lat, lon, , , ep] = linha, recente = ep.at(-1)[0] >= diaRef - 6;
        const c = { linha, recente };
        c.camada = L.rectangle([[lat - pl, lon - po], [lat + pl, lon + po]], {
          renderer: telaVetores, color: COR, weight: recente ? 2 : 1, fillColor: COR, fillOpacity: recente ? 0.45 : 0.15,
        }).bindPopup(() => balao(c)).addTo(grupo);
        return c;
      });
    });
    carga.catch(() => { carga = null; });
  }
  return carga;
}

function desenharLista() {
  const lista = el('reiLista');
  lista.innerHTML = celulas.slice(0, MAX_LISTA).map((c, i) => {
    const [, , m, a, ep] = c.linha, onde = ondeDe(m, a);
    return `<div class="item" data-i="${i}"><span>${esc(dia(dataDe(ep.at(-1)[0])))}</span>
      <span>${plural(ep.length, 'sequência', 'sequências')}${onde.length ? ` · ${esc(onde.join(' · '))}` : ' <span class="fora">· fora da contagem</span>'}</span>
      <span>${plural(ep.reduce((s, e) => s + e[2], 0), 'foco', 'focos')}</span></div>`;
  }).join('') + (celulas.length > MAX_LISTA ? `<div class="vazio">Lista com as ${MAX_LISTA} de retorno mais recente, de ${num(celulas.length)}. Todas estão no mapa.</div>` : '');
}

async function mostrar(sim) {
  if (sim) {
    try { await carregar(); } catch (e) {
      avisar('Reincidência indisponível', String(e.message || e), 'err');
      registrar('REINCIDÊNCIA', `falha ao carregar: ${e.message}`, 'err');
      el('reiLigar').checked = false; ligar('reincidencia', false);
      return;
    }
    if (!el('reiLista').children.length) desenharLista();
  }
  el('reiLigar').checked = sim;
}

export function montarReincidencia() {
  const m = camadaDoManifesto('reincidencia'), ind = estado.indicadores?.total?.reincidencia;
  if (!m) { el('reiCartao').hidden = true; return; }
  const corData = m.janela ? ` nos ${m.janela.dias} dias da janela de focos` : '';
  el('reiNumeros').innerHTML = (ind ? `<dt>Células com reincidência, nos municípios e áreas</dt><dd>${num(ind.celulas)}</dd><dt>Com retorno nos 7 dias anteriores à coleta</dt><dd class="foco">${num(ind.com_retorno_7d)}</dd>` : '')
    + `<dt>Na caixa do recorte inteira</dt><dd>${num(m.contagem.celulas_com_reincidencia)} de ${num(m.contagem.celulas_com_foco)} células com foco</dd>`;
  el('reiNota').textContent = `Célula de cerca de ${num(m.celula_km)} km que teve foco de satélite de órbita polar, ficou pelo menos ${m.intervalo_min_dias} dias inteiros sem nenhum e voltou a ter${corData}. `
    + 'Dias sem foco podem ser céu encoberto ou horário sem passagem de satélite.';
  adicionarCamada({
    id: 'reincidencia', catalogo: 'reincidencia', nome: 'Reincidência de focos', amostra: { cor: 'rgba(53,208,232,.3)', borda: COR }, camada: grupo, ligada: false,
    legenda: [{ cor: 'rgba(53,208,232,.45)', borda: `2px solid ${COR}`, texto: 'retorno nos últimos 7 dias' }, { cor: 'rgba(53,208,232,.15)', borda: `1px solid ${COR}`, texto: 'retorno anterior' }],
    aoLigar: (sim) => mostrar(sim),
  });
  el('reiLigar').addEventListener('change', (e) => { ligar('reincidencia', e.target.checked); registrar('CAMADA', `Reincidência de focos: ${e.target.checked ? 'ligada' : 'desligada'}`, 'info'); });
  el('reiLista').addEventListener('click', (e) => {
    const item = e.target.closest('.item');
    if (!item) return;
    const c = celulas[+item.dataset.i], [lat, lon, , , ep] = c.linha;
    el('reiLista').querySelectorAll('.item').forEach((x) => x.classList.toggle('sel', x === item));
    mapa.flyToBounds(L.latLng(lat, lon).toBounds(6000), { ...FOLGA, duration: 0.7, maxZoom: 13 });
    mapa.once('moveend', () => c.camada.openPopup());
    registrar('REINCIDÊNCIA', `célula ${lat.toFixed(4)}, ${lon.toFixed(4)} · ${plural(ep.length, 'sequência', 'sequências')} · retorno em ${dia(dataDe(ep.at(-1)[0]))}`, 'info');
  });
}
