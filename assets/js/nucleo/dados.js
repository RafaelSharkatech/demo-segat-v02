// Carga dos arquivos do recorte. Cada arquivo é buscado uma vez e guardado.

export const estado = {
  cfg: null,         // recortes/<id>.json
  manifesto: null,   // dados/<id>/manifesto.json
  indicadores: null, // dados/<id>/indicadores.json
  base: '',
  funai: null,       // origem do dado da Funai nesta sessão: { origem: 'ao-vivo' | 'copia', quando, motivo }
};

const guardados = new Map();

async function buscarJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

/** Arquivo de dados do recorte, por caminho relativo a dados/<id>/. */
export function arquivo(caminho) {
  if (!guardados.has(caminho)) {
    const p = buscarJSON(`${estado.base}/${caminho}`);
    p.catch(() => guardados.delete(caminho)); // falhou: permite nova tentativa
    guardados.set(caminho, p);
  }
  return guardados.get(caminho);
}

export async function iniciar(id) {
  estado.cfg = await buscarJSON(`recortes/${id}.json`);
  estado.base = `dados/${estado.cfg.id}`;
  estado.manifesto = await arquivo('manifesto.json');
  estado.indicadores = await arquivo('indicadores.json').catch(() => null);
  return estado;
}

/** Entrada do manifesto de uma camada, ou null. */
export const camadaDoManifesto = (id) => estado.manifesto?.camadas?.[id] || null;

/** Instante de referência das contagens: a hora da coleta dos focos, ou a dos indicadores. */
export function referencia() {
  const iso = camadaDoManifesto('focos')?.coletado_em || estado.indicadores?.referencia || estado.manifesto?.gerado_em;
  return iso ? new Date(iso) : new Date();
}
