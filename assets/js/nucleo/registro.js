// Registro de eventos da sessão (rodapé) e avisos na tela.

import { esc, hora } from './formato.js';
import { ator } from './perfil.js';

let total = 0;
/** Trilha da sessão: cada evento com a hora e o perfil que agia. Vive só na memória da página. */
export const trilha = [];
const ouvintes = [];
export const aoRegistrar = (fn) => ouvintes.push(fn);

export function registrar(tipo, mensagem, classe = '') {
  const el = document.getElementById('log');
  const linha = document.createElement('div');
  linha.innerHTML = `<span class="t">${hora(new Date())}</span><span class="k ${classe}">${esc(tipo)}</span><span>${esc(mensagem)}</span>`;
  el.prepend(linha);
  document.getElementById('logCount').textContent = ++total;
  trilha.push({ quando: new Date(), ator: ator(), tipo, mensagem });
  for (const fn of ouvintes) fn();
}

export function avisar(titulo, corpo, classe = '', ms = 7000) {
  const t = document.createElement('div');
  t.className = `toast ${classe}`;
  t.innerHTML = `<b>${esc(titulo)}</b><small>${esc(corpo)}</small>`;
  document.getElementById('toast').appendChild(t);
  setTimeout(() => t.remove(), ms);
}
