// Focos de calor (INPE) e alertas DETER.
// Os períodos dos focos são contados até a hora da coleta.

import { arquivo, camadaDoManifesto, estado, referencia } from '../nucleo/dados.js';
import { coord, dataHora, dia, esc, ha, num, quando } from '../nucleo/formato.js';
import { caixaDe } from '../nucleo/geometria.js';
import { avisar, registrar } from '../nucleo/registro.js';
import { CamadaPontos } from '../mapa/pontos.js';
import { FOLGA, adicionarCamada, camadaPorId, desenharPainel, ligar, mapa, telaVetores } from '../mapa/mapa.js';

const L = window.L;

const PERIODOS = [{ h: 24, rotulo: '24 h' }, { h: 72, rotulo: '72 h' }, { h: 168, rotulo: '7 dias' }, { h: 720, rotulo: '30 dias' }, { h: 1440, rotulo: '60 dias' }];
const MODOS = [{ id: 'polares', rotulo: 'Órbita polar (todos)' }, { id: 'referencia', rotulo: 'Só o de referência' }];
// foco: sempre opaco e com contorno. Branco cheio até 24 horas; anel branco com miolo escuro até 7 dias;
// ponto escuro menor com anel fino nos mais antigos. Vermelho, laranja e amarelo ficam para a situação.
const COR = { h24: '#FFFFFF', d7: '#121815', antigo: '#121815', geo: '#9FB6FF' };
const TRACO = {
  h24: { cor: COR.h24, larg: 1.2, k: 1.15, ordem: 3 },
  d7: { cor: COR.d7, borda: '#FFFFFF', larg: 1.5, k: 1, ordem: 1 },
  antigo: { cor: COR.antigo, borda: 'rgba(255,255,255,.85)', larg: 0.9, k: 0.78, ordem: 0 },
  geo: { cor: COR.geo, larg: 1.2, k: 1, ordem: 2 },
};

let periodoH = 168, modo = 'polares', comGeo = false;
const camadaFocos = new CamadaPontos({ painel: 'pontos' });
let pedido = 0;

const rotuloPeriodo = () => PERIODOS.find((p) => p.h === periodoH).rotulo;
const nomesDe = (m, a) => {
  const cfg = estado.cfg, onde = [];
  if (m >= 0) onde.push(cfg.municipios[m].nome);
  cfg.areas_criticas.forEach((x, i) => { if (a & (1 << i)) onde.push(x.curto || x.nome); });
  return onde;
};

// ---------------------------------------------------------------- focos

async function atualizarFocos() {
  const meu = ++pedido;
  const man = camadaDoManifesto('focos');
  const resumo = document.getElementById('focoResumo');
  if (!man) { resumo.innerHTML = '<dt>Focos indisponíveis</dt><dd>sem coleta</dd>'; return; }
  const ref = referencia().getTime() / 60000;
  const desde = ref - periodoH * 60;
  const mesMin = new Date(desde * 60000).toISOString().slice(0, 7);
  const arquivos = man.arquivos.filter((a) => a.slice(-12, -5) >= mesMin);
  resumo.innerHTML = '<dt>Carregando focos…</dt><dd></dd>';

  let meses, geo = null;
  try {
    meses = await Promise.all(arquivos.map(arquivo));
    if (comGeo && man.arquivo_geoestacionarios) geo = await arquivo(man.arquivo_geoestacionarios);
  } catch (e) {
    resumo.innerHTML = `<dt>Focos indisponíveis</dt><dd>${esc(e.message)}</dd>`;
    registrar('FOCOS', `falha ao carregar: ${e.message}`, 'err');
    return;
  }
  if (meu !== pedido) return; // o usuário já pediu outro período

  const pontos = [], porSat = new Map();
  let contam = 0;
  const junta = (dado, ehGeo) => {
    const iRef = dado.satelites.indexOf(man.satelite_referencia);
    for (const [lat, lon, t, s, frp, m, a] of dado.linhas) {
      if (t < desde || t > ref) continue;
      if (!ehGeo && modo === 'referencia' && s !== iRef) continue;
      const idade = (ref - t) / 60;
      const sat = dado.satelites[s];
      pontos.push({ lat, lon, t, sat, frp, m, a, geo: ehGeo, ref: !ehGeo && s === iRef, ...(ehGeo ? TRACO.geo : idade <= 24 ? TRACO.h24 : idade <= 168 ? TRACO.d7 : TRACO.antigo) });
      porSat.set(sat, (porSat.get(sat) || 0) + 1);
      if (m >= 0 || a) contam++;
    }
  };
  meses.forEach((d) => junta(d, false));
  if (geo) junta(geo, true);
  pontos.sort((x, y) => (x.geo === y.geo ? x.t - y.t : x.geo ? -1 : 1)); // os mais recentes por cima; geoestacionários por baixo
  camadaFocos.definir(pontos);

  resumo.innerHTML = `<dt>Focos no período, na caixa do recorte</dt><dd>${num(pontos.length)}</dd>
    <dt>Dentro dos municípios e áreas que contam</dt><dd>${num(contam)}</dd>
    <dt>Período contado até</dt><dd>${esc(quando(man.coletado_em))}</dd>`;
  document.getElementById('focoPorSatelite').innerHTML = '<tr><th>Satélite</th><th class="n">Focos</th></tr>'
    + [...porSat.entries()].sort((x, y) => y[1] - x[1]).map(([s, n]) =>
      `<tr><td>${esc(s)}${s === man.satelite_referencia ? ' · referência' : ''}${estado.cfg.focos.geoestacionarios.includes(s) ? ' · geoestacionário' : ''}</td><td class="n">${num(n)}</td></tr>`).join('');
  desenharPainel();
  registrar('FOCOS', `${rotuloPeriodo()} · ${modo === 'referencia' ? 'satélite de referência' : 'órbita polar'}${comGeo ? ' + geoestacionários' : ''} · ${pontos.length} focos`, 'info');
}

function balaoFoco(p) {
  const onde = nomesDe(p.m, p.a);
  return `<b class="titulo">Foco de calor · ${esc(p.sat)}</b>`
    + (p.ref ? '<span class="selo">satélite de referência</span><br>' : p.geo ? '<span class="selo">geoestacionário</span><br>' : '')
    + `${esc(dataHora(p.t * 60000))} (Brasília)<br>`
    + (p.frp !== null ? `Potência radiativa: ${esc(num(p.frp, 1))} MW<br>` : '')
    + `${esc(coord(p.lat, p.lon))}<br>`
    + (onde.length ? `Em: ${esc(onde.join(' · '))}` : 'Fora dos municípios e áreas do recorte; não conta nos indicadores');
}

function chips(el, itens, atual, chave) {
  el.innerHTML = itens.map((i) => `<button type="button" data-v="${i[chave]}" class="${i[chave] === atual ? 'on' : ''}" aria-pressed="${i[chave] === atual}">${esc(i.rotulo)}</button>`).join('');
}

// ---------------------------------------------------------------- DETER

const CORES_DETER = {
  DESMATAMENTO_CR: '#C46BB0', DESMATAMENTO_VEG: '#C46BB0', CICATRIZ_DE_QUEIMADA: '#B8793A',
  DEGRADACAO: '#9A8FD0', MINERACAO: '#B9C2D0', CS_DESORDENADO: '#5FA8B8', CS_GEOMETRICO: '#5FA8B8',
};
const corDeter = (classe) => CORES_DETER[classe] || '#A7B3A9';
const grupoDeter = L.layerGroup();
let deterCarregado = null;

function balaoDeter(p) {
  const onde = nomesDe(p.m, p.a);
  return `<b class="titulo">Alerta DETER de ${esc(dia(p.data))}</b>`
    + `${esc(p.classe_nome)}<br>Área: ${esc(ha(p.area_ha))}<br>`
    + `Sensor: ${esc([p.satelite, p.sensor].filter(Boolean).join(' / ') || '—')}<br>`
    + `Município (INPE): ${esc(p.municipio || '—')}${p.uc ? `<br>Unidade de conservação: ${esc(p.uc)}` : ''}<br>`
    + (onde.length ? `Conta em: ${esc(onde.join(' · '))}` : 'Fora dos municípios e áreas do recorte; não conta nos indicadores');
}

function carregarDeter() {
  if (!deterCarregado) {
    deterCarregado = arquivo('deter.geojson').then((fc) => {
      for (const f of fc.features) {
        const cor = corDeter(f.properties.classe);
        f._camada = L.geoJSON(f, { renderer: telaVetores, style: { color: cor, weight: 1, fillColor: cor, fillOpacity: 0.3 } })
          .bindPopup(balaoDeter(f.properties)).addTo(grupoDeter);
      }
      const lista = fc.features.filter((f) => f.properties.conta).slice(0, 100);
      const el = document.getElementById('deterLista');
      el._feicoes = lista;
      el.innerHTML = lista.map((f, i) => `<div class="item" data-i="${i}"><span>${esc(dia(f.properties.data))}</span><span>${esc(f.properties.classe_nome)}</span><span>${esc(ha(f.properties.area_ha))}</span></div>`).join('')
        + `<div class="vazio">Lista com os ${lista.length} alertas mais recentes que contam nos indicadores. Todos os ${num(fc.features.length)} da caixa estão no mapa.</div>`;
      registrar('DETER', `${fc.features.length} alertas carregados`, 'ok');
      return fc;
    });
    deterCarregado.catch((e) => {
      deterCarregado = null;
      avisar('Alertas DETER indisponíveis', String(e.message || e), 'err');
      registrar('DETER', `falha ao carregar: ${e.message}`, 'err');
    });
  }
  return deterCarregado;
}

function montarDeter() {
  const man = camadaDoManifesto('deter');
  const classes = estado.indicadores?.total?.deter?.por_classe || {};
  const usadas = Object.keys(classes);
  const legenda = [...new Map(usadas.map((c) => [corDeter(c), c])).entries()]
    .map(([cor, c]) => ({ cor, texto: c.startsWith('DESMATAMENTO') ? 'desmatamento' : c.startsWith('CS_') ? 'corte seletivo' : classes[c].nome.toLowerCase() }));
  adicionarCamada({
    id: 'deter', catalogo: 'deter', nome: 'Alertas DETER', amostra: { cor: '#C46BB0' }, camada: grupoDeter, ligada: false,
    extra: () => (man ? `desde ${dia(man.desde)}` : ''),
    legenda,
    aoLigar: (sim) => {
      document.getElementById('deterLigar').checked = sim;
      if (sim) carregarDeter()?.then(() => grupoDeter.eachLayer((l) => l.bringToBack())).catch(() => {});
    },
  });
  document.getElementById('deterContagem').textContent = man ? `· ${num(estado.indicadores?.total?.deter?.alertas)} contam · ${num(man.contagem.total)} na caixa` : '';
  document.getElementById('deterClasses').innerHTML = '<tr><th>Classe</th><th class="n">Alertas</th><th class="n">Área</th></tr>'
    + Object.entries(classes).sort((x, y) => y[1].area_ha - x[1].area_ha).map(([, c]) => `<tr><td>${esc(c.nome)}</td><td class="n">${num(c.alertas)}</td><td class="n">${esc(ha(c.area_ha))}</td></tr>`).join('');
  document.getElementById('deterNota').textContent = man
    ? `Tabela: alertas desde ${dia(man.desde)} dentro dos municípios e áreas que contam. Alerta mais recente: ${quando(man.dado_mais_recente)}. ${man.nota || ''}`
    : 'Alertas indisponíveis: sem coleta registrada.';
  document.getElementById('deterLista').innerHTML = '<div class="vazio">Ligue a camada para carregar os alertas.</div>';

  document.getElementById('deterLigar').addEventListener('change', (e) => {
    ligar('deter', e.target.checked);
    registrar('CAMADA', `Alertas DETER: ${e.target.checked ? 'ligada' : 'desligada'}`, 'info');
  });
  document.getElementById('deterLista').addEventListener('click', (e) => {
    const item = e.target.closest('.item');
    const el = document.getElementById('deterLista');
    if (!item || !el._feicoes) return;
    const f = el._feicoes[+item.dataset.i];
    el.querySelectorAll('.item').forEach((x) => x.classList.toggle('sel', x === item));
    const c = caixaDe(f.geometry);
    mapa.flyToBounds(L.latLngBounds([c[1], c[0]], [c[3], c[2]]).pad(1), { ...FOLGA, duration: 0.7, maxZoom: 14 });
    mapa.once('moveend', () => f._camada.openPopup());
    registrar('DETER', `${dia(f.properties.data)} · ${f.properties.classe_nome} · ${ha(f.properties.area_ha)}`, 'info');
  });
}

// ---------------------------------------------------------------- montagem

/** Põe no mapa os focos de órbita polar de toda a janela coletada. Usado pela vigilância de embargo. */
export function mostrarJanelaInteira() {
  document.querySelector(`#focoPeriodos button[data-v="${PERIODOS.at(-1).h}"]`)?.click();
  document.querySelector('#focoSatelites button[data-v="polares"]')?.click();
  ligar('focos', true);
}

export async function montarFogo() {
  adicionarCamada({
    id: 'focos', catalogo: 'focos', nome: 'Focos de calor', amostra: { cor: COR.h24, ponto: true }, camada: camadaFocos, ligada: true,
    extra: () => `${rotuloPeriodo()} até a coleta · ${modo === 'referencia' ? 'satélite de referência' : 'órbita polar'}${comGeo ? ' + geoestacionários' : ''}`,
    legenda: () => [{ cor: COR.h24, ponto: true, texto: 'foco até 24 h' }, { cor: COR.d7, borda: '2px solid #FFFFFF', ponto: true, texto: 'até 7 dias' }, ...(periodoH > 168 ? [{ cor: COR.antigo, borda: '1px solid rgba(255,255,255,.85)', ponto: true, texto: 'mais antigos' }] : []),
      ...(comGeo ? [{ cor: COR.geo, ponto: true, texto: 'geoestacionário' }] : [])],
  });

  const elP = document.getElementById('focoPeriodos'), elS = document.getElementById('focoSatelites');
  const redesenha = () => { chips(elP, PERIODOS, periodoH, 'h'); chips(elS, MODOS, modo, 'id'); };
  redesenha();
  elP.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; periodoH = +b.dataset.v; redesenha(); atualizarFocos(); });
  elS.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; modo = b.dataset.v; redesenha(); atualizarFocos(); });
  document.getElementById('focoGeo').addEventListener('change', (e) => { comGeo = e.target.checked; atualizarFocos(); });
  document.getElementById('focoNota').textContent =
    'Um foco indica calor detectado pelo sensor; a posição tem a incerteza do tamanho do pixel. As contagens por satélite não devem ser somadas: o mesmo fogo é visto por mais de um.';

  mapa.on('click', (e) => {
    if (!camadaPorId('focos')?.ligada) return;
    const p = camadaFocos.maisProximo(e.latlng);
    if (!p) return;
    // abre depois do clique dos polígonos: o foco fica por cima
    setTimeout(() => L.popup().setLatLng([p.lat, p.lon]).setContent(balaoFoco(p)).openOn(mapa), 0);
  });

  montarDeter();
  await atualizarFocos();
}
