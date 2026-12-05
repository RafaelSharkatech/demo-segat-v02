// Janela de explicação em três blocos e janela de fontes e licenças.

import { CAMADAS, blocos, rotulo } from './catalogo.js';
import { camadaDoManifesto, estado } from './dados.js';
import { dia, esc, quando } from './formato.js';
import { registrar } from './registro.js';

const dialogo = () => document.getElementById('janela');
const corpo = () => document.getElementById('janelaCorpo');

function abrir(html) {
  corpo().innerHTML = html;
  const d = dialogo();
  if (!d.open) d.showModal();
  corpo().scrollTop = 0;
}

/** Abre a janela com um conteúdo já montado (por exemplo, o boletim). */
export const mostrar = (html) => abrir(html);

const lista = (itens) => `<ul>${itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;

/** Janela de três blocos de uma camada do catálogo. */
export function explicar(id) {
  const b = blocos(id);
  const r = rotulo(id);
  const m = b.manifesto;
  let html = `<h2>${esc(b.nome)}</h2><div class="meta"><span class="selo ${['real', 'aviso', 'sim'].includes(r.classe) ? r.classe : 'falha'}">${esc(r.texto)}</span></div>`;
  html += `<div class="bloco"><h3>O que é real</h3>${b.real.length ? lista(b.real) : '<p>Nada nesta camada é dado real.</p>'}</div>`;
  html += `<div class="bloco sim"><h3>O que é simulação</h3>${b.simulacao.length ? lista(b.simulacao) : '<p>Nada nesta camada é simulado.</p>'}</div>`;
  if (b.falta.length) html += `<div class="bloco falta"><h3>O que falta para ser real</h3>${lista(b.falta)}</div>`;
  if (m.endereco) html += `<div class="meta">Fonte: ${esc(m.fonte || '')}<br>Endereço: ${esc(m.endereco)}<br>Licença: ${esc(m.licenca || 'não localizada')}</div>`;
  if (m.estado === 'falhou') html += `<div class="meta">A coleta de ${esc(quando(m.falha_em))} falhou (${esc(m.falha || 'motivo não registrado')}). A tela mostra os dados da coleta anterior.</div>`;
  abrir(html);
  registrar('EXPLICAÇÃO', b.nome, 'info');
}

/** Janela com todas as fontes, licenças e datas. */
export function fontes() {
  const linhas = Object.keys(CAMADAS).filter((id) => !CAMADAS[id].rotuloFixo && !CAMADAS[id].manifesto).map((id) => {
    const m = camadaDoManifesto(id);
    if (!m) return `<tr><td>${esc(CAMADAS[id].nome)}</td><td colspan="4">sem registro de coleta</td></tr>`;
    return `<tr><td>${esc(CAMADAS[id].nome)}</td><td>${esc(m.fonte || '')}</td><td>${esc(m.licenca || 'não localizada')}</td>`
      + `<td>${esc(m.periodo?.depois?.[1] ? dia(m.periodo.depois[1]) : quando(m.dado_mais_recente))}</td><td>${esc(quando(m.coletado_em))}${m.estado === 'falhou' ? '<br><span class="selo falha">última coleta falhou</span>' : ''}</td></tr>`;
  }).join('');
  const html = `<h2>Fontes e licenças</h2>
    <div class="sub">Recorte ${esc(estado.cfg.nome)}. Todas as camadas desta página são dados públicos, lidos das fontes abaixo.</div>
    <table><tr><th>Camada</th><th>Fonte</th><th>Licença</th><th>Dado mais recente</th><th>Coletado em</th></tr>${linhas}</table>
    <div class="bloco"><h3>Atribuição e compartilhamento</h3><ul>
      <li>Os arquivos de embargos desta página derivam de base do Ibama sob ODbL e ficam sob a mesma licença.</li>
      <li>O arquivo de alertas deriva do DETER (INPE), sob CC BY-SA 4.0, e fica sob a mesma licença.</li>
      <li>Unidades de conservação: CNUC/MMA, sob CC BY. Terras indígenas: Funai, reprodução permitida com citação da fonte.</li>
      <li>Previsão de vento e umidade: MET Norway, sob CC BY 4.0 e NLOD 2.0.</li>
      <li>Mapa desenhado com Leaflet (licença BSD de 2 cláusulas).</li>
    </ul></div>
    <div class="meta">Horários no fuso de Brasília. O arquivo FONTES.md do repositório traz a mesma lista.</div>`;
  abrir(html);
  registrar('FONTES', 'janela de fontes e licenças', 'info');
}
