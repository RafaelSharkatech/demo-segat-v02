// Visão geral do recorte: contagens da coleta para o recorte, as áreas críticas e os municípios.

import { arquivo, camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, ha, num, quando, quandoCurto } from '../nucleo/formato.js';
import { explicar } from '../nucleo/janela.js';
import { registrar } from '../nucleo/registro.js';
import { FOLGA, caixaDoRecorte, mapa } from '../mapa/mapa.js';
import { abrirBoletim } from './boletim.js';

const L = window.L;

export async function montarVisaoGeral(areas) {
  const { cfg, indicadores: ind } = estado;
  // índice de queimada por unidade: opcional, gerado sob comando
  const qm = camadaDoManifesto('queimada') ? await arquivo('queimada/resumo.json').catch(() => null) : null;
  document.getElementById('geralTitulo').textContent = `Visão geral · ${cfg.nome}`;
  const nomes = cfg.municipios.map((m) => m.nome);
  document.getElementById('geralSub').textContent =
    `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)} (${cfg.uf}) e ${cfg.areas_criticas.length} áreas críticas. ${cfg.referencia}`;

  if (!ind) {
    document.getElementById('geralKpis').innerHTML = '<div class="card">Indicadores indisponíveis: o arquivo da coleta não foi encontrado.</div>';
    document.getElementById('geralAreas').innerHTML = '<div class="muted">Sem contagens por área.</div>';
    registrar('INDICADORES', 'arquivo de indicadores não encontrado', 'err');
    return;
  }

  const focos = camadaDoManifesto('focos'), deter = camadaDoManifesto('deter'), emb = camadaDoManifesto('embargos'), sit = camadaDoManifesto('desembargos');
  const t = ind.total;
  const corte = cfg.embargos.corte_crise;
  // O satélite de referência passa uma vez à tarde: 24 horas corridas dão um número que muda com a hora da coleta.
  // O indicador do dia usa o último dia completo (horário de Brasília).
  const diaDe = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
  const refMs = Date.parse(ind.referencia);
  const ontem = diaDe(refMs - 86400e3), hoje = diaDe(refMs);
  const noDia = (d) => { const x = (t.focos.serie || []).find((s) => s[0] === d); return { polares: x ? x[1] : 0, referencia: x ? x[2] : 0 }; };
  const fOntem = noDia(ontem), fHoje = noDia(hoje);
  const naoConstam = (n) => (n ? ` · ${num(n)} ainda ${n === 1 ? 'não consta' : 'não constam'} na tabela` : '');
  const kpi = (titulo, valor, classe, linhas, fonte, ajuda) => `<div class="kpi">
      <span>${esc(titulo)} <button class="ajuda" data-ajuda="${ajuda}" type="button" aria-label="Explicar ${esc(titulo)}">?</button></span>
      <b class="${classe}">${valor}</b>${linhas.map((l) => `<small>${esc(l)}</small>`).join('')}<small class="fonte">${esc(fonte)}</small></div>`;

  document.getElementById('geralKpis').innerHTML = `<div class="kpis">
    ${kpi(`Focos · ${dia(ontem).slice(0, 5)} (dia completo)`, num(fOntem.referencia), 'ember',
      ['satélite de referência', `${num(fOntem.polares)} em todos os de órbita polar`, `hoje, até a coleta: ${num(fHoje.referencia)} e ${num(fHoje.polares)}`], `INPE · até ${quandoCurto(focos?.dado_mais_recente)}`, 'focos')}
    ${kpi('Focos · 7 dias', num(t.focos.referencia.d7), 'ember',
      ['satélite de referência', `${num(t.focos.polares.d7)} em todos os de órbita polar`], `INPE · contados até ${quandoCurto(ind.referencia)}`, 'focos')}
    ${kpi(`Embargos desde ${dia(corte).slice(0, 5)}`, num(t.embargos.crise.termos), 'amber',
      [`${ha(t.embargos.crise.area_ha)} em polígonos · ${num(t.embargos.crise.sem_poligono)} sem polígono`,
        ...(t.embargos.crise.com_foco === undefined ? [] : [`${num(t.embargos.crise.com_foco)} com foco dentro depois do embargo`, `${num(t.embargos.crise.com_alerta)} cruzados por alerta DETER posterior`])],
      `Ibama · até ${quandoCurto(emb?.dado_mais_recente)}${sit ? ` · vigência conferida em ${quandoCurto(sit.dado_mais_recente).slice(0, 5)}${naoConstam(t.embargos.crise.nao_conferidos)}` : ''}`, 'embargos')}
    ${kpi(`Alertas DETER desde ${dia(cfg.deter.desde).slice(0, 5)}`, num(t.deter.alertas), '',
      [ha(t.deter.area_ha)], `INPE · até ${quandoCurto(deter?.dado_mais_recente)}`, 'deter')}
  </div>`;

  // áreas críticas
  const el = document.getElementById('geralAreas');
  el.innerHTML = ind.areas.map((a) => {
    const f = areas?.features.find((x) => x.properties.id === a.id);
    const p = f?.properties || {};
    const faixa = p.limite && p.limite !== 'oficial';
    const q = qm?.areas.find((x) => x.id === a.id);
    const origem = !f ? 'limite indisponível' : faixa ? 'faixa de referência · não é limite oficial' : (p.partes || []).map((x) => x.fonte).join(' · ');
    return `<div class="area" data-area="${esc(a.id)}" tabindex="0" role="button">
      <div class="nome"><span>${esc(p.curto || a.nome)}</span>${faixa ? '<span class="selo aviso">não oficial</span>' : `<span class="selo">${esc(ha(p.area_ha))}</span>`}</div>
      <div class="origem">${esc(origem)}</div>
      <div class="nums">
        <div><b>${num(a.focos.referencia.d7)}</b>focos 7 d (ref.)<br>${num(a.focos.polares.d7)} polares</div>
        <div><b>${num(a.embargos.crise.termos)}</b>embargos desde ${dia(corte).slice(0, 5)}<br>${num(a.embargos.anteriores.termos)} anteriores</div>
        <div><b>${num(a.deter.alertas)}</b>alertas DETER<br>${esc(ha(a.deter.area_ha))}</div>
      </div>
      <div class="acoes"><button type="button" data-boletim="${esc(a.id)}">Boletim da área</button></div>
      ${q ? `<div class="queimada">índice de queimada: <b>${esc(ha(q.queimada_ha))}</b> · ${esc(ha(q.queimada_em_embargo_anterior_ha + q.queimada_em_embargo_posterior_ha))} em polígono embargado</div>` : ''}</div>`;
  }).join('');
  const ir = (alvo) => {
    const id = alvo.dataset.area;
    const f = areas?.features.find((x) => x.properties.id === id);
    if (!f) return;
    el.querySelectorAll('.area').forEach((x) => x.classList.toggle('sel', x === alvo));
    const c = f.properties.caixa;
    mapa.flyToBounds(L.latLngBounds([c[1], c[0]], [c[3], c[2]]).pad(0.12), { ...FOLGA, duration: 0.7 });
    registrar('ÁREA', f.properties.nome, 'info');
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-boletim]');
    if (b) { e.stopPropagation(); abrirBoletim(b.dataset.boletim); return; }
    const a = e.target.closest('.area'); if (a) ir(a);
  });
  el.addEventListener('keydown', (e) => { if (e.target.closest('[data-boletim]')) return; if (e.key === 'Enter' || e.key === ' ') { const a = e.target.closest('.area'); if (a) { e.preventDefault(); ir(a); } } });

  // municípios
  document.getElementById('geralMunicipios').innerHTML =
    `<tr><th>Município</th><th class="n">Focos 7 d (ref.)</th><th class="n">Embargos desde ${dia(corte).slice(0, 5)}</th><th class="n">DETER</th>${qm ? '<th class="n">Queimada (índice)</th>' : ''}</tr>`
    + ind.municipios.map((m) => `<tr><td>${esc(m.nome)}</td><td class="n">${num(m.focos.referencia.d7)}</td><td class="n">${num(m.embargos.crise.termos)}</td><td class="n">${num(m.deter.alertas)}</td>${qm ? `<td class="n">${esc(ha(qm.municipios.find((x) => String(x.codigo) === String(m.codigo))?.queimada_ha))}</td>` : ''}</tr>`).join('');

  document.getElementById('geralRegra').innerHTML =
    `${esc(ind.regra)} Períodos contados até a coleta de ${esc(quando(ind.referencia))}. `
    + '<a href="#" id="geralVerTudo">Ver o recorte inteiro</a>';
  document.getElementById('geralVerTudo').addEventListener('click', (e) => {
    e.preventDefault();
    el.querySelectorAll('.area').forEach((x) => x.classList.remove('sel'));
    mapa.flyToBounds(caixaDoRecorte(), { ...FOLGA, duration: 0.7 });
  });

  document.getElementById('tab-geral').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ajuda]');
    if (b) { e.stopPropagation(); explicar(b.dataset.ajuda); }
  });
}
