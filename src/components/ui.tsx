import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { hashString } from '../storage/images';
import type { LeaderChange, Variation } from '../domain/variation';
import { describeLeaderChange, describeVariation } from '../domain/variation';
import { Icon } from './Icon';

/**
 * Foto redonda (artista ou amigo) ou capa quadrada (música). Sem imagem, mostra iniciais sobre um degradê.
 * `me` = você no ranking de amigos: ícone de pessoa na cor de destaque.
 */
export function Artwork({
  kind,
  src,
  name,
  size,
  fluid,
  me,
}: {
  kind: 'artist' | 'track' | 'person';
  src?: string | null;
  name: string;
  size?: number;
  fluid?: boolean;
  me?: boolean;
}) {
  const shape = `${kind === 'track' ? 'art-square' : 'art-round'}${me ? ' art-me' : ''}`;
  const placeholder = kind === 'track' ? 'image' : kind === 'person' ? 'user' : 'music';
  if (me) name = '';
  const style = fluid ? undefined : { width: size ?? 48, height: size ?? 48 };
  if (src) {
    return (
      <span className={`art ${shape}${fluid ? ' art-fluid' : ''}`} style={style}>
        <img src={src} alt="" loading="lazy" decoding="async" />
      </span>
    );
  }
  const clean = name.trim();
  const words = clean.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2)).toUpperCase();
  const h = parseInt(hashString(clean.toLowerCase() || '?').slice(-4), 36) % 360;
  const bg = `linear-gradient(140deg, hsl(${h} 38% 34%), hsl(${(h + 48) % 360} 42% 17%))`;
  const fontSize = fluid ? 'clamp(20px, 9vw, 44px)' : `${Math.round((size ?? 48) * 0.36)}px`;
  return (
    <span className={`art art-ph ${shape}${fluid ? ' art-fluid' : ''}`} style={{ ...style, background: clean ? bg : undefined, fontSize }} aria-hidden="true">
      {clean ? initials : <Icon name={placeholder} size={Math.round((size ?? 48) * 0.42)} />}
    </span>
  );
}

export function VariationBadge({ v, compact }: { v: Variation; compact?: boolean }) {
  if (!v) return null;
  const label = describeVariation(v);
  if (v.kind === 'new')
    return (
      <span className="var var-new" title={label} aria-label={label}>
        {compact ? 'NOVO' : 'NOVO'}
      </span>
    );
  if (v.kind === 'same')
    return (
      <span className="var var-same" title={label} aria-label={label}>
        <Icon name="equal" size={12} strokeWidth={3} />
      </span>
    );
  return (
    <span className={`var ${v.kind === 'up' ? 'var-up' : 'var-down'}`} title={label} aria-label={label}>
      <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true">
        <path d={v.kind === 'up' ? 'M5 0l5 8H0z' : 'M5 8L0 0h10z'} fill="currentColor" />
      </svg>
      {!compact && v.by}
    </span>
  );
}

/** Texto curto da variação para os cartões ("Subiu 2 posições", "Entrou no ranking"). */
export function VariationChip({ v }: { v: Variation }) {
  if (!v) return null;
  return (
    <span className="var-chip">
      <VariationBadge v={v} compact />
      {describeVariation(v).replace(/ \(era .*\)$/, '')}
    </span>
  );
}

/** 1º lugar comparado com a semana anterior: "Manteve o 1º lugar" ou "Novo no 1º lugar". */
export function LeaderChip({ change }: { change: LeaderChange }) {
  if (!change) return null;
  return (
    <>
      <span className="var-chip">
        {change.kind === 'kept' ? (
          <span className="var var-same" aria-hidden="true">
            <Icon name="equal" size={12} strokeWidth={3} />
          </span>
        ) : (
          <span className="var var-new" aria-hidden="true">
            NOVO
          </span>
        )}
        {describeLeaderChange(change)}
      </span>
      {change.kind === 'changed' && <span className="faint small">Na semana anterior: {change.before}</span>}
    </>
  );
}

export function Sheet({ title, onClose, children, labelledBy }: { title?: string; onClose: () => void; children: ReactNode; labelledBy?: string }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={labelledBy ?? (title ? id : undefined)} tabIndex={-1} ref={ref}>
        {title && <h2 id={id}>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
}

/** Confirmação dentro da página (o navegador de alguns lugares bloqueia confirm()). */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const ask = (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...opts, resolve }));
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const node = state ? (
    <Sheet title={state.title} onClose={() => close(false)}>
      <div className="muted">{state.body}</div>
      <div className="sheet-actions">
        <button type="button" className={`btn btn-block ${state.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>
          {state.confirmLabel}
        </button>
        <button type="button" className="btn btn-block btn-outline" onClick={() => close(false)}>
          Cancelar
        </button>
      </div>
    </Sheet>
  ) : null;
  return [ask, node];
}

/** Campo numérico: aceita só dígitos; vazio = não informado (null). */
export function NumberInput({
  value,
  onChange,
  id,
  className = 'input input-num',
  placeholder,
  ariaLabel,
  max = 9_999_999,
  enterKeyHint = 'next',
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  id?: string;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  max?: number;
  enterKeyHint?: 'next' | 'done';
}) {
  return (
    <input
      id={id}
      className={className}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      enterKeyHint={enterKeyHint}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={value === null ? '' : String(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '');
        if (!digits) return onChange(null);
        onChange(Math.min(max, Number(digits)));
      }}
    />
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'danger'; children: ReactNode }) {
  return (
    <div className={`notice notice-${kind}`} role={kind === 'info' ? undefined : 'status'}>
      <Icon name={kind === 'info' ? 'info' : 'alert'} size={18} />
      <div>{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  small,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  return (
    <div className={`seg${small ? ' seg-sm' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  label,
  sub,
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
  prevLabel,
  nextLabel,
}: {
  label: ReactNode;
  sub?: ReactNode;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
  prevLabel: string;
  nextLabel: string;
}) {
  return (
    <div className="stepper">
      <button type="button" className="icon-btn" onClick={onPrev} disabled={prevDisabled} aria-label={prevLabel}>
        <Icon name="chevronLeft" />
      </button>
      <div className="stepper-label" aria-live="polite">
        {label}
        {sub && <small>{sub}</small>}
      </div>
      <button type="button" className="icon-btn" onClick={onNext} disabled={nextDisabled} aria-label={nextLabel}>
        <Icon name="chevronRight" />
      </button>
    </div>
  );
}
