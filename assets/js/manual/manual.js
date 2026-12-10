// Manual do painel: índice ao lado, página à direita. O livro do cabeçalho abre na primeira página;
// a interrogação abre na página da tela que está aberta. Cada visão só recebe o que lhe diz respeito.

import { esc } from '../nucleo/formato.js';
import { PERFIS, aoMudarVisao, podeTrocar, regras, visao } from '../nucleo/perfil.js';
import { registrar } from '../nucleo/registro.js';
import { PAGINAS, PAGINA_DA_TELA } from './conteudo.js';

const el = (id) => document.getElementById(id);
let fotos = null;      // assets/manual/fotos.json: de que coleta são as telas fotografadas
let atual = null;      // id da página aberta

/** O que a visão em uso pode ver: decide as páginas, as seções e as figuras. */
function contexto() {
  const r = regras();
  return {
    r, troca: podeTrocar(), perfil: PERFIS[visao()]?.nome || '',
    completo: !r.agregado,
    // uma figura, ou duas lado a lado quando `arquivo` é uma lista
    figura: (arquivo, legenda, alt) => `<figure${Array.isArray(arquivo) ? ' class="par"' : ''}>${[].concat(arquivo).map((a) => `<img src="assets/manual/${a}.webp" alt="${esc(alt || legenda)}" loading="lazy" decoding="async">`).join('')}`
      + `<figcaption>${esc(legenda)}${fotos?.coleta ? ` Tela com os dados da coleta de ${esc(fotos.coleta)}.` : ''} Clique na figura para ampliar.</figcaption></figure>`,
  };
}

/** Páginas e seções que a visão em uso recebe. */
function visiveis(ctx) {
  return PAGINAS.filter((p) => !p.quem || p.quem(ctx)).map((p) => ({ ...p, secoes: p.secoes.filter((s) => !s.quem || s.quem(ctx)) }));
}

function desenhar(idPagina, idSecao) {
  const ctx = contexto(), paginas = visiveis(ctx);
  const pagina = paginas.find((p) => p.id === idPagina) || paginas[0];
  atual = pagina.id;
  el('manualPerfil').textContent = ctx.perfil ? `visão: ${ctx.perfil}` : '';
  el('manualIndice').innerHTML = paginas.map((p, i) => `<div class="cap${p.id === atual ? ' aberto' : ''}">
      <button type="button" data-pagina="${p.id}"${p.id === atual ? ' aria-current="page"' : ''}><span>${i + 1}</span>${esc(p.titulo)}</button>
      ${p.id === atual ? `<div class="secs">${p.secoes.map((s) => `<button type="button" data-pagina="${p.id}" data-secao="${s.id}">${esc(s.titulo)}</button>`).join('')}</div>` : ''}</div>`).join('');
  el('manualIrPara').innerHTML = paginas.map((p, i) => `<option value="${p.id}"${p.id === atual ? ' selected' : ''}>${i + 1}. ${esc(p.titulo)}</option>`).join('');
  const n = paginas.indexOf(pagina), antes = paginas[n - 1], depois = paginas[n + 1];
  el('manualPagina').innerHTML = `<h2>${n + 1}. ${esc(pagina.titulo)}</h2>${pagina.resumo ? `<p class="resumo">${esc(pagina.resumo)}</p>` : ''}`
    + pagina.secoes.map((s) => `<section id="manual-${pagina.id}-${s.id}"><h3>${esc(s.titulo)}</h3>${s.corpo(ctx)}</section>`).join('')
    + `<div class="manual-pe">${antes ? `<button type="button" data-pagina="${antes.id}">‹ ${esc(antes.titulo)}</button>` : '<span></span>'}${depois ? `<button type="button" data-pagina="${depois.id}">${esc(depois.titulo)} ›</button>` : '<span></span>'}</div>`;
  const alvo = idSecao && document.getElementById(`manual-${pagina.id}-${idSecao}`);
  if (alvo) alvo.scrollIntoView({ block: 'start' }); else el('manualPagina').scrollTop = 0;
  return pagina;
}

function abrir(idPagina, idSecao, origem) {
  const d = el('manual');
  if (!d.open) d.showModal(); // abre antes de desenhar: só com a janela aberta dá para rolar até a seção pedida
  const pagina = desenhar(idPagina, idSecao);
  el('manualPagina').focus({ preventScroll: true });
  registrar('MANUAL', `${origem} · ${pagina.titulo}`, 'info');
}

/** Página do manual que explica a tela aberta agora. */
function daTelaAberta() {
  const tela = document.body.dataset.tela || 'geral';
  if (tela === 'geral' && !el('sitFicha').hidden) return ['situacao', 'ficha'];
  return [PAGINA_DA_TELA[tela] || PAGINAS[0].id, null];
}

export function montarManual() {
  fetch('assets/manual/fotos.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((j) => { fotos = j; }).catch(() => {});
  el('btnManual').addEventListener('click', () => abrir(PAGINAS[0].id, null, 'manual aberto pelo livro'));
  el('btnAjudaTela').addEventListener('click', () => { const [p, s] = daTelaAberta(); abrir(p, s, 'ajuda desta tela'); });
  el('manualFechar').addEventListener('click', () => el('manual').close());
  el('manual').addEventListener('click', (e) => {
    const fig = e.target.closest('#manualPagina figure img');
    if (fig) { fig.closest('figure').classList.toggle('ampliada'); return; }
    const b = e.target.closest('[data-pagina]');
    if (!b) return;
    const pagina = desenhar(b.dataset.pagina, b.dataset.secao);
    if (!b.dataset.secao) registrar('MANUAL', `página ${pagina.titulo}`, 'info');
  });
  el('manualIrPara').addEventListener('change', (e) => { const pagina = desenhar(e.target.value); registrar('MANUAL', `página ${pagina.titulo}`, 'info'); });
  // trocou a visão com o manual aberto: o conteúdo passa a ser o da nova visão
  aoMudarVisao(() => { if (el('manual').open) desenhar(atual); });
}
