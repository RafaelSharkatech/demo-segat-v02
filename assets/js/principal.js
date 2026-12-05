// Inicialização do painel.

import { CAMADAS, situacaoGeral } from './nucleo/catalogo.js';
import { estado, iniciar } from './nucleo/dados.js';
import { esc, hora, quando } from './nucleo/formato.js';
import { fontes } from './nucleo/janela.js';
import { avisar, registrar } from './nucleo/registro.js';
import { criarMapa, ligarPainel, mapa, montarFundo, montarLimites } from './mapa/mapa.js';
import { montarAreaInserida } from './funcoes/area-inserida.js';
import { montarEmbargos } from './funcoes/embargos.js';
import { montarFogo } from './funcoes/fogo.js';
import { montarQueimada } from './funcoes/queimada.js';
import { montarReincidencia } from './funcoes/reincidencia.js';
import { montarSimulacao } from './funcoes/simulacao.js';
import { montarTerritorios } from './funcoes/territorios.js';
import { montarVisaoGeral } from './funcoes/visao-geral.js';

function relogio() {
  const el = document.getElementById('clock');
  const bate = () => { el.textContent = `${hora(new Date())} BRT`; };
  bate();
  setInterval(bate, 1000);
}

function abas() {
  const botoes = document.querySelectorAll('nav button');
  botoes.forEach((b) => b.addEventListener('click', () => {
    botoes.forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
    registrar('NAVEGAÇÃO', `aba ${b.textContent.trim()}`, 'info');
  }));
}

function selo() {
  const s = situacaoGeral();
  const el = document.getElementById('pillDados');
  el.textContent = s.texto;
  el.className = `pill ${s.classe}`;
  el.title = 'Abrir fontes e licenças';
}

async function comecar() {
  relogio();
  abas();
  document.getElementById('btnFontes').addEventListener('click', fontes);
  document.getElementById('pillDados').addEventListener('click', fontes);

  try {
    await iniciar(document.body.dataset.recorte);
  } catch (e) {
    document.getElementById('pillDados').textContent = 'dados: indisponíveis';
    document.getElementById('pillDados').className = 'pill err';
    document.getElementById('geralSub').textContent = `Não foi possível carregar os dados do recorte: ${e.message}`;
    registrar('SISTEMA', `falha ao carregar o recorte: ${e.message}`, 'err');
    document.body.dataset.estado = 'sem-dados';
    return;
  }

  const { cfg, manifesto } = estado;
  document.getElementById('recorteNome').textContent = `Recorte ${cfg.nome} · ${cfg.uf}`;
  document.title = `IA Geoespacial para Preservação — ${cfg.nome}`;
  selo();
  criarMapa();
  ligarPainel();
  registrar('SISTEMA', `recorte ${cfg.nome} · coleta de ${quando(manifesto.gerado_em)}`, 'ok');

  // cada parte é independente: a falha de uma não derruba as outras
  let areas = null;
  const partes = [
    ['fundo do mapa', () => montarFundo()],
    ['limites', async () => { areas = await montarLimites(); }],
    ['visão geral', () => montarVisaoGeral(areas)],
    ['embargos', () => montarEmbargos()],
    ['área inserida', () => montarAreaInserida()],
    ['fogo e alertas', () => montarFogo()],
    ['reincidência de focos', () => montarReincidencia()],
    ['territórios indígenas', () => montarTerritorios()],
    ['simulação de avanço', () => montarSimulacao()],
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
  setTimeout(() => mapa.invalidateSize(), 60);
  document.body.dataset.estado = 'pronto'; // todas as partes foram montadas (com ou sem falha de alguma)
}

comecar().catch((e) => {
  console.error(e);
  document.getElementById('geralSub').innerHTML = `Erro ao iniciar: ${esc(e.message)}`;
});
