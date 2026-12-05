// Perfis do painel: o que cada um vê e pode fazer.

export const PERFIS = {
  associacao: { nome: 'Associação indígena', agregado: false, aldeias: 'completa', boletim: true, insere: true, seletor: false },
  brigada: { nome: 'Brigada territorial', agregado: false, aldeias: 'completa', boletim: true, insere: true, seletor: false },
  sala: { nome: 'Sala de situação', agregado: false, aldeias: 'arredondada', boletim: true, insere: true, seletor: true },
  publico: { nome: 'Visualização pública', agregado: true, aldeias: 'oculta', boletim: false, insere: false, seletor: false },
};

/** Camadas do mapa que a visão agregada mantém. */
export const CAMADAS_DO_AGREGADO = ['imagem', 'contexto', 'municipios', 'areas', 'territorios'];

const estado = { entrou: null, visao: null };
const ouvintes = [];

/** Perfil com que a pessoa entrou. */
export const perfilDeEntrada = () => estado.entrou;
/** Perfil cuja visão está na tela (igual ao de entrada, salvo quando a Sala de situação escolhe ver como outro). */
export const visao = () => estado.visao;
export const regras = () => PERFIS[estado.visao] || PERFIS.publico;
export const podeTrocar = () => !!PERFIS[estado.entrou]?.seletor;
/** Quem está agindo, para a trilha. */
export const ator = () => (!estado.entrou ? '—' : estado.entrou === estado.visao ? PERFIS[estado.entrou].nome : `${PERFIS[estado.entrou].nome}, vendo como ${PERFIS[estado.visao].nome}`);

export const aoMudarVisao = (fn) => ouvintes.push(fn);

export function entrarComo(id) {
  estado.entrou = id; estado.visao = id;
  document.body.dataset.visao = id;
  for (const fn of ouvintes) fn(id);
}

export function verComo(id) {
  if (!podeTrocar() || !PERFIS[id] || id === estado.visao) return false;
  estado.visao = id;
  document.body.dataset.visao = id;
  for (const fn of ouvintes) fn(id);
  return true;
}
