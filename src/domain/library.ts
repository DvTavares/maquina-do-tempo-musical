import { artistKey, friendKey, normalizeText, TrackResolver, trackRefsFrom } from './identity';
import { latestVersions } from './records';
import type { ISODate, MeEntry, WeekVersion } from './types';

export interface LibraryArtist {
  key: string;
  name: string;
  photo: string | null;
  count: number;
  lastSeen: ISODate;
}

export interface LibraryTrack {
  key: string;
  title: string;
  artists: string[];
  cover: string | null;
  count: number;
  lastSeen: ISODate;
}

export interface Library {
  artists: LibraryArtist[];
  tracks: LibraryTrack[];
  /** Amigos que já apareceram no ranking de minutos. */
  friends: LibraryArtist[];
  artistByKey: Map<string, LibraryArtist>;
  friendByKey: Map<string, LibraryArtist>;
  /** Seu nome e sua foto mais recentes no ranking de amigos (preenchem as semanas novas). */
  me: MeEntry;
  resolver: TrackResolver;
}

type Named = LibraryArtist & { photoWhen: string };

/** Conta uma aparição de um nome, guardando a grafia e a foto mais recentes. */
function touch(map: Map<string, Named>, key: string, name: string, when: ISODate, photo: string | null) {
  if (!key) return;
  let a = map.get(key);
  if (!a) {
    a = { key, name: name.trim(), photo: null, count: 0, lastSeen: when, photoWhen: '' };
    map.set(key, a);
  }
  a.count += 1;
  if (when >= a.lastSeen) {
    a.lastSeen = when;
    a.name = name.trim();
  }
  if (photo && when >= a.photoWhen) {
    a.photo = photo;
    a.photoWhen = when;
  }
}

const strip = (map: Map<string, Named>): LibraryArtist[] => [...map.values()].map(({ photoWhen: _p, ...a }) => a);

/** Nomes, fotos e capas já cadastrados (versões vigentes), para reaproveitar no formulário. */
export function buildLibrary(versions: WeekVersion[]): Library {
  const latest = latestVersions(versions);
  const resolver = new TrackResolver(trackRefsFrom(latest));
  const artists = new Map<string, Named>();
  const friends = new Map<string, Named>();
  const tracks = new Map<string, LibraryTrack & { coverWhen: string }>();
  const me: MeEntry = { name: '', photo: null };
  for (const v of latest) {
    // versões da mais antiga para a mais nova: fica o último nome e a última foto escolhidos
    if (v.me.name) me.name = v.me.name;
    if (v.me.photo) me.photo = v.me.photo;
    touch(artists, artistKey(v.topArtist.name), v.topArtist.name, v.weekStart, v.topArtist.photo);
    const t = v.topTrack;
    for (const name of t.artists) touch(artists, artistKey(name), name, v.weekStart, null);
    const key = resolver.resolve(t.title, t.artists);
    if (key) {
      let tr = tracks.get(key);
      if (!tr) {
        const display = resolver.displayOf(key);
        tr = { key, title: display?.title ?? t.title, artists: display?.artists ?? t.artists, cover: null, count: 0, lastSeen: v.weekStart, coverWhen: '' };
        tracks.set(key, tr);
      }
      tr.count += 1;
      if (v.weekStart >= tr.lastSeen) tr.lastSeen = v.weekStart;
      if (t.cover && v.weekStart >= tr.coverWhen) {
        tr.cover = t.cover;
        tr.coverWhen = v.weekStart;
      }
    }
    for (const f of v.friends) touch(friends, friendKey(f), f.name, v.weekStart, f.photo);
  }
  const artistList = strip(artists);
  const friendList = strip(friends);
  const trackList = [...tracks.values()].map(({ coverWhen: _c, ...t }) => t);
  return {
    artists: artistList,
    tracks: trackList,
    friends: friendList,
    artistByKey: new Map(artistList.map((a) => [a.key, a])),
    friendByKey: new Map(friendList.map((f) => [f.key, f])),
    me,
    resolver,
  };
}

function score(text: string, query: string): number {
  const t = normalizeText(text);
  if (!query) return 0;
  if (t === query) return 4;
  if (t.startsWith(query)) return 3;
  if (t.split(/[\s.,()-]+/).some((w) => w.startsWith(query))) return 2;
  if (t.includes(query)) return 1;
  return 0;
}

const rankSuggestions = <T extends { count: number; lastSeen: ISODate }>(items: T[], text: (t: T) => string, query: string, limit: number) => {
  const q = normalizeText(query);
  if (!q) return [];
  return items
    .map((item) => ({ item, s: score(text(item), q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.item.count - a.item.count || (a.item.lastSeen < b.item.lastSeen ? 1 : -1))
    .slice(0, limit)
    .map((x) => x.item);
};

export function suggestArtists(lib: Library, query: string, limit = 5): LibraryArtist[] {
  return rankSuggestions(lib.artists, (a) => a.name, query, limit);
}

export function suggestTracks(lib: Library, query: string, limit = 5): LibraryTrack[] {
  return rankSuggestions(lib.tracks, (t) => t.title, query, limit);
}

export function suggestFriends(lib: Library, query: string, limit = 5): LibraryArtist[] {
  return rankSuggestions(lib.friends, (f) => f.name, query, limit);
}
