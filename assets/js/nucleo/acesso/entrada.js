import lista from './perfis.js';

const CHAVE = 'painel';

export async function conferir(usuario, senha) {
  const texto = `${String(usuario).trim().toLowerCase()}:${senha}`;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  const resumo = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return lista.find(([r]) => r === resumo)?.[1] || null;
}

export const guardada = () => { const id = sessionStorage.getItem(CHAVE); return lista.some(([, p]) => p === id) ? id : null; };
export const guardar = (id) => sessionStorage.setItem(CHAVE, id);
export const esquecer = () => sessionStorage.removeItem(CHAVE);
