import { fmtInt } from '../domain/format';
import { formatArtistList } from '../domain/identity';
import { friendRanking, myStanding } from '../domain/records';
import type { WeekContent } from '../domain/types';
import type { Variation } from '../domain/variation';
import { Artwork, VariationBadge } from './ui';

/** Por que você não aparece no top 10 de amigos desta semana (null = você aparece, ou não há ranking). */
export function standingNote(content: WeekContent): string | null {
  const s = myStanding(content);
  if (s.kind === 'out') return 'Você não ficou no top 10 nesta semana.';
  if (s.kind === 'unknown') return content.minutes === null ? 'Sem os seus minutos, você fica fora do ranking.' : 'Sem os minutos dos amigos, não dá para saber sua posição.';
  return null;
}

/** Posição com a seta do Spotify: subiu = seta verde em cima; caiu = seta vermelha embaixo; manteve = sem seta. */
function PosCell({ pos, v }: { pos: number; v?: Variation }) {
  const up = v && v.kind === 'up';
  return (
    <span className="top-pos">
      {up && <VariationBadge v={v} compact />}
      <span>{pos}</span>
      {v && !up && v.kind !== 'same' && <VariationBadge v={v} compact />}
    </span>
  );
}

/**
 * Top 10 de minutos entre amigos, como na tela "Minutos ouvidos" do Spotify.
 * Você entra sozinho, com os minutos da semana, se ficar no top 10. `variations` segue a ordem do ranking.
 */
export function FriendsList({ content, images, variations }: { content: WeekContent; images: Record<string, string>; variations?: Variation[] }) {
  const ranking = friendRanking(content);
  if (!ranking.length) return <p className="faint">O ranking de amigos não foi anotado.</p>;
  return (
    <ol className="top-list" aria-label="Ranking de minutos entre amigos">
      {ranking.map((p, i) => (
        <li key={p.key} className={`top-item has-value${p.isMe ? ' is-me' : ''}`}>
          <PosCell pos={p.position} v={variations?.[i]} />
          <Artwork kind="person" src={p.photo ? images[p.photo] : null} name={p.name} size={52} me={p.isMe} />
          <span className="top-main">
            <span className="top-title">{p.name}</span>
          </span>
          <span className={`top-value${p.minutes === null ? ' na' : ''}`}>{p.minutes !== null ? `${fmtInt(p.minutes)} min` : '— min'}</span>
        </li>
      ))}
    </ol>
  );
}

/** Prévia do ranking de amigos no cartão da semana: os 3 primeiros e a sua posição. */
export function MiniFriends({ content }: { content: WeekContent }) {
  const ranking = friendRanking(content);
  const shown = ranking.slice(0, 3);
  const me = ranking.find((p) => p.isMe);
  if (me && !shown.includes(me)) shown.push(me);
  return (
    <ol className="mini-rank">
      {shown.map((p) => (
        <li key={p.key} className={p.isMe ? 'me' : undefined}>
          <span className="mini-pos">{p.position}</span>
          <span className="mini-name">{p.name}</span>
          <span className="mini-min">{p.minutes !== null ? fmtInt(p.minutes) : '—'}</span>
        </li>
      ))}
    </ol>
  );
}

/** Artista e música em 1º lugar de uma anotação (usado no histórico). */
export function TopOneList({ content, images }: { content: WeekContent; images: Record<string, string> }) {
  const a = content.topArtist;
  const t = content.topTrack;
  return (
    <ul className="top-list">
      <li className={`top-item no-pos${a.name ? '' : ' top-empty'}`}>
        <Artwork kind="artist" src={a.photo ? images[a.photo] : null} name={a.name} size={52} />
        <span className="top-main">
          <span className="top-meta">Artista mais ouvido</span>
          <span className="top-title">{a.name || 'Não informado'}</span>
        </span>
      </li>
      <li className={`top-item no-pos${t.title ? '' : ' top-empty'}`}>
        <Artwork kind="track" src={t.cover ? images[t.cover] : null} name={t.title} size={52} />
        <span className="top-main">
          <span className="top-meta">Música mais ouvida</span>
          <span className="top-title">{t.title || 'Não informada'}</span>
          {t.title && <span className="top-sub">{t.artists.length ? formatArtistList(t.artists) : 'Artistas não informados'}</span>}
          {t.streams !== null && (
            <span className="top-meta">
              <strong>{fmtInt(t.streams)}</strong> {t.streams === 1 ? 'stream' : 'streams'}
            </span>
          )}
        </span>
      </li>
    </ul>
  );
}
