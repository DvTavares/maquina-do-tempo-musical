import type { ISODate, MonthKey } from './types';

// Todas as datas são locais (sem fuso): a semana do Spotify vai de segunda a domingo
// no relógio do celular, e "hoje" é o dia do calendário de quem está anotando.

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseISODate(value);
  return !Number.isNaN(d.getTime()) && toISODate(d) === value;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  const a = parseISODate(from);
  const b = parseISODate(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

/** Dia da semana com segunda = 0 … domingo = 6. */
export function weekdayIndex(iso: ISODate): number {
  return (parseISODate(iso).getDay() + 6) % 7;
}

export function mondayOf(iso: ISODate): ISODate {
  return addDays(iso, -weekdayIndex(iso));
}

export function isMonday(iso: ISODate): boolean {
  return isValidISODate(iso) && weekdayIndex(iso) === 0;
}

export function weekEndOf(weekStart: ISODate): ISODate {
  return addDays(weekStart, 6);
}

export function monthOf(iso: ISODate): MonthKey {
  return iso.slice(0, 7);
}

/** Regra do site: a semana pertence ao mês do domingo que a encerra. */
export function monthOfWeek(weekStart: ISODate): MonthKey {
  return monthOf(weekEndOf(weekStart));
}

export function yearOfWeek(weekStart: ISODate): number {
  return Number(weekEndOf(weekStart).slice(0, 4));
}

export function isValidMonthKey(value: unknown): value is MonthKey {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Segundas-feiras das semanas atribuídas ao mês (uma por domingo do mês: 4 ou 5). */
export function weeksOfMonth(month: MonthKey): ISODate[] {
  const [y, m] = month.split('-').map(Number);
  const first = toISODate(new Date(y, m - 1, 1));
  // primeiro domingo do mês
  let sunday = addDays(first, (6 - weekdayIndex(first) + 7) % 7);
  const weeks: ISODate[] = [];
  while (monthOf(sunday) === month) {
    weeks.push(addDays(sunday, -6));
    sunday = addDays(sunday, 7);
  }
  return weeks;
}

/** Primeiro dia (segunda) e último dia (domingo) cobertos pelas semanas do mês. */
export function monthSpan(month: MonthKey): { start: ISODate; end: ISODate } {
  const weeks = weeksOfMonth(month);
  return { start: weeks[0], end: weekEndOf(weeks[weeks.length - 1]) };
}

/** O mês termina quando acaba a última semana atribuída a ele (o último domingo do mês). */
export function isMonthFinished(month: MonthKey, today: ISODate): boolean {
  return today > monthSpan(month).end;
}

export type WeekTiming = 'past' | 'current' | 'future';

export function weekTiming(weekStart: ISODate, today: ISODate): WeekTiming {
  if (today < weekStart) return 'future';
  if (today > weekEndOf(weekStart)) return 'past';
  return 'current';
}

/** Número da semana ISO-8601 (semana 1 = a que contém a primeira quinta-feira do ano). */
export function isoWeekNumber(weekStart: ISODate): { week: number; year: number } {
  const thursday = parseISODate(addDays(mondayOf(weekStart), 3));
  const year = thursday.getFullYear();
  const jan4 = toISODate(new Date(year, 0, 4));
  const firstMonday = mondayOf(jan4);
  const week = Math.floor(daysBetween(firstMonday, toISODate(thursday)) / 7) + 1;
  return { week, year };
}
