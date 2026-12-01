import { useEffect, useRef, useState } from 'react';
import { fmtInt } from '../domain/format';

export interface ChartItem {
  key: string;
  label: string;
  /** null = semana sem registro de minutos */
  value: number | null;
  tooltip: string;
  missingLabel?: string;
}

/** Escala com números redondos (passos de 1, 2 ou 5 × 10ⁿ) e cerca de 4 divisões. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 25, 50, 75, 100];
  const raw = max / 4;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const step = Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp);
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(t);
  return ticks;
}

function barPath(x: number, y: number, w: number, base: number, r: number): string {
  const h = base - y;
  const rr = Math.min(r, h, w / 2);
  if (h <= 0) return '';
  return `M${x},${base}L${x},${y + rr}Q${x},${y} ${x + rr},${y}L${x + w - rr},${y}Q${x + w},${y} ${x + w},${y + rr}L${x + w},${base}Z`;
}

/** Barras de minutos por semana. Rótulo só no maior valor; os demais aparecem ao tocar/passar o mouse e na tabela. */
export function MinutesChart({ items, reference, height = 200, ariaLabel }: { items: ChartItem[]; reference?: { value: number; label: string } | null; height?: number; ariaLabel: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () => setWidth(Math.max(240, Math.round(el.getBoundingClientRect().width)));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = items.map((i) => i.value ?? 0);
  const maxValue = Math.max(0, ...values, reference?.value ?? 0);
  const ticks = niceTicks(maxValue);
  const top = ticks[ticks.length - 1];
  const pad = { left: 44, right: 10, top: 26, bottom: 30 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const base = pad.top + plotH;
  const y = (v: number) => base - (v / top) * plotH;
  const band = plotW / Math.max(1, items.length);
  const barW = Math.min(24, band * 0.55);
  const maxIdx = items.reduce((best, it, i) => (it.value !== null && (best < 0 || (it.value ?? 0) > (items[best].value ?? 0)) ? i : best), -1);

  const tip = active !== null ? items[active] : null;
  const tipX = active !== null ? pad.left + band * active + band / 2 : 0;
  const tipY = active !== null && tip?.value !== null && tip ? y(tip.value) - 8 : base - 24;

  return (
    <div className="chart-wrap" ref={wrap} onMouseLeave={() => setActive(null)}>
      <svg className="chart" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} />
            <text className="tick" x={pad.left - 8} y={y(t) + 4} textAnchor="end">
              {fmtInt(t)}
            </text>
          </g>
        ))}
        {reference && reference.value > 0 && (
          <g>
            <line className="ref-line" x1={pad.left} x2={width - pad.right} y1={y(reference.value)} y2={y(reference.value)} />
            <text className="ref-label" x={width - pad.right} y={y(reference.value) - 6} textAnchor="end">
              {reference.label}
            </text>
          </g>
        )}
        {items.map((it, i) => {
          const cx = pad.left + band * i + band / 2;
          const x = cx - barW / 2;
          return (
            <g key={it.key}>
              {it.value !== null ? (
                <path className={`bar${active === i ? ' active' : ''}`} d={barPath(x, y(it.value), barW, base, 4)} />
              ) : (
                <>
                  <line className="missing-mark" x1={cx - 7} x2={cx + 7} y1={base - 4} y2={base - 4} />
                  {it.missingLabel !== '' && (
                    <text className="missing-label" x={cx} y={base - 12} textAnchor="middle">
                      {it.missingLabel ?? 'sem registro'}
                    </text>
                  )}
                </>
              )}
              {i === maxIdx && it.value !== null && active !== i && (
                <text className="bar-value" x={cx} y={y(it.value) - 7} textAnchor="middle">
                  {fmtInt(it.value)}
                </text>
              )}
              <text className="x-label" x={cx} y={base + 18} textAnchor="middle">
                {it.label}
              </text>
              <rect
                className="bar-hit"
                x={pad.left + band * i}
                y={pad.top - 10}
                width={band}
                height={plotH + 10 + pad.bottom}
                tabIndex={0}
                role="button"
                aria-label={`${it.tooltip}: ${it.value !== null ? `${fmtInt(it.value)} minutos` : (it.missingLabel ?? 'sem registro')}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive((a) => (a === i ? null : a))}
                onClick={() => setActive((a) => (a === i ? null : i))}
              />
            </g>
          );
        })}
      </svg>
      {tip && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(tipX, 70), width - 70), top: tipY }}>
          <strong>{tip.value !== null ? `${fmtInt(tip.value)} min` : 'Sem registro'}</strong>
          {tip.tooltip}
        </div>
      )}
    </div>
  );
}
