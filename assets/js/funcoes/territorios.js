// Terras indígenas, áreas em estudo e aldeias da Funai, com a distância até o foco de calor mais próximo.
// A página consulta a Funai ao vivo; se a consulta falhar, usa a cópia datada do repositório. O rótulo diz qual das duas vale.

import { arquivo, camadaDoManifesto, estado, referencia } from '../nucleo/dados.js';
import { dia, esc, ha, hora, num, quandoCurto } from '../nucleo/formato.js';
import { caixaDe, distanciaKm, poligonosDe, pontoEmGeometria } from '../nucleo/geometria.js';
import { registrar } from '../nucleo/registro.js';
import { aoMudarSituacao, classeDoPonto, definirOrigemFunai, definirTerritorios, estadoDoItem, nomeDoEstado } from '../nucleo/situacao.js';
import { FOLGA, adicionarCamada, desenharPainel, ligar, mapa, telaVetores } from '../mapa/mapa.js';

const L = window.L;
const FUNAI = 'https://geoserver.funai.gov.br/geoserver/ows';
const CAMADAS = { tis: 'tis_poligonais', estudo: 'tis_pontos', aldeias: 'aldeias_pontos' };
const COR = '#B79CF0', FUNDO = 'rgba(183,156,240,.15)', LIMITE_MS = 12000;
const grupoTerras = L.layerGroup(), grupoAldeias = L.layerGroup();

let dados = null;          // { tis, estudo, aldeias }: coleções em uso (ao vivo ou cópia)
let focos = null;          // focos de órbita polar dos 7 dias anteriores à coleta: [lon, lat, ms]
let distancias = null;     // por chave do item: { h24: { km, dentro }, d7: { km, dentro } }
// Coordenada das aldeias na tela: 'arredondada' (duas casas), 'completa' ou 'oculta'. A coordenada é pública na Funai.
let nivelAldeias = 'arredondada';

const el = (id) => document.getElementById(id);
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
const isoDe = (ddmmaaaa) => (/^\d\d\/\d\d\/\d{4}$/.test(ddmmaaaa || '') ? ddmmaaaa.split('/').reverse().join('-') : null);
const chaveTi = (p) => `ti:${p.terrai_codigo ?? p.terrai_nome}`, chaveEstudo = (p) => `est:${p.terrai_codigo ?? p.terrai_nome}`, chaveAldeia = (p) => `ald:${p.cod_aldeia ?? p.nome_aldeia}`;
/** Ponto com a cor de situação de uma terra, área em estudo ou aldeia. */
const pontoDe = (chave) => { const est = estadoDoItem(chave)?.estado; return `<i class="${classeDoPonto(est)}" title="${esc(nomeDoEstado(est))}"></i>`; };

async function consultar(camada) {
  const c = estado.cfg.caixa;
  const url = `${FUNAI}?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json&bbox=${c.oeste},${c.sul},${c.leste},${c.norte}&typeName=Funai:${camada}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(LIMITE_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j.features)) throw new Error('resposta sem feições');
  return j;
}

// ------------------------------------------------------------------ distância até o foco mais próximo

async function carregarFocos() {
  if (focos) return focos;
  const mf = camadaDoManifesto('focos');
  if (!mf) return (focos = []);
  const ate = referencia().getTime(), desde = ate - 7 * 86400e3, geo = new Set(estado.cfg.focos.geoestacionarios);
  const lista = [];
  for (const caminho of (mf.arquivos || []).slice(-2)) {
    const d = await arquivo(caminho).catch(() => null);
    if (!d) continue;
    for (const [la, lo, t, s] of d.linhas) { const ms = t * 60000; if (ms >= desde && ms <= ate && !geo.has(d.satelites[s])) lista.push([lo, la, ms]); }
  }
  return (focos = lista);
}

/** Distância em km de um ponto a um segmento, em plano local (bom para dezenas de quilômetros). */
function distSegmento(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, c = dx * dx + dy * dy;
  const t = c ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / c)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Para uma geometria (polígono ou ponto): foco mais próximo e focos dentro, em 24 horas e em 7 dias. */
function medir(geom) {
  const ate = referencia().getTime(), corte24 = ate - 86400e3;
  const r = { h24: { km: null, dentro: 0 }, d7: { km: null, dentro: 0 } };
  const anota = (ms, km, dentro) => {
    for (const k of ms >= corte24 ? ['h24', 'd7'] : ['d7']) { if (dentro) r[k].dentro++; if (r[k].km === null || km < r[k].km) r[k].km = km; }
  };
  if (geom.type === 'Point') {
    const [lon, lat] = geom.coordinates;
    for (const [lo, la, ms] of focos) anota(ms, distanciaKm(lon, lat, lo, la), false);
    return r;
  }
  const cx = caixaDe(geom), lat0 = (cx[1] + cx[3]) / 2, kx = 111.32 * Math.cos((lat0 * Math.PI) / 180), ky = 110.574;
  const bordas = [];
  for (const pol of poligonosDe(geom)) for (const anel of pol) for (let i = 1; i < anel.length; i++) bordas.push(anel[i - 1][0] * kx, anel[i - 1][1] * ky, anel[i][0] * kx, anel[i][1] * ky);
  for (const [lo, la, ms] of focos) {
    const recente = ms >= corte24;
    // distância até a caixa do polígono: se já é maior que a melhor, o foco não melhora nada
    const fora = Math.hypot(Math.max(cx[0] - lo, 0, lo - cx[2]) * kx, Math.max(cx[1] - la, 0, la - cx[3]) * ky);
    const melhor = recente ? Math.max(r.h24.km ?? Infinity, r.d7.km ?? Infinity) : r.d7.km ?? Infinity;
    if (fora > melhor) continue;
    if (fora === 0 && pontoEmGeometria(lo, la, geom)) { anota(ms, 0, true); continue; }
    const px = lo * kx, py = la * ky;
    let d = Infinity;
    for (let i = 0; i < bordas.length; i += 4) { const x = distSegmento(px, py, bordas[i], bordas[i + 1], bordas[i + 2], bordas[i + 3]); if (x < d) d = x; }
    anota(ms, d, false);
  }
  return r;
}

async function calcularDistancias() {
  await carregarFocos();
  const d = {};
  for (const f of dados.tis.features) d[chaveTi(f.properties)] = medir(f.geometry);
  for (const f of dados.estudo.features) d[chaveEstudo(f.properties)] = medir(f.geometry);
  for (const f of dados.aldeias.features) d[chaveAldeia(f.properties)] = medir(f.geometry);
  distancias = d;
}

/** Muda como as aldeias aparecem ('completa', 'arredondada' ou 'oculta') e redesenha. */
export function definirNivelAldeias(nivel) {
  if (nivel === nivelAldeias) return;
  nivelAldeias = nivel;
  if (nivel === 'oculta') ligar('aldeias', false);
  if (dados) { mapa.closePopup(); desenharMapa(); desenharAba(); }
  desenharPainel();
}

/** Coleções da Funai em uso (ao vivo ou cópia), ou null se nada carregou. */
export const dadosFunai = () => dados;

/** "até a coleta de 05/12 03:10": a distância usa os focos da última coleta, não os de agora. */
const ateAColeta = () => `até a coleta de ${quandoCurto(referencia().toISOString())}`;
const textoDist = (x, casas = 1) => (!x || x.km === null ? 'sem foco' : x.dentro ? `${plural(x.dentro, 'foco', 'focos')} dentro` : `${num(x.km, casas)} km`);

/** Distâncias das terras indígenas com os nomes dados, para o boletim. Devolve também a origem do dado. */
export async function distanciasDasTerras(nomes) {
  if (!dados) return null;
  if (!distancias) await calcularDistancias();
  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const alvo = nomes.map(norm);
  return {
    origem: estado.funai,
    terras: dados.tis.features.filter((f) => alvo.some((n) => norm(f.properties.terrai_nome).includes(n) || n.includes(norm(f.properties.terrai_nome))))
      .map((f) => ({ nome: f.properties.terrai_nome, fase: f.properties.fase_ti, etnia: f.properties.etnia_nome, ...distancias[chaveTi(f.properties)] })),
  };
}

// ------------------------------------------------------------------ mapa e aba

const posAldeia = (f) => { const [lon, lat] = f.geometry.coordinates; return nivelAldeias === 'completa' ? [lat, lon] : [Math.round(lat * 100) / 100, Math.round(lon * 100) / 100]; };
const coordAldeia = (f) => { const [lat, lon] = posAldeia(f); return nivelAldeias === 'completa' ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : `${lat.toFixed(2)}, ${lon.toFixed(2)} (arredondada)`; };

function balaoTerra(p, chave, estudo) {
  const d = distancias?.[chave];
  return `<b class="titulo">${esc(p.terrai_nome)}</b><span class="selo${estudo ? ' aviso' : ''}">${estudo ? 'área em estudo · ponto oficial, sem polígono publicado' : `terra indígena · ${esc(p.fase_ti || 'fase não informada')}`}</span><br>`
    + `Etnia: ${esc(p.etnia_nome || '—')}<br>`
    + (estudo ? '' : `Área: ${esc(ha(p.superficie_perimetro_ha))}<br>Municípios: ${esc((p.municipio_nome || '—').replace(/,/g, ', '))}<br>`)
    + (p.data_atualizacao ? `Atualizada na Funai em ${esc(p.data_atualizacao)}<br>` : '')
    + `<div class="cruz"><b>Foco de calor mais próximo, ${esc(ateAColeta())}</b><br>Últimas 24 horas: ${esc(d ? textoDist(d.h24) : 'calculando')}<br>Últimos 7 dias: ${esc(d ? textoDist(d.d7) : 'calculando')}</div>`;
}

function balaoAldeia(f) {
  const p = f.properties, d = distancias?.[chaveAldeia(p)];
  return `<b class="titulo">${esc(p.nome_aldeia)}</b><span class="selo">aldeia · cadastro de ${esc(p.data_cadastro || 'data não informada')}</span><br>`
    + `Município: ${esc(p.nommunic || '—')}<br>Coordenada: ${esc(coordAldeia(f))}<br>`
    + `<div class="cruz"><b>Foco de calor mais próximo, ${esc(ateAColeta())}</b><br>Últimos 7 dias: ${esc(d ? textoDist(d.d7, nivelAldeias === 'completa' ? 1 : 0) : 'calculando')}</div>`;
}

// Posições que o rótulo de uma área em estudo pode ter em relação ao ponto, na ordem de preferência:
// ao lado, logo acima ou abaixo, e acima ou abaixo com deslocamento lateral.
const LADOS = [['right', [8, 0]], ['top', [0, -3]], ['bottom', [0, 3]], ['left', [-8, 0]],
  ...[0, -50, 50, -95, 95].flatMap((dx) => [['top', [dx, -20]], ['bottom', [dx, 20]]])];
let rotulosEstudo = [];

/**
 * O rótulo de área em estudo fica na posição em que menos cobre outros textos: rótulo de área crítica (o da faixa
 * não oficial pesa mais), outro rótulo de área em estudo, o painel de camadas e a borda do mapa.
 */
function desviarRotulos() {
  const borda = mapa.getContainer().getBoundingClientRect();
  const ocupados = [...mapa.getPane('rotulos').querySelectorAll('.rot-area')].map((e) => ({ r: e.getBoundingClientRect(), peso: e.classList.contains('faixa') ? 10 : 1 }));
  const painel = document.getElementById('camadas');
  if (painel) ocupados.push({ r: painel.getBoundingClientRect(), peso: 2 });
  const sobra = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const custo = (r) => ocupados.reduce((soma, o) => soma + o.peso * sobra(r, o.r), 0) + 2 * r.height * Math.max(0, borda.left - r.left, r.right - borda.right);
  for (const t of rotulosEstudo) {
    const e = t.getElement();
    if (!e || !mapa.hasLayer(t)) continue;
    const por = ([direction, offset]) => { t.options.direction = direction; t.options.offset = offset; t.update(); return e.getBoundingClientRect(); };
    let melhor = LADOS[0], menor = Infinity;
    for (const lado of LADOS) { const c = custo(por(lado)); if (c < menor) { menor = c; melhor = lado; } if (c === 0) break; }
    ocupados.push({ r: por(melhor), peso: 1 });
  }
}

function desenharMapa() {
  grupoTerras.clearLayers(); grupoAldeias.clearLayers();
  rotulosEstudo = [];
  for (const f of dados.tis.features) {
    f._camada = L.geoJSON(f, { renderer: telaVetores, style: { color: COR, weight: 2, fillColor: COR, fillOpacity: 0.07 } })
      .bindPopup(() => balaoTerra(f.properties, chaveTi(f.properties), false)).addTo(grupoTerras);
  }
  for (const f of dados.estudo.features) {
    const [lon, lat] = f.geometry.coordinates;
    f._camada = L.circleMarker([lat, lon], { renderer: telaVetores, radius: 7, color: COR, weight: 2.5, dashArray: '3 3', fillColor: '#121815', fillOpacity: 0.7 })
      .bindPopup(() => balaoTerra(f.properties, chaveEstudo(f.properties), true)).addTo(grupoTerras);
    rotulosEstudo.push(L.tooltip({ permanent: true, direction: 'right', offset: [8, 0], className: 'rot-estudo', pane: 'rotulos' })
      .setLatLng([lat, lon]).setContent(`${esc(f.properties.terrai_nome)} · em estudo`).addTo(grupoTerras));
  }
  if (nivelAldeias !== 'oculta') {
    for (const f of dados.aldeias.features) {
      f._camada = L.circleMarker(posAldeia(f), { renderer: telaVetores, radius: 3.5, color: '#121815', weight: 1, fillColor: COR, fillOpacity: 1 })
        .bindPopup(() => balaoAldeia(f)).addTo(grupoAldeias);
    }
  }
}

function desenharAba() {
  const f = estado.funai, m = camadaDoManifesto('territorios');
  el('terOrigem').innerHTML = f?.origem === 'ao-vivo' ? `<span class="selo real">consultado agora na Funai, às ${esc(hora(f.quando).slice(0, 5))}</span>`
    : f?.origem === 'copia' ? `<span class="selo aviso">cópia de ${esc(dia(m?.copia_de))}</span> A consulta à Funai falhou: ${esc(f.motivo)}. O servidor da Funai não envia o certificado completo, e alguns navegadores recusam a conexão por isso.`
      : f?.origem === 'indisponivel' ? '<span class="selo falha">indisponível</span> A Funai não respondeu e a cópia não foi encontrada.'
        : `<span class="selo">cópia de ${esc(dia(m?.copia_de))}</span> Consultando a Funai…`;
  if (!dados) { for (const id of ['terTis', 'terEstudo', 'terAldeias']) el(id).innerHTML = ''; return; }
  const dist = (chave, k, casas) => (distancias ? textoDist(distancias[chave]?.[k], casas) : 'calculando');
  el('terTisN').textContent = `· ${num(dados.tis.features.length)} no recorte`;
  el('terAteColeta').textContent = ateAColeta();
  el('terTis').innerHTML = '<tr><th>Terra indígena</th><th>Fase</th><th class="n">Foco 24 h</th><th class="n">Foco 7 dias</th></tr>'
    + dados.tis.features.map((x, i) => { const p = x.properties, c = chaveTi(p); return `<tr data-ti="${i}"><td>${pontoDe(c)}${esc(p.terrai_nome)}<br><small>${esc(p.etnia_nome || '')} · ${esc(ha(p.superficie_perimetro_ha))}</small></td><td>${esc(p.fase_ti || '—')}</td><td class="n">${esc(dist(c, 'h24'))}</td><td class="n">${esc(dist(c, 'd7'))}</td></tr>`; }).join('');
  el('terEstudo').innerHTML = '<tr><th>Área em estudo</th><th class="n">Foco 24 h</th><th class="n">Foco 7 dias</th></tr>'
    + dados.estudo.features.map((x, i) => { const p = x.properties, c = chaveEstudo(p); return `<tr data-estudo="${i}"><td>${pontoDe(c)}${esc(p.terrai_nome)}<br><small>${esc(p.etnia_nome || '')} · ${esc(p.fase_ti || '')}</small></td><td class="n">${esc(dist(c, 'h24'))}</td><td class="n">${esc(dist(c, 'd7'))}</td></tr>`; }).join('');
  const aldeias = dados.aldeias.features.map((x, i) => ({ x, i, km: distancias?.[chaveAldeia(x.properties)]?.d7?.km ?? Infinity })).sort((a, b) => a.km - b.km);
  el('terAldeiasN').textContent = `· ${num(aldeias.length)} no recorte`;
  el('terAldeias').innerHTML = nivelAldeias === 'oculta' ? '<div class="vazio">Aldeias não aparecem nesta visão.</div>'
    : aldeias.map(({ x, i }) => { const p = x.properties; return `<div class="item" data-aldeia="${i}"><span>${pontoDe(chaveAldeia(p))}${esc(dist(chaveAldeia(p), 'd7', nivelAldeias === 'completa' ? 1 : 0))}</span><span>${esc(p.nome_aldeia)} · ${esc(p.nommunic || '')}</span><span>${esc(p.data_cadastro || '')}</span></div>`; }).join('');
  const recente = dados.aldeias.features.map((x) => isoDe(x.properties.data_cadastro)).filter(Boolean).sort().at(-1);
  el('terAldeiasNota').textContent = `Ordenadas pela distância até o foco de calor mais próximo nos últimos 7 dias, ${ateAColeta()}. ${recente ? `O cadastro mais recente é de ${dia(recente)}: a camada de aldeias da Funai não é atualizada com frequência. ` : ''}`
    + (nivelAldeias === 'arredondada' ? 'A coordenada é pública na Funai; nesta visão ela aparece arredondada a duas casas (cerca de 1 km), e a distância, em quilômetros inteiros.' : nivelAldeias === 'completa' ? 'Nesta visão a coordenada aparece completa, como a Funai publica.' : '');
}

async function usar(colecoes, origem) {
  dados = colecoes; distancias = null;
  estado.funai = origem;
  definirTerritorios(colecoes, origem.origem);
  desenharMapa(); desenharAba(); desenharPainel();
  await calcularDistancias().catch((e) => registrar('TERRITÓRIOS', `distâncias não calculadas: ${e.message}`, 'err'));
  desenharAba();
}

/** Consulta a Funai. Se falhar, fica a cópia (ou o que já estava na tela). */
async function consultarFunai() {
  el('terConsultar').disabled = true;
  try {
    const [tis, estudo, aldeias] = await Promise.all([consultar(CAMADAS.tis), consultar(CAMADAS.estudo), consultar(CAMADAS.aldeias)]);
    if (!tis.features.length) throw new Error('resposta sem terras indígenas');
    await usar({ tis, estudo, aldeias }, { origem: 'ao-vivo', quando: new Date() });
    registrar('TERRITÓRIOS', `Funai consultada agora: ${plural(tis.features.length, 'terra indígena', 'terras indígenas')}, ${plural(estudo.features.length, 'área em estudo', 'áreas em estudo')}, ${plural(aldeias.features.length, 'aldeia', 'aldeias')}`, 'ok');
  } catch (e) {
    // falha de rede no fetch chega como TypeError, com texto em inglês que varia por navegador
    const motivo = e.name === 'TimeoutError' ? 'sem resposta no tempo limite' : e instanceof TypeError ? 'o navegador não conseguiu conectar ao servidor da Funai' : String(e.message || e).slice(0, 80);
    estado.funai = dados ? { origem: 'copia', motivo } : { origem: 'indisponivel', motivo };
    definirOrigemFunai(estado.funai.origem);
    desenharAba(); desenharPainel();
    registrar('TERRITÓRIOS', `consulta à Funai falhou (${motivo}); ${dados ? 'a tela mostra a cópia datada' : 'sem cópia disponível'}`, dados ? 'warn' : 'err');
  }
  el('terConsultar').disabled = false;
  document.body.dataset.funai = estado.funai.origem;
}

export async function montarTerritorios() {
  adicionarCamada({
    id: 'territorios', catalogo: 'territorios', nome: 'Terras indígenas e áreas em estudo', amostra: { cor: FUNDO, borda: COR }, camada: grupoTerras, ligada: true,
    legenda: [{ cor: FUNDO, borda: `2px solid ${COR}`, texto: 'terra indígena' }, { ponto: true, cor: '#121815', borda: `2px dashed ${COR}`, texto: 'área em estudo (ponto, sem polígono)' }],
  });
  adicionarCamada({
    id: 'aldeias', catalogo: 'aldeias', nome: 'Aldeias', amostra: { cor: COR, ponto: true }, camada: grupoAldeias, ligada: false,
    extra: () => (nivelAldeias === 'arredondada' ? 'coordenada arredondada a duas casas' : nivelAldeias === 'oculta' ? 'não aparecem nesta visão' : null),
    aoLigar: (sim) => { el('terAldeiasLigar').checked = sim; },
  });
  el('terAldeiasLigar').addEventListener('change', (e) => { ligar('aldeias', e.target.checked); registrar('CAMADA', `Aldeias: ${e.target.checked ? 'ligada' : 'desligada'}`, 'info'); });
  el('terConsultar').addEventListener('click', () => consultarFunai());
  mapa.on('rotulosacomodados', desviarRotulos);
  aoMudarSituacao(() => { if (dados) desenharAba(); });
  // `pega` devolve a feição na hora de abrir o balão: se o dado ao vivo chegar no meio do caminho, as camadas são redesenhadas
  const ir = (pega, raio) => {
    const f = pega();
    const alvo = f.geometry.type === 'Point' ? L.latLng(f._camada.getLatLng()).toBounds(raio) : (() => { const c = caixaDe(f.geometry), cx = estado.cfg.caixa; return L.latLngBounds([Math.max(c[1], cx.sul), Math.max(c[0], cx.oeste)], [Math.min(c[3], cx.norte), Math.min(c[2], cx.leste)]); })();
    mapa.flyToBounds(alvo.pad(0.3), { ...FOLGA, duration: 0.7, maxZoom: 13 });
    if (f.geometry.type === 'Point') mapa.once('moveend', () => pega()?._camada?.openPopup());
  };
  el('tab-territorios').addEventListener('click', (e) => {
    if (!dados) return;
    const ti = e.target.closest('[data-ti]'), es = e.target.closest('[data-estudo]'), al = e.target.closest('[data-aldeia]');
    if (ti) { ligar('territorios', true); ir(() => dados.tis.features[+ti.dataset.ti]); registrar('TERRITÓRIO', dados.tis.features[+ti.dataset.ti].properties.terrai_nome, 'info'); }
    if (es) { ligar('territorios', true); ir(() => dados.estudo.features[+es.dataset.estudo], 8000); registrar('TERRITÓRIO', `${dados.estudo.features[+es.dataset.estudo].properties.terrai_nome} · área em estudo`, 'info'); }
    if (al && nivelAldeias !== 'oculta') { ligar('aldeias', true); ir(() => dados.aldeias.features[+al.dataset.aldeia], 8000); registrar('ALDEIA', dados.aldeias.features[+al.dataset.aldeia].properties.nome_aldeia, 'info'); }
  });

  // primeiro a cópia datada, para a tela não esperar a Funai; depois a consulta ao vivo, sem travar o resto da página
  try {
    const [tis, estudo, aldeias] = await Promise.all(['tis_poligonais', 'tis_pontos', 'aldeias_pontos'].map((n) => arquivo(`funai/${n}.geojson`)));
    dados = { tis, estudo, aldeias };
    definirTerritorios(dados, 'copia');
    desenharMapa(); desenharAba();
    calcularDistancias().then(() => { if (!estado.funai || estado.funai.origem !== 'ao-vivo') desenharAba(); }).catch(() => {});
  } catch (e) {
    registrar('TERRITÓRIOS', `cópia da Funai não encontrada: ${e.message}`, 'warn');
  }
  desenharAba();
  consultarFunai();
}
