import { parseISODate, weekEndOf } from './dates';
import type { ISODate, MonthKey } from './types';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_ABBR = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const WEEKDAYS_ABBR = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];

const intFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const decFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export const fmtInt = (n: number) => intFormat.format(n);
export const fmtDec = (n: number) => decFormat.format(n);

export function plural(n: number, singular: string, pluralForm: string): string {
  return `${fmtInt(n)} ${n === 1 ? singular : pluralForm}`;
}

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const parts = (iso: ISODate) => {
  const d = parseISODate(iso);
  return { day: d.getDate(), month: d.getMonth(), year: d.getFullYear(), weekday: d.getDay() };
};

/** "30 de nov. – 6 de dez." (acrescenta o ano quando não é o ano atual ou quando a semana vira o ano). */
export function fmtPeriod(weekStart: ISODate, currentYear = new Date().getFullYear()): string {
  const a = parts(weekStart);
  const b = parts(weekEndOf(weekStart));
  const left = `${a.day} de ${MONTHS_ABBR[a.month]}`;
  const right = `${b.day} de ${MONTHS_ABBR[b.month]}`;
  if (a.year !== b.year) return `${left} de ${a.year} – ${right} de ${b.year}`;
  if (b.year !== currentYear) return `${left} – ${right} de ${b.year}`;
  return `${left} – ${right}`;
}

/** "30/11–06/12" */
export function fmtPeriodShort(weekStart: ISODate): string {
  return `${fmtDayShort(weekStart)}–${fmtDayShort(weekEndOf(weekStart))}`;
}

/** "30/11" */
export function fmtDayShort(iso: ISODate): string {
  const p = parts(iso);
  return `${String(p.day).padStart(2, '0')}/${String(p.month + 1).padStart(2, '0')}`;
}

/** "30/11/2026" */
export function fmtDayNumeric(iso: ISODate): string {
  return `${fmtDayShort(iso)}/${parts(iso).year}`;
}

/** "segunda-feira, 30 de novembro de 2026" */
export function fmtDayLong(iso: ISODate): string {
  const p = parts(iso);
  return `${WEEKDAYS[p.weekday]}, ${p.day} de ${MONTHS[p.month]} de ${p.year}`;
}

/** "seg., 30 de nov." */
export function fmtDayMedium(iso: ISODate): string {
  const p = parts(iso);
  return `${WEEKDAYS_ABBR[p.weekday]}, ${p.day} de ${MONTHS_ABBR[p.month]}`;
}

export function fmtWeekdayAbbr(iso: ISODate): string {
  return WEEKDAYS_ABBR[parts(iso).weekday];
}

/** "dezembro de 2026" */
export function fmtMonth(month: MonthKey): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} de ${y}`;
}

export function fmtMonthName(month: MonthKey): string {
  return MONTHS[Number(month.split('-')[1]) - 1];
}

/** "dez." */
export function fmtMonthAbbr(month: MonthKey): string {
  return MONTHS_ABBR[Number(month.split('-')[1]) - 1];
}

/** "1º" */
export const fmtPos = (n: number) => `${n}º`;

/** "14:32" a partir de um timestamp ISO. */
export function fmtTime(isoDateTime: string): string {
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
