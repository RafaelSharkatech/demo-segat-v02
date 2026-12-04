// Embargos do Ibama. Regra central: termo antigo nunca aparece como atual.
// A página abre só com os termos lavrados desde a data de corte; os anteriores entram por botões de período.

import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, ha, num } from '../nucleo/formato.js';
import { caixaDe, pontoRepresentativo } from '../nucleo/geometria.js';
import { avisar, registrar } from '../nucleo/registro.js';
import { FOLGA, adicionarCamada, desenharPainel, mapa, telaVetores } from '../mapa/mapa.js';

const L = window.L;
const COR_CRISE = '#D4553A', COR_ANTIGO = '#8B938C';
const MAX_LISTA = 300, MAX_ROTULOS_ANO = 150, ZOOM_ROTULOS_ANO = 11;

const ligados = new Set(['crise']);
const porPeriodo = new Map(); // id do período → { feicoes, grupo }
const grupoGeral = L.layerGroup();
const rotulosAno = L.layerGroup();
let anteriores = null; // promessa da carga dos termos anteriores

const periodos = () => estado.cfg.embargos.periodos;
const rotuloPeriodo = (id) => periodos().find((p) => p.id === id)?.rotulo || (id === 'sem-data' ? 'Sem data' : id);
const nomesDe = (p) => {
  const cfg = estado.cfg, onde = [];
  if (p.m >= 0) onde.push(cfg.municipios[p.m].nome);
  cfg.areas_criticas.forEach((a, i) => { if (p.a & (1 << i)) onde.push(a.curto || a.nome); });
  return onde;
};

function balao(p) {
  const antigo = p.periodo !== 'crise';
  const corte = dia(estado.cfg.embargos.corte_crise);
  const onde = nomesDe(p);
  return `<b class="titulo">Embargo de ${esc(dia(p.data))}</b>`
    + (antigo ? `<span class="selo">anterior à crise atual · ${esc(rotuloPeriodo(p.periodo))}</span><br>` : `<span class="selo aviso">crise atual · desde ${esc(corte)}</span><br>`)
    + `Termo ${esc(p.termo || 'sem número')} · ${esc(p.tipo || 'tipo não informado')}<br>`
    + `Área declarada: ${esc(ha(p.area_declarada_ha))}<br>`
    + (p.sem_poligono ? 'Sem polígono: geometria derivada de um ponto<br>' : `Área do polígono: ${esc(ha(p.area_poligono_ha))}<br>`)
    + `Município (Ibama): ${esc(p.municipio || '—')}<br>`
    + (onde.length ? `Conta em: ${esc(onde.join(' · '))}<br>` : 'Fora dos municípios e áreas do recorte; não conta nos indicadores<br>')
    + '<span style="color:var(--ink3)">A camada publicada não informa desembargo.</span>';
}

function construir(id, feicoes) {
  const antigo = id !== 'crise';
  const cor = antigo ? COR_ANTIGO : COR_CRISE;
  const grupo = L.layerGroup();
  for (const f of feicoes) {
    const p = f.properties;
    const html = balao(p);
    const rep = pontoRepresentativo(f.geometry);
    f._rep = rep;
    if (!p.sem_poligono) {
      f._poligono = L.geoJSON(f, {
        renderer: telaVetores,
        style: antigo
          ? { color: cor, weight: 1.2, dashArray: '4 3', fillColor: cor, fillOpacity: 0.12 }
          : { color: cor, weight: 1.8, fillColor: cor, fillOpacity: 0.35 },
      }).bindPopup(html).addTo(grupo);
    }
    // marca no ponto representativo: no zoom do recorte inteiro o polígono é menor que um pixel
    f._marca = L.circleMarker([rep[1], rep[0]], {
      renderer: telaVetores, radius: antigo ? 3 : 4.5, weight: 1,
      color: antigo ? '#121815' : '#ffffff', fillColor: cor, fillOpacity: antigo ? 0.85 : 1,
    }).bindPopup(html).addTo(grupo);
  }
  porPeriodo.set(id, { feicoes, grupo });
}

async function carregarAnteriores() {
  if (!anteriores) {
    anteriores = arquivo('embargos-anteriores.geojson').then((fc) => {
      const grupos = new Map();
      for (const f of fc.features) {
        const id = f.properties.periodo;
        if (!grupos.has(id)) grupos.set(id, []);
        grupos.get(id).push(f);
      }
      for (const [id, feicoes] of grupos) construir(id, feicoes);
    });
    anteriores.catch(() => { anteriores = null; });
  }
  return anteriores;
}

const feicoesNoMapa = () => [...ligados].flatMap((id) => porPeriodo.get(id)?.feicoes || []);

function textoMostrando() {
  const corte = dia(estado.cfg.embargos.corte_crise);
  const outros = [...ligados].filter((id) => id !== 'crise').map(rotuloPeriodo);
  return { curto: ['crise atual', ...outros].join(' + '), html: `Mostrando: <b>crise atual (desde ${esc(corte)})</b>${outros.map((o) => ` + ${esc(o)}`).join('')}` };
}

function desenharBotoes() {
  const cont = camadaDoManifesto('embargos')?.contagem?.por_periodo || {};
  const ids = [...periodos().map((p) => p.id), ...(cont['sem-data'] ? ['sem-data'] : [])];
  document.getElementById('embPeriodos').innerHTML = ids.map((id) => {
    const n = cont[id] ?? 0;
    if (id === 'crise') return `<button class="fixo" type="button" disabled title="Sempre no mapa">${esc(rotuloPeriodo(id))} · ${num(n)}</button>`;
    return `<button class="antigo${ligados.has(id) ? ' on' : ''}" data-periodo="${id}" type="button" aria-pressed="${ligados.has(id)}">${esc(rotuloPeriodo(id))} · ${num(n)}</button>`;
  }).join('');
  document.getElementById('embMostrando').innerHTML = textoMostrando().html;
}

function desenharLista() {
  const todas = feicoesNoMapa().sort((x, y) => String(y.properties.data).localeCompare(String(x.properties.data)));
  const contam = todas.filter((f) => f.properties.conta).length;
  document.getElementById('embContagem').textContent = `· ${num(todas.length)} na caixa do recorte · ${num(contam)} contam nos indicadores`;
  const el = document.getElementById('embLista');
  if (!todas.length) { el.innerHTML = '<div class="vazio">Nenhum termo nos períodos escolhidos.</div>'; return; }
  el.innerHTML = todas.slice(0, MAX_LISTA).map((f, i) => {
    const p = f.properties;
    return `<div class="item${p.periodo !== 'crise' ? ' antigo' : ''}" data-i="${i}">
      <span>${esc(dia(p.data))}</span>
      <span>${esc(p.tipo || 'tipo não informado')}${p.conta ? '' : ' <span class="fora">· fora da contagem</span>'}</span>
      <span>${p.sem_poligono ? 'sem polígono' : esc(ha(p.area_poligono_ha))}</span></div>`;
  }).join('') + (todas.length > MAX_LISTA ? `<div class="vazio">Lista com os ${MAX_LISTA} mais recentes de ${num(todas.length)}. Todos estão no mapa.</div>` : '');
  el._feicoes = todas;
}

function irPara(f) {
  const c = caixaDe(f.geometry);
  const alvo = f.properties.sem_poligono ? L.latLng(f._rep[1], f._rep[0]).toBounds(3000) : L.latLngBounds([c[1], c[0]], [c[3], c[2]]);
  mapa.flyToBounds(alvo.pad(1.5), { ...FOLGA, duration: 0.7, maxZoom: 14 });
  mapa.once('moveend', () => f._marca.openPopup());
  const p = f.properties;
  registrar('EMBARGO', `${dia(p.data)} · termo ${p.termo || 'sem número'} · ${p.tipo || 'tipo não informado'}`, 'info');
}

function desenharRotulosAno() {
  rotulosAno.clearLayers();
  if (mapa.getZoom() < ZOOM_ROTULOS_ANO || !mapa.hasLayer(grupoGeral)) return;
  const b = mapa.getBounds();
  let n = 0;
  for (const id of ligados) {
    if (id === 'crise') continue;
    for (const f of porPeriodo.get(id)?.feicoes || []) {
      if (!b.contains([f._rep[1], f._rep[0]])) continue;
      if (++n > MAX_ROTULOS_ANO) return;
      L.tooltip({ permanent: true, direction: 'top', offset: [0, -3], className: 'rot-ano', pane: 'rotulos' })
        .setLatLng([f._rep[1], f._rep[0]])
        .setContent(esc(f.properties.data ? f.properties.data.slice(0, 4) : 's/ data'))
        .addTo(rotulosAno);
    }
  }
}

async function alternar(id) {
  if (ligados.has(id)) {
    ligados.delete(id);
    const g = porPeriodo.get(id);
    if (g) grupoGeral.removeLayer(g.grupo);
  } else {
    try { await carregarAnteriores(); } catch (e) {
      avisar('Embargos anteriores indisponíveis', String(e.message || e), 'err');
      registrar('EMBARGOS', `falha ao carregar termos anteriores: ${e.message}`, 'err');
      return;
    }
    ligados.add(id);
    const g = porPeriodo.get(id);
    if (g) {
      grupoGeral.addLayer(g.grupo);
      // os da crise ficam por cima dos antigos
      for (const f of porPeriodo.get('crise')?.feicoes || []) { f._poligono?.bringToFront(); f._marca.bringToFront(); }
    }
  }
  desenharBotoes(); desenharLista(); desenharPainel(); desenharRotulosAno();
  registrar('EMBARGOS', `no mapa: ${textoMostrando().curto}`, 'info');
}

export async function montarEmbargos() {
  const corte = dia(estado.cfg.embargos.corte_crise);
  adicionarCamada({
    id: 'embargos', catalogo: 'embargos', nome: 'Embargos do Ibama', amostra: { cor: COR_CRISE }, camada: grupoGeral, ligada: true,
    extra: () => `no mapa: ${textoMostrando().curto}`,
    legenda: [{ cor: COR_CRISE, texto: `desde ${corte}` }, { cor: 'rgba(139,147,140,.3)', borda: `1px dashed ${COR_ANTIGO}`, texto: 'anteriores, com o ano' }],
    aoLigar: () => desenharRotulosAno(),
  });
  rotulosAno.addTo(mapa);
  desenharBotoes();
  document.getElementById('embNota').textContent =
    'A camada publicada pelo Ibama não informa se o termo foi desembargado. "Sem polígono" indica geometria derivada de um ponto.';

  document.getElementById('embPeriodos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-periodo]');
    if (b) alternar(b.dataset.periodo);
  });
  document.getElementById('embLista').addEventListener('click', (e) => {
    const item = e.target.closest('.item');
    const lista = document.getElementById('embLista');
    if (!item || !lista._feicoes) return;
    lista.querySelectorAll('.item').forEach((x) => x.classList.toggle('sel', x === item));
    irPara(lista._feicoes[+item.dataset.i]);
  });
  mapa.on('zoomend moveend', desenharRotulosAno);

  try {
    const fc = await arquivo('embargos-crise.geojson');
    construir('crise', fc.features);
    grupoGeral.addLayer(porPeriodo.get('crise').grupo);
    desenharLista();
    registrar('EMBARGOS', `${fc.features.length} termos desde ${corte} na caixa do recorte`, 'ok');
  } catch (e) {
    document.getElementById('embLista').innerHTML = `<div class="vazio">Embargos indisponíveis: ${esc(e.message)}</div>`;
    registrar('EMBARGOS', `falha ao carregar: ${e.message}`, 'err');
  }
}
