// Tela de governança (aberta pelo menu): o perfil em uso, o que cada perfil vê, as travas (interruptores de tela) e a trilha da sessão.
// Também aplica à tela as regras do perfil cuja visão está ativa.

import { esc, hora } from '../nucleo/formato.js';
import { explicar } from '../nucleo/janela.js';
import { CAMADAS_DO_AGREGADO, PERFIS, aoMudarVisao, perfilDeEntrada, podeTrocar, regras, verComo, visao } from '../nucleo/perfil.js';
import { aoRegistrar, avisar, registrar, trilha } from '../nucleo/registro.js';
import { camadasDaTela, mapa, restringirCamadas } from '../mapa/mapa.js';
import { definirNivelAldeias } from './territorios.js';

const MAX_TRILHA = 200;
const TRAVAS = [
  { id: 'envio', nome: 'Bloqueio de envio de dados a serviços externos', nota: 'Nenhum dado de localização de aldeia sairia do ambiente do painel.' },
  { id: 'consentimento', nome: 'Aprovação da associação indígena para camadas sensíveis', nota: 'Camadas marcadas como sensíveis exigiriam consentimento registrado.' },
  { id: 'retencao', nome: 'Retenção de imagens brutas por 90 dias', nota: 'Depois do prazo ficaria só o resultado consolidado.' },
];
const ligadas = new Set(TRAVAS.map((t) => t.id));
const el = (id) => document.getElementById(id);
const TEXTO_ALDEIAS = { completa: 'coordenada completa', arredondada: 'arredondada a duas casas', oculta: 'não aparecem' };

/** Aplica à tela as regras da visão ativa. */
function aplicar() {
  const r = regras(), id = visao(), entrou = perfilDeEntrada();
  document.body.dataset.agregado = r.agregado ? 'sim' : 'nao';
  document.body.dataset.podeBoletim = r.boletim ? 'sim' : 'nao';
  document.body.dataset.podeInserir = r.insere ? 'sim' : 'nao';
  restringirCamadas(r.agregado ? CAMADAS_DO_AGREGADO : null);
  camadasDaTela(document.body.dataset.tela || 'geral');
  definirNivelAldeias(r.aldeias);
  el('menuGovernanca').hidden = r.agregado;
  if (r.agregado && !el('tab-geral').classList.contains('active')) document.querySelector('nav button[data-tab="geral"]').click();
  el('perfilAtual').textContent = entrou === id ? PERFIS[id].nome : `${PERFIS[entrou].nome} · vendo como ${PERFIS[id].nome}`;
  el('perfilVer').hidden = !podeTrocar();
  el('perfilVer').value = id;
  desenhar();
  setTimeout(() => mapa.invalidateSize(), 60);
}

function desenhar() {
  const id = visao(), entrou = perfilDeEntrada();
  el('govPerfil').innerHTML = `Você entrou como <b>${esc(PERFIS[entrou].nome)}</b>.`
    + (entrou !== id ? ` A tela mostra agora a visão de <b>${esc(PERFIS[id].nome)}</b>.` : '')
    + (podeTrocar() ? ' Este perfil pode ver o painel como os outros perfis veem, pelo seletor no alto da tela. Cada troca fica registrada na trilha.' : '');
  el('govPerfis').innerHTML = '<tr><th>Perfil</th><th>Mapa e listas</th><th>Aldeias</th><th>Boletim</th><th>Inserir área</th></tr>'
    + Object.entries(PERFIS).map(([k, p]) => `<tr class="${k === id ? 'ativo' : ''}"><td>${esc(p.nome)}</td><td>${p.agregado ? 'contagens por área' : 'completo'}</td><td>${TEXTO_ALDEIAS[p.aldeias]}</td><td>${p.boletim ? 'sim' : 'não'}</td><td>${p.insere ? 'sim' : 'não'}</td></tr>`).join('');
  el('govTravas').innerHTML = TRAVAS.map((t) => `<div class="trava"><div>${esc(t.nome)}<small>${esc(t.nota)}</small></div>
    <button type="button" role="switch" aria-checked="${ligadas.has(t.id)}" data-trava="${t.id}" class="chave${ligadas.has(t.id) ? ' on' : ''}" aria-label="${esc(t.nome)}"></button></div>`).join('');
  desenharTrilha();
}

function desenharTrilha() {
  el('govTrilhaN').textContent = `· ${trilha.length} ${trilha.length === 1 ? 'linha' : 'linhas'}`;
  el('govTrilha').innerHTML = '<tr><th>Hora</th><th>Perfil</th><th>Ação</th></tr>'
    + trilha.slice(-MAX_TRILHA).reverse().map((x) => `<tr${x.classe ? ` class="${esc(x.classe)}"` : ''}><td>${esc(hora(x.quando))}</td><td>${esc(x.ator)}</td><td><b>${esc(x.tipo)}</b> ${esc(x.mensagem)}</td></tr>`).join('');
}

export function montarGovernanca() {
  el('perfilVer').innerHTML = Object.entries(PERFIS).map(([k, p]) => `<option value="${k}">ver como ${esc(p.nome)}</option>`).join('');
  el('perfilVer').addEventListener('change', (e) => {
    const de = PERFIS[visao()].nome, para = PERFIS[e.target.value]?.nome;
    if (!verComo(e.target.value)) { e.target.value = visao(); return; }
    registrar('PERFIL', `troca de visão: de ${de} para ${para}`, 'warn');
    avisar('Visão trocada', `A tela mostra agora o que o perfil ${para} vê. A troca ficou registrada na trilha.`, '', 8000);
  });
  el('govTravas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-trava]');
    if (!b) return;
    const t = TRAVAS.find((x) => x.id === b.dataset.trava);
    if (ligadas.has(t.id)) ligadas.delete(t.id); else ligadas.add(t.id);
    registrar('GOVERNANÇA', `trava "${t.nome}" ${ligadas.has(t.id) ? 'ligada' : 'desligada'} na tela (simulação)`, 'info');
    desenhar();
  });
  el('tab-governanca').addEventListener('click', (e) => { const b = e.target.closest('[data-ajuda]'); if (b) explicar(b.dataset.ajuda); });
  let pendente = false;
  aoRegistrar(() => { if (pendente) return; pendente = true; requestAnimationFrame(() => { pendente = false; desenharTrilha(); }); });
  aoMudarVisao(aplicar);
  aplicar();
}
