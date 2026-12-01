import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buildBackup, mergeBackup, replaceWithBackup, type BackupFile, type ParsedBackup } from '../domain/backup';
import { mondayOf, todayISO } from '../domain/dates';
import { buildLibrary, type Library } from '../domain/library';
import { correctVersion, deleteVersion, latestByWeek, latestVersions, saveAnnotation, type CorrectionResult, type SaveOutcome } from '../domain/records';
import type { AppData, ISODate, WeekContent, WeekVersion } from '../domain/types';
import { emptyData } from '../domain/types';
import { openKV, requestPersistence, type KV, type StorageKind } from '../storage/kv';
import { loadData, pruneImages, resetDemo as resetDemoStore, saveData, type Namespace } from '../storage/store';

export type FormTarget = { mode: 'annotate'; weekStart: ISODate } | { mode: 'correct'; versionId: string };

export interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'error';
}

interface AppState {
  ready: boolean;
  kv: KV | null;
  storageKind: StorageKind | null;
  ns: Namespace;
  data: AppData;
  today: ISODate;
  latest: Map<ISODate, WeekVersion>;
  latestList: WeekVersion[];
  library: Library;
  selectedWeek: ISODate | null;
  setSelectedWeek: (w: ISODate | null) => void;
  formTarget: FormTarget | null;
  setFormTarget: (t: FormTarget | null) => void;
  saveWeek: (weekStart: ISODate, content: WeekContent, images: Record<string, string>) => Promise<SaveOutcome | null>;
  correct: (versionId: string, content: WeekContent, images: Record<string, string>, weekStart?: ISODate) => Promise<CorrectionResult>;
  removeVersion: (versionId: string) => Promise<boolean>;
  importBackup: (backup: ParsedBackup, mode: 'merge' | 'replace') => Promise<{ added: number; updated: number } | null>;
  makeBackup: () => BackupFile;
  markBackupDone: () => Promise<void>;
  setNamespace: (ns: Namespace) => void;
  resetDemo: () => Promise<void>;
  toasts: Toast[];
  toast: (text: string, kind?: Toast['kind']) => void;
}

const Ctx = createContext<AppState | null>(null);

const session = {
  get(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch {
      /* conveniência: ignorar */
    }
  },
};

function readJSON<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** "Hoje" acompanha a virada do dia mesmo com o site aberto. */
function useToday(): ISODate {
  const [today, setToday] = useState(() => todayISO());
  useEffect(() => {
    const check = () => setToday(todayISO());
    const timer = window.setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [kv, setKv] = useState<KV | null>(null);
  const [ns, setNs] = useState<Namespace>(() => (session.get('mtm:ns') === 'demo' ? 'demo' : 'real'));
  const [data, setData] = useState<AppData>(emptyData);
  const [ready, setReady] = useState(false);
  const dataRef = useRef<AppData>(data);
  const today = useToday();
  const [selectedWeek, setSelectedWeekState] = useState<ISODate | null>(() => session.get('mtm:week'));
  const [formTarget, setFormTargetState] = useState<FormTarget | null>(() => readJSON<FormTarget>(session.get('mtm:form')));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const channel = useRef<BroadcastChannel | null>(null);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3200);
  }, []);

  const setSelectedWeek = useCallback((w: ISODate | null) => {
    setSelectedWeekState(w);
    session.set('mtm:week', w);
  }, []);

  const setFormTarget = useCallback((t: FormTarget | null) => {
    setFormTargetState(t);
    session.set('mtm:form', t ? JSON.stringify(t) : null);
  }, []);

  // abre o armazenamento uma vez
  useEffect(() => {
    let alive = true;
    openKV().then((store) => alive && setKv(store));
    return () => {
      alive = false;
    };
  }, []);

  // carrega os dados do espaço atual (suas anotações ou demonstração)
  useEffect(() => {
    if (!kv) return;
    let alive = true;
    setReady(false);
    loadData(kv, ns)
      .then((loaded) => {
        if (!alive) return;
        dataRef.current = loaded;
        setData(loaded);
      })
      .catch(() => {
        if (!alive) return;
        toast('Não foi possível ler os dados salvos neste navegador.', 'error');
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [kv, ns, toast]);

  // outra aba salvou: recarrega
  useEffect(() => {
    if (!kv || typeof BroadcastChannel === 'undefined') return;
    let ch: BroadcastChannel;
    try {
      ch = new BroadcastChannel('maquina-do-tempo-musical');
    } catch {
      return;
    }
    channel.current = ch;
    ch.onmessage = (e: MessageEvent<{ ns: Namespace }>) => {
      if (e.data?.ns !== ns) return;
      loadData(kv, ns).then((loaded) => {
        dataRef.current = loaded;
        setData(loaded);
      });
    };
    return () => {
      ch.close();
      channel.current = null;
    };
  }, [kv, ns]);

  const commit = useCallback(
    async (next: AppData): Promise<boolean> => {
      const prev = dataRef.current;
      const pruned = pruneImages(next);
      dataRef.current = pruned;
      setData(pruned);
      if (!kv) return false;
      try {
        await saveData(kv, ns, pruned, prev);
        channel.current?.postMessage({ ns });
        if (ns === 'real') void requestPersistence();
        return true;
      } catch {
        toast('Não foi possível gravar no navegador (espaço cheio ou bloqueado). Exporte um backup para não perder seus dados.', 'error');
        return false;
      }
    },
    [kv, ns, toast],
  );

  const saveWeek = useCallback(
    async (weekStart: ISODate, content: WeekContent, images: Record<string, string>) => {
      const base = { ...dataRef.current, images: { ...dataRef.current.images, ...images } };
      const outcome = saveAnnotation(base, mondayOf(weekStart), content, todayISO(), new Date().toISOString());
      const ok = await commit(outcome.data);
      return ok ? outcome : null;
    },
    [commit],
  );

  const correct = useCallback(
    async (versionId: string, content: WeekContent, images: Record<string, string>, weekStart?: ISODate) => {
      const base = { ...dataRef.current, images: { ...dataRef.current.images, ...images } };
      const result = correctVersion(base, versionId, content, new Date().toISOString(), weekStart);
      if (!result.ok) return result;
      const ok = await commit(result.data);
      return ok ? result : { ok: false as const, error: 'Não foi possível gravar a correção.' };
    },
    [commit],
  );

  const removeVersion = useCallback((versionId: string) => commit(deleteVersion(dataRef.current, versionId)), [commit]);

  const importBackup = useCallback(
    async (backup: ParsedBackup, mode: 'merge' | 'replace') => {
      if (mode === 'replace') {
        const ok = await commit(replaceWithBackup(dataRef.current, backup));
        return ok ? { added: backup.versions.length, updated: 0 } : null;
      }
      const merged = mergeBackup(dataRef.current, backup);
      const ok = await commit(merged.data);
      return ok ? { added: merged.added, updated: merged.updated } : null;
    },
    [commit],
  );

  const makeBackup = useCallback(() => buildBackup(dataRef.current, new Date().toISOString()), []);
  const markBackupDone = useCallback(async () => {
    await commit({ ...dataRef.current, lastBackupAt: new Date().toISOString() });
  }, [commit]);

  const setNamespace = useCallback(
    (next: Namespace) => {
      session.set('mtm:ns', next === 'demo' ? 'demo' : null);
      setSelectedWeek(null);
      setFormTarget(null);
      setNs(next);
    },
    [setFormTarget, setSelectedWeek],
  );

  const resetDemo = useCallback(async () => {
    if (!kv) return;
    const seed = await resetDemoStore(kv);
    dataRef.current = seed;
    setData(seed);
    setSelectedWeek(null);
    channel.current?.postMessage({ ns: 'demo' });
  }, [kv, setSelectedWeek]);

  const latest = useMemo(() => latestByWeek(data.versions), [data.versions]);
  const latestList = useMemo(() => latestVersions(data.versions), [data.versions]);
  const library = useMemo(() => buildLibrary(data.versions), [data.versions]);

  const value: AppState = {
    ready: ready && kv !== null,
    kv,
    storageKind: kv?.kind ?? null,
    ns,
    data,
    today,
    latest,
    latestList,
    library,
    selectedWeek,
    setSelectedWeek,
    formTarget,
    setFormTarget,
    saveWeek,
    correct,
    removeVersion,
    importBackup,
    makeBackup,
    markBackupDone,
    setNamespace,
    resetDemo,
    toasts,
    toast,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp fora do AppProvider');
  return ctx;
}
