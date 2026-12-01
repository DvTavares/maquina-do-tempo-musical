import type { FriendEntry, ISODate, WeekVersion } from './types';

/** Normaliza para comparar nomes: sem acentos, minúsculas e espaços simples. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const artistKey = (name: string) => normalizeText(name);

/** Sua chave no ranking de amigos (os amigos usam "f:" + nome, então não há colisão). */
export const ME_KEY = 'eu';

/** "Você" (como o Spotify mostra), com ou sem acento. */
export const isMeName = (name: string) => normalizeText(name) === 'voce';

/** Identifica o mesmo amigo em semanas diferentes; '' quando a linha está vazia. */
export function friendKey(f: Pick<FriendEntry, 'name'>): string {
  const n = normalizeText(f.name);
  return n ? `f:${n}` : '';
}

function artistSet(artists: string[]): string[] {
  return [...new Set(artists.map(normalizeText).filter(Boolean))].sort();
}

interface TitleGroup {
  setToCluster: Map<string, string>;
  clusters: { id: string; names: Set<string> }[];
  emptyId: string;
}

export interface TrackRef {
  title: string;
  artists: string[];
  /** Semana em que apareceu (para saber qual grafia é a mais recente). */
  when: ISODate;
}

/**
 * Decide quando duas anotações são a mesma faixa.
 * Mesmo título (sem diferenciar acentos/maiúsculas) + pelo menos um artista em comum = mesma faixa.
 * Mesmo título sem artistas em comum = faixas diferentes (ex.: duas músicas chamadas "Mensagem").
 * Se os artistas não foram informados, a faixa é ligada ao único grupo com esse título, quando há só um.
 */
export class TrackResolver {
  private groups = new Map<string, TitleGroup>();
  private display = new Map<string, { title: string; artists: string[]; when: ISODate; artistsWhen: ISODate }>();

  constructor(refs: TrackRef[]) {
    const byTitle = new Map<string, Map<string, string[]>>();
    for (const ref of refs) {
      const t = normalizeText(ref.title);
      if (!t) continue;
      const set = artistSet(ref.artists);
      if (!byTitle.has(t)) byTitle.set(t, new Map());
      if (set.length) byTitle.get(t)!.set(set.join('|'), set);
    }
    for (const [t, sets] of byTitle) {
      const keys = [...sets.keys()];
      const parent = keys.map((_, i) => i);
      const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          const a = sets.get(keys[i])!;
          const b = new Set(sets.get(keys[j])!);
          if (a.some((name) => b.has(name))) parent[find(i)] = find(j);
        }
      }
      const byRoot = new Map<number, string[]>();
      keys.forEach((k, i) => {
        const r = find(i);
        if (!byRoot.has(r)) byRoot.set(r, []);
        byRoot.get(r)!.push(k);
      });
      const group: TitleGroup = { setToCluster: new Map(), clusters: [], emptyId: `${t}::` };
      for (const members of byRoot.values()) {
        const id = `${t}::${[...members].sort()[0]}`;
        const names = new Set<string>();
        for (const m of members) {
          group.setToCluster.set(m, id);
          for (const n of sets.get(m)!) names.add(n);
        }
        group.clusters.push({ id, names });
      }
      if (group.clusters.length === 1) group.emptyId = group.clusters[0].id;
      else if (group.clusters.length > 1) group.emptyId = `${t}::?`;
      this.groups.set(t, group);
    }
    for (const ref of refs) {
      const id = this.resolve(ref.title, ref.artists);
      if (!id) continue;
      const cur = this.display.get(id);
      const hasArtists = ref.artists.some((a) => a.trim());
      if (!cur) {
        this.display.set(id, { title: ref.title.trim(), artists: hasArtists ? cleanList(ref.artists) : [], when: ref.when, artistsWhen: hasArtists ? ref.when : '' });
        continue;
      }
      if (ref.when >= cur.when) {
        cur.title = ref.title.trim();
        cur.when = ref.when;
      }
      if (hasArtists && ref.when >= cur.artistsWhen) {
        cur.artists = cleanList(ref.artists);
        cur.artistsWhen = ref.when;
      }
    }
  }

  /** Identificador da faixa; '' quando não há título. */
  resolve(title: string, artists: string[]): string {
    const t = normalizeText(title);
    if (!t) return '';
    const set = artistSet(artists);
    const group = this.groups.get(t);
    if (!group) return `${t}::${set.join('|')}`;
    if (!set.length) return group.emptyId;
    const exact = group.setToCluster.get(set.join('|'));
    if (exact) return exact;
    let best: { id: string; overlap: number } | null = null;
    for (const c of group.clusters) {
      const overlap = set.filter((n) => c.names.has(n)).length;
      if (overlap > 0 && (!best || overlap > best.overlap)) best = { id: c.id, overlap };
    }
    return best ? best.id : `${t}::${set.join('|')}`;
  }

  /** Grafia mais recente do título e dos artistas. */
  displayOf(id: string): { title: string; artists: string[] } | undefined {
    const d = this.display.get(id);
    return d ? { title: d.title, artists: d.artists } : undefined;
  }
}

export function cleanList(values: string[]): string[] {
  return values.map((v) => v.trim()).filter(Boolean);
}

export function trackRefsFrom(versions: WeekVersion[]): TrackRef[] {
  const refs: TrackRef[] = [];
  for (const v of versions) {
    const t = v.topTrack;
    if (t.title.trim()) refs.push({ title: t.title, artists: t.artists, when: v.weekStart });
  }
  return refs;
}

/**
 * Converte o texto "A, B, C" em lista de artistas.
 * Nomes conhecidos que têm vírgula (ex.: "Tyler, The Creator") são remontados.
 */
export function parseArtistList(text: string, knownNames: string[] = []): string[] {
  const pieces = text.split(',').map((p) => p.trim());
  const withComma = knownNames.filter((n) => n.includes(','));
  const known = new Map(withComma.map((n) => [normalizeText(n), n] as const));
  const maxParts = withComma.reduce((m, n) => Math.max(m, n.split(',').length), 1);
  const out: string[] = [];
  for (let i = 0; i < pieces.length; i++) {
    let used = 1;
    for (let len = Math.min(maxParts, pieces.length - i); len > 1; len--) {
      const candidate = pieces.slice(i, i + len).join(', ');
      const match = known.get(normalizeText(candidate));
      if (match) {
        out.push(match);
        used = len;
        break;
      }
    }
    if (used === 1 && pieces[i]) out.push(pieces[i]);
    i += used - 1;
  }
  return out;
}

export const formatArtistList = (artists: string[]) => cleanList(artists).join(', ');
