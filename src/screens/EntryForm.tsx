import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addDays, isoWeekNumber, mondayOf, weekTiming } from '../domain/dates';
import { fmtDayLong, fmtDayShort, fmtInt, fmtPeriod, fmtPeriodShort, fmtTime } from '../domain/format';
import { artistKey, formatArtistList, friendKey, normalizeText, parseArtistList } from '../domain/identity';
import { suggestArtists, suggestFriends, suggestTracks } from '../domain/library';
import { contentEquals, contentIsEmpty, contentOf, filledFriends, friendHasData, isOwnRow, myStanding, planSave, sanitizeContent, versionPosition } from '../domain/records';
import type { ArtistEntry, FriendEntry, ISODate, MeEntry, TrackEntry, WeekContent, WeekVersion } from '../domain/types';
import { FRIENDS_SIZE, emptyContent, emptyFriend } from '../domain/types';
import { Autocomplete, type Suggestion } from '../components/Autocomplete';
import { Icon } from '../components/Icon';
import { Artwork, Notice, NumberInput, Sheet, Stepper } from '../components/ui';
import { useApp, type FormTarget } from '../state/AppContext';
import { goBack } from '../state/router';
import { prepareImage } from '../storage/images';
import { loadDraft, saveDraft, type Draft } from '../storage/store';

const sameTrack = (a: { title: string; artists: string[] }, b: { title: string; artists: string[] }) => {
  if (normalizeText(a.title) !== normalizeText(b.title)) return false;
  if (!a.artists.length || !b.artists.length) return true;
  const set = new Set(a.artists.map(normalizeText));
  return b.artists.some((n) => set.has(normalizeText(n)));
};

export function EntryForm() {
  const { ready, formTarget, data, today } = useApp();
  if (!ready) return <div className="loading">Carregando…</div>;
  const target: FormTarget = formTarget ?? { mode: 'annotate', weekStart: mondayOf(today) };
  if (target.mode === 'correct') {
    const version = data.versions.find((v) => v.id === target.versionId);
    if (!version) {
      return (
        <main className="screen">
          <Notice kind="warn">
            <p>Este registro não existe mais (pode ter sido excluído).</p>
            <div className="btn-row">
              <button type="button" className="btn btn-sm" onClick={() => goBack('historico')}>
                Voltar
              </button>
            </div>
          </Notice>
        </main>
      );
    }
    return <FormBody key={`c-${version.id}`} target={target} correcting={version} />;
  }
  return <FormBody key={`a-${target.weekStart}`} target={target} correcting={null} />;
}

function FormBody({ target, correcting }: { target: FormTarget; correcting: WeekVersion | null }) {
  const app = useApp();
  const { data, latest, library, today, toast } = app;
  const currentWeek = mondayOf(today);
  const initialWeek = correcting ? correcting.weekStart : target.mode === 'annotate' ? mondayOf(target.weekStart) : currentWeek;
  /** Seu nome e sua foto passam de uma semana para a outra: anotação sem eles recebe os mais recentes. */
  const withMe = (c: WeekContent): WeekContent => (c.me.name || c.me.photo ? c : { ...c, me: { ...library.me } });
  const baseFor = (week: ISODate): WeekContent => {
    const v = latest.get(week);
    return withMe(v ? contentOf(v) : emptyContent());
  };
  const [initial] = useState(() => (correcting ? withMe(contentOf(correcting)) : baseFor(initialWeek)));
  const [weekStart, setWeekStart] = useState(initialWeek);
  const [content, setContent] = useState<WeekContent>(initial);
  const [artistsText, setArtistsText] = useState(() => formatArtistList(initial.topTrack.artists));
  const [images, setImages] = useState<Record<string, string>>({});
  const [base, setBase] = useState({ week: initialWeek, content: initial });
  const [restored, setRestored] = useState<string | null>(null);
  const [otherDraft, setOtherDraft] = useState<Draft | null>(null);
  const [switchOffer, setSwitchOffer] = useState<ISODate | null>(null);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const draftReady = useRef(false);
  const container = useRef<HTMLDivElement>(null);

  const knownNames = useMemo(() => library.artists.map((a) => a.name), [library]);
  const imgSrc = (id: string | null) => (id ? (images[id] ?? data.images[id] ?? null) : null);
  const dirty = weekStart !== base.week || !contentEquals(content, base.content);

  const applyContent = (c: WeekContent) => {
    setContent(c);
    setArtistsText(formatArtistList(c.topTrack.artists));
  };

  // rascunho guardado neste aparelho
  useEffect(() => {
    const kv = app.kv;
    if (!kv) return;
    let alive = true;
    loadDraft(kv, app.ns).then((d) => {
      if (!alive) return;
      if (d) {
        const sameCorrection = correcting && d.mode === 'correct' && d.versionId === correcting.id;
        const sameWeek = !correcting && d.mode === 'annotate' && d.weekStart === initialWeek;
        if (sameCorrection || sameWeek) {
          setWeekStart(d.weekStart);
          applyContent(sanitizeContent(d.content));
          setImages(d.images ?? {});
          setRestored(d.savedAt);
        } else {
          setOtherDraft(d);
        }
      }
      draftReady.current = true;
    });
    return () => {
      alive = false;
    };
  }, []);

  const usedImages = (c: WeekContent) => {
    const out: Record<string, string> = {};
    const ids = [c.topArtist.photo, c.topTrack.cover, c.me.photo, ...c.friends.map((f) => f.photo)];
    for (const id of ids) if (id && images[id]) out[id] = images[id];
    return out;
  };

  const draftNow = (): Draft => ({
    mode: correcting ? 'correct' : 'annotate',
    versionId: correcting?.id ?? null,
    weekStart,
    content,
    images: usedImages(content),
    savedAt: new Date().toISOString(),
  });

  useEffect(() => {
    if (!draftReady.current || !app.kv || !dirty) return;
    const kv = app.kv;
    const t = window.setTimeout(() => void saveDraft(kv, app.ns, draftNow()), 400);
    return () => window.clearTimeout(t);
  }, [content, weekStart, images, dirty]);

  // ---------- semana ----------
  const changeWeek = (w: ISODate) => {
    if (w > currentWeek) return;
    if (correcting) {
      setWeekStart(w);
      return;
    }
    if (contentEquals(content, base.content)) {
      const c = baseFor(w);
      setWeekStart(w);
      applyContent(c);
      setBase({ week: w, content: c });
      setSwitchOffer(null);
    } else {
      setWeekStart(w);
      setSwitchOffer(latest.has(w) ? w : null);
    }
  };

  const plan = correcting ? null : planSave(data.versions, weekStart, today);
  const correctionPos = correcting ? versionPosition(data.versions, correcting) : null;

  // ---------- edição ----------
  const updateArtist = (patch: Partial<ArtistEntry>) => setContent((c) => ({ ...c, topArtist: { ...c.topArtist, ...patch } }));
  const updateTrack = (patch: Partial<TrackEntry>) => setContent((c) => ({ ...c, topTrack: { ...c.topTrack, ...patch } }));
  const changeArtistsText = (text: string) => {
    setArtistsText(text);
    updateTrack({ artists: parseArtistList(text, knownNames) });
  };
  const updateFriend = (i: number, patch: Partial<FriendEntry>) =>
    setContent((c) => ({ ...c, friends: c.friends.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  const updateMe = (patch: Partial<MeEntry>) => setContent((c) => ({ ...c, me: { ...c.me, ...patch } }));

  const pickImage = async (file: File | undefined): Promise<string | null> => {
    if (!file) return null;
    try {
      const { id, dataUrl } = await prepareImage(file);
      setImages((m) => ({ ...m, [id]: dataUrl }));
      return id;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível usar esta imagem.', 'error');
      return null;
    }
  };

  // ---------- avisos (não impedem salvar) ----------
  const a = content.topArtist;
  const t = content.topTrack;
  const artistWarning = !a.name && a.photo ? 'Sem nome: o artista conta como não informado.' : null;
  const trackWarning = !t.title && (t.cover || t.streams !== null || t.artists.length) ? 'Sem título: a música conta como não informada.' : null;
  const friendWarnings = content.friends.map((f, i) => {
    if (!f.name) return f.photo || f.minutes !== null ? 'Sem nome: esta linha não entra no ranking.' : null;
    if (isOwnRow(content, f)) return 'Esse é você: você já entra sozinho no ranking, com os seus minutos. Esta linha não conta.';
    const key = friendKey(f);
    if (content.friends.findIndex((x) => friendKey(x) === key) !== i) return 'Repetido: este amigo já está anotado acima.';
    return null;
  });
  // mostra as linhas preenchidas e mais uma vazia (no mínimo 3), até 10
  let lastFriend = -1;
  content.friends.forEach((f, i) => friendHasData(f) && (lastFriend = i));
  const visibleFriends = Math.min(FRIENDS_SIZE, Math.max(3, lastFriend + 2));
  const standing = myStanding(content);
  const meStatus =
    content.minutes === null
      ? 'Seus minutos vêm de "Minutos ouvidos". Preencha lá em cima para entrar no ranking.'
      : standing.kind === 'in'
        ? `${fmtInt(content.minutes)} min · ${standing.position}º lugar no top 10`
        : standing.kind === 'out'
          ? `${fmtInt(content.minutes)} min · fora do top 10 nesta semana`
          : `${fmtInt(content.minutes)} min · sua posição aparece quando você anotar os minutos dos amigos`;

  // ---------- sugestões ----------
  const artistItems: Suggestion[] = suggestArtists(library, a.name, 6)
    .filter((s) => (s.key === artistKey(a.name) ? Boolean(s.photo && s.photo !== a.photo) : true))
    .map((s) => ({
      key: s.key,
      label: s.name,
      sub: `${s.count} ${s.count === 1 ? 'vez' : 'vezes'} nas suas anotações${s.photo ? ' · com foto' : ''}`,
      art: <Artwork kind="artist" src={imgSrc(s.photo)} name={s.name} size={32} />,
    }));
  const titleItems: Suggestion[] = suggestTracks(library, t.title, 5)
    .filter((s) => !(normalizeText(s.title) === normalizeText(t.title) && formatArtistList(s.artists) === formatArtistList(t.artists) && (!s.cover || s.cover === t.cover)))
    .map((s) => ({
      key: s.key,
      label: s.title,
      sub: s.artists.length ? formatArtistList(s.artists) : 'artistas não informados',
      art: <Artwork kind="track" src={imgSrc(s.cover)} name={s.title} size={32} />,
    }));
  const segs = artistsText.split(',');
  const lastSeg = segs[segs.length - 1].trim();
  const otherSegs = new Set(segs.slice(0, -1).map(normalizeText));
  const trackArtistItems: Suggestion[] = (lastSeg ? suggestArtists(library, lastSeg, 5).filter((s) => !otherSegs.has(s.key) && s.key !== normalizeText(lastSeg)) : []).map((s) => ({
    key: s.key,
    label: s.name,
    art: <Artwork kind="artist" src={imgSrc(s.photo)} name={s.name} size={28} />,
  }));
  const friendItems = (i: number, f: FriendEntry): Suggestion[] => {
    const items: Suggestion[] = [];
    for (const s of suggestFriends(library, f.name, 6)) {
      if (s.key === friendKey(f)) {
        if (!s.photo || s.photo === f.photo) continue;
      } else if (content.friends.some((x, j) => j !== i && friendKey(x) === s.key)) continue;
      items.push({
        key: s.key,
        label: s.name,
        sub: `${s.count} ${s.count === 1 ? 'semana' : 'semanas'} no ranking${s.photo ? ' · com foto' : ''}`,
        art: <Artwork kind="person" src={imgSrc(s.photo)} name={s.name} size={32} />,
      });
    }
    return items;
  };

  // ---------- salvar ----------
  const save = async () => {
    if (contentIsEmpty(content)) {
      toast('Preencha pelo menos um campo antes de salvar.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (correcting) {
        const res = await app.correct(correcting.id, content, usedImages(content), weekStart !== correcting.weekStart ? weekStart : undefined);
        if (!res.ok) {
          toast(res.error, 'error');
          return;
        }
        toast('Registro corrigido. Nenhuma versão nova foi criada.');
        app.setSelectedWeek(res.version.weekStart);
      } else {
        const out = await app.saveWeek(weekStart, content, usedImages(content));
        if (!out) return;
        if (out.outcome === 'created-version') {
          toast(`Nova versão salva. A anotação de ${fmtDayShort(plan?.kind === 'new-version' ? plan.latest.recordedOn : today)} continua no histórico.`);
        } else if (out.outcome === 'updated-today') {
          toast('Anotação de hoje atualizada.');
        } else {
          toast('Semana salva.');
        }
        app.setSelectedWeek(weekStart);
      }
      if (app.kv) await saveDraft(app.kv, app.ns, null);
      app.setFormTarget(null);
      goBack('minha-semana');
    } finally {
      setSaving(false);
    }
  };

  const leave = async (draft: 'keep' | 'discard' | 'untouched') => {
    if (app.kv && draft !== 'untouched') await saveDraft(app.kv, app.ns, draft === 'keep' ? draftNow() : null);
    setClosing(false);
    app.setFormTarget(null);
    goBack('minha-semana');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return;
    const el = e.target as HTMLElement;
    if (el.tagName !== 'INPUT' || (el as HTMLInputElement).type === 'date') return;
    e.preventDefault();
    const inputs = Array.from(container.current?.querySelectorAll<HTMLInputElement>('input.input:not([type=file]):not([type=date])') ?? []);
    const idx = inputs.indexOf(el as HTMLInputElement);
    if (idx >= 0 && inputs[idx + 1]) inputs[idx + 1].focus();
    else (el as HTMLInputElement).blur();
  };

  const timing = weekTiming(weekStart, today);
  const iso = isoWeekNumber(weekStart);

  return (
    <div ref={container} onKeyDown={onKeyDown}>
      <header className="form-top">
        <div className="form-top-inner">
          <button type="button" className="icon-btn" onClick={() => (dirty ? setClosing(true) : void leave('untouched'))} aria-label="Fechar sem salvar">
            <Icon name="close" />
          </button>
          <h1>{correcting ? 'Corrigir registro' : 'Anotar semana'}</h1>
        </div>
      </header>

      <main className="screen no-tabbar">
        {restored && (
          <Notice>
            <p>Rascunho recuperado (guardado às {fmtTime(restored)}). Ele fica neste aparelho até você salvar.</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={async () => {
                  const c = correcting ? withMe(contentOf(correcting)) : baseFor(initialWeek);
                  setWeekStart(initialWeek);
                  applyContent(c);
                  setBase({ week: initialWeek, content: c });
                  setImages({});
                  setRestored(null);
                  if (app.kv) await saveDraft(app.kv, app.ns, null);
                }}
              >
                Descartar rascunho
              </button>
            </div>
          </Notice>
        )}

        {otherDraft && !restored && (
          <Notice kind="warn">
            <p>
              Você tem um rascunho não salvo {otherDraft.mode === 'correct' ? 'de correção' : ''} da semana {fmtPeriodShort(otherDraft.weekStart)} (guardado às {fmtTime(otherDraft.savedAt)}). Se
              começar a preencher aqui, ele será substituído.
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  const d = otherDraft;
                  setOtherDraft(null);
                  if (d.mode === 'correct' && d.versionId) app.setFormTarget({ mode: 'correct', versionId: d.versionId });
                  else app.setFormTarget({ mode: 'annotate', weekStart: d.weekStart });
                }}
              >
                Continuar rascunho
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={async () => {
                  setOtherDraft(null);
                  if (app.kv) await saveDraft(app.kv, app.ns, null);
                }}
              >
                Descartar
              </button>
            </div>
          </Notice>
        )}

        {app.ns === 'demo' && (
          <Notice>
            <p>Você está na demonstração. O que salvar aqui fica separado das suas anotações reais.</p>
          </Notice>
        )}

        <section className="form-card week-picker" aria-labelledby="f-week-title">
          <div className="form-card-head">
            <h2 id="f-week-title">Semana</h2>
            <span className="faint small">segunda a domingo</span>
          </div>
          <Stepper
            label={fmtPeriod(weekStart)}
            sub={`Semana ${iso.week} de ${iso.year}${timing === 'current' ? ' · em andamento' : ''}`}
            onPrev={() => changeWeek(addDays(weekStart, -7))}
            onNext={() => changeWeek(addDays(weekStart, 7))}
            nextDisabled={weekStart >= currentWeek}
            prevLabel="Semana anterior"
            nextLabel="Próxima semana"
          />
          <div className="field">
            <label className="field-label" htmlFor="f-week-date">
              Ou escolha qualquer dia da semana
            </label>
            <input
              id="f-week-date"
              className="input"
              type="date"
              max={today}
              value={weekStart}
              onChange={(e) => {
                if (e.target.value) changeWeek(mondayOf(e.target.value));
              }}
            />
          </div>
          {correcting ? (
            <Notice>
              <p>
                Corrigindo a anotação feita em <strong>{fmtDayLong(correcting.recordedOn)}</strong>
                {correctionPos && correctionPos.count > 1 ? ` (versão ${correctionPos.number} de ${correctionPos.count} desta semana)` : ''}. A correção altera este registro e
                não cria versão nova.
              </p>
              {weekStart !== correcting.weekStart && <p>O registro será movido da semana {fmtPeriodShort(correcting.weekStart)} para esta.</p>}
            </Notice>
          ) : plan?.kind === 'new-week' ? (
            <p className="faint small">Semana ainda não anotada. Esta será a primeira anotação dela.</p>
          ) : plan?.kind === 'update-today' ? (
            <Notice>
              <p>Você já anotou esta semana hoje. Salvar atualiza a anotação de hoje ({fmtDayShort(today)}).</p>
            </Notice>
          ) : plan?.kind === 'new-version' ? (
            <Notice>
              <p>
                Esta semana foi anotada em <strong>{fmtDayShort(plan.latest.recordedOn)}</strong>. Salvar hoje ({fmtDayShort(today)}) cria a versão {plan.count + 1}; a anterior
                fica guardada no histórico.
                {!switchOffer && ' Os campos já vêm com a última versão: mude só o que mudou.'}
              </p>
            </Notice>
          ) : null}
          {switchOffer && (
            <Notice kind="warn">
              <p>Você trocou de semana depois de digitar. Os dados digitados foram mantidos.</p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const c = baseFor(switchOffer);
                    applyContent(c);
                    setBase({ week: switchOffer, content: c });
                    setSwitchOffer(null);
                  }}
                >
                  Carregar a última anotação desta semana
                </button>
                <button type="button" className="btn btn-sm btn-outline" onClick={() => setSwitchOffer(null)}>
                  Manter o que digitei
                </button>
              </div>
            </Notice>
          )}
        </section>

        <section className="form-card" aria-labelledby="f-min-title">
          <div className="form-card-head">
            <h2 id="f-min-title">Minutos ouvidos</h2>
          </div>
          <div className="input-with-suffix">
            <NumberInput
              id="f-minutes"
              className="input input-num input-big"
              value={content.minutes}
              onChange={(minutes) => setContent((c) => ({ ...c, minutes }))}
              placeholder="0"
              ariaLabel="Minutos ouvidos na semana"
            />
            <span>min</span>
          </div>
          <p className="faint small">Total da semana em "Minutos ouvidos". Deixe vazio se não souber.</p>
        </section>

        <section className="form-card" aria-labelledby="f-art-title">
          <div className="form-card-head">
            <h2 id="f-art-title">Artista mais ouvido</h2>
            <span className="faint small">1º lugar</span>
          </div>
          <p className="faint small">O 1º de "Artistas mais ouvidos". Foto é opcional.</p>
          <div className={`entry entry-single${a.name ? ' filled' : ''}`}>
            <div className="entry-body">
              <div className="entry-line">
                <ArtPicker
                  kind="artist"
                  id="artist-photo"
                  src={imgSrc(a.photo)}
                  name={a.name}
                  pickImage={pickImage}
                  onPicked={(photo) => updateArtist({ photo })}
                  onRemove={() => updateArtist({ photo: null })}
                />
                <Autocomplete
                  id="artist-name"
                  value={a.name}
                  onChange={(name) => updateArtist({ name })}
                  onPick={(key) => {
                    const s = library.artistByKey.get(key);
                    if (s) updateArtist({ name: s.name, photo: s.photo ?? a.photo });
                  }}
                  onBlur={() => {
                    const s = library.artistByKey.get(artistKey(a.name));
                    if (s?.photo && !a.photo) updateArtist({ photo: s.photo });
                  }}
                  suggestions={artistItems}
                  placeholder="Nome do artista"
                  ariaLabel="Nome do artista mais ouvido"
                />
              </div>
              {artistWarning && (
                <p className="field-warn">
                  <Icon name="alert" size={14} /> {artistWarning}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="form-card" aria-labelledby="f-trk-title">
          <div className="form-card-head">
            <h2 id="f-trk-title">Música mais ouvida</h2>
            <span className="faint small">1º lugar</span>
          </div>
          <p className="faint small">O 1º de "Músicas mais ouvidas". Toque num nome já cadastrado para reaproveitar título, artistas e capa.</p>
          <div className={`entry entry-single${t.title ? ' filled' : ''}`}>
            <div className="entry-body">
              <div className="entry-line">
                <ArtPicker
                  kind="track"
                  id="track-cover"
                  src={imgSrc(t.cover)}
                  name={t.title}
                  pickImage={pickImage}
                  onPicked={(cover) => updateTrack({ cover })}
                  onRemove={() => updateTrack({ cover: null })}
                />
                <div className="entry-body" style={{ flex: 1 }}>
                  <Autocomplete
                    id="track-title"
                    value={t.title}
                    onChange={(title) => updateTrack({ title })}
                    onPick={(key) => {
                      const s = library.tracks.find((x) => x.key === key);
                      if (!s) return;
                      updateTrack({ title: s.title, artists: s.artists, cover: s.cover ?? t.cover });
                      setArtistsText(formatArtistList(s.artists));
                    }}
                    onBlur={() => {
                      if (!t.title) return;
                      const matches = library.tracks.filter((x) => normalizeText(x.title) === normalizeText(t.title));
                      const match = t.artists.length ? matches.find((x) => sameTrack(x, t)) : matches.length === 1 ? matches[0] : undefined;
                      if (!match) return;
                      const patch: Partial<TrackEntry> = {};
                      if (!t.artists.length && match.artists.length) {
                        patch.artists = match.artists;
                        setArtistsText(formatArtistList(match.artists));
                      }
                      if (!t.cover && match.cover) patch.cover = match.cover;
                      if (Object.keys(patch).length) updateTrack(patch);
                    }}
                    suggestions={titleItems}
                    placeholder="Título da música"
                    ariaLabel="Título da música mais ouvida"
                    autoCapitalize="sentences"
                  />
                  <Autocomplete
                    id="track-artists"
                    value={artistsText}
                    onChange={changeArtistsText}
                    onPick={(key) => {
                      const s = library.artistByKey.get(key);
                      if (!s) return;
                      const prev = segs
                        .slice(0, -1)
                        .map((x) => x.trim())
                        .filter(Boolean);
                      changeArtistsText([...prev, s.name].join(', ') + ', ');
                    }}
                    suggestions={trackArtistItems}
                    placeholder="Artistas, separados por vírgula"
                    ariaLabel="Artistas da música mais ouvida"
                  />
                  <div className="entry-tools">
                    <label className="num-mini num-wide" htmlFor="track-streams">
                      Streams
                      <NumberInput id="track-streams" value={t.streams} onChange={(streams) => updateTrack({ streams })} max={99_999} placeholder="–" ariaLabel="Streams da música mais ouvida" />
                    </label>
                  </div>
                </div>
              </div>
              {trackWarning && (
                <p className="field-warn">
                  <Icon name="alert" size={14} /> {trackWarning}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="form-card" aria-labelledby="f-friends-title">
          <div className="form-card-head">
            <h2 id="f-friends-title">Minutos entre amigos</h2>
            <span className="faint small tnum">
              {filledFriends(content)}/{FRIENDS_SIZE}
            </span>
          </div>
          <p className="faint small">
            Anote os amigos que aparecem em "Minutos ouvidos" no Spotify, com os minutos de cada um. Você não precisa se colocar na lista: entra sozinho, com o seu nome, a sua
            foto e os seus minutos. O ranking mostra só o top 10.
          </p>
          <div className="me-line">
            <ArtPicker
              kind="person"
              me
              id="me-photo"
              src={imgSrc(content.me.photo)}
              name={content.me.name}
              pickImage={pickImage}
              onPicked={(photo) => updateMe({ photo })}
              onRemove={() => updateMe({ photo: null })}
            />
            <div>
              <label className="field-label" htmlFor="me-name">
                Você no ranking
              </label>
              <input
                id="me-name"
                className="input"
                type="text"
                value={content.me.name}
                onChange={(e) => updateMe({ name: e.target.value })}
                placeholder="Seu nome (vazio = Você)"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
              />
              <span className="faint small" aria-live="polite">
                {meStatus}
              </span>
            </div>
          </div>
          <ol className="entry-list">
            {content.friends.slice(0, visibleFriends).map((f, i) => (
              <FriendRow
                key={i}
                index={i}
                entry={f}
                warning={friendWarnings[i]}
                imgSrc={imgSrc}
                pickImage={pickImage}
                suggestions={friendItems(i, f)}
                onName={(name) => updateFriend(i, { name })}
                onPick={(key) => {
                  const s = library.friendByKey.get(key);
                  if (s) updateFriend(i, { name: s.name, photo: s.photo ?? f.photo });
                }}
                onBlurName={() => {
                  const s = library.friendByKey.get(friendKey(f));
                  if (s?.photo && !f.photo) updateFriend(i, { photo: s.photo });
                }}
                onMinutes={(minutes) => updateFriend(i, { minutes })}
                onPhoto={(photo) => updateFriend(i, { photo })}
                onClear={() => updateFriend(i, emptyFriend())}
              />
            ))}
          </ol>
        </section>

        <p className="faint small">Campos vazios ficam como "não informado". Você pode salvar parcialmente e completar depois.</p>
      </main>

      <div className="savebar">
        <div className="savebar-inner">
          <p className="status" aria-live="polite">
            {correcting
              ? 'Corrige este registro, sem criar versão nova.'
              : plan?.kind === 'new-version'
                ? `Cria a versão ${plan.count + 1} desta semana.`
                : plan?.kind === 'update-today'
                  ? 'Atualiza a anotação de hoje.'
                  : 'Primeira anotação desta semana.'}
            {dirty && ' Rascunho guardado neste aparelho.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            <Icon name="check" size={18} /> {saving ? 'Salvando…' : correcting ? 'Salvar correção' : 'Salvar'}
          </button>
        </div>
      </div>

      {closing && (
        <Sheet title="Sair sem salvar?" onClose={() => setClosing(false)}>
          <p className="muted">O que você digitou ainda não foi salvo na sua máquina do tempo.</p>
          <div className="sheet-actions">
            <button type="button" className="btn btn-block btn-primary" onClick={() => leave('keep')}>
              Sair e guardar rascunho
            </button>
            <button type="button" className="btn btn-block btn-danger" onClick={() => leave('discard')}>
              Descartar o que digitei
            </button>
            <button type="button" className="btn btn-block btn-outline" onClick={() => setClosing(false)}>
              Continuar preenchendo
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function ArtPicker({
  kind,
  me,
  id,
  src,
  name,
  pickImage,
  onPicked,
  onRemove,
}: {
  kind: 'artist' | 'track' | 'person';
  /** Sua foto no ranking de amigos. */
  me?: boolean;
  id: string;
  src: string | null;
  name: string;
  pickImage: (f: File | undefined) => Promise<string | null>;
  onPicked: (id: string) => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const noun = kind === 'track' ? 'capa' : 'foto';
  return (
    <span className="art-pick">
      <button type="button" className="art-btn" onClick={() => ref.current?.click()} aria-label={src ? `Trocar ${noun}` : `Adicionar ${noun} (opcional)`}>
        <Artwork kind={kind} src={src} name={name} size={44} me={me} />
        {!src && (
          <span className="art-add" aria-hidden="true">
            <Icon name="plus" size={11} strokeWidth={3} />
          </span>
        )}
      </button>
      {src && (
        <button type="button" className="art-remove" onClick={onRemove} aria-label={`Remover ${noun}`}>
          <Icon name="close" size={12} strokeWidth={3} />
        </button>
      )}
      <input
        ref={ref}
        id={id}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const picked = await pickImage(e.target.files?.[0]);
          e.target.value = '';
          if (picked) onPicked(picked);
        }}
      />
    </span>
  );
}

function FriendRow({
  index,
  entry,
  warning,
  imgSrc,
  pickImage,
  suggestions,
  onName,
  onPick,
  onBlurName,
  onMinutes,
  onPhoto,
  onClear,
}: {
  index: number;
  entry: FriendEntry;
  warning: string | null;
  imgSrc: (id: string | null) => string | null;
  pickImage: (f: File | undefined) => Promise<string | null>;
  suggestions: Suggestion[];
  onName: (name: string) => void;
  onPick: (key: string) => void;
  onBlurName: () => void;
  onMinutes: (minutes: number | null) => void;
  onPhoto: (photo: string | null) => void;
  onClear: () => void;
}) {
  const n = index + 1;
  return (
    <li className={`entry entry-single${entry.name ? ' filled' : ''}`}>
      <div className="entry-body">
        <div className="entry-line">
          <ArtPicker
            kind="person"
            id={`friend-photo-${index}`}
            src={imgSrc(entry.photo)}
            name={entry.name}
            pickImage={pickImage}
            onPicked={(photo) => onPhoto(photo)}
            onRemove={() => onPhoto(null)}
          />
          <Autocomplete
            id={`friend-name-${index}`}
            value={entry.name}
            onChange={onName}
            onPick={onPick}
            onBlur={onBlurName}
            suggestions={suggestions}
            placeholder="Nome do amigo"
            ariaLabel={`Nome do amigo ${n}`}
            autoCapitalize="none"
          />
        </div>
        <div className="entry-tools">
          <label className="num-mini num-wide" htmlFor={`friend-minutes-${index}`}>
            Minutos
            <NumberInput id={`friend-minutes-${index}`} value={entry.minutes} onChange={onMinutes} max={99_999} placeholder="–" ariaLabel={`Minutos do amigo ${n}`} />
          </label>
          <span className="tool-group">
            <button type="button" className="mini-btn" disabled={!friendHasData(entry)} onClick={onClear} aria-label={`Limpar amigo ${n}`}>
              <Icon name="trash" size={16} />
            </button>
          </span>
        </div>
        {warning && (
          <p className="field-warn">
            <Icon name="alert" size={14} /> {warning}
          </p>
        )}
      </div>
    </li>
  );
}
