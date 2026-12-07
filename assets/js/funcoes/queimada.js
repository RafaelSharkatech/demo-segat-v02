// Imagens Sentinel-2 de antes e depois, comparador com barra de arrastar e índice espectral de queimada.
// As imagens e o índice são gerados sob comando por coleta/queimada.mjs; aqui só são mostrados.

import { intervalo } from '../nucleo/catalogo.js';
import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, ha, num } from '../nucleo/formato.js';
import { registrar } from '../nucleo/registro.js';
import { adicionarCamada, aguaDesenhada, camadaPorId, desenharPainel, ligar, mapa } from '../mapa/mapa.js';

const L = window.L;
const CORES = ['#FFC400', '#FF6A00', '#D6006E'], COR_SEM_DADO = 'rgba(150,156,152,.45)';
const NOMES_CLASSE = ['moderada-baixa', 'moderada-alta', 'alta'];
const MODOS = [{ id: 'antes', rotulo: 'Antes' }, { id: 'depois', rotulo: 'Depois' }, { id: 'comparar', rotulo: 'Comparar' }];
const COMPOSICOES = [{ id: 'natural', rotulo: 'Cor natural' }, { id: 'falsa', rotulo: 'Falsa cor' }];

let resumo = null, modo = 'antes', composicao = 'natural', divisor = 0.5;
let camadaA = null, camadaB = null, barra = null, etiqueta = null, indiceJaLigado = false;
const grupoImagem = L.layerGroup();

const el = (id) => document.getElementById(id);
const pct = (parte, todo) => (todo > 0 ? `${num((100 * parte) / todo, 1)}%` : '—');
const imagemLigada = () => !!camadaPorId('imagem')?.ligada;
const periodo = () => camadaDoManifesto('imagem')?.periodo || resumo.periodo;

function ladrilhos(pasta, extensao, painel, zoomMaximo, extra = {}) {
  const c = resumo.limites_dos_ladrilhos;
  const camada = L.tileLayer(`${estado.base}/${pasta}/{z}/{x}/{y}.${extensao}`, {
    pane: painel, minNativeZoom: resumo.ladrilhos.mascara.zoom[0], maxNativeZoom: zoomMaximo,
    bounds: L.latLngBounds([c.sul, c.oeste], [c.norte, c.leste]), keepBuffer: 1, ...extra,
  });
  // o servidor às vezes responde com erro a um ladrilho: ele é pedido mais uma vez, para não ficar um quadro em branco
  camada.on('tileerror', (e) => {
    if (e.tile.dataset.deNovo) return;
    e.tile.dataset.deNovo = '1';
    setTimeout(() => { if (e.tile.isConnected) e.tile.src = `${camada.getTileUrl(e.coords)}?de-novo`; }, 600);
  });
  return camada;
}

/** No modo de comparação, a imagem de depois só aparece à direita da barra. */
function recortar() {
  const painel = mapa.getPane('imagemB');
  if (modo !== 'comparar' || !imagemLigada()) { painel.style.clipPath = ''; return; }
  const tam = mapa.getSize();
  const a = mapa.containerPointToLayerPoint([tam.x * divisor, 0]), b = mapa.containerPointToLayerPoint([tam.x, tam.y]);
  painel.style.clipPath = `polygon(${a.x}px ${a.y}px, ${b.x}px ${a.y}px, ${b.x}px ${b.y}px, ${a.x}px ${b.y}px)`;
}

/** A etiqueta fica logo acima da linha de atribuição do mapa, que em tela estreita ocupa mais de uma linha. */
function assentarEtiqueta() {
  etiqueta.style.bottom = `${mapa.attributionControl.getContainer().offsetHeight + 6}px`;
}

function textoImagem() {
  const p = periodo(), comp = COMPOSICOES.find((c) => c.id === composicao).rotulo.toLowerCase();
  if (modo === 'comparar') return `Sentinel-2 · ${comp} · esquerda: antes, ${intervalo(p.antes)} · direita: depois, ${intervalo(p.depois)}`;
  return `Sentinel-2 · ${comp} · ${modo}: cenas de ${intervalo(p[modo])}/${p[modo][1].slice(0, 4)}`;
}

function aplicar() {
  const ligada = imagemLigada();
  grupoImagem.clearLayers();
  const zoom = resumo.ladrilhos.imagens.zoom[1];
  camadaA = ladrilhos(`imagens/antes-${composicao}`, 'jpg', 'imagemA', zoom);
  camadaB = ladrilhos(`imagens/depois-${composicao}`, 'jpg', 'imagemB', zoom);
  if (modo !== 'depois') grupoImagem.addLayer(camadaA);
  if (modo !== 'antes') grupoImagem.addLayer(camadaB);
  aguaDesenhada(!ligada);
  barra.hidden = !(ligada && modo === 'comparar');
  barra.style.left = `${divisor * 100}%`;
  etiqueta.hidden = !ligada;
  etiqueta.textContent = textoImagem();
  assentarEtiqueta();
  recortar();
  const chips = (alvo, itens, atual) => { el(alvo).innerHTML = itens.map((i) => `<button type="button" data-v="${i.id}" class="${ligada && i.id === atual ? 'on' : ''}" aria-pressed="${ligada && i.id === atual}">${esc(i.rotulo)}</button>`).join(''); };
  chips('qmModos', [...MODOS, { id: 'nenhuma', rotulo: 'Sem imagem' }], ligada ? modo : 'nenhuma');
  el('qmModos').querySelector('[data-v="nenhuma"]').classList.toggle('on', !ligada);
  chips('qmComposicoes', COMPOSICOES, composicao);
  el('qmImagemTexto').textContent = ligada ? textoImagem() : 'Sem imagem no mapa: fundo desenhado com água, rodovias e sedes.';
  desenharPainel();
}

function montarBarra() {
  const cont = mapa.getContainer();
  barra = document.createElement('div');
  barra.className = 'barra-comparar';
  barra.hidden = true;
  barra.setAttribute('role', 'slider');
  barra.setAttribute('tabindex', '0');
  barra.setAttribute('aria-label', 'Divisão entre a imagem de antes e a de depois');
  barra.innerHTML = '<span class="lado esq">ANTES</span><span class="pega" aria-hidden="true">◂▸</span><span class="lado dir">DEPOIS</span>';
  cont.appendChild(barra);
  etiqueta = document.createElement('div');
  etiqueta.className = 'etiqueta-imagem';
  etiqueta.hidden = true;
  cont.appendChild(etiqueta);
  L.DomEvent.disableClickPropagation(barra);
  const mover = (x) => {
    const r = cont.getBoundingClientRect();
    divisor = Math.min(0.97, Math.max(0.03, (x - r.left) / r.width));
    barra.style.left = `${divisor * 100}%`;
    barra.setAttribute('aria-valuenow', Math.round(divisor * 100));
    recortar();
  };
  barra.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    barra.setPointerCapture(e.pointerId);
    mapa.dragging.disable();
    const aoMover = (ev) => mover(ev.clientX);
    const aoSoltar = () => {
      barra.removeEventListener('pointermove', aoMover); barra.removeEventListener('pointerup', aoSoltar); barra.removeEventListener('pointercancel', aoSoltar);
      mapa.dragging.enable();
      registrar('IMAGEM', `barra de comparação em ${Math.round(divisor * 100)}% da largura`, 'info');
    };
    barra.addEventListener('pointermove', aoMover); barra.addEventListener('pointerup', aoSoltar); barra.addEventListener('pointercancel', aoSoltar);
  });
  barra.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const r = cont.getBoundingClientRect();
    mover(r.left + r.width * (divisor + (e.key === 'ArrowLeft' ? -0.03 : 0.03)));
  });
  mapa.on('move zoomend viewreset resize', recortar);
  mapa.on('resize', assentarEtiqueta);
}

function desenharNumeros() {
  const t = resumo.total, p = resumo.periodo, q = estado.cfg.queimada;
  el('qmPeriodo').textContent = `Imagens de antes: ${dia(p.antes[0])} a ${dia(p.antes[1])}. De depois: ${dia(p.depois[0])} a ${dia(p.depois[1])}.`;
  el('qmNumeros').innerHTML = `<dt>Área que conta no recorte</dt><dd>${esc(ha(t.total_ha))}</dd>`
    + `<dt>Com dado válido nas duas datas</dt><dd>${esc(ha(t.valida_ha))} · ${pct(t.valida_ha, t.total_ha)}</dd>`
    + `<dt>Sem dado (nuvem, sombra ou faixa sem imagem)</dt><dd>${esc(ha(t.sem_dado_ha))} · ${pct(t.sem_dado_ha, t.total_ha)}</dd>`
    + `<dt>Água</dt><dd>${esc(ha(t.agua_ha))}</dd>`
    + `<dt><b>Classificada como queimada</b></dt><dd class="foco"><b>${esc(ha(t.queimada_ha))}</b> · ${pct(t.queimada_ha, t.valida_ha)} da área válida</dd>`
    + t.por_classe_ha.map((v, i) => `<dt class="sub"><i style="background:${CORES[i]}"></i>faixa ${NOMES_CLASSE[i]} (dNBR a partir de ${String(q.classes_dnbr[i]).replace('.', ',')})</dt><dd>${esc(ha(v))}</dd>`).join('')
    + `<dt>Índice alto sem foco a até ${q.raio_foco_km} km (não contado)</dt><dd>${esc(ha(t.indice_alto_sem_foco_ha))}</dd>`
    + (resumo.metodo.exigir_vegetacao_antes ? `<dt>Índice alto onde não havia vegetação na imagem de antes (não contado)</dt><dd>${esc(ha(t.indice_alto_sem_vegetacao_antes_ha))}</dd>` : '');
  const cic = resumo.comparacao_com_cicatrizes_do_deter;
  el('qmDeter').textContent = cic && cic.valida_ha > 0
    ? `Conferência com as cicatrizes de incêndio florestal do DETER (INPE) de ${dia(cic.de)} a ${dia(cic.ate)}: ${num(cic.poligonos)} polígonos, ${ha(cic.valida_ha)} com dado válido; destes, ${pct(cic.queimada_ha, cic.valida_ha)} foram classificados como queimados pelo índice. Não é validação: o DETER mapeia cicatriz em floresta, com outro sensor e outra área mínima.`
    : '';
  const linha = (nome, u) => `<tr><td>${esc(nome)}</td><td class="n">${esc(ha(u.queimada_ha))}</td><td class="n">${pct(u.queimada_ha, u.valida_ha)}</td><td class="n">${pct(u.sem_dado_ha, u.total_ha)}</td></tr>`;
  el('qmUnidades').innerHTML = '<tr><th>Unidade</th><th class="n">Queimada</th><th class="n">Da área válida</th><th class="n">Sem dado</th></tr>'
    + resumo.areas.map((a) => linha(estado.cfg.areas_criticas.find((x) => x.id === a.id)?.curto || a.nome, a)).join('')
    + resumo.municipios.map((m) => linha(m.nome, m)).join('');
  const nCenas = Object.values(resumo.cenas).reduce((s, qd) => s + qd.antes.length + qd.depois.length, 0);
  el('qmCenas').innerHTML = `<summary>${num(nCenas)} cenas em ${Object.keys(resumo.cenas).length} quadros · identificador, data, nuvem</summary>`
    + Object.entries(resumo.cenas).sort().map(([quadro, qd]) => `<div class="quadro"><b>${esc(quadro)}</b>${['antes', 'depois'].map((per) => qd[per].map((c) =>
      `<div><span class="selo">${per}</span> ${esc(c.id)} · ${esc(dia(c.data))} · nuvem ${num(c.nuvem, 0)}%${c.sem_dado >= 1 ? ` · ${num(c.sem_dado, 0)}% sem dado` : ''}</div>`).join('')).join('')}</div>`).join('');
  const regra = resumo.metodo.regra.replace(/(\d{4})-(\d\d)-(\d\d)/g, '$3/$2/$1').replace(/(\d)\.(\d)/g, '$1,$2');
  el('qmRegra').textContent = `${regra.charAt(0).toUpperCase()}${regra.slice(1)}. Conta feita por esta página sobre as imagens; não é produto oficial de área queimada. `
    + `Focos usados: ${num(resumo.focos_usados)}. Imagem com nuvem ou sem dado: ${num(resumo.imagem_com_nuvem_ou_sem_dado_pct.antes, 1)}% antes e ${num(resumo.imagem_com_nuvem_ou_sem_dado_pct.depois, 1)}% depois.`;
}

function indisponivel(motivo) {
  el('qmPeriodo').textContent = `Imagens e índice indisponíveis: ${motivo}`;
  for (const id of ['qmImagens', 'qmIndice', 'qmPorUnidade', 'qmFontes']) el(id).hidden = true;
  registrar('QUEIMADA', `imagens e índice indisponíveis: ${motivo}`, 'err');
}

export async function montarQueimada() {
  try { resumo = await arquivo('queimada/resumo.json'); } catch (e) { indisponivel('o arquivo gerado não foi encontrado.'); return; }
  if (!camadaDoManifesto('imagem') || !camadaDoManifesto('queimada')) { indisponivel('sem registro da geração.'); return; }

  for (const [nome, z] of [['imagemA', 250], ['imagemB', 251], ['indice', 395]]) { const p = mapa.createPane(nome); p.style.zIndex = z; p.style.pointerEvents = 'none'; }
  montarBarra();
  adicionarCamada({
    id: 'imagem', catalogo: 'imagem', nome: 'Imagem de satélite', amostra: { cor: '#3d5a3a' }, camada: grupoImagem, ligada: true,
    extra: () => `${MODOS.find((m) => m.id === modo).rotulo.toLowerCase()} · ${COMPOSICOES.find((c) => c.id === composicao).rotulo.toLowerCase()}`,
    aoLigar: () => aplicar(),
  });
  const mascara = ladrilhos('queimada/mascara', 'png', 'indice', resumo.ladrilhos.mascara.zoom[1], { opacity: 0.9 });
  adicionarCamada({
    id: 'queimada', catalogo: 'queimada', nome: 'Índice de queimada', amostra: { cor: CORES[1] }, camada: mascara, ligada: false,
    legenda: [...NOMES_CLASSE.map((n, i) => ({ cor: CORES[i], texto: n })), { cor: COR_SEM_DADO, texto: 'sem dado válido' }],
    aoLigar: (sim) => { el('qmLigar').checked = sim; },
  });
  mapa.attributionControl.addAttribution('Imagem: Copernicus Sentinel-2 (ESA)');
  desenharNumeros();
  aplicar();

  el('qmModos').addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (!v) return;
    if (v === 'nenhuma') { ligar('imagem', false); registrar('IMAGEM', 'sem imagem no mapa', 'info'); return; }
    modo = v;
    if (imagemLigada()) aplicar(); else ligar('imagem', true);
    registrar('IMAGEM', textoImagem(), 'info');
  });
  el('qmComposicoes').addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (!v) return;
    composicao = v;
    if (imagemLigada()) aplicar(); else ligar('imagem', true);
    registrar('IMAGEM', textoImagem(), 'info');
  });
  el('qmLigar').addEventListener('change', (e) => { ligar('queimada', e.target.checked); registrar('CAMADA', `Índice de queimada: ${e.target.checked ? 'ligada' : 'desligada'}`, 'info'); });
  // na primeira visita à aba, o índice entra no mapa
  document.querySelector('nav button[data-tab="queimada"]').addEventListener('click', () => {
    if (indiceJaLigado) return;
    indiceJaLigado = true;
    ligar('queimada', true);
  });
  registrar('QUEIMADA', `índice de ${intervalo([resumo.periodo.antes[0], resumo.periodo.depois[1]])}: ${ha(resumo.total.queimada_ha)} classificados como queimados no recorte`, 'ok');
}
