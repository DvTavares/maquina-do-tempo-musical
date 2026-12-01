import { useMemo, useState } from 'react';
import {
  aggregateArtists,
  aggregateFriends,
  aggregateTracks,
  artistOrder,
  friendOrder,
  periodsWithData,
  rankItems,
  rankWeeksByMinutes,
  trackOrder,
  versionsInScope,
  type ArtistAgg,
  type FriendAgg,
  type Ranked,
  type Scope,
  type TrackAgg,
  type WeekHit,
} from '../domain/aggregate';
import { addMonths, mondayOf, monthOfWeek, yearOfWeek } from '../domain/dates';
import { capitalize, fmtDayShort, fmtInt, fmtMonth, fmtPeriodShort, fmtPos, plural } from '../domain/format';
import { formatArtistList } from '../domain/identity';
import type { MonthKey, WeekVersion } from '../domain/types';
import { Icon } from '../components/Icon';
import { Artwork, Segmented, Stepper } from '../components/ui';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';
import { useSessionState } from '../state/session';

type Cat = 'minutes' | 'artists' | 'tracks' | 'friends';
type TrackCrit = 'no1' | 'streams';
type FriendCrit = 'no1' | 'minutes';

const CATS: Cat[] = ['minutes', 'artists', 'tracks', 'friends'];

export function RankingsScreen() {
  const app = useApp();
  const { data, today, library } = app;
  const currentMonth = monthOfWeek(mondayOf(today));
  const currentYear = yearOfWeek(mondayOf(today));
  const [scopeKind, setScopeKind] = useSessionState<Scope['kind']>('rk-scope', 'month');
  const [monthStored, setMonth] = useSessionState<MonthKey>('rk-month', currentMonth);
  const [yearStored, setYear] = useSessionState<number>('rk-year', currentYear);
  const [catStored, setCat] = useSessionState<Cat>('rk-cat', 'artists');
  const [trackCritStored, setTrackCrit] = useSessionState<TrackCrit>('rk-tcrit', 'no1');
  const [friendCritStored, setFriendCrit] = useSessionState<FriendCrit>('rk-fcrit', 'no1');
  const [open, setOpen] = useState<string | null>(null);

  // valores guardados por versões anteriores do site podem não existir mais
  const cat: Cat = CATS.includes(catStored) ? catStored : 'artists';
  const trackCrit: TrackCrit = trackCritStored === 'streams' ? 'streams' : 'no1';
  const friendCrit: FriendCrit = friendCritStored === 'minutes' ? 'minutes' : 'no1';

  const { months, years } = useMemo(() => periodsWithData(data.versions), [data.versions]);
  const minMonth = months.length ? months[months.length - 1] : currentMonth;
  const minYear = years.length ? years[years.length - 1] : currentYear;
  const month = monthStored > currentMonth ? currentMonth : monthStored;
  const year = yearStored > currentYear ? currentYear : yearStored;
  const scope: Scope = scopeKind === 'month' ? { kind: 'month', month } : scopeKind === 'year' ? { kind: 'year', year } : { kind: 'all' };
  const versions = versionsInScope(data.versions, scope);

  const goWeek = (weekStart: string) => {
    app.setSelectedWeek(weekStart);
    navigate('minha-semana');
  };

  return (
    <main className="screen">
      <div className="screen-head">
        <div>
          <h1 className="screen-title">Rankings</h1>
          <p className="screen-sub">Quem liderou suas semanas. Cada semana conta uma vez, pela anotação mais recente.</p>
        </div>
      </div>

      <Segmented<Scope['kind']>
        label="Período"
        value={scopeKind}
        onChange={(v) => {
          setScopeKind(v);
          setOpen(null);
        }}
        options={[
          { value: 'month', label: 'Mês' },
          { value: 'year', label: 'Ano' },
          { value: 'all', label: 'Histórico completo' },
        ]}
      />
      {scopeKind === 'month' && (
        <Stepper
          label={capitalize(fmtMonth(month))}
          onPrev={() => setMonth(addMonths(month, -1))}
          onNext={() => setMonth(addMonths(month, 1))}
          prevDisabled={month <= minMonth}
          nextDisabled={month >= currentMonth}
          prevLabel="Mês anterior"
          nextLabel="Próximo mês"
        />
      )}
      {scopeKind === 'year' && (
        <Stepper
          label={String(year)}
          onPrev={() => setYear(year - 1)}
          onNext={() => setYear(year + 1)}
          prevDisabled={year <= minYear}
          nextDisabled={year >= currentYear}
          prevLabel="Ano anterior"
          nextLabel="Próximo ano"
        />
      )}

      <Segmented<Cat>
        label="Categoria"
        value={cat}
        onChange={(v) => {
          setCat(v);
          setOpen(null);
        }}
        options={[
          { value: 'minutes', label: 'Minutos' },
          { value: 'artists', label: 'Artistas' },
          { value: 'tracks', label: 'Músicas' },
          { value: 'friends', label: 'Amigos' },
        ]}
      />

      <p className="faint small">
        {versions.length === 0
          ? 'Nenhuma semana anotada neste período.'
          : `Baseado em ${plural(versions.length, 'semana anotada', 'semanas anotadas')}${scopeKind === 'all' ? '' : ' (pela regra do domingo: a semana entra no mês e no ano em que termina)'}.`}
      </p>

      {versions.length > 0 && cat === 'minutes' && <MinutesRanking versions={versions} open={open} setOpen={setOpen} goWeek={goWeek} />}
      {versions.length > 0 && cat === 'artists' && <ArtistRanking items={aggregateArtists(versions)} open={open} setOpen={setOpen} goWeek={goWeek} images={data.images} />}
      {versions.length > 0 && cat === 'tracks' && (
        <>
          <div className="field">
            <span className="field-label">Ordenar por</span>
            <Segmented<TrackCrit>
              small
              label="Critério do ranking de músicas"
              value={trackCrit}
              onChange={(v) => {
                setTrackCrit(v);
                setOpen(null);
              }}
              options={[
                { value: 'no1', label: 'Semanas em 1º' },
                { value: 'streams', label: 'Streams registrados' },
              ]}
            />
          </div>
          <TrackRanking items={aggregateTracks(versions, library.resolver)} crit={trackCrit} open={open} setOpen={setOpen} goWeek={goWeek} images={data.images} />
        </>
      )}
      {versions.length > 0 && cat === 'friends' && (
        <>
          <div className="field">
            <span className="field-label">Ordenar por</span>
            <Segmented<FriendCrit>
              small
              label="Critério do ranking de amigos"
              value={friendCrit}
              onChange={(v) => {
                setFriendCrit(v);
                setOpen(null);
              }}
              options={[
                { value: 'no1', label: 'Semanas em 1º' },
                { value: 'minutes', label: 'Minutos somados' },
              ]}
            />
          </div>
          <FriendRanking items={aggregateFriends(versions)} crit={friendCrit} open={open} setOpen={setOpen} goWeek={goWeek} images={data.images} />
        </>
      )}
    </main>
  );
}

function RankNum({ r }: { r: { rank: number; tied: boolean } }) {
  return (
    <span className="rank-num">
      <span>{fmtPos(r.rank)}</span>
      {r.tied && <span className="tie">empate</span>}
    </span>
  );
}

function HitList({ hits, goWeek, keyPos, show }: { hits: WeekHit[]; goWeek: (w: string) => void; keyPos?: number; show: 'position' | 'streams' | 'minutes' }) {
  const detail = (h: WeekHit) => {
    if (show === 'streams') return h.value !== null ? plural(h.value, 'stream', 'streams') : 'streams não informados';
    if (show === 'minutes') return `${fmtPos(h.position)} lugar · ${h.value !== null ? `${fmtInt(h.value)} min` : 'minutos não informados'}`;
    return `${fmtPos(h.position)} lugar`;
  };
  return (
    <ul className="hit-list">
      {hits.map((h) => (
        <li key={h.weekStart}>
          <button type="button" className={`hit${keyPos !== undefined && h.position === keyPos ? ' key' : ''}`} onClick={() => goWeek(h.weekStart)}>
            <span className="grow">
              <strong>{fmtPeriodShort(h.weekStart)}</strong>
            </span>
            <span className="muted tnum">{detail(h)}</span>
            <Icon name="chevronRight" size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function MinutesRanking({ versions, open, setOpen, goWeek }: { versions: WeekVersion[]; open: string | null; setOpen: (k: string | null) => void; goWeek: (w: string) => void }) {
  const ranked = rankWeeksByMinutes(versions);
  const without = versions.filter((v) => v.minutes === null);
  return (
    <>
      <ol className="rank-list" aria-label="Semanas por minutos ouvidos">
        {ranked.map((r) => {
          const v = r.item;
          const key = `m-${v.weekStart}`;
          const isOpen = open === key;
          return (
            <li key={key} className="rank-item">
              <button type="button" className="rank-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)} style={{ gridTemplateColumns: '44px 1fr auto' }}>
                <RankNum r={r} />
                <span className="top-main">
                  <span className="top-title">{fmtPeriodShort(v.weekStart)}</span>
                  <span className="top-meta">anotada em {fmtDayShort(v.recordedOn)}</span>
                </span>
                <span className="rank-value">
                  <strong className="tnum">{fmtInt(r.value)}</strong>
                  <span>minutos</span>
                </span>
              </button>
              {isOpen && (
                <div className="rank-detail">
                  <p className="muted">
                    Esta posição vem de uma única semana: {fmtPeriodShort(v.weekStart)}, com {fmtInt(r.value)} minutos
                    {r.tied ? `, empatada com ${ranked.filter((x) => x.value === r.value && x.item !== v).map((x) => fmtPeriodShort(x.item.weekStart)).join(', ')}` : ''}.
                  </p>
                  <button type="button" className="hit" onClick={() => goWeek(v.weekStart)}>
                    <span className="grow">
                      <strong>Ver a semana {fmtPeriodShort(v.weekStart)}</strong>
                    </span>
                    <Icon name="chevronRight" size={16} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {without.length > 0 && <p className="faint small">{plural(without.length, 'semana anotada não tem', 'semanas anotadas não têm')} minutos informados e não entra neste ranking.</p>}
    </>
  );
}

function ArtistRanking({
  items,
  open,
  setOpen,
  goWeek,
  images,
}: {
  items: ArtistAgg[];
  open: string | null;
  setOpen: (k: string | null) => void;
  goWeek: (w: string) => void;
  images: Record<string, string>;
}) {
  const ranked = rankItems(items, (a) => a.weeksAtNo1, artistOrder);
  if (!ranked.length) return <p className="muted">Nenhum artista em 1º lugar foi anotado neste período.</p>;
  return (
    <ol className="rank-list" aria-label="Artistas por semanas em 1º lugar">
      {ranked.map((r) => {
        const a = r.item;
        const key = `a-${a.key}`;
        const isOpen = open === key;
        return (
          <li key={key} className="rank-item">
            <button type="button" className="rank-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
              <RankNum r={r} />
              <Artwork kind="artist" src={a.photo ? images[a.photo] : null} name={a.name} size={44} />
              <span className="top-main">
                <span className="top-title">{a.name}</span>
              </span>
              <span className="rank-value">
                <strong className="tnum">{fmtInt(r.value)}</strong>
                <span>{r.value === 1 ? 'semana em 1º' : 'semanas em 1º'}</span>
              </span>
            </button>
            {isOpen && (
              <div className="rank-detail">
                <p className="muted">Semanas em que {a.name} foi o artista mais ouvido:</p>
                <HitList hits={a.weeks} goWeek={goWeek} show="position" />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function TrackRanking({
  items,
  crit,
  open,
  setOpen,
  goWeek,
  images,
}: {
  items: TrackAgg[];
  crit: TrackCrit;
  open: string | null;
  setOpen: (k: string | null) => void;
  goWeek: (w: string) => void;
  images: Record<string, string>;
}) {
  const value = (t: TrackAgg) => (crit === 'streams' ? t.streams : t.weeksAtNo1);
  const ranked = rankItems(
    items.filter((t) => value(t) > 0),
    value,
    crit === 'streams' ? trackOrder.streams : trackOrder.no1,
  );
  const rest = items.filter((t) => value(t) === 0).sort((a, b) => b.weeksAtNo1 - a.weeksAtNo1 || a.title.localeCompare(b.title, 'pt-BR'));
  const unit = (n: number) => (crit === 'streams' ? (n === 1 ? 'stream registrado' : 'streams registrados') : n === 1 ? 'semana em 1º' : 'semanas em 1º');
  const row = (r: Ranked<TrackAgg> | null, t: TrackAgg) => {
    const key = `t-${t.key}`;
    const isOpen = open === key;
    return (
      <li key={key} className="rank-item">
        <button type="button" className="rank-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
          {r ? <RankNum r={r} /> : <span className="rank-num faint">–</span>}
          <Artwork kind="track" src={t.cover ? images[t.cover] : null} name={t.title} size={44} />
          <span className="top-main">
            <span className="top-title">{t.title}</span>
            <span className="top-sub">{t.artists.length ? formatArtistList(t.artists) : 'artistas não informados'}</span>
            {crit === 'streams' && <span className="top-meta">{plural(t.weeksAtNo1, 'semana em 1º', 'semanas em 1º')}</span>}
          </span>
          {r && (
            <span className="rank-value">
              <strong className="tnum">{fmtInt(r.value)}</strong>
              <span>{unit(r.value)}</span>
            </span>
          )}
        </button>
        {isOpen && (
          <div className="rank-detail">
            <p className="muted">{crit === 'streams' && r ? `Streams registrados, semana a semana (soma: ${fmtInt(t.streams)}):` : 'Semanas em que foi a música mais ouvida:'}</p>
            <HitList hits={t.weeks} goWeek={goWeek} show={crit === 'streams' ? 'streams' : 'position'} />
            {crit === 'streams' && r && t.streamsWeeks < t.weeksAtNo1 && (
              <p className="faint small">Em {plural(t.weeksAtNo1 - t.streamsWeeks, 'semana', 'semanas')} os streams desta música não foram informados.</p>
            )}
          </div>
        )}
      </li>
    );
  };
  return (
    <>
      {ranked.length ? (
        <ol className="rank-list">{ranked.map((r) => row(r, r.item))}</ol>
      ) : (
        <p className="muted">{crit === 'streams' ? 'Nenhum stream foi informado neste período.' : 'Nenhuma música em 1º lugar foi anotada neste período.'}</p>
      )}
      {rest.length > 0 && (
        <details className="fold">
          <summary>{plural(rest.length, 'música em 1º sem streams registrados', 'músicas em 1º sem streams registrados')}</summary>
          <ol className="rank-list" style={{ marginTop: 8 }}>
            {rest.map((t) => row(null, t))}
          </ol>
        </details>
      )}
    </>
  );
}

function FriendRanking({
  items,
  crit,
  open,
  setOpen,
  goWeek,
  images,
}: {
  items: FriendAgg[];
  crit: FriendCrit;
  open: string | null;
  setOpen: (k: string | null) => void;
  goWeek: (w: string) => void;
  images: Record<string, string>;
}) {
  if (!items.length) return <p className="muted">Nenhum ranking de amigos foi anotado neste período.</p>;
  const value = (f: FriendAgg) => (crit === 'minutes' ? f.minutes : f.weeksAtNo1);
  const ranked = rankItems(
    items.filter((f) => value(f) > 0),
    value,
    crit === 'minutes' ? friendOrder.minutes : friendOrder.no1,
  );
  const rest = items.filter((f) => value(f) === 0).sort((a, b) => a.bestPosition - b.bestPosition || b.appearances - a.appearances || a.name.localeCompare(b.name, 'pt-BR'));
  const unit = (n: number) => (crit === 'minutes' ? 'minutos somados' : n === 1 ? 'semana em 1º' : 'semanas em 1º');
  const row = (r: Ranked<FriendAgg> | null, f: FriendAgg) => {
    const key = `f-${f.key}`;
    const isOpen = open === key;
    const hits = crit === 'no1' && r ? f.weeks.filter((w) => w.position === 1) : f.weeks;
    return (
      <li key={key} className="rank-item">
        <button type="button" className="rank-btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
          {r ? <RankNum r={r} /> : <span className="rank-num faint">–</span>}
          <Artwork kind="person" src={f.photo ? images[f.photo] : null} name={f.name} size={44} me={f.isMe} />
          <span className="top-main">
            <span className="top-title">{f.name}</span>
            <span className="top-meta">
              melhor posição: <strong>{fmtPos(f.bestPosition)}</strong> · {plural(f.appearances, 'semana no ranking', 'semanas no ranking')}
              {crit === 'minutes' && f.weeksAtNo1 > 0 ? ` · ${f.weeksAtNo1}× em 1º` : ''}
            </span>
          </span>
          {r && (
            <span className="rank-value">
              <strong className="tnum">{fmtInt(r.value)}</strong>
              <span>{unit(r.value)}</span>
            </span>
          )}
        </button>
        {isOpen && (
          <div className="rank-detail">
            <p className="muted">
              {crit === 'no1' && r
                ? `Semanas em que ${f.isMe ? 'você ficou' : `${f.name} ficou`} em 1º:`
                : `Semanas em que ${f.isMe ? 'você apareceu' : `${f.name} apareceu`} no ranking (melhor posição: ${fmtPos(f.bestPosition)}):`}
            </p>
            <HitList hits={hits} goWeek={goWeek} keyPos={f.bestPosition} show="minutes" />
            {crit === 'no1' && r && f.appearances > hits.length && <p className="faint small">Também apareceu em outras {f.appearances - hits.length} semanas sem ser o 1º.</p>}
            {crit === 'minutes' && f.minutesWeeks < f.appearances && (
              <p className="faint small">Em {plural(f.appearances - f.minutesWeeks, 'semana', 'semanas')} os minutos não foram informados e não entram na soma.</p>
            )}
          </div>
        )}
      </li>
    );
  };
  return (
    <>
      {ranked.length ? (
        <ol className="rank-list">{ranked.map((r) => row(r, r.item))}</ol>
      ) : (
        <p className="muted">{crit === 'minutes' ? 'Nenhum minuto foi informado no ranking de amigos deste período.' : 'Ninguém em 1º lugar no ranking de amigos deste período.'}</p>
      )}
      {crit === 'minutes' && ranked.length > 0 && <p className="faint small">Soma dos minutos de cada semana em que a pessoa apareceu no ranking de amigos.</p>}
      {rest.length > 0 && (
        <details className="fold">
          <summary>
            {plural(rest.length, 'pessoa', 'pessoas')} no ranking {crit === 'minutes' ? 'sem minutos informados' : 'sem nenhuma semana em 1º'}
          </summary>
          <ol className="rank-list" style={{ marginTop: 8 }}>
            {rest.map((f) => row(null, f))}
          </ol>
        </details>
      )}
    </>
  );
}
