// Trilha de eventos da sessão e avisos na tela. A trilha aparece na tela de governança.

import { esc } from './formato.js';
import { ator } from './perfil.js';

/** Trilha da sessão: cada evento com a hora e o perfil que agia. Vive só na memória da página. */
export const trilha = [];
const ouvintes = [];
export const aoRegistrar = (fn) => ouvintes.push(fn);

export function registrar(tipo, mensagem, classe = '') {
  trilha.push({ quando: new Date(), ator: ator(), tipo, mensagem, classe });
  for (const fn of ouvintes) fn();
}

export function avisar(titulo, corpo, classe = '', ms = 7000) {
  const t = document.createElement('div');
  t.className = `toast ${classe}`;
  t.innerHTML = `<b>${esc(titulo)}</b><small>${esc(corpo)}</small>`;
  document.getElementById('toast').appendChild(t);
  setTimeout(() => t.remove(), ms);
}
