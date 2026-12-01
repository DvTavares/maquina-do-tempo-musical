import { isMonthFinished, monthOfWeek, monthSpan, weekTiming, weeksOfMonth, yearOfWeek, type WeekTiming } from './dates';
import { artistKey, type TrackResolver } from './identity';
import { filledFriends, friendRanking, latestByWeek, latestVersions, myStanding } from './records';
import type { ISODate, MonthKey, WeekVersion } from './types';
import { ME_NAME } from './types';

export interface WeekHit {
  weekStart: ISODate;
  /** Posição na lista da semana (1 = 1º lugar). */
  position: number;
  /** Streams (música) ou minutos (amigo) informados naquela semana. */
  value: number | null;
}

export interface ArtistAgg {
  key: string;
  name: string;
  photo: string | null;
  weeksAtNo1: number;
  /** Semanas em 1º lugar, da mais recente para a mais antiga. */
  weeks: WeekHit[];
}

export interface TrackAgg {
  key: string;
  title: string;
  artists: string[];
  cover: string | null;
  /** Soma dos streams informados nas semanas em que a música ficou em 1º. */
  streams: number;
  /** Semanas em que os streams desta música foram informados. */
  streamsWeeks: number;
  weeksAtNo1: number;
  weeks: WeekHit[];
}

export interface FriendAgg {
  key: string;
  /** Nome do amigo ou "Você". */
  name: string;
  isMe: boolean;
  photo: string | null;
  weeksAtNo1: number;
  appearances: number;
  bestPosition: number;
  /** Soma dos minutos informados nas semanas em que apareceu no ranking. */
  minutes: number;
  minutesWeeks: number;
  /** Semanas em que apareceu no ranking, da mais recente para a mais antiga. */
  weeks: WeekHit[];
}

const newestFirst = (a: WeekHit, b: WeekHit) => (a.weekStart < b.weekStart ? 1 : -1);

// As versões vigentes vêm da semana mais antiga para a mais nova: a última grafia e a última foto vencem.

/** Artistas em 1º lugar nas versões vigentes. Cada semana conta uma única vez. */
export function aggregateArtists(versions: WeekVersion[]): ArtistAgg[] {
  const map = new Map<string, ArtistAgg>();
  for (const v of latestVersions(versions)) {
    const a = v.topArtist;
    const key = artistKey(a.name);
    if (!key) continue;
    let agg = map.get(key);
    if (!agg) {
      agg = { key, name: a.name, photo: null, weeksAtNo1: 0, weeks: [] };
      map.set(key, agg);
    }
    agg.name = a.name;
    if (a.photo) agg.photo = a.photo;
    agg.weeksAtNo1 += 1;
    agg.weeks.push({ weekStart: v.weekStart, position: 1, value: null });
  }
  return [...map.values()].map((agg) => ({ ...agg, weeks: agg.weeks.sort(newestFirst) }));
}

/** Músicas em 1º lugar nas versões vigentes, com os streams informados nessas semanas. */
export function aggregateTracks(versions: WeekVersion[], resolver: TrackResolver): TrackAgg[] {
  const map = new Map<string, TrackAgg>();
  for (const v of latestVersions(versions)) {
    const t = v.topTrack;
    const key = resolver.resolve(t.title, t.artists);
    if (!key) continue;
    let agg = map.get(key);
    if (!agg) {
      const display = resolver.displayOf(key);
      agg = { key, title: display?.title ?? t.title, artists: display?.artists ?? t.artists, cover: null, streams: 0, streamsWeeks: 0, weeksAtNo1: 0, weeks: [] };
      map.set(key, agg);
    }
    if (t.cover) agg.cover = t.cover;
    if (t.streams !== null) {
      agg.streams += t.streams;
      agg.streamsWeeks += 1;
    }
    agg.weeksAtNo1 += 1;
    agg.weeks.push({ weekStart: v.weekStart, position: 1, value: t.streams });
  }
  return [...map.values()].map((agg) => ({ ...agg, weeks: agg.weeks.sort(newestFirst) }));
}

/**
 * Pessoas do top 10 de minutos entre amigos (você incluído) nas versões vigentes,
 * com as posições calculadas pelos minutos de cada semana. Cada semana conta uma vez;
 * semanas em que a pessoa ficou fora do top 10 não entram.
 */
export function aggregateFriends(versions: WeekVersion[]): FriendAgg[] {
  const map = new Map<string, FriendAgg>();
  for (const v of latestVersions(versions)) {
    for (const p of friendRanking(v)) {
      let agg = map.get(p.key);
      if (!agg) {
        agg = { key: p.key, name: p.name, isMe: p.isMe, photo: null, weeksAtNo1: 0, appearances: 0, bestPosition: Infinity, minutes: 0, minutesWeeks: 0, weeks: [] };
        map.set(p.key, agg);
      }
      // fica a grafia mais recente; semanas antigas sem o seu nome ("Você") não apagam o nome escolhido
      if (!p.isMe || p.name !== ME_NAME || agg.name === ME_NAME) agg.name = p.name;
      if (p.photo) agg.photo = p.photo;
      if (p.minutes !== null) {
        agg.minutes += p.minutes;
        agg.minutesWeeks += 1;
      }
      agg.appearances += 1;
      if (p.position === 1) agg.weeksAtNo1 += 1;
      agg.bestPosition = Math.min(agg.bestPosition, p.position);
      agg.weeks.push({ weekStart: v.weekStart, position: p.position, value: p.minutes });
    }
  }
  return [...map.values()].map((agg) => ({ ...agg, weeks: agg.weeks.sort(newestFirst) }));
}

export interface Ranked<T> {
  item: T;
  rank: number;
  tied: boolean;
  value: number;
}

/**
 * Classificação com empates (1º, 1º, 3º…). Só o critério principal define a posição;
 * os desempates servem apenas para ordenar a lista dentro de um empate.
 */
export function rankItems<T>(items: T[], value: (t: T) => number, order: (a: T, b: T) => number): Ranked<T>[] {
  const sorted = [...items].sort((a, b) => value(b) - value(a) || order(a, b));
  const counts = new Map<number, number>();
  for (const it of sorted) counts.set(value(it), (counts.get(value(it)) ?? 0) + 1);
  let rank = 0;
  let prev: number | undefined;
  return sorted.map((item, i) => {
    const v = value(item);
    if (v !== prev) {
      rank = i + 1;
      prev = v;
    }
    return { item, rank, tied: (counts.get(v) ?? 0) > 1, value: v };
  });
}

export interface Leaders<T> {
  items: T[];
  value: number;
}

/** Todos os empatados no topo (valor máximo > 0). */
export function leaders<T>(items: T[], value: (t: T) => number, order: (a: T, b: T) => number): Leaders<T> {
  const max = items.reduce((m, it) => Math.max(m, value(it)), 0);
  if (max <= 0) return { items: [], value: 0 };
  return { items: items.filter((it) => value(it) === max).sort(order), value: max };
}

const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });

/** Desempate dos artistas: ordem alfabética. */
export const artistOrder = (a: ArtistAgg, b: ArtistAgg) => byName(a.name, b.name);

/** Desempates das músicas, por critério principal. */
export const trackOrder = {
  no1: (a: TrackAgg, b: TrackAgg) => b.streams - a.streams || byName(a.title, b.title),
  streams: (a: TrackAgg, b: TrackAgg) => b.weeksAtNo1 - a.weeksAtNo1 || byName(a.title, b.title),
};

/** Desempates do ranking de amigos, por critério principal. */
export const friendOrder = {
  no1: (a: FriendAgg, b: FriendAgg) => b.appearances - a.appearances || a.bestPosition - b.bestPosition || byName(a.name, b.name),
  minutes: (a: FriendAgg, b: FriendAgg) => b.weeksAtNo1 - a.weeksAtNo1 || a.bestPosition - b.bestPosition || byName(a.name, b.name),
};

export type Scope = { kind: 'month'; month: MonthKey } | { kind: 'year'; year: number } | { kind: 'all' };

/** Versões vigentes dentro do período (semanas atribuídas pelo domingo). */
export function versionsInScope(versions: WeekVersion[], scope: Scope): WeekVersion[] {
  const latest = latestVersions(versions);
  if (scope.kind === 'all') return latest;
  if (scope.kind === 'year') return latest.filter((v) => yearOfWeek(v.weekStart) === scope.year);
  return latest.filter((v) => monthOfWeek(v.weekStart) === scope.month);
}

export function rankWeeksByMinutes(versions: WeekVersion[]): Ranked<WeekVersion>[] {
  const withMinutes = latestVersions(versions).filter((v) => v.minutes !== null);
  return rankItems(withMinutes, (v) => v.minutes ?? 0, (a, b) => (a.weekStart < b.weekStart ? 1 : -1));
}

export interface MonthSlot {
  weekStart: ISODate;
  timing: WeekTiming;
  version: WeekVersion | null;
}

export interface MonthSummary {
  month: MonthKey;
  finished: boolean;
  span: { start: ISODate; end: ISODate };
  slots: MonthSlot[];
  versions: WeekVersion[];
  expected: number;
  recorded: number;
  missing: number;
  /** Semanas que já terminaram e não foram anotadas. */
  missingEnded: number;
  /** Semanas sem anotação que ainda não terminaram (em andamento ou futuras). */
  missingOpen: number;
  minutesTotal: number | null;
  minutesWeeks: number;
  minutesAverage: number | null;
  /** Semanas empatadas com mais minutos. */
  bestMinutes: WeekVersion[];
  /** Semanas anotadas sem minutos informados. */
  minutesNotInformed: number;
  artists: ArtistAgg[];
  tracks: TrackAgg[];
  friends: FriendAgg[];
  artistNo1: Leaders<ArtistAgg>;
  trackNo1: Leaders<TrackAgg>;
  trackStreams: Leaders<TrackAgg>;
  /** Quem mais vezes ficou em 1º no ranking de amigos (você incluído). */
  friendNo1: Leaders<FriendAgg>;
  /** Sua melhor posição no top 10 de amigos no mês e as semanas em que ela aconteceu. */
  myBest: { position: number; weeks: ISODate[] } | null;
  /** Semanas anotadas com o ranking de amigos preenchido. */
  friendsWeeks: number;
  /** Semanas em que você ficou fora do top 10 de amigos. */
  myOutWeeks: number;
}

/** Fechamento do mês montado só com as semanas anotadas (versão mais recente de cada uma). */
export function monthSummary(allVersions: WeekVersion[], month: MonthKey, today: ISODate, resolver: TrackResolver): MonthSummary {
  const latest = latestByWeek(allVersions);
  const slots: MonthSlot[] = weeksOfMonth(month).map((weekStart) => ({
    weekStart,
    timing: weekTiming(weekStart, today),
    version: latest.get(weekStart) ?? null,
  }));
  const versions = slots.flatMap((s) => (s.version ? [s.version] : []));
  const recorded = versions.length;
  const missingSlots = slots.filter((s) => !s.version);
  const withMinutes = versions.filter((v) => v.minutes !== null);
  const minutesTotal = withMinutes.length ? withMinutes.reduce((sum, v) => sum + (v.minutes ?? 0), 0) : null;
  const maxMinutes = withMinutes.reduce((m, v) => Math.max(m, v.minutes ?? 0), -1);
  const artists = aggregateArtists(versions);
  const tracks = aggregateTracks(versions, resolver);
  const friends = aggregateFriends(versions);
  const me = friends.find((f) => f.isMe);
  return {
    month,
    finished: isMonthFinished(month, today),
    span: monthSpan(month),
    slots,
    versions,
    expected: slots.length,
    recorded,
    missing: missingSlots.length,
    missingEnded: missingSlots.filter((s) => s.timing === 'past').length,
    missingOpen: missingSlots.filter((s) => s.timing !== 'past').length,
    minutesTotal,
    minutesWeeks: withMinutes.length,
    minutesAverage: minutesTotal !== null ? minutesTotal / withMinutes.length : null,
    bestMinutes: withMinutes.filter((v) => v.minutes === maxMinutes),
    minutesNotInformed: recorded - withMinutes.length,
    artists,
    tracks,
    friends,
    artistNo1: leaders(artists, (a) => a.weeksAtNo1, artistOrder),
    trackNo1: leaders(tracks, (t) => t.weeksAtNo1, trackOrder.no1),
    trackStreams: leaders(tracks, (t) => t.streams, trackOrder.streams),
    friendNo1: leaders(friends, (f) => f.weeksAtNo1, friendOrder.no1),
    myBest: me ? { position: me.bestPosition, weeks: me.weeks.filter((w) => w.position === me.bestPosition).map((w) => w.weekStart) } : null,
    friendsWeeks: versions.filter((v) => filledFriends(v) > 0).length,
    myOutWeeks: versions.filter((v) => myStanding(v).kind === 'out').length,
  };
}

/** Meses e anos que têm pelo menos uma semana anotada. */
export function periodsWithData(versions: WeekVersion[]): { months: MonthKey[]; years: number[] } {
  const latest = latestVersions(versions);
  const months = [...new Set(latest.map((v) => monthOfWeek(v.weekStart)))].sort().reverse();
  const years = [...new Set(latest.map((v) => yearOfWeek(v.weekStart)))].sort((a, b) => b - a);
  return { months, years };
}
