import { useMemo } from 'react';
import { monthSummary, periodsWithData, type ArtistAgg, type FriendAgg, type Leaders, type MonthSummary, type TrackAgg } from '../domain/aggregate';
import { addMonths, mondayOf, monthOfWeek } from '../domain/dates';
import { capitalize, fmtDayShort, fmtDec, fmtInt, fmtMonth, fmtMonthAbbr, fmtMonthName, fmtPeriodShort, plural } from '../domain/format';
import { formatArtistList } from '../domain/identity';
import { myStanding } from '../domain/records';
import type { MonthKey } from '../domain/types';
import { Icon } from '../components/Icon';
import { MinutesChart, type ChartItem } from '../components/MinutesChart';
import { Artwork, Notice, Stepper } from '../components/ui';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';
import { useSessionState } from '../state/session';

const joinNames = (names: string[]) => {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > 3) return `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}`;
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
};

function statusText(s: MonthSummary): string {
  const count = `${s.recorded} de ${s.expected} semanas registradas`;
  if (s.finished && s.missing) return `Incompleto · ${count}`;
  return count;
}

export function MonthlyScreen() {
  const app = useApp();
  const { data, today, library } = app;
  const currentMonth = monthOfWeek(mondayOf(today));
  const [stored, setMonth] = useSessionState<MonthKey>('month', currentMonth);
  const { months } = useMemo(() => periodsWithData(data.versions), [data.versions]);
  const minMonth = months.length ? months[months.length - 1] : currentMonth;
  const month = stored > currentMonth ? currentMonth : stored < minMonth && months.length ? minMonth : stored;
  const s = useMemo(() => monthSummary(data.versions, month, today, library.resolver), [data.versions, month, today, library.resolver]);
  const prevMonth = addMonths(month, -1);
  const p = useMemo(() => monthSummary(data.versions, prevMonth, today, library.resolver), [data.versions, prevMonth, today, library.resolver]);

  const openWeek = (weekStart: string) => {
    app.setSelectedWeek(weekStart);
    navigate('minha-semana');
  };

  const chartItems: ChartItem[] = s.slots.map((slot) => ({
    key: slot.weekStart,
    label: fmtDayShort(slot.weekStart),
    value: slot.version?.minutes ?? null,
    tooltip: `Semana ${fmtPeriodShort(slot.weekStart)}`,
    missingLabel: slot.version ? 'não inf.' : slot.timing === 'future' ? 'a vir' : slot.timing === 'current' ? 'em curso' : 'sem registro',
  }));

  return (
    <main className="screen">
      <div className="screen-head">
        <div>
          <h1 className="screen-title">Resumo mensal</h1>
          <p className="screen-sub">Montado sozinho com as semanas que você anotou.</p>
        </div>
      </div>

      <Stepper
        label={capitalize(fmtMonth(month))}
        sub={`semanas de ${fmtDayShort(s.span.start)} a ${fmtDayShort(s.span.end)}`}
        onPrev={() => setMonth(addMonths(month, -1))}
        onNext={() => setMonth(addMonths(month, 1))}
        prevDisabled={month <= minMonth}
        nextDisabled={month >= currentMonth}
        prevLabel="Mês anterior"
        nextLabel="Próximo mês"
      />
      {months.length > 1 && (
        <label className="field" htmlFor="m-jump" style={{ alignItems: 'center' }}>
          <span className="visually-hidden">Ir para o mês</span>
          <select id="m-jump" className="select" value={months.includes(month) ? month : ''} onChange={(e) => e.target.value && setMonth(e.target.value)}>
            {!months.includes(month) && <option value="">Meses com anotações…</option>}
            {months.map((m) => (
              <option key={m} value={m}>
                {capitalize(fmtMonth(m))}
              </option>
            ))}
          </select>
        </label>
      )}

      <section className="section" aria-label="Semanas que entram na conta">
        <div className="chips">
          <span className={`chip ${s.finished ? 'chip-ok' : 'chip-accent'}`}>{s.finished ? 'Resumo do mês' : 'Parcial do mês'}</span>
          <span className={`chip${s.missing && s.finished ? ' chip-warn' : ''}`}>{statusText(s)}</span>
        </div>
        <p className="muted small">
          Cada semana entra no mês do domingo em que termina.{' '}
          {s.missing === 0
            ? 'Todas as semanas foram registradas.'
            : `Faltam registrar ${plural(s.missing, 'semana', 'semanas')}${
                s.missingOpen ? ` (${s.missingOpen === s.missing ? (s.missing === 1 ? 'ainda não terminou' : 'ainda não terminaram') : `${s.missingOpen} ainda não ${s.missingOpen === 1 ? 'terminou' : 'terminaram'}`})` : ''
              }.`}
        </p>
        <div className="slot-list">
          {s.slots.map((slot) => {
            const label = fmtPeriodShort(slot.weekStart);
            if (slot.version) {
              return (
                <button key={slot.weekStart} type="button" className="slot" onClick={() => openWeek(slot.weekStart)}>
                  <span className="slot-dot" aria-hidden="true" />
                  <span className="grow">
                    <strong>{label}</strong> <span className="faint">· entrou na conta (anotada em {fmtDayShort(slot.version.recordedOn)})</span>
                  </span>
                  <span className="tnum">{slot.version.minutes !== null ? `${fmtInt(slot.version.minutes)} min` : '—'}</span>
                </button>
              );
            }
            if (slot.timing === 'future') {
              return (
                <div key={slot.weekStart} className="slot">
                  <span className="slot-dot open" aria-hidden="true" />
                  <span className="grow">
                    <strong>{label}</strong> <span className="faint">· ainda não começou</span>
                  </span>
                </div>
              );
            }
            return (
              <button
                key={slot.weekStart}
                type="button"
                className="slot"
                onClick={() => {
                  app.setFormTarget({ mode: 'annotate', weekStart: slot.weekStart });
                  navigate('anotar');
                }}
              >
                <span className={`slot-dot ${slot.timing === 'current' ? 'open' : 'missing'}`} aria-hidden="true" />
                <span className="grow">
                  <strong>{label}</strong> <span className="faint">· {slot.timing === 'current' ? 'em andamento, não anotada' : 'falta registrar'}</span>
                </span>
                <span className="accent-text small" style={{ fontWeight: 700 }}>
                  Anotar
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {s.recorded === 0 ? (
        <div className="empty">
          <h2>Nenhuma semana anotada em {fmtMonthName(month)}</h2>
          <p>Anote as semanas que terminam neste mês e o resumo aparece aqui.</p>
        </div>
      ) : (
        <>
          <section className="section" aria-labelledby="m-min">
            <h2 className="section-title" id="m-min">
              Minutos ouvidos
            </h2>
            <div className="stat">
              <span>Total de minutos {s.finished ? 'no mês' : 'até agora'}</span>
              <strong className="hero-number">{s.minutesTotal !== null ? fmtInt(s.minutesTotal) : '—'}</strong>
              <small>
                {s.minutesAverage !== null ? `Média de ${fmtInt(Math.round(s.minutesAverage))} min por semana registrada` : 'Minutos não informados'}
                {s.minutesNotInformed > 0 ? ` · ${plural(s.minutesNotInformed, 'semana anotada sem minutos', 'semanas anotadas sem minutos')}` : ''}
              </small>
            </div>
            {s.bestMinutes.length > 0 && (
              <div className="highlight">
                <Icon name="trophy" size={22} />
                <div>
                  <span className="hl-label">{s.bestMinutes.length > 1 ? 'Semanas com mais minutos (empate)' : 'Semana com mais minutos'}</span>
                  <span className="hl-name">{s.bestMinutes.map((v) => fmtPeriodShort(v.weekStart)).join(' e ')}</span>
                  <span className="hl-sub">{fmtInt(s.bestMinutes[0].minutes ?? 0)} minutos</span>
                </div>
              </div>
            )}
            <MinutesChart
              items={chartItems}
              ariaLabel={`Minutos por semana em ${fmtMonth(month)}`}
              reference={p.minutesAverage !== null ? { value: Math.round(p.minutesAverage), label: `média de ${fmtMonthAbbr(prevMonth)}: ${fmtInt(Math.round(p.minutesAverage))}` } : null}
            />
            <p className="faint small">Barras: minutos de cada semana. Toque numa barra para ver o valor.{p.minutesAverage !== null ? ' A linha mostra a média por semana do mês anterior.' : ''}</p>
          </section>

          <section className="section" aria-labelledby="m-hl">
            <h2 className="section-title" id="m-hl">
              Destaques
            </h2>
            <div className="hl-grid">
              <ArtistHighlight label="Artista que mais vezes ficou em 1º" lead={s.artistNo1} unit={(n) => plural(n, 'semana em 1º', 'semanas em 1º')} images={data.images} />
              <TrackHighlight label="Música que mais vezes ficou em 1º" lead={s.trackNo1} unit={(n) => plural(n, 'semana em 1º', 'semanas em 1º')} images={data.images} />
              <TrackHighlight label="Música com mais streams registrados" lead={s.trackStreams} unit={(n) => plural(n, 'stream registrado', 'streams registrados')} images={data.images} />
              <FriendHighlight label="Quem mais vezes ficou em 1º entre amigos" lead={s.friendNo1} unit={(n) => plural(n, 'semana em 1º', 'semanas em 1º')} images={data.images} />
              <div className="highlight">
                <Icon name="trophy" size={22} />
                <div>
                  <span className="hl-label">Sua melhor posição entre amigos</span>
                  {s.myBest ? (
                    <>
                      <span className="hl-name">{s.myBest.position}º lugar</span>
                      <span className="hl-sub">
                        {s.myBest.weeks.length === 1 ? 'na semana' : 'nas semanas'} {s.myBest.weeks.map(fmtPeriodShort).join(', ')}
                      </span>
                    </>
                  ) : (
                    <span className="hl-sub">
                      {s.myOutWeeks ? 'Você não ficou no top 10 neste mês' : s.friendsWeeks ? 'Faltam minutos para saber sua posição neste mês' : 'Ranking de amigos não anotado neste mês'}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <p className="faint small">
              Streams registrados = os que você anotou para a música em 1º lugar de cada semana.
              {s.friendsWeeks < s.recorded ? ` Ranking de amigos anotado em ${s.friendsWeeks} de ${plural(s.recorded, 'semana', 'semanas')}.` : ''}
            </p>
          </section>

          <section className="section" aria-labelledby="m-weeks">
            <h2 className="section-title" id="m-weeks">
              Totais de cada semana
            </h2>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">Semana</th>
                    <th scope="col">Minutos</th>
                    <th scope="col">Entre amigos</th>
                  </tr>
                </thead>
                <tbody>
                  {s.slots.map((slot) => {
                    const v = slot.version;
                    const standing = v ? myStanding(v) : null;
                    return (
                      <tr key={slot.weekStart}>
                        <th scope="row" style={{ fontWeight: 600, textAlign: 'left' }}>
                          {fmtPeriodShort(slot.weekStart)}
                        </th>
                        {v ? (
                          <>
                            {v.minutes === null ? <td className="na">—</td> : <td>{fmtInt(v.minutes)}</td>}
                            {standing?.kind === 'in' ? <td>{standing.position}º</td> : standing?.kind === 'out' ? <td className="na">fora do top 10</td> : <td className="na">—</td>}
                          </>
                        ) : (
                          <td className="na" colSpan={2} style={{ textAlign: 'left' }}>
                            {slot.timing === 'future' ? 'ainda não começou' : slot.timing === 'current' ? 'em andamento, não anotada' : 'não registrada'}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="faint small">Entre amigos = sua posição no top 10 de minutos entre amigos. "—" = não informado.</p>
          </section>

          <Comparison s={s} p={p} />
        </>
      )}
    </main>
  );
}

function ArtistHighlight({ label, lead, unit, images }: { label: string; lead: Leaders<ArtistAgg>; unit: (n: number) => string; images: Record<string, string> }) {
  const first = lead.items[0];
  return (
    <div className="highlight">
      {first ? <Artwork kind="artist" src={first.photo ? images[first.photo] : null} name={first.name} size={52} /> : <Artwork kind="artist" name="" size={52} />}
      <div>
        <span className="hl-label">{label}</span>
        {first ? (
          <>
            <span className="hl-name">{joinNames(lead.items.map((a) => a.name))}</span>
            <span className="hl-sub">
              {unit(lead.value)}
              {lead.items.length > 1 ? (lead.items.length === 2 ? ' cada · empate' : ` cada · empate entre ${lead.items.length}`) : ''}
            </span>
          </>
        ) : (
          <span className="hl-sub">Sem dados neste mês</span>
        )}
      </div>
    </div>
  );
}

function FriendHighlight({ label, lead, unit, images }: { label: string; lead: Leaders<FriendAgg>; unit: (n: number) => string; images: Record<string, string> }) {
  const first = lead.items[0];
  return (
    <div className="highlight">
      <Artwork kind="person" src={first?.photo ? images[first.photo] : null} name={first?.name ?? ''} size={52} me={first?.isMe} />
      <div>
        <span className="hl-label">{label}</span>
        {first ? (
          <>
            <span className="hl-name">{joinNames(lead.items.map((f) => f.name))}</span>
            <span className="hl-sub">
              {unit(lead.value)}
              {lead.items.length > 1 ? (lead.items.length === 2 ? ' cada · empate' : ` cada · empate entre ${lead.items.length}`) : ''}
            </span>
          </>
        ) : (
          <span className="hl-sub">Sem dados neste mês</span>
        )}
      </div>
    </div>
  );
}

function TrackHighlight({ label, lead, unit, images }: { label: string; lead: Leaders<TrackAgg>; unit: (n: number) => string; images: Record<string, string> }) {
  const first = lead.items[0];
  return (
    <div className="highlight">
      {first ? <Artwork kind="track" src={first.cover ? images[first.cover] : null} name={first.title} size={52} /> : <Artwork kind="track" name="" size={52} />}
      <div>
        <span className="hl-label">{label}</span>
        {first ? (
          <>
            <span className="hl-name">{joinNames(lead.items.map((t) => t.title))}</span>
            {lead.items.length === 1 && first.artists.length > 0 && <span className="hl-sub">{formatArtistList(first.artists)}</span>}
            <span className="hl-sub">
              {unit(lead.value)}
              {lead.items.length > 1 ? (lead.items.length === 2 ? ' cada · empate' : ` cada · empate entre ${lead.items.length}`) : ''}
            </span>
          </>
        ) : (
          <span className="hl-sub">Sem dados neste mês</span>
        )}
      </div>
    </div>
  );
}

function Comparison({ s, p }: { s: MonthSummary; p: MonthSummary }) {
  const cur = fmtMonthAbbr(s.month);
  const prev = fmtMonthAbbr(p.month);
  const rows: { label: string; a: number | null; b: number | null; dec?: boolean }[] = [
    { label: 'Minutos totais', a: s.minutesTotal, b: p.minutesTotal },
    { label: 'Média por semana registrada', a: s.minutesAverage !== null ? Math.round(s.minutesAverage) : null, b: p.minutesAverage !== null ? Math.round(p.minutesAverage) : null },
    { label: 'Semanas registradas', a: s.recorded, b: p.recorded },
  ];
  const incomplete = [s, p].filter((m) => m.recorded < m.expected);
  return (
    <section className="section" aria-labelledby="m-cmp">
      <h2 className="section-title" id="m-cmp">
        Comparação com {fmtMonth(p.month)}
      </h2>
      {p.recorded === 0 ? (
        <p className="muted">Nenhuma semana de {fmtMonthName(p.month)} foi anotada, então ainda não há com o que comparar.</p>
      ) : (
        <>
          {incomplete.length > 0 && (
            <Notice kind="warn">
              {incomplete.map((m) => (
                <p key={m.month}>
                  <strong>{capitalize(fmtMonthName(m.month))}</strong> está incompleto: {m.recorded} de {m.expected} semanas registradas
                  {!m.finished ? ' (mês em andamento)' : ''}.
                </p>
              ))}
              <p>Para comparar meses incompletos, prefira a média por semana registrada.</p>
            </Notice>
          )}
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col"> </th>
                  <th scope="col">
                    {cur}
                    {s.recorded < s.expected ? '*' : ''}
                  </th>
                  <th scope="col">
                    {prev}
                    {p.recorded < p.expected ? '*' : ''}
                  </th>
                  <th scope="col">Diferença</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const diff = r.a !== null && r.b !== null ? r.a - r.b : null;
                  const pct = diff !== null && r.b ? (diff / r.b) * 100 : null;
                  return (
                    <tr key={r.label}>
                      <th scope="row" style={{ fontWeight: 600, textAlign: 'left', whiteSpace: 'normal', minWidth: 130 }}>
                        {r.label}
                      </th>
                      <td className={r.a === null ? 'na' : ''}>{r.a === null ? '—' : fmtInt(r.a)}</td>
                      <td className={r.b === null ? 'na' : ''}>{r.b === null ? '—' : fmtInt(r.b)}</td>
                      <td className={diff === null ? 'na' : ''} style={{ color: diff ? (diff > 0 ? 'var(--up)' : 'var(--down)') : undefined }}>
                        {diff === null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmtInt(Math.abs(diff))}${pct !== null && r.label !== 'Semanas registradas' ? ` (${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmtDec(Math.abs(pct))}%)` : ''}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {incomplete.length > 0 && <p className="faint small">* mês incompleto.</p>}
        </>
      )}
    </section>
  );
}
