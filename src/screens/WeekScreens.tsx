import { useMemo } from 'react';
import { rankWeeksByMinutes } from '../domain/aggregate';
import { addDays, addMonths, daysBetween, isMonthFinished, isoWeekNumber, mondayOf, monthOfWeek, monthSpan } from '../domain/dates';
import { fmtDayShort, fmtInt, fmtMonthName, fmtPeriod, fmtPeriodShort } from '../domain/format';
import { formatArtistList } from '../domain/identity';
import { completeness, filledFriends, friendRanking, versionsOfWeek } from '../domain/records';
import type { ISODate, WeekVersion } from '../domain/types';
import { artistLeaderChange, friendVariations, minutesDelta, previousWeek, trackLeaderChange } from '../domain/variation';
import { Icon } from '../components/Icon';
import { MinutesChart, type ChartItem } from '../components/MinutesChart';
import { FriendsList, MiniFriends, standingNote } from '../components/TopList';
import { Artwork, LeaderChip, Notice, VariationChip } from '../components/ui';
import { useApp } from '../state/AppContext';
import { goBack, navigate } from '../state/router';
import { writeSession } from '../state/session';

/** Semana mostrada na tela inicial: a escolhida, senão a atual (se anotada), senão a última anotada. */
function useShownWeek() {
  const { latest, latestList, selectedWeek, today } = useApp();
  const currentWeek = mondayOf(today);
  let weekStart: ISODate | null = null;
  if (selectedWeek && latest.has(selectedWeek)) weekStart = selectedWeek;
  else if (latest.has(currentWeek)) weekStart = currentWeek;
  else if (latestList.length) weekStart = latestList[latestList.length - 1].weekStart;
  const version = weekStart ? (latest.get(weekStart) ?? null) : null;
  const index = weekStart ? latestList.findIndex((v) => v.weekStart === weekStart) : -1;
  return {
    version,
    currentWeek,
    prev: index > 0 ? latestList[index - 1] : null,
    next: index >= 0 && index < latestList.length - 1 ? latestList[index + 1] : null,
  };
}

function weekHeading(weekStart: ISODate, currentWeek: ISODate): string {
  if (weekStart === currentWeek) return 'Esta semana';
  if (weekStart === addDays(currentWeek, -7)) return 'Semana passada';
  return `Semana ${isoWeekNumber(weekStart).week}`;
}

export function WeekScreen() {
  const app = useApp();
  const { data, latest, today, library, setSelectedWeek, setFormTarget } = app;
  const { version, currentWeek, prev, next } = useShownWeek();

  const openForm = (weekStart: ISODate) => {
    setFormTarget({ mode: 'annotate', weekStart });
    navigate('anotar');
  };

  // aviso de mês recém-fechado
  const closedMonth = addMonths(monthOfWeek(currentWeek), -1);
  const closedEnd = monthSpan(closedMonth).end;
  const showClosed =
    isMonthFinished(closedMonth, today) &&
    daysBetween(closedEnd, today) <= 10 &&
    app.latestList.some((v) => monthOfWeek(v.weekStart) === closedMonth);

  if (!version) {
    return (
      <main className="screen">
        <div className="screen-head">
          <div>
            <h1 className="screen-title">Minha semana</h1>
            <p className="screen-sub">Anote os números que o Spotify mostra em "Estatísticas musicais".</p>
          </div>
        </div>
        <div className="empty">
          <h2>Sua máquina do tempo está vazia</h2>
          <p>Cada semana vira um registro com minutos, o artista e a música mais ouvidos e o ranking de amigos. No fim do mês, o resumo se monta sozinho.</p>
          <button type="button" className="btn btn-primary" onClick={() => openForm(currentWeek)}>
            <Icon name="plus" /> Anotar semana
          </button>
          {app.ns === 'real' && (
            <button type="button" className="btn btn-outline" onClick={() => app.setNamespace('demo')}>
              <Icon name="play" size={18} /> Ver demonstração com os dados do vídeo
            </button>
          )}
        </div>
      </main>
    );
  }

  const previous = previousWeek(latest, version.weekStart);
  const delta = minutesDelta(version, previous);
  const topArtist = version.topArtist;
  const topTrack = version.topTrack;
  const meIndex = friendRanking(version).findIndex((p) => p.isMe);
  const myVar = meIndex >= 0 ? friendVariations(version, previous)[meIndex] : null;
  const comp = completeness(version);
  const versionCount = versionsOfWeek(data.versions, version.weekStart).length;

  return (
    <main className="screen">
      <section className="week-head" aria-label="Semana mostrada">
        <div className="week-head-top">
          <h1>{weekHeading(version.weekStart, currentWeek)}</h1>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openForm(currentWeek)}>
            <Icon name="plus" size={18} /> Anotar semana
          </button>
        </div>
        <div className="week-head-top">
          <p className="week-period" style={{ flex: 1 }}>
            {fmtPeriod(version.weekStart)}
          </p>
          <button type="button" className="icon-btn" disabled={!prev} onClick={() => prev && setSelectedWeek(prev.weekStart)} aria-label="Semana anotada anterior">
            <Icon name="chevronLeft" />
          </button>
          <button type="button" className="icon-btn" disabled={!next} onClick={() => next && setSelectedWeek(next.weekStart)} aria-label="Próxima semana anotada">
            <Icon name="chevronRight" />
          </button>
        </div>
        <div className="week-meta">
          <button
            type="button"
            className="chip"
            onClick={() => {
              writeSession('historyDay', version.recordedOn);
              navigate('historico');
            }}
          >
            <Icon name="history" size={14} /> Anotada em {fmtDayShort(version.recordedOn)}
            {versionCount > 1 ? ` · versão ${versionCount} de ${versionCount}` : ''}
          </button>
          {!comp.complete && <span className="chip chip-warn">Anotação parcial</span>}
          {version.correctedAt && <span className="chip">Corrigida</span>}
        </div>
      </section>

      {version.weekStart !== currentWeek && !latest.has(currentWeek) && (
        <Notice>
          <p>Você ainda não anotou esta semana ({fmtPeriodShort(currentWeek)}).</p>
          <div className="btn-row">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => openForm(currentWeek)}>
              Anotar esta semana
            </button>
          </div>
        </Notice>
      )}

      {showClosed && (
        <Notice>
          <p>
            O resumo de <strong>{fmtMonthName(closedMonth)}</strong> está pronto: todas as semanas do mês já terminaram.
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                writeSession('month', closedMonth);
                navigate('resumo-mensal');
              }}
            >
              Ver resumo de {fmtMonthName(closedMonth)}
            </button>
          </div>
        </Notice>
      )}

      <div className="cards">
        <div className="cards-col">
          <button type="button" className="card" onClick={() => navigate('minutos')} aria-label={`Minutos ouvidos: ${version.minutes ?? 'não informado'}. Ver detalhes`}>
            <span className="card-label">
              Minutos ouvidos <Icon name="chevronRight" size={16} />
            </span>
            {version.minutes !== null ? <span className="hero-number">{fmtInt(version.minutes)}</span> : <span className="faint">Não informado</span>}
            {delta !== null && (
              <span className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>
                {delta > 0 ? '+' : delta < 0 ? '−' : '±'}
                {fmtInt(Math.abs(delta))} min vs. semana anterior
              </span>
            )}
          </button>

          <section className="card" aria-label="Artista mais ouvido">
            <span className="card-label">Artista mais ouvido</span>
            {topArtist.name ? (
              <>
                <span className="card-name">{topArtist.name}</span>
                <Artwork kind="artist" fluid src={topArtist.photo ? data.images[topArtist.photo] : null} name={topArtist.name} />
                <LeaderChip change={artistLeaderChange(version, previous)} />
              </>
            ) : (
              <span className="faint">Não informado.</span>
            )}
          </section>

        </div>

        <div className="cards-col">
          <section className="card" aria-label="Música mais ouvida">
            <span className="card-label">Música mais ouvida</span>
            {topTrack.title ? (
              <>
                <span className="card-name">{topTrack.title}</span>
                <Artwork kind="track" fluid src={topTrack.cover ? data.images[topTrack.cover] : null} name={topTrack.title} />
                {topTrack.artists.length > 0 && <span className="muted small">{formatArtistList(topTrack.artists)}</span>}
                {topTrack.streams !== null && (
                  <span className="small">
                    <strong>{fmtInt(topTrack.streams)}</strong> {topTrack.streams === 1 ? 'stream' : 'streams'}
                  </span>
                )}
                <LeaderChip change={trackLeaderChange(version, previous, library.resolver)} />
              </>
            ) : (
              <span className="faint">Não informada.</span>
            )}
          </section>

          <button type="button" className="card" onClick={() => navigate('minutos')}>
            <span className="card-label">
              Minutos entre amigos <Icon name="chevronRight" size={16} />
            </span>
            {filledFriends(version) > 0 ? (
              <>
                <MiniFriends content={version} />
                {meIndex >= 0 ? <VariationChip v={myVar} /> : <span className="faint small">{standingNote(version)}</span>}
              </>
            ) : (
              <span className="faint">Ranking não anotado.</span>
            )}
          </button>
        </div>
      </div>

      {!comp.complete && (
        <Notice kind="warn">
          <p>Falta informar: {comp.missing.join(', ')}.</p>
        </Notice>
      )}

      <section className="section" aria-label="Alterar esta anotação">
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => openForm(version.weekStart)}>
            <Icon name="edit" size={18} /> Atualizar números
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setFormTarget({ mode: 'correct', versionId: version.id });
              navigate('anotar');
            }}
          >
            Corrigir um erro
          </button>
        </div>
        <p className="faint small">
          <strong>Atualizar números</strong>: use quando o Spotify mudou os números. Em outro dia, cria uma nova versão e guarda a de {fmtDayShort(version.recordedOn)} no
          histórico. <strong>Corrigir um erro</strong>: conserta esta versão sem criar outra.
        </p>
      </section>
    </main>
  );
}

function BackBar({ title }: { title: string }) {
  return (
    <div className="screen-head">
      <button type="button" className="icon-btn" onClick={() => goBack('minha-semana')} aria-label="Voltar">
        <Icon name="chevronLeft" />
      </button>
      <div>
        <h1 className="screen-title" style={{ fontSize: 20, paddingTop: 8 }}>
          {title}
        </h1>
      </div>
    </div>
  );
}

function friendsComparedWith(version: WeekVersion, previous: WeekVersion | null): string {
  const intro = 'Top 10 por minutos; você entra com os seus minutos da semana.';
  if (!previous) return `${intro} A semana anterior (${fmtPeriodShort(addDays(version.weekStart, -7))}) não foi anotada, então não há setas de posição.`;
  if (!filledFriends(previous)) return `${intro} A semana de ${fmtPeriodShort(previous.weekStart)} não tem o ranking de amigos anotado, então não há setas de posição.`;
  return `${intro} Setas comparam com a semana de ${fmtPeriodShort(previous.weekStart)}: verde subiu, vermelha caiu; sem seta, manteve a posição.`;
}

export function MinutesScreen() {
  const { data, latest, setFormTarget } = useApp();
  const { version, currentWeek } = useShownWeek();
  const ranking = useMemo(() => rankWeeksByMinutes(data.versions), [data.versions]);
  if (!version) {
    return (
      <main className="screen">
        <BackBar title="Minutos ouvidos" />
        <p className="muted">Nenhuma semana anotada ainda.</p>
      </main>
    );
  }
  const previous = previousWeek(latest, version.weekStart);
  const delta = minutesDelta(version, previous);
  const isCurrent = version.weekStart === currentWeek;
  const place = ranking.find((r) => r.item.weekStart === version.weekStart);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(version.weekStart, (i - 7) * 7));
  const items: ChartItem[] = weeks.map((w) => ({
    key: w,
    label: fmtDayShort(w),
    value: latest.get(w)?.minutes ?? null,
    tooltip: `Semana ${fmtPeriodShort(w)}`,
    missingLabel: latest.has(w) ? 'não inf.' : '',
  }));
  const openForm = () => {
    setFormTarget({ mode: 'annotate', weekStart: version.weekStart });
    navigate('anotar');
  };
  return (
    <main className="screen">
      <BackBar title="Minutos ouvidos" />
      <div className="section">
        <p className="muted">{fmtPeriod(version.weekStart)}</p>
        <h2 className="top-hero">
          {version.minutes !== null ? (
            <>
              Você ouviu <span className="accent-text">{fmtInt(version.minutes)} minutos</span> {isCurrent ? 'esta semana' : 'nessa semana'}.
            </>
          ) : (
            'Minutos não informados nesta anotação.'
          )}
        </h2>
        {delta !== null && (
          <p className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`} style={{ fontSize: 15 }}>
            {delta > 0 ? `${fmtInt(delta)} minutos a mais` : delta < 0 ? `${fmtInt(-delta)} minutos a menos` : 'Mesmo total'} que na semana anterior ({fmtInt(previous?.minutes ?? 0)} min).
          </p>
        )}
        {place && ranking.length > 1 && (
          <p className="muted">
            {place.rank === 1 ? 'É a semana com mais minutos' : `É a ${place.rank}ª semana com mais minutos`} entre as {ranking.length} semanas anotadas
            {place.tied ? ' (empatada)' : ''}.
          </p>
        )}
      </div>
      <section className="section" aria-labelledby="mf-title">
        <h2 className="section-title" id="mf-title">
          Entre amigos
        </h2>
        {filledFriends(version) > 0 ? (
          <>
            <FriendsList content={version} images={data.images} variations={friendVariations(version, previous)} />
            {standingNote(version) && (
              <Notice>
                <p>{standingNote(version)}</p>
              </Notice>
            )}
            <p className="faint small">{friendsComparedWith(version, previous)}</p>
          </>
        ) : (
          <Notice>
            <p>O ranking de minutos entre amigos não foi anotado nesta semana.</p>
            <div className="btn-row">
              <button type="button" className="btn btn-sm" onClick={openForm}>
                <Icon name="edit" size={16} /> Anotar o ranking
              </button>
            </div>
          </Notice>
        )}
      </section>
      <section className="section">
        <h2 className="section-title">Últimas 8 semanas</h2>
        <MinutesChart items={items} ariaLabel="Minutos ouvidos nas últimas 8 semanas" />
        <p className="faint small">Toque numa barra para ver o valor. Um traço no lugar da barra = semana não anotada.</p>
      </section>
    </main>
  );
}
