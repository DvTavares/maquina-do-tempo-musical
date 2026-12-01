import { isMonday, isValidISODate, mondayOf } from './dates';
import { cleanList, friendKey, isMeName, ME_KEY, normalizeText } from './identity';
import type { AppData, ArtistEntry, FriendEntry, ISODate, MeEntry, TrackEntry, WeekContent, WeekVersion } from './types';
import { FRIENDS_SIZE, ME_NAME, TOP_FRIENDS, emptyFriend } from './types';

export function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* contexto inseguro: usa o fallback abaixo */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Ordem cronológica das versões de uma semana: dia da anotação e, no mesmo dia, criação. */
export function compareVersions(a: WeekVersion, b: WeekVersion): number {
  if (a.recordedOn !== b.recordedOn) return a.recordedOn < b.recordedOn ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Versão mais recente de cada semana — a única usada nos cálculos. */
export function latestByWeek(versions: WeekVersion[]): Map<ISODate, WeekVersion> {
  const map = new Map<ISODate, WeekVersion>();
  for (const v of versions) {
    const cur = map.get(v.weekStart);
    if (!cur || compareVersions(cur, v) < 0) map.set(v.weekStart, v);
  }
  return map;
}

/** Versões vigentes (uma por semana), da semana mais antiga para a mais nova. */
export function latestVersions(versions: WeekVersion[]): WeekVersion[] {
  return [...latestByWeek(versions).values()].sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1));
}

export function versionsOfWeek(versions: WeekVersion[], weekStart: ISODate): WeekVersion[] {
  return versions.filter((v) => v.weekStart === weekStart).sort(compareVersions);
}

export function isLatestVersion(versions: WeekVersion[], version: WeekVersion): boolean {
  return latestByWeek(versions).get(version.weekStart)?.id === version.id;
}

export function versionPosition(versions: WeekVersion[], version: WeekVersion): { number: number; count: number; next: WeekVersion | null } {
  const list = versionsOfWeek(versions, version.weekStart);
  const index = list.findIndex((v) => v.id === version.id);
  return { number: index + 1, count: list.length, next: list[index + 1] ?? null };
}

/** Dias em que houve anotação, do mais recente para o mais antigo. */
export function annotationDays(versions: WeekVersion[]): ISODate[] {
  return [...new Set(versions.map((v) => v.recordedOn))].sort().reverse();
}

export function versionsOnDay(versions: WeekVersion[], day: ISODate): WeekVersion[] {
  return versions.filter((v) => v.recordedOn === day).sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));
}

const cleanCount = (n: unknown): number | null => {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
};

type Raw = Record<string, unknown>;
const asObject = (value: unknown): Raw => (value && typeof value === 'object' ? (value as Raw) : {});
const cleanText = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const imageId = (value: unknown) => (typeof value === 'string' && value ? value : null);

function cleanArtist(raw: unknown): ArtistEntry {
  const a = asObject(raw);
  return { name: cleanText(a.name), photo: imageId(a.photo) };
}

function cleanTrack(raw: unknown): TrackEntry {
  const t = asObject(raw);
  return {
    title: cleanText(t.title),
    artists: Array.isArray(t.artists) ? cleanList(t.artists.filter((x): x is string => typeof x === 'string')) : [],
    streams: cleanCount(t.streams),
    cover: imageId(t.cover),
  };
}

/** null = linha que não é de um amigo (você entra sozinho no ranking, então "Você" não vira amigo). */
function cleanFriend(raw: unknown): FriendEntry | null {
  const f = asObject(raw);
  const name = cleanText(f.name);
  if (f.isMe === true || isMeName(name)) return null;
  return { name, photo: imageId(f.photo), minutes: cleanCount(f.minutes) };
}

function cleanMe(raw: unknown): MeEntry {
  const m = asObject(raw);
  const name = cleanText(m.name);
  return { name: isMeName(name) ? '' : name, photo: imageId(m.photo) };
}

/**
 * Garante o formato atual: 1º artista, 1ª música, seu nome e foto, 10 linhas de amigos (as preenchidas primeiro),
 * números inteiros não negativos e textos aparados.
 * Aceita formatos antigos: do Top 10 de artistas e músicas fica só o 1º lugar; o total de músicas sai.
 */
export function sanitizeContent(raw: unknown): WeekContent {
  const c = asObject(raw);
  const artist = c.topArtist ?? (Array.isArray(c.topArtists) ? c.topArtists[0] : undefined);
  const track = c.topTrack ?? (Array.isArray(c.topTracks) ? c.topTracks[0] : undefined);
  const list = Array.isArray(c.friends) ? c.friends : [];
  const kept = list
    .map(cleanFriend)
    .filter((f): f is FriendEntry => f !== null && friendHasData(f))
    .slice(0, FRIENDS_SIZE);
  const friends = [...kept, ...Array.from({ length: FRIENDS_SIZE - kept.length }, emptyFriend)];
  return {
    minutes: cleanCount(c.minutes),
    topArtist: cleanArtist(artist),
    topTrack: cleanTrack(track),
    me: cleanMe(c.me),
    friends,
  };
}

/** Lê uma versão guardada (no navegador ou num backup), no formato atual ou no antigo. null = registro inválido. */
export function sanitizeVersion(raw: unknown): WeekVersion | null {
  const r = asObject(raw);
  if (!isValidISODate(r.weekStart) || !isValidISODate(r.recordedOn)) return null;
  const fallbackTime = `${r.recordedOn}T12:00:00.000Z`;
  const time = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 80) : newId(),
    weekStart: mondayOf(r.weekStart),
    recordedOn: r.recordedOn,
    createdAt: time(r.createdAt) ?? fallbackTime,
    updatedAt: time(r.updatedAt) ?? time(r.createdAt) ?? fallbackTime,
    correctedAt: time(r.correctedAt),
    ...sanitizeContent(r),
  };
}

/** Alguém do ranking de minutos entre amigos: um amigo ou você. */
export interface RankedPerson {
  key: string;
  /** Nome do amigo, ou o seu nome ("Você" se não escolheu um). */
  name: string;
  photo: string | null;
  minutes: number | null;
  isMe: boolean;
  /** 1 = 1º lugar. */
  position: number;
}

/** O nome que aparece para você no ranking: o que você escolheu, ou "Você". */
export const meName = (content: Pick<WeekContent, 'me'>) => content.me.name || ME_NAME;

/** A linha de amigo é, na verdade, você ("Você" ou o seu nome)? Então ela não conta como amigo. */
export const isOwnRow = (content: Pick<WeekContent, 'me'>, f: Pick<FriendEntry, 'name'>) => {
  const own = normalizeText(content.me.name);
  return isMeName(f.name) || (own !== '' && normalizeText(f.name) === own);
};

/** Ranking completo, sem o corte do top 10. */
function fullRanking(content: WeekContent): RankedPerson[] {
  const seen = new Set<string>();
  const people: (Omit<RankedPerson, 'position'> & { order: number })[] = [];
  content.friends.forEach((f, order) => {
    const key = friendKey(f);
    if (!key || seen.has(key) || isOwnRow(content, f)) return;
    seen.add(key);
    people.push({ key, name: f.name, photo: f.photo, minutes: f.minutes, isMe: false, order });
  });
  if (content.minutes !== null && people.some((p) => p.minutes !== null)) {
    people.push({ key: ME_KEY, name: meName(content), photo: content.me.photo, minutes: content.minutes, isMe: true, order: people.length });
  }
  people.sort((a, b) => {
    if (a.minutes === null || b.minutes === null) {
      if (a.minutes !== null) return -1;
      if (b.minutes !== null) return 1;
      return a.order - b.order;
    }
    return b.minutes - a.minutes || Number(a.isMe) - Number(b.isMe) || a.order - b.order;
  });
  return people.map(({ order: _o, ...p }, i) => ({ ...p, position: i + 1 }));
}

/**
 * O top 10 de minutos entre amigos, como o Spotify mostra: os amigos anotados e você, com os seus minutos
 * da semana, de quem mais ouviu para quem menos ouviu.
 * - Empate: o amigo fica acima de você (como no Spotify) e os amigos seguem a ordem em que foram anotados.
 * - Amigo sem minutos fica no fim. Amigo repetido conta uma vez.
 * - Você entra quando os seus minutos e os de pelo menos um amigo foram informados, e só se ficar no top 10.
 */
export function friendRanking(content: WeekContent): RankedPerson[] {
  return fullRanking(content).slice(0, TOP_FRIENDS);
}

/**
 * Sua situação no ranking de amigos:
 * - `in`: no top 10, na posição indicada;
 * - `out`: abaixo do top 10, então não aparece na lista;
 * - `unknown`: faltam os seus minutos ou os dos amigos;
 * - `none`: nenhum amigo anotado.
 */
export type MyStanding = { kind: 'in'; position: number } | { kind: 'out' } | { kind: 'unknown' } | { kind: 'none' };

export function myStanding(content: WeekContent): MyStanding {
  if (!filledFriends(content)) return { kind: 'none' };
  const me = fullRanking(content).find((p) => p.isMe);
  if (!me) return { kind: 'unknown' };
  return me.position <= TOP_FRIENDS ? { kind: 'in', position: me.position } : { kind: 'out' };
}

/** Sua posição no top 10 de amigos (1 = 1º lugar) ou null quando você não aparece nele. */
export function myFriendPosition(content: WeekContent): number | null {
  const s = myStanding(content);
  return s.kind === 'in' ? s.position : null;
}

/** Amigos anotados (linhas com nome que não são você). */
export const filledFriends = (content: WeekContent) => content.friends.filter((f) => friendKey(f) && !isOwnRow(content, f)).length;

export const artistHasData = (a: ArtistEntry) => Boolean(a.name || a.photo);
export const trackHasData = (t: TrackEntry) => Boolean(t.title || t.artists.length || t.cover || t.streams !== null);
export const friendHasData = (f: FriendEntry) => Boolean(f.name || f.photo || f.minutes !== null);

export function contentIsEmpty(content: WeekContent): boolean {
  return (
    content.minutes === null &&
    !artistHasData(content.topArtist) &&
    !trackHasData(content.topTrack) &&
    !content.friends.some(friendHasData)
  );
}

export interface Completeness {
  missing: string[];
  complete: boolean;
}

/** O que ainda não foi informado numa anotação (para o aviso de "anotação parcial"). */
export function completeness(content: WeekContent): Completeness {
  const missing: string[] = [];
  if (content.minutes === null) missing.push('minutos');
  if (!content.topArtist.name) missing.push('artista mais ouvido');
  if (!content.topTrack.title) missing.push('música mais ouvida');
  if (!filledFriends(content)) missing.push('ranking de amigos');
  return { missing, complete: missing.length === 0 };
}

export type SavePlan =
  | { kind: 'new-week' }
  | { kind: 'update-today'; current: WeekVersion; count: number }
  | { kind: 'new-version'; latest: WeekVersion; count: number };

/** O que acontece ao salvar a semana hoje: semana nova, nova versão ou atualização da versão de hoje. */
export function planSave(versions: WeekVersion[], weekStart: ISODate, today: ISODate): SavePlan {
  const list = versionsOfWeek(versions, weekStart);
  if (!list.length) return { kind: 'new-week' };
  const todays = list.find((v) => v.recordedOn === today);
  if (todays) return { kind: 'update-today', current: todays, count: list.length };
  return { kind: 'new-version', latest: list[list.length - 1], count: list.length };
}

export interface SaveOutcome {
  data: AppData;
  version: WeekVersion;
  outcome: 'created-week' | 'created-version' | 'updated-today';
}

/**
 * Salva a anotação da semana feita hoje.
 * - mesma semana no mesmo dia → atualiza a versão de hoje;
 * - mesma semana em outro dia → cria nova versão e preserva as anteriores.
 */
export function saveAnnotation(data: AppData, weekStart: ISODate, content: WeekContent, today: ISODate, now: string): SaveOutcome {
  if (!isMonday(weekStart)) throw new Error('A semana precisa começar numa segunda-feira.');
  const clean = sanitizeContent(content);
  const plan = planSave(data.versions, weekStart, today);
  if (plan.kind === 'update-today') {
    const version: WeekVersion = { ...plan.current, ...clean, updatedAt: now };
    return { data: { ...data, versions: data.versions.map((v) => (v.id === version.id ? version : v)) }, version, outcome: 'updated-today' };
  }
  const version: WeekVersion = {
    id: newId(),
    weekStart,
    recordedOn: today,
    createdAt: now,
    updatedAt: now,
    correctedAt: null,
    ...clean,
  };
  return {
    data: { ...data, versions: [...data.versions, version] },
    version,
    outcome: plan.kind === 'new-week' ? 'created-week' : 'created-version',
  };
}

export type CorrectionResult = { ok: true; data: AppData; version: WeekVersion } | { ok: false; error: string };

/** Corrige uma versão já salva sem criar versão nova (mantém o dia da anotação). */
export function correctVersion(data: AppData, versionId: string, content: WeekContent, now: string, weekStart?: ISODate): CorrectionResult {
  const original = data.versions.find((v) => v.id === versionId);
  if (!original) return { ok: false, error: 'Este registro não existe mais.' };
  const targetWeek = weekStart ?? original.weekStart;
  if (!isMonday(targetWeek)) return { ok: false, error: 'A semana precisa começar numa segunda-feira.' };
  if (targetWeek !== original.weekStart) {
    const clash = data.versions.find((v) => v.weekStart === targetWeek && v.recordedOn === original.recordedOn);
    if (clash) return { ok: false, error: 'Essa semana já tem uma anotação feita no mesmo dia deste registro. Corrija aquela anotação em vez de mover esta.' };
  }
  const version: WeekVersion = { ...original, ...sanitizeContent(content), weekStart: targetWeek, updatedAt: now, correctedAt: now };
  return { ok: true, data: { ...data, versions: data.versions.map((v) => (v.id === versionId ? version : v)) }, version };
}

export function deleteVersion(data: AppData, versionId: string): AppData {
  return { ...data, versions: data.versions.filter((v) => v.id !== versionId) };
}

export function referencedImages(versions: WeekVersion[]): Set<string> {
  const ids = new Set<string>();
  for (const v of versions) {
    if (v.topArtist.photo) ids.add(v.topArtist.photo);
    if (v.topTrack.cover) ids.add(v.topTrack.cover);
    if (v.me.photo) ids.add(v.me.photo);
    for (const f of v.friends) if (f.photo) ids.add(f.photo);
  }
  return ids;
}

export function contentOf(v: WeekVersion): WeekContent {
  return sanitizeContent(v);
}

export function contentEquals(a: WeekContent, b: WeekContent): boolean {
  return JSON.stringify(sanitizeContent(a)) === JSON.stringify(sanitizeContent(b));
}
