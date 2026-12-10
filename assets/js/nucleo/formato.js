// Formatação de datas (horário de Brasília), números e texto.

const FUSO = 'America/Sao_Paulo';
const dh = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dhCurta = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const hms = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', second: '2-digit' });

const data = (v) => (v instanceof Date ? v : new Date(v));

/** 04/12/2026 16:13 */
export const dataHora = (v) => (v ? dh.format(data(v)).replace(',', '') : '—');
/** 04/12/2026 16:13:07 */
export const dataHoraSegundo = (v) => (v ? `${dh.format(data(v)).replace(',', '').slice(0, 10)} ${hms.format(data(v))}` : '—');
/** 04/12 16:13 */
export const dataHoraCurta = (v) => (v ? dhCurta.format(data(v)).replace(',', '') : '—');
export const hora = (v) => hms.format(data(v));

/** "2026-12-03" → "03/12/2026", sem conversão de fuso. */
export const dia = (aaaammdd) => {
  if (!aaaammdd) return 'sem data';
  const [a, m, d] = String(aaaammdd).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
export const diaCurto = (aaaammdd) => (aaaammdd ? dia(aaaammdd).slice(0, 5) : '—');

/** Aceita data e hora (ISO) ou só data (AAAA-MM-DD). */
export const quando = (v) => (!v ? '—' : String(v).length <= 10 ? dia(v) : dataHora(v));
export const quandoCurto = (v) => (!v ? '—' : String(v).length <= 10 ? diaCurto(v) : dataHoraCurta(v));

export const num = (n, casas = 0) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));
export const ha = (n) => (n === null || n === undefined ? '—' : `${num(n, n < 100 ? 1 : 0)} ha`);
export const coord = (lat, lon) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

/** Idade de um instante em horas. */
export const horasDesde = (iso) => (Date.now() - data(iso).getTime()) / 3600e3;

/** "há 40 min", "há 5 h", "há 3 dias" */
export function ha_tempo(iso) {
  const h = horasDesde(iso);
  if (h < 1) return `há ${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `há ${Math.round(h)} h`;
  return `há ${Math.round(h / 24)} dias`;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
