import { addMonths, toISODate, weekdayIndex } from '../domain/dates';
import { capitalize, fmtDayLong, fmtMonth } from '../domain/format';
import type { ISODate, MonthKey } from '../domain/types';
import { Stepper } from './ui';

const WD = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const WD_FULL = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

/** Calendário do mês com destaque nos dias em que houve anotação. */
export function Calendar({
  month,
  onMonthChange,
  marked,
  selected,
  today,
  onSelect,
  minMonth,
  maxMonth,
}: {
  month: MonthKey;
  onMonthChange: (m: MonthKey) => void;
  marked: Set<ISODate>;
  selected: ISODate | null;
  today: ISODate;
  onSelect: (d: ISODate) => void;
  minMonth: MonthKey;
  maxMonth: MonthKey;
}) {
  const [y, m] = month.split('-').map(Number);
  const first = toISODate(new Date(y, m - 1, 1));
  const daysInMonth = new Date(y, m, 0).getDate();
  const lead = weekdayIndex(first);
  const cells: (ISODate | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => toISODate(new Date(y, m - 1, i + 1)))];
  while (cells.length % 7) cells.push(null);
  const count = cells.filter((d) => d && marked.has(d)).length;

  return (
    <div className="cal">
      <Stepper
        label={capitalize(fmtMonth(month))}
        sub={count ? `${count} ${count === 1 ? 'dia com anotação' : 'dias com anotação'}` : 'nenhuma anotação'}
        onPrev={() => onMonthChange(addMonths(month, -1))}
        onNext={() => onMonthChange(addMonths(month, 1))}
        prevDisabled={month <= minMonth}
        nextDisabled={month >= maxMonth}
        prevLabel="Mês anterior"
        nextLabel="Próximo mês"
      />
      <div className="cal-grid" role="grid" aria-label={`Dias de ${fmtMonth(month)}`}>
        {WD.map((w, i) => (
          <span key={i} className="cal-wd" aria-hidden="true" title={WD_FULL[i]}>
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} className="cal-day out" />;
          const has = marked.has(d);
          const cls = ['cal-day', has && 'has', d === selected && 'sel', d === today && 'today'].filter(Boolean).join(' ');
          return (
            <button
              key={d}
              type="button"
              className={cls}
              disabled={!has}
              aria-pressed={d === selected}
              aria-label={`${fmtDayLong(d)}${has ? ' — tem anotação' : ''}`}
              onClick={() => onSelect(d)}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
