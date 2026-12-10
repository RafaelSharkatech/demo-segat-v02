// Inicialização do painel.

import { conferir, esquecer, guardada, guardar } from './nucleo/acesso/entrada.js';
import { CAMADAS, situacaoGeral } from './nucleo/catalogo.js';
import { estado, iniciar } from './nucleo/dados.js';
import { esc, quando } from './nucleo/formato.js';
import { fontes } from './nucleo/janela.js';
import { PERFIS, entrarComo } from './nucleo/perfil.js';
import { avisar, registrar } from './nucleo/registro.js';
import { camadasDaTela, criarMapa, ligarPainel, mapa, montarFundo, montarLimites } from './mapa/mapa.js';
import { montarAreaInserida } from './funcoes/area-inserida.js';
import { montarEmbargos } from './funcoes/embargos.js';
import { montarFogo } from './funcoes/fogo.js';
import { montarGovernanca } from './funcoes/governanca.js';
import { montarQueimada } from './funcoes/queimada.js';
import { montarReincidencia } from './funcoes/reincidencia.js';
import { montarSimulacao } from './funcoes/simulacao.js';
import { montarTerritorios } from './funcoes/territorios.js';
import { montarIndicadores } from './funcoes/indicadores.js';
import { explicarCores, montarSituacao } from './funcoes/situacao.js';
import { montarManual } from './manual/manual.js';

/** Troca de tela: a navegação do cabeçalho e a entrada de governança do menu. Cada tela liga as camadas do seu assunto. */
function abas() {
  const botoes = document.querySelectorAll('button[data-tab]');
  botoes.forEach((b) => b.addEventListener('click', () => {
    const tela = b.dataset.tab;
    botoes.forEach((x) => x.classList.toggle('active', x.dataset.tab === tela));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${tela}`));
    document.body.dataset.tela = tela;
    if (mapa) camadasDaTela(tela);
    modoCelular('lista');
    document.dispatchEvent(new CustomEvent('telamudou', { detail: tela }));
    registrar('NAVEGAÇÃO', `tela ${b.textContent.trim()}`, 'info');
  }));
}

function menu() {
  const botao = document.getElementById('btnMenu'), lista = document.getElementById('menuLista');
  const abrir = (sim) => { lista.hidden = !sim; botao.setAttribute('aria-expanded', String(sim)); };
  botao.addEventListener('click', (e) => { e.stopPropagation(); abrir(lista.hidden); });
  lista.addEventListener('click', () => abrir(false));
  document.addEventListener('click', (e) => { if (!lista.hidden && !e.target.closest('.menu')) abrir(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !lista.hidden) { abrir(false); botao.focus(); } });
  document.getElementById('btnCores').addEventListener('click', explicarCores);
}

/** Em tela estreita a lista e o mapa se alternam; em tela larga os dois ficam lado a lado. */
function modoCelular(modo) {
  if (document.body.dataset.cel === modo) return;
  document.body.dataset.cel = modo;
  document.querySelectorAll('[data-modo-cel]').forEach((b) => { const on = b.dataset.modoCel === modo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  if (modo === 'mapa' && mapa) setTimeout(() => mapa.invalidateSize(), 30);
}

function celular() {
  document.body.dataset.cel = 'lista';
  document.getElementById('modoCel').addEventListener('click', (e) => { const b = e.target.closest('[data-modo-cel]'); if (b) modoCelular(b.dataset.modoCel); });
  // o que leva a um lugar do mapa abre o mapa
  document.addEventListener('vernomapa', () => modoCelular('mapa'));
  document.querySelector('aside').addEventListener('click', (e) => {
    if (e.target.closest('.list .item, table.clicavel tr[data-ti], table.clicavel tr[data-estudo], #insModos [data-modo="desenhar"], #geralVerTudo')) modoCelular('mapa');
  });
}

function selo() {
  const s = situacaoGeral();
  const el = document.getElementById('pillDados');
  el.textContent = s.texto;
  el.className = `pill ${s.classe}`;
  el.title = 'Abrir fontes e licenças';
}

function pedirEntrada() {
  const tela = document.getElementById('entrada'), form = document.getElementById('entradaForm'), erro = document.getElementById('entradaErro');
  tela.hidden = false;
  document.getElementById('entradaUsuario').focus();
  document.body.dataset.estado = 'entrada';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erro.textContent = '';
    const id = await conferir(document.getElementById('entradaUsuario').value, document.getElementById('entradaSenha').value);
    if (!id) { erro.textContent = 'Usuário ou senha não conferem.'; document.getElementById('entradaSenha').select(); return; }
    guardar(id);
    tela.hidden = true;
    form.reset();
    delete document.body.dataset.estado;
    abrirPainel(id).catch(falhaGeral);
  });
}

const falhaGeral = (e) => {
  console.error(e);
  const f = document.getElementById('sitFaixa');
  f.className = 'faixa sd';
  f.innerHTML = `<b>Erro ao iniciar</b><small>${esc(e.message)}</small>`;
};

function comecar() {
  const id = guardada();
  if (id) abrirPainel(id).catch(falhaGeral); else pedirEntrada();
}

async function abrirPainel(perfil) {
  document.getElementById('app').hidden = false;
  entrarComo(perfil);
  document.getElementById('btnSair').addEventListener('click', () => { esquecer(); location.reload(); });
  abas();
  menu();
  celular();
  montarManual();
  document.getElementById('btnFontes').addEventListener('click', fontes);
  document.getElementById('pillDados').addEventListener('click', fontes);

  try {
    await iniciar(document.body.dataset.recorte);
  } catch (e) {
    document.getElementById('pillDados').textContent = 'dados: indisponíveis';
    document.getElementById('pillDados').className = 'pill err';
    document.getElementById('sitFaixa').className = 'faixa sd';
    document.getElementById('sitFaixa').innerHTML = `<b>Dados indisponíveis</b><small>Não foi possível carregar os dados do recorte: ${esc(e.message)}</small>`;
    registrar('SISTEMA', `falha ao carregar o recorte: ${e.message}`, 'err');
    document.body.dataset.estado = 'sem-dados';
    return;
  }

  const { cfg, manifesto } = estado;
  document.title = `IA Geoespacial para Preservação — ${cfg.nome}`;
  selo();
  criarMapa();
  ligarPainel();
  registrar('ACESSO', `entrada como ${PERFIS[perfil].nome}`, 'ok');
  registrar('SISTEMA', `recorte ${cfg.nome} · coleta de ${quando(manifesto.gerado_em)}`, 'ok');

  // cada parte é independente: a falha de uma não derruba as outras
  let areas = null;
  const partes = [
    ['fundo do mapa', () => montarFundo()],
    ['limites', async () => { areas = await montarLimites(); }],
    ['situação', () => montarSituacao(areas)],
    ['indicadores', () => montarIndicadores()],
    ['embargos', () => montarEmbargos()],
    ['área inserida', () => montarAreaInserida()],
    ['fogo e alertas', () => montarFogo()],
    ['reincidência de focos', () => montarReincidencia()],
    ['territórios indígenas', () => montarTerritorios()],
    ['simulação de avanço', () => montarSimulacao()],
    ['governança', () => montarGovernanca()],
    ['imagens e índice de queimada', () => montarQueimada()],
  ];
  for (const [nome, monta] of partes) {
    try {
      await monta();
    } catch (e) {
      console.error(nome, e);
      avisar(`Falha em ${nome}`, String(e.message || e), 'err', 12000);
      registrar('SISTEMA', `falha em ${nome}: ${e.message}`, 'err');
    }
  }
  const falhas = Object.entries(manifesto.camadas).filter(([, c]) => c.estado === 'falhou').map(([id]) => CAMADAS[id]?.nome || id);
  if (falhas.length) avisar('Coleta com falha', `Fontes que falharam na última coleta: ${falhas.join(', ')}. A tela mostra os dados da coleta anterior.`, 'err', 12000);
  camadasDaTela(document.body.dataset.tela || 'geral');
  setTimeout(() => mapa.invalidateSize(), 60);
  document.body.dataset.estado = 'pronto'; // todas as partes foram montadas (com ou sem falha de alguma)
}

comecar();
