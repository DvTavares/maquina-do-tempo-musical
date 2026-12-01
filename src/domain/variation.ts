import { addDays } from './dates';
import { artistKey, type TrackResolver } from './identity';
import { friendRanking } from './records';
import type { ISODate, WeekContent, WeekVersion } from './types';
import { TOP_FRIENDS } from './types';

export type Variation =
  | { kind: 'up'; by: number; from: number }
  | { kind: 'down'; by: number; from: number }
  | { kind: 'same' }
  | { kind: 'new' }
  | null;

/** Versão vigente da semana imediatamente anterior (segunda − 7 dias), se foi anotada. */
export function previousWeek(latest: Map<ISODate, WeekVersion>, weekStart: ISODate): WeekVersion | null {
  return latest.get(addDays(weekStart, -7)) ?? null;
}

/**
 * Compara as posições do top 10 de amigos (você incluído) com as da semana anterior.
 * O resultado segue a ordem de `friendRanking(current)`.
 * - Achou no top 10 anterior: subiu, caiu ou manteve.
 * - Não achou: "entrou no top 10" só quando o top 10 anterior estava cheio (10 pessoas).
 *   Com menos gente anotada, a ausência não prova nada e nenhuma variação é mostrada.
 */
export function friendVariations(current: WeekContent, previous: WeekContent | null): Variation[] {
  const before = previous ? friendRanking(previous) : [];
  const prevPos = new Map(before.map((p) => [p.key, p.position] as const));
  const prevComplete = before.length >= TOP_FRIENDS;
  return friendRanking(current).map((p) => {
    if (!before.length) return null;
    const was = prevPos.get(p.key);
    if (was !== undefined) {
      if (was > p.position) return { kind: 'up', by: was - p.position, from: was };
      if (was < p.position) return { kind: 'down', by: p.position - was, from: was };
      return { kind: 'same' };
    }
    return prevComplete ? { kind: 'new' } : null;
  });
}

/** O 1º lugar comparado ao da semana anterior. Só aparece quando as duas semanas têm o 1º informado. */
export type LeaderChange = { kind: 'kept' } | { kind: 'changed'; before: string } | null;

export function artistLeaderChange(current: WeekContent, previous: WeekContent | null): LeaderChange {
  const before = previous?.topArtist.name ?? '';
  const cur = artistKey(current.topArtist.name);
  const prev = artistKey(before);
  if (!cur || !prev) return null;
  return cur === prev ? { kind: 'kept' } : { kind: 'changed', before };
}

export function trackLeaderChange(current: WeekContent, previous: WeekContent | null, resolver: TrackResolver): LeaderChange {
  if (!previous) return null;
  const cur = resolver.resolve(current.topTrack.title, current.topTrack.artists);
  const prev = resolver.resolve(previous.topTrack.title, previous.topTrack.artists);
  if (!cur || !prev) return null;
  return cur === prev ? { kind: 'kept' } : { kind: 'changed', before: previous.topTrack.title };
}

export function describeLeaderChange(c: LeaderChange): string {
  if (!c) return '';
  return c.kind === 'kept' ? 'Manteve o 1º lugar' : 'Novo no 1º lugar';
}

export function minutesDelta(current: WeekContent, previous: WeekContent | null): number | null {
  if (!previous || current.minutes === null || previous.minutes === null) return null;
  return current.minutes - previous.minutes;
}

export function describeVariation(v: Variation): string {
  if (!v) return '';
  switch (v.kind) {
    case 'up':
      return `Subiu ${v.by} ${v.by === 1 ? 'posição' : 'posições'} (era ${v.from}º)`;
    case 'down':
      return `Caiu ${v.by} ${v.by === 1 ? 'posição' : 'posições'} (era ${v.from}º)`;
    case 'same':
      return 'Manteve a posição';
    case 'new':
      return 'Entrou no top 10';
  }
}
