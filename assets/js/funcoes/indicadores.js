// Indicadores do recorte: contagens da coleta, mostradas na tela do assunto a que pertencem.

import { camadaDoManifesto, estado } from '../nucleo/dados.js';
import { dia, esc, ha, num, quando, quandoCurto } from '../nucleo/formato.js';
import { explicar } from '../nucleo/janela.js';
import { registrar } from '../nucleo/registro.js';
import { FOLGA, caixaDoRecorte, mapa } from '../mapa/mapa.js';

export function montarIndicadores() {
  const { cfg, indicadores: ind } = estado;
  const nomes = cfg.municipios.map((m) => m.nome);
  document.getElementById('geralSub').textContent =
    `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)} (${cfg.uf}) e ${cfg.areas_criticas.length} áreas críticas. ${cfg.referencia}`;

  if (!ind) {
    for (const id of ['embKpis', 'fogoKpis']) document.getElementById(id).innerHTML = '<div class="card">Indicadores indisponíveis: o arquivo da coleta não foi encontrado.</div>';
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
  const kpi = (id, titulo, valor, linhas, fonte, ajuda) => `<div class="kpi" data-kpi="${id}">
      <span>${esc(titulo)} <button class="ajuda" data-ajuda="${ajuda}" type="button" aria-label="Explicar ${esc(titulo)}">?</button></span>
      <b>${valor}</b>${linhas.map((l) => `<small>${esc(l)}</small>`).join('')}<small class="fonte">${esc(fonte)}</small></div>`;

  document.getElementById('fogoKpis').innerHTML = `<div class="kpis">
    ${kpi('focos-dia', `Focos · ${dia(ontem).slice(0, 5)} (dia completo)`, num(fOntem.referencia),
      ['satélite de referência', `${num(fOntem.polares)} em todos os de órbita polar`, `hoje, até a coleta: ${num(fHoje.referencia)} e ${num(fHoje.polares)}`], `INPE · até ${quandoCurto(focos?.dado_mais_recente)}`, 'focos')}
    ${kpi('focos-7d', 'Focos · 7 dias', num(t.focos.referencia.d7),
      ['satélite de referência', `${num(t.focos.polares.d7)} em todos os de órbita polar`], `INPE · contados até ${quandoCurto(ind.referencia)}`, 'focos')}
  </div>`;
  document.getElementById('embKpis').innerHTML = `<div class="kpis uma">
    ${kpi('embargos', `Embargos desde ${dia(corte).slice(0, 5)}`, num(t.embargos.crise.termos),
      [`${ha(t.embargos.crise.area_ha)} em polígonos · ${num(t.embargos.crise.sem_poligono)} sem polígono`,
        ...(t.embargos.crise.com_foco === undefined ? [] : [`${num(t.embargos.crise.com_foco)} com foco dentro depois do embargo`, `${num(t.embargos.crise.com_alerta)} cruzados por alerta DETER posterior`])],
      `Ibama · até ${quandoCurto(emb?.dado_mais_recente)}${sit ? ` · vigência conferida em ${quandoCurto(sit.dado_mais_recente).slice(0, 5)}${naoConstam(t.embargos.crise.nao_conferidos)}` : ''}`, 'embargos')}
  </div>`;
  document.getElementById('deterKpi').innerHTML = `<div class="kpis uma">
    ${kpi('deter', `Alertas DETER desde ${dia(cfg.deter.desde).slice(0, 5)}`, num(t.deter.alertas),
      [ha(t.deter.area_ha)], `INPE · até ${quandoCurto(deter?.dado_mais_recente)}`, 'deter')}
  </div>`;

  document.getElementById('geralRegra').innerHTML =
    `${esc(ind.regra)} Períodos contados até a coleta de ${esc(quando(ind.referencia))}. `
    + '<a href="#" id="geralVerTudo">Ver o recorte inteiro</a>';
  document.getElementById('geralVerTudo').addEventListener('click', (e) => {
    e.preventDefault();
    mapa.flyToBounds(caixaDoRecorte(), { ...FOLGA, duration: 0.7 });
  });

  for (const id of ['fogoKpis', 'embKpis', 'deterKpi']) {
    document.getElementById(id).addEventListener('click', (e) => {
      const b = e.target.closest('[data-ajuda]');
      if (b) { e.stopPropagation(); explicar(b.dataset.ajuda); }
    });
  }
}
