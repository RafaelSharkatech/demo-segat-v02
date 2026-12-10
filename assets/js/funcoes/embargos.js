// Embargos do Ibama. Regra central: termo antigo ou fora de vigor nunca aparece como atual.
// A página abre só com os termos vigentes lavrados desde a data de corte. Os anteriores entram por botões de período;
// os desembargados, por um botão próprio. Para cada polígono, a coleta já cruzou focos e alertas posteriores ao embargo.

import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, ha, num, quandoCurto } from '../nucleo/formato.js';
import { explicar } from '../nucleo/janela.js';
import { caixaDe, pontoRepresentativo } from '../nucleo/geometria.js';
import { avisar, registrar } from '../nucleo/registro.js';
import { PESO, aoMudarSituacao, classeDoPonto, estadoDoTermo, nomeDoEstado } from '../nucleo/situacao.js';
import { FOLGA, adicionarCamada, desenharPainel, mapa, telaVetores } from '../mapa/mapa.js';
import { mostrarJanelaInteira } from './fogo.js';

const L = window.L;
const COR_CRISE = '#4F9CF5', COR_ANTIGO = '#8B938C', COR_DESEMB = '#5FA8B8';
// contorno do termo com sinal, nas cores de situação
const COR_SINAL = { alerta: '#E5484D', estranha: '#F2C230' };
const MAX_LISTA = 300, MAX_ROTULOS_ANO = 150, ZOOM_ROTULOS_ANO = 11;

const ligados = new Set(['crise']);
const porPeriodo = new Map(); // id do período → { feicoes, grupo }, só termos vigentes
const foraDeVigor = { feicoes: [], grupo: L.layerGroup(), ligado: false, carga: null };
const grupoGeral = L.layerGroup();
const rotulosAno = L.layerGroup();
let anteriores = null; // promessa da carga dos termos anteriores
let situacao = null;   // embargos-situacao.json: situação de cada termo na tabela do Ibama
let vigilancia = null; // embargos-vigilancia.json: focos e alertas posteriores, por termo
let indice = null;     // queimada/embargos.json e queimada/resumo.json: índice de queimada dentro de cada polígono
let ordem = 'sinal', tipoEscolhido = '';

const periodos = () => estado.cfg.embargos.periodos;
const rotuloPeriodo = (id) => periodos().find((p) => p.id === id)?.rotulo || (id === 'sem-data' ? 'Sem data' : id);
const nomesDe = (p) => {
  const cfg = estado.cfg, onde = [];
  if (p.m >= 0) onde.push(cfg.municipios[p.m].nome);
  cfg.areas_criticas.forEach((a, i) => { if (p.a & (1 << i)) onde.push(a.curto || a.nome); });
  return onde;
};
const situacaoDe = (p) => (p.desembargo_data !== undefined ? 'd' : situacao?.situacoes?.[p.chave] || null);
const detalheDe = (p) => (p.desembargo_data !== undefined ? { data: p.desembargo_data, tipo: p.desembargo_tipo } : situacao?.detalhes?.[p.chave] || {});
const cruzamentoDe = (p) => vigilancia?.termos?.[p.chave] || null;
const queimadaDe = (p) => indice?.termos?.[p.chave] || null; // [ha queimados, ha com dado válido, ha do polígono na grade]
const pct = (parte, todo) => (todo > 0 ? `${num((100 * parte) / todo, 1)}%` : '—');
const focosDe = (p) => { const f = cruzamentoDe(p)?.f; return f ? f[0] + f[1] + f[2] : 0; };
const diaDoIso = (iso) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;

/** Texto do cruzamento de um termo com focos e alertas, para o balão. */
function htmlCruzamento(p) {
  const s = situacaoDe(p);
  if (s === 'd' || s === 'c') return ''; // termo fora de vigor: o cruzamento posterior ao embargo não se aplica
  if (p.sem_poligono) return '<div class="cruz vazio">Sem polígono: o cruzamento com focos e alertas não é feito.</div>';
  if (!vigilancia) return '<div class="cruz vazio">Cruzamento com focos e alertas indisponível nesta coleta.</div>';
  const c = cruzamentoDe(p) || {};
  const focosDesde = diaDoIso(vigilancia.focos_desde);
  const janelaFocos = p.data < focosDesde ? `na janela consultada, desde ${dia(focosDesde)}` : 'depois do embargo';
  const janelaDeter = p.data < vigilancia.deter_desde ? `na janela consultada, desde ${dia(vigilancia.deter_desde)}` : 'depois do embargo';
  let h = '<div class="cruz">';
  if (c.f) {
    h += `<b>Focos dentro do polígono, ${esc(janelaFocos)}</b><br>`
      + `${num(c.f[0])} no satélite de referência · ${num(c.f[1])} nos sensores de 375 m · ${num(c.f[2])} nos demais<br>`
      + `mais recente em ${esc(quandoCurto(new Date(c.uf * 60000).toISOString()))}<br>`
      + `<a href="#" class="ver-focos">Mostrar no mapa os focos dos ${estado.cfg.focos.janela_dias} dias</a><br>`;
  } else {
    h += `<span class="nada">Nenhum foco dentro do polígono, ${esc(janelaFocos)}.</span><br>`;
  }
  if (c.d) h += `<b>Alertas DETER que cruzam o polígono, ${esc(janelaDeter)}</b><br>${plural(c.d[0], 'alerta', 'alertas')} · ${esc(ha(c.d[1]))} sobrepostos`;
  else h += `<span class="nada">Nenhum alerta DETER cruzando o polígono, ${esc(janelaDeter)}.</span>`;
  const q = queimadaDe(p);
  if (q) {
    const per = indice.resumo.periodo;
    h += `<br><b>Índice de queimada no polígono, imagens de ${esc(dia(per.antes[0]))} a ${esc(dia(per.depois[1]))}</b><br>`
      + (q[1] <= 0 ? '<span class="nada">Sem dado válido no polígono nas duas datas.</span>'
        : `${esc(ha(q[0]))} classificados como queimados, de ${esc(ha(q[1]))} com dado válido (${pct(q[0], q[1])})`)
      + (p.data >= per.antes[0] && q[0] > 0 ? '<br><span class="nada">O termo é posterior à primeira imagem: a queima pode ter ocorrido antes do embargo.</span>' : '');
  }
  return `${h}</div>`;
}

function htmlSituacao(p) {
  const s = situacaoDe(p);
  const tabela = camadaDoManifesto('desembargos');
  const de = tabela?.dado_mais_recente ? ` na tabela do Ibama de ${quandoCurto(tabela.dado_mais_recente).slice(0, 5)}` : ' na tabela do Ibama';
  if (s === 'v') return `<span class="selo real">vigente${esc(de)}</span><br>`;
  if (s === 'd') {
    const d = detalheDe(p);
    return `<span class="selo desemb">desembargado${d.data ? ` em ${esc(dia(d.data))}` : ''}${d.tipo ? ` · ${esc(d.tipo.toLowerCase())}` : ''}</span><br>`;
  }
  if (s === 'c') return `<span class="selo desemb">cancelado${esc(de)}</span><br>`;
  // a tabela é atualizada uma vez por dia, depois da camada de polígonos: termo recém-publicado pode ainda não estar nela
  if (situacao && tabela) return `<span class="selo aviso">ainda não consta${esc(de)} · vigência não conferida</span><br>`;
  return '<span class="selo falha">situação não conferida nesta coleta</span><br>';
}

function balao(p) {
  const corte = dia(estado.cfg.embargos.corte_crise);
  const onde = nomesDe(p);
  const s = situacaoDe(p);
  const emVigor = s !== 'd' && s !== 'c';
  const ponto = p.desembargo_data !== undefined;
  return `<b class="titulo">Embargo de ${esc(dia(p.data))}</b>`
    + (!emVigor ? '' : p.periodo !== 'crise'
      ? `<span class="selo">anterior à crise atual · ${esc(rotuloPeriodo(p.periodo))}</span><br>`
      : `<span class="selo aviso">crise atual · desde ${esc(corte)}</span><br>`)
    + htmlSituacao(p)
    + `Termo ${esc(p.termo || 'sem número')} · ${esc(p.tipo || 'tipo não informado')}<br>`
    + `Área declarada: ${esc(ha(p.area_declarada_ha))}<br>`
    + (ponto ? 'Ponto informado na tabela do Ibama. O polígono de termo desembargado não é publicado.<br>'
      : p.sem_poligono ? 'Sem polígono: geometria derivada de um ponto<br>' : `Área do polígono: ${esc(ha(p.area_poligono_ha))}<br>`)
    + `Município (Ibama): ${esc(p.municipio || '—')}<br>`
    + (onde.length ? `Conta em: ${esc(onde.join(' · '))}` : 'Fora dos municípios e áreas do recorte; não conta nos indicadores')
    + htmlCruzamento(p);
}

/** Desenha um termo no grupo dado. estilo: 'crise', 'antigo' ou 'fora' (desembargado ou cancelado). */
function desenhar(f, estilo, grupo) {
  const p = f.properties;
  const html = () => balao(p);
  const cor = estilo === 'crise' ? COR_CRISE : estilo === 'antigo' ? COR_ANTIGO : COR_DESEMB;
  const rep = f.geometry.type === 'Point' ? f.geometry.coordinates : pontoRepresentativo(f.geometry);
  f._rep = rep;
  if (f.geometry.type !== 'Point' && !p.sem_poligono) {
    f._poligono = L.geoJSON(f, {
      renderer: telaVetores,
      style: estilo === 'crise' ? { color: cor, weight: 1.8, fillColor: cor, fillOpacity: 0.35 }
        : estilo === 'antigo' ? { color: cor, weight: 1.2, dashArray: '4 3', fillColor: cor, fillOpacity: 0.12 }
          : { color: cor, weight: 1.2, dashArray: '2 3', fillOpacity: 0 },
    }).bindPopup(html).addTo(grupo);
  }
  // marca no ponto representativo: no zoom do recorte inteiro o polígono é menor que um pixel.
  // Termo com sinal pela regra de cor (foco recente dentro do polígono ou alerta DETER recente) ganha contorno na cor do sinal.
  const sinal = estilo === 'fora' ? null : COR_SINAL[estadoDoTermo(p)];
  f._marca = L.circleMarker([rep[1], rep[0]], estilo === 'fora'
    ? { renderer: telaVetores, radius: 4, weight: 1.5, color: cor, dashArray: '2 2', fillColor: '#121815', fillOpacity: 0.6 }
    : { renderer: telaVetores, radius: (estilo === 'antigo' ? 3 : 4.5) + (sinal ? 1.5 : 0), weight: sinal ? 3 : 1,
      color: sinal || (estilo === 'antigo' ? '#121815' : '#ffffff'), fillColor: cor, fillOpacity: estilo === 'antigo' ? 0.85 : 1 },
  ).bindPopup(html).addTo(grupo);
}

function construir(id, feicoes) {
  const grupo = L.layerGroup(), vigentes = [];
  for (const f of feicoes) {
    const s = situacaoDe(f.properties);
    if (s === 'd' || s === 'c') { desenhar(f, 'fora', foraDeVigor.grupo); foraDeVigor.feicoes.push(f); continue; }
    desenhar(f, id === 'crise' ? 'crise' : 'antigo', grupo);
    vigentes.push(f);
  }
  porPeriodo.set(id, { feicoes: vigentes, grupo });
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

/** Desembargados: pontos da tabela do Ibama e, se houver, termos da camada que constem como desembargados ou cancelados. */
async function carregarForaDeVigor() {
  if (!foraDeVigor.carga) {
    foraDeVigor.carga = (async () => {
      const fc = await arquivo('embargos-desembargados.geojson');
      for (const f of fc.features) { desenhar(f, 'fora', foraDeVigor.grupo); foraDeVigor.feicoes.push(f); }
      const fora = situacao?.fora_de_vigor_por_periodo || {};
      if (Object.keys(fora).some((id) => id !== 'crise')) await carregarAnteriores();
    })();
    foraDeVigor.carga.catch(() => { foraDeVigor.carga = null; });
  }
  return foraDeVigor.carga;
}

const vigentesNoMapa = () => [...ligados].flatMap((id) => porPeriodo.get(id)?.feicoes || []);
const feicoesNoMapa = () => [...vigentesNoMapa(), ...(foraDeVigor.ligado ? foraDeVigor.feicoes : [])];

function textoMostrando() {
  const corte = dia(estado.cfg.embargos.corte_crise);
  const outros = [...ligados].filter((id) => id !== 'crise').map(rotuloPeriodo);
  if (foraDeVigor.ligado) outros.push('desembargados');
  const vig = situacao ? 'vigentes, ' : '';
  return { curto: ['crise atual', ...outros].join(' + '), html: `Mostrando: <b>crise atual (${vig}desde ${esc(corte)})</b>${outros.map((o) => ` + ${esc(o)}`).join('')}` };
}

function desenharBotoes() {
  const cont = camadaDoManifesto('embargos')?.contagem?.por_periodo || {};
  const fora = situacao?.fora_de_vigor_por_periodo || {};
  const ids = [...periodos().map((p) => p.id), ...(cont['sem-data'] ? ['sem-data'] : [])];
  let html = ids.map((id) => {
    const n = (cont[id] ?? 0) - (fora[id] ?? 0);
    if (id === 'crise') return `<button class="fixo" type="button" disabled title="Sempre no mapa">${esc(rotuloPeriodo(id))} · ${num(n)}</button>`;
    return `<button class="antigo${ligados.has(id) ? ' on' : ''}" data-periodo="${id}" type="button" aria-pressed="${ligados.has(id)}">${esc(rotuloPeriodo(id))} · ${num(n)}</button>`;
  }).join('');
  const d = camadaDoManifesto('desembargos')?.contagem;
  if (situacao && d) {
    const n = d.desembargados_fora_da_camada + d.desembargados_na_camada + d.cancelados_na_camada;
    html += `<button class="desemb${foraDeVigor.ligado ? ' on' : ''}" data-desemb type="button" aria-pressed="${foraDeVigor.ligado}" title="Termos que a tabela do Ibama dá como desembargados">Desembargados · ${num(n)}</button>`;
  }
  document.getElementById('embPeriodos').innerHTML = html;
  document.getElementById('embMostrando').innerHTML = textoMostrando().html;
}

function desenharResumo() {
  const el = document.getElementById('embVigilancia');
  if (!vigilancia) { el.innerHTML = '<dt>Cruzamento com focos e alertas</dt><dd>indisponível</dd>'; return; }
  const v = vigentesNoMapa();
  const comPoligono = v.filter((f) => !f.properties.sem_poligono);
  const comFoco = comPoligono.filter((f) => focosDe(f.properties) > 0);
  const comAlerta = comPoligono.filter((f) => cruzamentoDe(f.properties)?.d);
  const haAlerta = comAlerta.reduce((s, f) => s + cruzamentoDe(f.properties).d[1], 0);
  const foraDaTabela = v.filter((f) => !situacaoDe(f.properties)).length;
  el.innerHTML = `<dt>Termos vigentes no mapa</dt><dd>${num(v.length)}</dd>`
    + `<dt>Com polígono</dt><dd>${num(comPoligono.length)}</dd>`
    + `<dt>Com foco dentro depois do embargo</dt><dd class="foco">${num(comFoco.length)}</dd>`
    + `<dt>Cruzados por alerta DETER posterior</dt><dd>${num(comAlerta.length)} · ${esc(ha(haAlerta))}</dd>`
    + (indice ? `<dt>Com área classificada como queimada pelo índice</dt><dd>${num(comPoligono.filter((f) => (queimadaDe(f.properties)?.[0] || 0) > 0).length)}</dd>` : '')
    + (situacao && foraDaTabela ? `<dt>Ainda não constam na tabela do Ibama (vigência não conferida)</dt><dd>${num(foraDaTabela)}</dd>` : '');
}

/** Cobertura do embargo: onde o índice marcou queimada em relação aos polígonos embargados. Números da geração do índice. */
function desenharCobertura() {
  const cartao = document.getElementById('cardCobertura');
  if (!indice) { cartao.hidden = true; return; }
  const r = indice.resumo, t = r.total, corte = r.periodo.antes[0];
  const fora = Math.max(0, t.queimada_ha - t.queimada_em_embargo_anterior_ha - t.queimada_em_embargo_posterior_ha);
  document.getElementById('cobPeriodo').textContent = `Índice de queimada entre as imagens de ${dia(corte)} e de ${dia(r.periodo.depois[1])}, cruzado com os polígonos de embargo vigentes.`;
  document.getElementById('cobNumeros').innerHTML = `<dt>Área classificada como queimada no recorte</dt><dd>${esc(ha(t.queimada_ha))}</dd>`
    + `<dt class="sub">dentro de polígono embargado antes de ${esc(dia(corte))}</dt><dd class="foco">${esc(ha(t.queimada_em_embargo_anterior_ha))} · ${pct(t.queimada_em_embargo_anterior_ha, t.queimada_ha)}</dd>`
    + `<dt class="sub">dentro de polígono embargado a partir de ${esc(dia(corte))}</dt><dd>${esc(ha(t.queimada_em_embargo_posterior_ha))} · ${pct(t.queimada_em_embargo_posterior_ha, t.queimada_ha)}</dd>`
    + `<dt class="sub">fora de polígono embargado</dt><dd>${esc(ha(fora))} · ${pct(fora, t.queimada_ha)}</dd>`
    + `<dt>Área embargada antes de ${esc(dia(corte))}, com dado válido</dt><dd>${esc(ha(t.embargo_anterior_valida_ha))}</dd>`
    + `<dt class="sub">classificada como queimada</dt><dd class="foco">${pct(t.queimada_em_embargo_anterior_ha, t.embargo_anterior_valida_ha)}</dd>`;
  const linha = (nome, u) => `<tr><td>${esc(nome)}</td><td class="n">${esc(ha(u.queimada_ha))}</td><td class="n">${esc(ha(u.queimada_em_embargo_anterior_ha))}</td><td class="n">${esc(ha(u.queimada_em_embargo_posterior_ha))}</td></tr>`;
  document.getElementById('cobUnidades').innerHTML = '<tr><th>Unidade</th><th class="n">Queimada</th><th class="n">Em embargo anterior</th><th class="n">Em embargo posterior</th></tr>'
    + r.areas.map((a) => linha(estado.cfg.areas_criticas.find((x) => x.id === a.id)?.curto || a.nome, a)).join('')
    + r.municipios.map((m) => linha(m.nome, m)).join('');
  document.getElementById('cobNota').textContent = 'Os números descrevem onde o índice marcou queimada em relação aos polígonos embargados. Não dizem quem queimou, nem em que dia, nem se houve descumprimento de embargo: isso depende de apuração em campo. '
    + `Sem dado válido em ${pct(t.sem_dado_ha, t.total_ha)} da área do recorte. Conta desta página; não é método oficial.`;
}

function desenharFiltros(todas) {
  const tipos = [...new Set(todas.map((f) => f.properties.tipo || 'tipo não informado'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (tipoEscolhido && !tipos.includes(tipoEscolhido)) tipoEscolhido = '';
  document.getElementById('embTipo').innerHTML = '<option value="">Todos os tipos</option>'
    + tipos.map((t) => `<option${t === tipoEscolhido ? ' selected' : ''}>${esc(t)}</option>`).join('');
}

const pesoDoSinal = (f) => PESO[estadoDoTermo(f.properties)] || 0;
const ORDENS = {
  sinal: (x, y) => pesoDoSinal(y) - pesoDoSinal(x)
    || (cruzamentoDe(y.properties)?.uf || 0) - (cruzamentoDe(x.properties)?.uf || 0)
    || String(y.properties.data).localeCompare(String(x.properties.data)),
  recentes: (x, y) => String(y.properties.data).localeCompare(String(x.properties.data)),
  foco: (x, y) => focosDe(y.properties) - focosDe(x.properties)
    || (cruzamentoDe(y.properties)?.d?.[1] || 0) - (cruzamentoDe(x.properties)?.d?.[1] || 0)
    || String(y.properties.data).localeCompare(String(x.properties.data)),
  queimada: (x, y) => (queimadaDe(y.properties)?.[0] || 0) - (queimadaDe(x.properties)?.[0] || 0) || String(y.properties.data).localeCompare(String(x.properties.data)),
  area: (x, y) => (y.properties.area_poligono_ha ?? y.properties.area_declarada_ha ?? 0) - (x.properties.area_poligono_ha ?? x.properties.area_declarada_ha ?? 0),
};

function desenharLista() {
  const noMapa = feicoesNoMapa();
  desenharFiltros(noMapa);
  const todas = noMapa.filter((f) => !tipoEscolhido || (f.properties.tipo || 'tipo não informado') === tipoEscolhido).sort(ORDENS[ordem]);
  const contam = todas.filter((f) => f.properties.conta).length;
  document.getElementById('embContagem').textContent = `· ${num(todas.length)} na caixa do recorte · ${num(contam)} contam nos indicadores`;
  const el = document.getElementById('embLista');
  if (!todas.length) { el.innerHTML = '<div class="vazio">Nenhum termo nos períodos e no tipo escolhidos.</div>'; el._feicoes = []; return; }
  el.innerHTML = todas.slice(0, MAX_LISTA).map((f, i) => {
    const p = f.properties;
    const fora = situacaoDe(p) === 'd' || situacaoDe(p) === 'c';
    const c = fora ? null : cruzamentoDe(p);
    const partes = [];
    if (c?.f) partes.push(`<span class="foco">focos depois do embargo: ${num(c.f[0])} ref. · ${num(c.f[1])} de 375 m · ${num(c.f[2])} demais</span>`);
    if (c?.d) partes.push(`<span>DETER: ${plural(c.d[0], 'alerta', 'alertas')} · ${esc(ha(c.d[1]))}</span>`);
    const q = fora ? null : queimadaDe(p);
    if (q && q[0] > 0) partes.push(`<span class="queimada">índice de queimada: ${esc(ha(q[0]))} (${pct(q[0], q[1])} da área válida)</span>`);
    if (fora) partes.push(`<span class="desemb">${situacaoDe(p) === 'c' ? 'cancelado' : `desembargado${detalheDe(p).data ? ` em ${esc(dia(detalheDe(p).data))}` : ''}`}</span>`);
    const est = fora ? null : estadoDoTermo(p);
    return `<div class="item${fora ? ' fora-de-vigor' : p.periodo !== 'crise' ? ' antigo' : ''}" data-i="${i}">
      <span>${fora ? '' : `<i class="${classeDoPonto(est)}" title="${esc(est ? nomeDoEstado(est) : 'sem polígono: fica fora da regra de cor')}"></i>`}${esc(dia(p.data))}</span>
      <span>${esc(p.tipo || 'tipo não informado')}${p.conta ? '' : ' <span class="fora">· fora da contagem</span>'}</span>
      <span>${f.geometry.type === 'Point' ? esc(ha(p.area_declarada_ha)) : p.sem_poligono ? 'sem polígono' : esc(ha(p.area_poligono_ha))}</span>
      ${partes.length ? `<span class="cruz">${partes.join(' · ')}</span>` : ''}</div>`;
  }).join('') + (todas.length > MAX_LISTA ? `<div class="vazio">Lista com os ${MAX_LISTA} primeiros de ${num(todas.length)}, na ordem escolhida. Todos estão no mapa.</div>` : '');
  el._feicoes = todas;
}

function irPara(f) {
  const p = f.properties;
  const ponto = f.geometry.type === 'Point' || p.sem_poligono;
  const c = ponto ? null : caixaDe(f.geometry);
  const alvo = ponto ? L.latLng(f._rep[1], f._rep[0]).toBounds(3000) : L.latLngBounds([c[1], c[0]], [c[3], c[2]]);
  mapa.flyToBounds(alvo.pad(1.5), { ...FOLGA, duration: 0.7, maxZoom: 14 });
  mapa.once('moveend', () => f._marca.openPopup());
  registrar('EMBARGO', `${dia(p.data)} · termo ${p.termo || 'sem número'} · ${p.tipo || 'tipo não informado'}`, 'info');
}

function desenharRotulosAno() {
  rotulosAno.clearLayers();
  if (mapa.getZoom() < ZOOM_ROTULOS_ANO || !mapa.hasLayer(grupoGeral)) return;
  const b = mapa.getBounds();
  let n = 0;
  const grupos = [...ligados].filter((id) => id !== 'crise').map((id) => porPeriodo.get(id)?.feicoes || []);
  if (foraDeVigor.ligado) grupos.push(foraDeVigor.feicoes);
  for (const feicoes of grupos) {
    for (const f of feicoes) {
      if (!b.contains([f._rep[1], f._rep[0]])) continue;
      if (++n > MAX_ROTULOS_ANO) return;
      const fora = situacaoDe(f.properties) === 'd' || situacaoDe(f.properties) === 'c';
      const ano = f.properties.data ? f.properties.data.slice(0, 4) : 's/ data';
      L.tooltip({ permanent: true, direction: 'top', offset: [0, -3], className: `rot-ano${fora ? ' desemb' : ''}`, pane: 'rotulos' })
        .setLatLng([f._rep[1], f._rep[0]])
        .setContent(esc(fora ? `${ano} · desemb.` : ano))
        .addTo(rotulosAno);
    }
  }
}

function redesenhar() {
  desenharBotoes(); desenharResumo(); desenharLista(); desenharPainel(); desenharRotulosAno();
  registrar('EMBARGOS', `no mapa: ${textoMostrando().curto}`, 'info');
}

function porCimaOsDaCrise() {
  for (const f of porPeriodo.get('crise')?.feicoes || []) { f._poligono?.bringToFront(); f._marca.bringToFront(); }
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
    if (g) { grupoGeral.addLayer(g.grupo); porCimaOsDaCrise(); }
  }
  redesenhar();
}

async function alternarForaDeVigor() {
  if (foraDeVigor.ligado) {
    foraDeVigor.ligado = false;
    grupoGeral.removeLayer(foraDeVigor.grupo);
  } else {
    try { await carregarForaDeVigor(); } catch (e) {
      avisar('Desembargados indisponíveis', String(e.message || e), 'err');
      registrar('EMBARGOS', `falha ao carregar desembargados: ${e.message}`, 'err');
      return;
    }
    foraDeVigor.ligado = true;
    grupoGeral.addLayer(foraDeVigor.grupo);
    porCimaOsDaCrise();
  }
  redesenhar();
}

function nota() {
  const tabela = camadaDoManifesto('desembargos');
  const partes = [];
  if (situacao && tabela) {
    const c = tabela.contagem;
    partes.push(`Situação conferida na tabela de dados abertos do Ibama de ${quandoCurto(tabela.dado_mais_recente)}: ${num(c.vigentes)} de ${num(c.termos_na_camada)} termos da camada constam como vigentes.`);
    if (c.nao_encontrados) partes.push(`${num(c.nao_encontrados)} ${c.nao_encontrados === 1 ? 'ainda não consta' : 'ainda não constam'} na tabela, que é atualizada uma vez por dia, depois da camada de polígonos; ${c.nao_encontrados === 1 ? 'aparece' : 'aparecem'} no mapa com a vigência não conferida.`);
    if (tabela.estado === 'falhou') partes.push('A última leitura da tabela falhou; vale a conferência anterior.');
  } else {
    partes.push('A situação dos termos (vigente ou desembargado) não foi conferida nesta coleta.');
  }
  if (vigilancia) {
    partes.push(`Focos contados desde ${dia(diaDoIso(vigilancia.focos_desde))} e alertas desde ${dia(vigilancia.deter_desde)}: para termo mais antigo, vale a janela consultada, não todo o tempo desde o embargo.`);
    partes.push('As três contagens de focos não se somam: um mesmo fogo pode ser visto por mais de um satélite.');
  }
  partes.push('"Sem polígono" indica geometria derivada de um ponto.');
  return partes.join(' ');
}

export async function montarEmbargos() {
  const corte = dia(estado.cfg.embargos.corte_crise);
  // situação e cruzamento são opcionais: sem eles os termos aparecem, e a tela diz que não foram conferidos
  let termosIndice, resumoIndice;
  [situacao, vigilancia, termosIndice, resumoIndice] = await Promise.all([
    arquivo('embargos-situacao.json').catch(() => null),
    arquivo('embargos-vigilancia.json').catch(() => null),
    arquivo('queimada/embargos.json').catch(() => null),
    arquivo('queimada/resumo.json').catch(() => null),
  ]);
  if (termosIndice && resumoIndice && camadaDoManifesto('queimada')) indice = { termos: termosIndice.termos, resumo: resumoIndice };
  desenharCobertura();
  document.getElementById('tab-embargos').addEventListener('click', (e) => { const b = e.target.closest('[data-ajuda]'); if (b) explicar(b.dataset.ajuda); });
  if (!situacao) registrar('EMBARGOS', 'situação dos termos indisponível nesta coleta', 'warn');
  if (!vigilancia) registrar('EMBARGOS', 'cruzamento com focos e alertas indisponível nesta coleta', 'warn');

  adicionarCamada({
    id: 'embargos', catalogo: 'embargos', nome: 'Embargos do Ibama', amostra: { cor: COR_CRISE }, camada: grupoGeral, ligada: true,
    extra: () => `no mapa: ${textoMostrando().curto}`,
    legenda: () => [
      { cor: COR_CRISE, texto: `${situacao ? 'vigentes ' : ''}desde ${corte}` },
      { cor: 'rgba(139,147,140,.3)', borda: `1px dashed ${COR_ANTIGO}`, texto: 'anteriores, com o ano' },
      ...(vigilancia ? [{ ponto: true, cor: COR_CRISE, borda: `2px solid ${COR_SINAL.alerta}`, texto: 'termo em alerta' }, { ponto: true, cor: COR_CRISE, borda: `2px solid ${COR_SINAL.estranha}`, texto: 'termo com atividade estranha' }] : []),
      ...(foraDeVigor.ligado ? [{ ponto: true, cor: 'transparent', borda: `1px dashed ${COR_DESEMB}`, texto: 'desembargados (ponto da tabela)' }] : []),
    ],
    aoLigar: () => desenharRotulosAno(),
  });
  rotulosAno.addTo(mapa);
  desenharBotoes();
  document.getElementById('embNota').textContent = nota();
  aoMudarSituacao(() => { if (porPeriodo.has('crise')) desenharLista(); });

  document.getElementById('embPeriodos').addEventListener('click', (e) => {
    if (e.target.closest('[data-desemb]')) { alternarForaDeVigor(); return; }
    const b = e.target.closest('[data-periodo]');
    if (b) alternar(b.dataset.periodo);
  });
  document.getElementById('embOrdem').addEventListener('change', (e) => { ordem = e.target.value; desenharLista(); });
  document.getElementById('embTipo').addEventListener('change', (e) => { tipoEscolhido = e.target.value; desenharLista(); });
  document.getElementById('embLista').addEventListener('click', (e) => {
    const item = e.target.closest('.item');
    const lista = document.getElementById('embLista');
    if (!item || !lista._feicoes) return;
    lista.querySelectorAll('.item').forEach((x) => x.classList.toggle('sel', x === item));
    irPara(lista._feicoes[+item.dataset.i]);
  });
  mapa.on('zoomend moveend', desenharRotulosAno);
  mapa.getContainer().addEventListener('click', (e) => {
    if (!e.target.closest('.ver-focos')) return;
    e.preventDefault();
    mostrarJanelaInteira();
    registrar('EMBARGOS', `focos dos ${estado.cfg.focos.janela_dias} dias ligados no mapa`, 'info');
  });

  try {
    const fc = await arquivo('embargos-crise.geojson');
    construir('crise', fc.features);
    grupoGeral.addLayer(porPeriodo.get('crise').grupo);
    desenharBotoes(); desenharResumo(); desenharLista();
    registrar('EMBARGOS', `${porPeriodo.get('crise').feicoes.length} termos ${situacao ? 'vigentes ' : ''}desde ${corte} na caixa do recorte`, 'ok');
  } catch (e) {
    document.getElementById('embLista').innerHTML = `<div class="vazio">Embargos indisponíveis: ${esc(e.message)}</div>`;
    registrar('EMBARGOS', `falha ao carregar: ${e.message}`, 'err');
  }
}
