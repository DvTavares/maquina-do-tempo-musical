import { useState } from 'react';
import { isoWeekNumber, monthOf } from '../domain/dates';
import { capitalize, fmtDayLong, fmtDayMedium, fmtDayShort, fmtInt, fmtPeriod, fmtTime } from '../domain/format';
import { annotationDays, isLatestVersion, myStanding, versionPosition, versionsOfWeek, versionsOnDay } from '../domain/records';
import type { ISODate, WeekVersion } from '../domain/types';
import { Calendar } from '../components/Calendar';
import { Icon } from '../components/Icon';
import { FriendsList, standingNote, TopOneList } from '../components/TopList';
import { useConfirm } from '../components/ui';
import { useApp } from '../state/AppContext';
import { navigate } from '../state/router';
import { useSessionState } from '../state/session';

export function HistoryScreen() {
  const app = useApp();
  const { data, today } = app;
  const days = annotationDays(data.versions);
  const [day, setDay] = useSessionState<ISODate | null>('historyDay', days[0] ?? null);
  const shownDay = day && days.includes(day) ? day : (days[0] ?? null);
  const [calMonth, setCalMonth] = useState(() => monthOf(shownDay ?? today));
  const [confirm, confirmNode] = useConfirm();

  if (!days.length) {
    return (
      <main className="screen">
        <div className="screen-head">
          <div>
            <h1 className="screen-title">Histórico</h1>
            <p className="screen-sub">Cada anotação fica guardada com o dia em que foi feita.</p>
          </div>
        </div>
        <div className="empty">
          <h2>Nenhuma anotação ainda</h2>
          <p>Quando você anotar uma semana, o dia aparece aqui no calendário.</p>
        </div>
      </main>
    );
  }

  const selectDay = (d: ISODate) => {
    setDay(d);
    setCalMonth(monthOf(d));
  };

  const versions = shownDay ? versionsOnDay(data.versions, shownDay) : [];
  const minMonth = monthOf(days[days.length - 1]);
  const maxMonth = [monthOf(today), monthOf(days[0])].sort().reverse()[0];

  const askDelete = async (v: WeekVersion) => {
    const list = versionsOfWeek(data.versions, v.weekStart);
    const latest = isLatestVersion(data.versions, v);
    const previous = list[list.length - 2];
    const body =
      list.length === 1
        ? 'É a única anotação desta semana. A semana deixa de contar no resumo mensal e nos rankings.'
        : latest
          ? `A anotação de ${fmtDayShort(previous.recordedOn)} volta a ser a versão usada nos cálculos.`
          : 'Ela sai do histórico. Os cálculos não mudam, porque usam a versão mais recente.';
    const ok = await confirm({ title: `Excluir a anotação de ${fmtDayShort(v.recordedOn)}?`, body, confirmLabel: 'Excluir esta versão', danger: true });
    if (!ok) return;
    if (await app.removeVersion(v.id)) app.toast('Versão excluída.');
  };

  return (
    <main className="screen">
      <div className="screen-head">
        <div>
          <h1 className="screen-title">Histórico</h1>
          <p className="screen-sub">Escolha um dia em que você anotou para rever exatamente o que foi salvo naquele dia.</p>
        </div>
      </div>

      <Calendar
        month={calMonth}
        onMonthChange={setCalMonth}
        marked={new Set(days)}
        selected={shownDay}
        today={today}
        onSelect={selectDay}
        minMonth={minMonth}
        maxMonth={maxMonth}
      />

      <section className="section" aria-label="Dias com anotação">
        <h2 className="section-title">Dias com anotação</h2>
        <div className="chips">
          {days.map((d) => (
            <button key={d} type="button" className={`chip${d === shownDay ? ' chip-accent' : ''}`} aria-pressed={d === shownDay} onClick={() => selectDay(d)}>
              {fmtDayMedium(d)}
            </button>
          ))}
        </div>
      </section>

      {shownDay && (
        <section className="section" aria-live="polite">
          <h2 className="section-title">{capitalize(fmtDayLong(shownDay))}</h2>
          <p className="muted small">
            {versions.length === 1 ? '1 anotação feita neste dia.' : `${versions.length} anotações feitas neste dia.`} Os dados abaixo são exatamente os que ficaram salvos.
          </p>
          {versions.map((v) => (
            <VersionCard key={v.id} version={v} onDelete={() => askDelete(v)} onDay={selectDay} />
          ))}
        </section>
      )}
      {confirmNode}
    </main>
  );
}

function Stat({ label, value, missing = 'não informado' }: { label: string; value: number | string | null; missing?: string }) {
  return (
    <div className="kv">
      <span>{label}</span>
      {value === null ? <strong className="na">{missing}</strong> : <strong>{typeof value === 'number' ? fmtInt(value) : value}</strong>}
    </div>
  );
}

function VersionCard({ version: v, onDelete, onDay }: { version: WeekVersion; onDelete: () => void; onDay: (d: ISODate) => void }) {
  const app = useApp();
  const { data } = app;
  const pos = versionPosition(data.versions, v);
  const latest = isLatestVersion(data.versions, v);
  const siblings = versionsOfWeek(data.versions, v.weekStart);
  const updatedLater = v.updatedAt !== v.createdAt && !v.correctedAt;
  const standing = myStanding(v);
  const standingText = standing.kind === 'in' ? `${standing.position}º` : null;
  const standingMissing = standing.kind === 'out' ? 'fora do top 10' : standing.kind === 'unknown' ? 'sem minutos' : 'não informado';
  return (
    <article className="version" aria-label={`Anotação da semana ${fmtPeriod(v.weekStart)}`}>
      <div className="version-head">
        <h3>{fmtPeriod(v.weekStart)}</h3>
        <p className="faint small">
          Semana {isoWeekNumber(v.weekStart).week} · anotada às {fmtTime(v.createdAt)}
          {updatedLater ? `, atualizada às ${fmtTime(v.updatedAt)}` : ''}
        </p>
        <div className="chips">
          {latest ? (
            <span className="chip chip-accent">
              <Icon name="check" size={14} /> Versão mais recente · usada nos cálculos
            </span>
          ) : (
            <span className="chip chip-warn">Versão antiga · substituída em {pos.next ? fmtDayShort(pos.next.recordedOn) : '—'}</span>
          )}
          {pos.count > 1 && (
            <span className="chip">
              Versão {pos.number} de {pos.count}
            </span>
          )}
          {v.correctedAt && <span className="chip">Corrigida em {fmtDayShort(toLocalDay(v.correctedAt))}</span>}
        </div>
        {siblings.length > 1 && (
          <div className="chips" aria-label="Outras anotações desta semana">
            <span className="faint small" style={{ alignSelf: 'center' }}>
              Anotações desta semana:
            </span>
            {siblings.map((s) => (
              <button key={s.id} type="button" className={`chip${s.id === v.id ? ' chip-accent' : ''}`} onClick={() => onDay(s.recordedOn)} aria-current={s.id === v.id}>
                {fmtDayShort(s.recordedOn)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="kv-grid">
        <Stat label="Minutos ouvidos" value={v.minutes} />
        <Stat label="Posição entre amigos" value={standingText} missing={standingMissing} />
      </div>

      <details className="fold" open>
        <summary>Artista e música em 1º</summary>
        <TopOneList content={v} images={data.images} />
      </details>
      <details className="fold" open>
        <summary>Minutos entre amigos</summary>
        <FriendsList content={v} images={data.images} />
        {standingNote(v) && <p className="faint small">{standingNote(v)}</p>}
      </details>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            app.setFormTarget({ mode: 'correct', versionId: v.id });
            navigate('anotar');
          }}
        >
          <Icon name="edit" size={16} /> Corrigir este registro
        </button>
        {latest && (
          <button
            type="button"
            className="btn btn-sm btn-outline"
            onClick={() => {
              app.setSelectedWeek(v.weekStart);
              navigate('minha-semana');
            }}
          >
            Ver em Minha semana
          </button>
        )}
        <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>
          <Icon name="trash" size={16} /> Excluir
        </button>
      </div>
    </article>
  );
}

function toLocalDay(isoDateTime: string): ISODate {
  const d = new Date(isoDateTime);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
