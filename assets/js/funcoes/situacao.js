// Tela de situação: a cor de cada área crítica e de cada município, o motivo, e a ficha de cada um.
// A conta está em nucleo/situacao.js; aqui ela vai para a lista, para o mapa e para os pontos da navegação.

import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dataHoraSegundo, dia, esc, ha, hora, num, quandoCurto } from '../nucleo/formato.js';
import { caixaDe } from '../nucleo/geometria.js';
import { mostrar } from '../nucleo/janela.js';
import { aoMudarVisao, regras } from '../nucleo/perfil.js';
import { registrar } from '../nucleo/registro.js';
import { NOME, aoMudarSituacao, chaveAldeia, classeDoPonto, estadoDoItem, nomeDoEstado, prepararSituacao, regra, situacao, ultimaAtualizacao } from '../nucleo/situacao.js';
import { FOLGA, caixaDoRecorte, definirLegenda, ligar, mapa, pintarAreas } from '../mapa/mapa.js';
import { abrirBoletim } from './boletim.js';

const L = window.L;
/**
 * Cores de situação: vermelho (alerta), laranja (atividade estranha) e amarelo (sem sinal).
 * Não há verde: verde passaria a ideia de que está tudo bem.
 */
export const COR_SITUACAO = { alerta: '#E5484D', estranha: '#F2892B', 'sem-sinal': '#F2C230', 'sem-dado': '#7D8783' };

const el = (id) => document.getElementById(id);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
const minuscula = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const chaveDe = (u) => `${u.tipo === 'area' ? 'a' : 'm'}:${u.id}`;
const ponto = (est) => `<i class="${classeDoPonto(est)}" title="${esc(nomeDoEstado(est))}"></i>`;
const telaAtiva = () => document.querySelector('.tab.active')?.id.replace('tab-', '') || 'geral';

let areas = null, municipios = null, queimada = null, fichaAberta = null;
const marcas = L.layerGroup();

const dataDaSituacao = () => quandoCurto(new Date(situacao.referencia).toISOString());

// ------------------------------------------------------------------ lista

function textoDaFaixa() {
  const nome = estado.cfg.nome, quando = dataDaSituacao();
  // com coleta velha ou fonte em falha, a tela diz quando foi a última atualização, com a hora inteira
  if (situacao.semDado) return { classe: 'sd', titulo: `Última atualização: ${ultimaAtualizacao()}`, sub: `${situacao.semDado.texto} Abaixo, a situação nessa hora; ela pode ter mudado.` };
  const conta = (tipo, est) => situacao.unidades.filter((u) => u.tipo === tipo && u.estado === est).length;
  const a = { alerta: conta('area', 'alerta'), estranha: conta('area', 'estranha'), 'sem-sinal': conta('area', 'sem-sinal') };
  const g = situacao.geral;
  const resto = [];
  let titulo;
  if (g === 'alerta') {
    const m = conta('municipio', 'alerta');
    titulo = a.alerta ? `${nome} · ${plural(a.alerta, 'área', 'áreas')} em alerta` : `${nome} · ${plural(m, 'município', 'municípios')} em alerta`;
    if (a.estranha) resto.push(`${a.estranha} com atividade estranha`);
    if (a['sem-sinal']) resto.push(`${a['sem-sinal']} sem sinal`);
  } else if (g === 'estranha') {
    const m = conta('municipio', 'estranha');
    titulo = a.estranha ? `${nome} · ${plural(a.estranha, 'área', 'áreas')} com atividade estranha` : `${nome} · ${plural(m, 'município', 'municípios')} com atividade estranha`;
    if (a['sem-sinal']) resto.push(`${a['sem-sinal']} sem sinal`);
  } else {
    titulo = `${nome} · nenhuma área com sinal`;
  }
  resto.push(`situação na coleta de ${quando}`);
  return { classe: g, titulo, sub: resto.join(' · ') };
}

function linhaDoMotivo(u) {
  if (situacao.semDado) {
    const em = `Em ${dataDaSituacao().slice(0, 5)}: `;
    return u.estado === 'sem-sinal' ? `${em}nenhum sinal. Sem atualização desde então.` : em + u.motivos.filter((m) => m.nivel === u.estado).slice(0, 2).map((m) => minuscula(m.texto)).join(' · ');
  }
  if (u.estado === 'sem-sinal') return 'Nenhum sinal das regras desta página';
  return u.motivos.filter((m) => m.nivel === u.estado).slice(0, 2).map((m, i) => (i ? minuscula(m.texto) : m.texto)).join(' · ');
}

const linhaDeFocos = (u) => `${plural(u.focos.d7, 'foco', 'focos')} em ${regra().estranha_dias} dias · ${num(u.focos.anteriores)} antes`;

function desenharLista() {
  const f = textoDaFaixa();
  el('sitFaixa').className = `faixa ${f.classe}`;
  el('sitFaixa').innerHTML = `<b>${esc(f.titulo)}</b><small>${esc(f.sub)}</small>`;
  el('sitRotAreas').textContent = situacao.semDado ? `Áreas críticas · situação em ${dataDaSituacao().slice(0, 5)}` : 'Áreas críticas';
  const ordem = { alerta: 0, estranha: 1, 'sem-sinal': 2 };
  const daLista = situacao.unidades.filter((u) => u.tipo === 'area').sort((x, y) => ordem[x.estado] - ordem[y.estado]);
  el('geralAreas').innerHTML = daLista.map((u) => `<div class="area" data-unidade="${esc(chaveDe(u))}" data-area="${esc(u.id)}" tabindex="0" role="button">
      ${ponto(u.estado)}
      <div><div class="nome">${esc(u.curto)}${u.faixa ? ' <span class="selo aviso">não oficial</span>' : ''}</div>
        <div class="motivo">${esc(linhaDoMotivo(u))}</div>
        ${situacao.semDado ? '' : `<div class="conta">${esc(linhaDeFocos(u))}</div>`}</div>
      <span class="seta" aria-hidden="true">›</span></div>`).join('');
  el('geralMunicipios').innerHTML = situacao.unidades.filter((u) => u.tipo === 'municipio')
    .map((u) => `<button type="button" class="muni" data-unidade="${esc(chaveDe(u))}">${ponto(u.estado)}${esc(u.curto)}</button>`).join('');
  el('sitPe').innerHTML = 'Cor calculada por esta página a partir de INPE, Ibama e Funai. <a href="#" data-cores>Como a cor é definida</a><br>'
    + '"Sem sinal" não quer dizer ausência de fogo: quer dizer que nenhuma das regras desta página disparou.';
}

// ------------------------------------------------------------------ navegação e manchetes das telas de assunto

function desenharAssuntos() {
  const de = { geral: situacao.geral, ...situacao.assuntos };
  document.querySelectorAll('[data-assunto]').forEach((i) => { const est = de[i.dataset.assunto]; i.className = classeDoPonto(est); i.title = nomeDoEstado(est); });
  const r = regra(), t = situacao.termos;
  // cada assunto diz a hora da última atualização do seu próprio dado; sem data registrada, só um traço
  const atualizado = (camada) => dataHoraSegundo(camadaDoManifesto(camada)?.coletado_em || null);
  const faixa = (id, est, titulo, sub, camada) => {
    const e = el(id);
    if (!e) return;
    e.className = `faixa ${situacao.semDado ? (est === 'sem-sinal' ? 'sd' : `oco ${est}`) : est}`;
    e.innerHTML = `<b>${esc(titulo)}</b><small>${esc(sub + (situacao.semDado ? ` · última atualização: ${atualizado(camada)}` : ''))}</small>`;
  };

  // embargos
  const e = situacao.assuntos.embargos;
  const deter = t.deter ? `${plural(t.deter, 'cruzado', 'cruzados')} por alerta DETER dos últimos ${r.deter_dias} dias` : '';
  faixa('embFaixa', e,
    e === 'alerta' ? `${plural(t.alerta, 'embargo', 'embargos')} com foco dentro nas últimas ${r.alerta_horas} h`
      : e === 'estranha' ? (t.foco7 ? `${plural(t.foco7, 'embargo', 'embargos')} com foco dentro em ${r.estranha_dias} dias` : `${plural(t.deter, 'embargo cruzado', 'embargos cruzados')} por alerta DETER dos últimos ${r.deter_dias} dias`)
        : 'Nenhum embargo vigente com sinal',
    [e === 'alerta' && t.foco7 > t.alerta ? `${num(t.foco7)} com foco em ${r.estranha_dias} dias` : '', e !== 'sem-sinal' && t.foco7 ? deter : '', 'termos vigentes que contam nos indicadores'].filter(Boolean).join(' · '), 'embargos');

  // fogo
  const ind = estado.indicadores, retorno = ind?.total?.reincidencia?.com_retorno_7d || 0;
  const emAlta = situacao.unidades.filter((u) => u.motivos.some((m) => m.tipo === 'alta')).map((u) => u.curto);
  const d7 = ind?.total?.focos?.polares?.d7;
  faixa('fogoFaixa', situacao.assuntos.fogo,
    situacao.assuntos.fogo === 'sem-sinal' ? 'Nenhum sinal de fogo nas regras desta página'
      : retorno ? `Fogo voltou a ${plural(retorno, 'lugar', 'lugares')} nos últimos ${r.estranha_dias} dias` : `Focos em alta em ${emAlta.join(', ')}`,
    [retorno && emAlta.length ? `focos em alta em ${emAlta.join(', ')}` : '', d7 === undefined ? '' : `${plural(d7, 'foco', 'focos')} de órbita polar em ${r.estranha_dias} dias nos municípios e áreas`].filter(Boolean).join(' · '), 'focos');

  // territórios
  const te = situacao.assuntos.territorios, itens = [...situacao.itens.entries()];
  const n = (prefixo, est) => itens.filter(([k, v]) => k.startsWith(prefixo) && (est ? v.estado === est : v.estado !== 'sem-sinal')).length;
  const janela = te === 'alerta' ? `nas últimas ${r.alerta_horas} h` : `nos últimos ${r.estranha_dias} dias`;
  faixa('terFaixa', te,
    te === 'sem-sinal' ? 'Nenhuma terra indígena ou aldeia com sinal nos municípios e áreas' : `Foco dentro de terra indígena ou a até ${num(r.aldeia_km)} km de aldeia ${janela}`,
    situacao.itens.size ? [`${plural(n('ti:'), 'terra', 'terras')} com foco dentro`, regras().aldeias === 'oculta' ? '' : `${plural(n('ald:'), 'aldeia', 'aldeias')} com foco a até ${num(r.aldeia_km)} km`, `em ${r.estranha_dias} dias, na caixa do recorte`].filter(Boolean).join(' · ') : 'terras e aldeias da Funai ainda não carregadas', 'focos');
}

// ------------------------------------------------------------------ mapa

function desenharMapa() {
  marcas.clearLayers();
  if (telaAtiva() !== 'geral') { pintarAreas(null); definirLegenda(null); return; }
  const sd = !!situacao.semDado;
  const porId = new Map(situacao.unidades.filter((u) => u.tipo === 'area').map((u) => [u.id, u.estado]));
  pintarAreas((id) => {
    const est = porId.get(id);
    if (!est) return null;
    return sd && est === 'sem-sinal' ? { cor: COR_SITUACAO['sem-dado'], cheio: false, tracejado: true } : { cor: COR_SITUACAO[est], cheio: !sd, tracejado: false };
  });
  // onde está o motivo de cada alerta. A visão por contagens não mostra pontos.
  let temMarca = false;
  if (!sd && !regras().agregado) {
    const vistos = new Set();
    for (const u of situacao.unidades) {
      for (const m of u.motivos) {
        if (m.nivel !== 'alerta') continue;
        for (const p of m.pontos) {
          const k = `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
          if (vistos.has(k)) continue;
          vistos.add(k); temMarca = true;
          // anel branco sobre um anel escuro mais largo, para aparecer sobre nuvem e solo claro
          L.circleMarker([p[1], p[0]], { pane: 'rotulos', interactive: false, radius: 8.5, color: '#100C06', opacity: 0.9, weight: 6, fill: false }).addTo(marcas);
          L.circleMarker([p[1], p[0]], { pane: 'rotulos', interactive: false, radius: 8.5, color: '#ffffff', weight: 2.6, fill: false }).addTo(marcas);
          L.circleMarker([p[1], p[0]], { pane: 'rotulos', interactive: false, radius: 3, color: '#100C06', weight: 1.4, fillColor: '#ffffff', fillOpacity: 1 }).addTo(marcas);
        }
      }
    }
  }
  const it = (classe, texto) => `<span><i class="pt ${classe}"></i>${esc(texto)}</span>`;
  definirLegenda(sd
    ? `<span>última atualização: ${esc(ultimaAtualizacao())}</span><span><i class="pt oco alerta"></i><i class="pt oco estranha"></i><i class="pt sd"></i>contorno: situação nessa hora</span>`
    : it('alerta', NOME.alerta) + it('estranha', NOME.estranha) + it('sem-sinal', NOME['sem-sinal'])
      + (temMarca ? '<span><i class="marca-motivo"></i>onde está o motivo do alerta</span>' : ''));
}

// ------------------------------------------------------------------ ficha

function caixaDaUnidade(u) {
  if (u.tipo === 'area') { const c = areas?.features.find((x) => x.properties.id === u.id)?.properties.caixa; return c ? L.latLngBounds([c[1], c[0]], [c[3], c[2]]) : null; }
  const g = municipios?.features.find((x) => String(x.properties.codigo) === u.id)?.geometry;
  if (!g) return null;
  const c = caixaDe(g), cx = caixaDoRecorte();
  return L.latLngBounds([Math.max(c[1], cx.getSouth()), Math.max(c[0], cx.getWest())], [Math.min(c[3], cx.getNorth()), Math.min(c[2], cx.getEast())]);
}

function fonteDoMotivo(m) {
  const ate = (id) => quandoCurto(camadaDoManifesto(id)?.dado_mais_recente);
  const f = estado.funai;
  const funai = f?.origem === 'ao-vivo' ? `Funai consultada às ${hora(f.quando).slice(0, 5)}` : `Funai, cópia de ${dia(camadaDoManifesto('territorios')?.copia_de).slice(0, 5)}`;
  if (m.tipo === 'embargo-foco') return `INPE até ${ate('focos')} · Ibama até ${ate('embargos')}`;
  if (m.tipo === 'embargo-deter') return `DETER (INPE) até ${ate('deter')} · Ibama até ${ate('embargos')}`;
  if (m.assunto === 'territorios') return `INPE até ${ate('focos')} · ${funai}`;
  return `INPE até ${ate('focos')}`;
}

function desenharFicha() {
  const u = situacao.unidades.find((x) => chaveDe(x) === fichaAberta);
  if (!u) { fecharFicha(); return; }
  const r = regras(), sd = !!situacao.semDado, cfg = estado.cfg, corte = dia(cfg.embargos.corte_crise).slice(0, 5);
  const p = u.tipo === 'area' ? areas?.features.find((x) => x.properties.id === u.id)?.properties : null;
  const origem = u.tipo === 'municipio' ? 'município do recorte · limite do IBGE' : !p ? 'limite indisponível' : u.faixa ? 'faixa de referência · não é limite oficial' : (p.partes || []).map((x) => x.fonte).join(' · ');
  const classe = sd ? (u.estado === 'sem-sinal' ? 'sd' : `oco ${u.estado}`) : u.estado;
  const quando = sd ? `última atualização: ${ultimaAtualizacao()}` : `situação na coleta de ${dataDaSituacao()}`;
  const titulo = u.estado === 'alerta' ? 'Por que está em alerta' : u.estado === 'estranha' ? 'Por que está com atividade estranha' : 'Sinais';
  const motivos = u.motivos.length
    ? u.motivos.map((m, i) => `<div class="motivo-linha${r.agregado ? '' : ' clicavel'}" data-motivo="${i}"${r.agregado ? '' : ' tabindex="0" role="button"'}>
        ${ponto(m.nivel)}<div><b>${esc(m.texto)}</b><small>${esc(fonteDoMotivo(m))}${r.agregado ? '' : ' · ver no mapa'}</small></div>${r.agregado ? '' : '<span class="seta" aria-hidden="true">›</span>'}</div>`).join('')
    : `<div class="motivo-linha">${ponto('sem-sinal')}<div><b>Nenhum sinal das regras desta página</b><small>${esc(`INPE até ${quandoCurto(camadaDoManifesto('focos')?.dado_mais_recente)}`)}</small></div></div>`;
  const i = u.ind;
  const numeros = !i ? '<div class="muted">Sem contagens para esta unidade.</div>' : `<div class="kpis tres">
      <div class="kpi"><b>${num(u.focos.d7)}</b><small>${u.focos.d7 === 1 ? 'foco' : 'focos'} em ${regra().estranha_dias} dias (${u.focos.anteriores === 1 ? 'era' : 'eram'} ${num(u.focos.anteriores)})</small><small class="fonte">INPE · órbita polar</small></div>
      <div class="kpi"><b>${num(i.embargos.crise.termos)}</b><small>embargos desde ${esc(corte)}</small><small class="fonte">${num(i.embargos.anteriores.termos)} anteriores · Ibama</small></div>
      <div class="kpi"><b>${num(i.deter.alertas)}</b><small>alertas DETER</small><small class="fonte">${esc(ha(i.deter.area_ha))} · INPE</small></div></div>`;
  let aldeias = '';
  if (r.aldeias !== 'oculta' && u.aldeias.length) {
    const casas = r.aldeias === 'completa' ? 1 : 0;
    const linhas = u.aldeias.map((f) => ({ f, it: estadoDoItem(chaveAldeia(f.properties)) })).sort((a, b) => (a.it?.km7 ?? 1e9) - (b.it?.km7 ?? 1e9))
      .map(({ f, it }) => `<div class="item">${ponto(it?.estado)}<span>${esc(f.properties.nome_aldeia)}</span><span>${it?.km7 === null || it?.km7 === undefined ? 'sem foco perto' : `${num(it.km7, casas)} km`}</span></div>`).join('');
    aldeias = `<details class="dobra"><summary>Aldeias na ${u.tipo === 'area' ? 'área' : 'unidade'} (${u.aldeias.length})</summary><div class="list curta">${linhas}</div>
      <div class="muted">Distância até o foco de calor mais próximo nos últimos ${regra().estranha_dias} dias, até a coleta de ${esc(dataDaSituacao())}.</div></details>`;
  }
  const q = u.tipo === 'area' ? queimada?.areas.find((x) => x.id === u.id) : queimada?.municipios.find((x) => String(x.codigo) === u.id);
  const indice = !q ? '' : `<details class="dobra"><summary>Área queimada pelo índice</summary><div class="queimada">índice de queimada: <b>${esc(ha(q.queimada_ha))}</b> · ${esc(ha(q.queimada_em_embargo_anterior_ha + q.queimada_em_embargo_posterior_ha))} em polígono embargado</div>
      <div class="muted">Imagens de ${esc(dia(queimada.periodo.antes[0]))} a ${esc(dia(queimada.periodo.depois[1]))}. Conta desta página; não é método oficial.</div></details>`;
  el('sitFicha').innerHTML = `<button type="button" class="voltar" id="sitVoltar">‹ Situação</button>
    <div class="faixa ${classe}"><b>${esc(u.curto)}${u.faixa ? ' <span class="selo aviso">não oficial</span>' : ''}</b><small>${esc(origem)} · ${esc(quando)}</small></div>
    <h3 class="rot">${esc(sd ? `${titulo} · em ${dataDaSituacao().slice(0, 5)}` : titulo)}</h3>${motivos}
    <h3 class="rot">${u.tipo === 'area' ? 'Números da área' : 'Números do município'}</h3>${numeros}
    ${aldeias}${indice}
    ${u.tipo === 'area' ? `<div class="acoes"><button type="button" data-boletim="${esc(u.id)}">Boletim da área</button></div>` : ''}
    <div class="pe"><a href="#" data-cores>Como a cor é definida</a></div>`;
}

function abrirFicha(chave, voar = true) {
  const u = situacao.unidades.find((x) => chaveDe(x) === chave);
  if (!u) return;
  if (telaAtiva() !== 'geral') document.querySelector('nav button[data-tab="geral"]').click();
  fichaAberta = chave;
  el('sitLista').hidden = true; el('sitFicha').hidden = false;
  desenharFicha();
  el('tab-geral').scrollTop = 0;
  const c = caixaDaUnidade(u);
  if (voar && c) mapa.flyToBounds(c.pad(0.12), { ...FOLGA, duration: 0.7 });
  registrar(u.tipo === 'area' ? 'ÁREA' : 'MUNICÍPIO', u.nome, 'info');
}

function fecharFicha() {
  fichaAberta = null;
  el('sitFicha').hidden = true; el('sitLista').hidden = false;
}

function verMotivo(u, m) {
  const liga = m.assunto === 'embargos' ? ['embargos', 'focos'] : m.assunto === 'territorios' ? ['territorios', 'aldeias', 'focos'] : m.tipo === 'reincidencia' ? ['reincidencia', 'focos'] : ['focos'];
  for (const id of liga) ligar(id, true);
  const alvo = m.pontos.length ? L.latLngBounds(m.pontos.map((p) => [p[1], p[0]])).pad(0.5) : caixaDaUnidade(u)?.pad(0.12);
  if (alvo) mapa.flyToBounds(alvo, { ...FOLGA, duration: 0.7, maxZoom: 13 });
  document.dispatchEvent(new CustomEvent('vernomapa'));
  registrar('SITUAÇÃO', `${u.curto}: ${m.texto}`, 'info');
}

// ------------------------------------------------------------------ janela da regra

/** Janela "Como a cor é definida": a regra, os limiares e o que a cor não diz. */
export function explicarCores() {
  const r = regra(), ate = (id) => quandoCurto(camadaDoManifesto(id)?.dado_mais_recente), f = estado.funai;
  const linha = (classe, nome, texto) => `<tr><td><i class="pt ${classe}"></i>${nome}</td><td>${texto}</td></tr>`;
  const html = `<h2>Como a cor é definida</h2>
    <div class="meta"><span class="selo">conta desta página · situação na coleta de ${esc(dataDaSituacao())}</span></div>
    <div class="bloco"><h3>O que é real</h3><ul>
      <li>Focos de calor de satélites de órbita polar, do INPE, até ${esc(ate('focos'))}.</li>
      <li>Termos de embargo do Ibama, até ${esc(ate('embargos'))}, com a vigência conferida na tabela de ${esc(ate('desembargos'))}.</li>
      <li>Alertas DETER, do INPE, até ${esc(ate('deter'))}.</li>
      <li>Terras indígenas e aldeias da Funai, ${f?.origem === 'ao-vivo' ? `consultadas às ${esc(hora(f.quando).slice(0, 5))}` : `na cópia de ${esc(dia(camadaDoManifesto('territorios')?.copia_de))}`}.</li>
    </ul></div>
    <div class="bloco conta"><h3>O que é conta desta página</h3>
      <p>A cor vale para cada área crítica e cada município. O recorte e cada tela levam a cor mais grave. Os períodos são contados para trás a partir da hora da coleta. Os limiares são escolha desta página, não critério oficial.</p>
      <table class="regra">
        ${linha('alerta', 'Alerta', `Nas últimas ${r.alerta_horas} horas: foco dentro de polígono de embargo vigente, em dia posterior ao do embargo; ou foco dentro de terra indígena; ou foco a até ${num(r.aldeia_km)} km de aldeia.`)}
        ${linha('estranha', 'Atividade estranha', `Nos últimos ${r.estranha_dias} dias: qualquer dos três acima; ou embargo vigente cruzado por alerta DETER dos últimos ${r.deter_dias} dias; ou fogo que voltou a um lugar depois de ${estado.cfg.focos.reincidencia?.intervalo_min_dias ?? 3} dias sem foco; ou mais focos do que nos ${r.estranha_dias} dias anteriores.`)}
        ${linha('sem-sinal', 'Sem sinal', `Nenhum dos acima, com coleta de menos de ${r.coleta_velha_horas} horas e as fontes da regra sem falha.`)}
        ${linha('sd', 'Sem atualização', `Coleta com mais de ${r.coleta_velha_horas} horas, ou falha em focos, embargos ou Funai. A tela mostra a data e a hora da última atualização e a última situação só em contorno.`)}
      </table>
      <p>Na lista de embargos e na de territórios, cada termo, terra ou aldeia leva a cor pelo seu próprio gatilho, com os mesmos períodos. Termo sem polígono fica sem cor: o cruzamento não é feito.</p>
    </div>
    <div class="bloco falta"><h3>O que a cor não diz</h3><ul>
      <li>"Sem sinal" não quer dizer ausência de fogo: quer dizer que nenhuma das regras desta página disparou.</li>
      <li>Foco é calor detectado por satélite, e a posição tem a incerteza do tamanho do pixel. Com céu encoberto ou sem passagem de satélite não há foco detectado, mesmo havendo fogo.</li>
      <li>Foco dentro de área embargada não diz quem queimou nem se houve descumprimento de embargo: isso depende de apuração em campo.</li>
    </ul></div>
    <div class="bloco falta"><h3>O que falta para ser real</h3><ul><li>Limiares definidos e validados com a equipe que usa o painel.</li></ul></div>`;
  mostrar(html);
  registrar('EXPLICAÇÃO', 'Como a cor é definida', 'info');
}

// ------------------------------------------------------------------ montagem

function desenhar() {
  if (!situacao.pronta) return;
  desenharLista(); desenharAssuntos(); desenharMapa();
  if (fichaAberta) desenharFicha();
}

export async function montarSituacao(areasDoRecorte) {
  areas = areasDoRecorte;
  marcas.addTo(mapa);
  [municipios, queimada] = await Promise.all([
    arquivo('limites/municipios.geojson').catch(() => null),
    camadaDoManifesto('queimada') ? arquivo('queimada/resumo.json').catch(() => null) : null,
  ]);
  aoMudarSituacao(desenhar);
  aoMudarVisao(desenhar);
  document.addEventListener('telamudou', () => { desenharMapa(); });

  const aba = el('tab-geral');
  aba.addEventListener('click', (e) => {
    if (e.target.closest('#sitVoltar')) { fecharFicha(); mapa.flyToBounds(caixaDoRecorte(), { ...FOLGA, duration: 0.7 }); return; }
    const b = e.target.closest('[data-boletim]');
    if (b) { abrirBoletim(b.dataset.boletim); return; }
    const mo = e.target.closest('.motivo-linha.clicavel');
    if (mo) { const u = situacao.unidades.find((x) => chaveDe(x) === fichaAberta); if (u) verMotivo(u, u.motivos[+mo.dataset.motivo]); return; }
    const un = e.target.closest('[data-unidade]');
    if (un) abrirFicha(un.dataset.unidade);
  });
  aba.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const alvo = e.target.closest('.area[data-unidade], .motivo-linha.clicavel');
    if (alvo && alvo === e.target) { e.preventDefault(); alvo.click(); }
  });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-cores]')) { e.preventDefault(); explicarCores(); } });
  mapa.on('areaescolhida', (e) => abrirFicha(`a:${e.id}`));

  try {
    await prepararSituacao(areas);
  } catch (e) {
    el('sitFaixa').className = 'faixa sd';
    el('sitFaixa').innerHTML = `<b>Situação indisponível</b><small>${esc(e.message)}</small>`;
    registrar('SITUAÇÃO', `não calculada: ${e.message}`, 'err');
    return;
  }
  const f = textoDaFaixa();
  registrar('SITUAÇÃO', `${f.titulo} · ${f.sub}`, situacao.semDado ? 'warn' : 'ok');
}
