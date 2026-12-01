import { DEMO_SEED, demoData } from '../domain/demo';
import { referencedImages, sanitizeVersion } from '../domain/records';
import type { AppData, ISODate, WeekContent, WeekVersion } from '../domain/types';
import type { KV } from './kv';

/** "real" = suas anotações; "demo" = demonstração com os dados do vídeo, guardada à parte. */
export type Namespace = 'real' | 'demo';

interface Meta {
  lastBackupAt: string | null;
}

export interface Draft {
  mode: 'annotate' | 'correct';
  versionId: string | null;
  weekStart: ISODate;
  content: WeekContent;
  /** Fotos escolhidas no formulário que ainda não foram salvas. */
  images: Record<string, string>;
  savedAt: string;
}

const key = {
  versions: (ns: Namespace) => `${ns}:versions`,
  meta: (ns: Namespace) => `${ns}:meta`,
  imagePrefix: (ns: Namespace) => `${ns}:img:`,
  image: (ns: Namespace, id: string) => `${ns}:img:${id}`,
  draft: (ns: Namespace) => `${ns}:draft`,
  seeded: (ns: Namespace) => `${ns}:seeded`,
};

async function readData(kv: KV, ns: Namespace): Promise<AppData> {
  const [versions, meta, imageEntries] = await Promise.all([
    kv.get<unknown[]>(key.versions(ns)),
    kv.get<Meta>(key.meta(ns)),
    kv.entries(key.imagePrefix(ns)),
  ]);
  const images: Record<string, string> = {};
  const prefix = key.imagePrefix(ns);
  for (const [k, v] of imageEntries) if (typeof v === 'string') images[k.slice(prefix.length)] = v;
  // anotações gravadas no formato antigo (Top 10) passam para o formato atual ao abrir
  const clean = Array.isArray(versions) ? versions.map(sanitizeVersion).filter((v): v is WeekVersion => v !== null) : [];
  return { versions: clean, images, lastBackupAt: meta?.lastBackupAt ?? null };
}

export async function loadData(kv: KV, ns: Namespace): Promise<AppData> {
  if (ns === 'demo' && (await kv.get<unknown>(key.seeded(ns))) !== DEMO_SEED) {
    // primeira vez ou demonstração montada num formato antigo: monta de novo
    const current = await readData(kv, ns);
    const seed = demoData();
    await saveData(kv, ns, seed, current);
    await kv.write([[key.seeded(ns), DEMO_SEED]], [key.draft(ns)]);
    return seed;
  }
  return readData(kv, ns);
}

/** Remove imagens que nenhuma versão usa mais. */
export function pruneImages(data: AppData): AppData {
  const used = referencedImages(data.versions);
  const images: Record<string, string> = {};
  for (const id of used) if (data.images[id]) images[id] = data.images[id];
  return { ...data, images };
}

export async function saveData(kv: KV, ns: Namespace, next: AppData, prev: AppData): Promise<void> {
  const puts: [string, unknown][] = [];
  const deletes: string[] = [];
  if (next.versions !== prev.versions) puts.push([key.versions(ns), next.versions]);
  if (next.lastBackupAt !== prev.lastBackupAt || next.versions !== prev.versions) puts.push([key.meta(ns), { lastBackupAt: next.lastBackupAt } satisfies Meta]);
  for (const [id, url] of Object.entries(next.images)) if (prev.images[id] !== url) puts.push([key.image(ns, id), url]);
  for (const id of Object.keys(prev.images)) if (!(id in next.images)) deletes.push(key.image(ns, id));
  if (puts.length || deletes.length) await kv.write(puts, deletes);
}

export async function resetDemo(kv: KV): Promise<AppData> {
  const current = await readData(kv, 'demo');
  const seed = demoData();
  await saveData(kv, 'demo', seed, current);
  await kv.write([[key.seeded('demo'), DEMO_SEED]], [key.draft('demo')]);
  return seed;
}

export async function loadDraft(kv: KV, ns: Namespace): Promise<Draft | null> {
  try {
    return (await kv.get<Draft>(key.draft(ns))) ?? null;
  } catch {
    return null;
  }
}

export async function saveDraft(kv: KV, ns: Namespace, draft: Draft | null): Promise<void> {
  try {
    if (draft) await kv.write([[key.draft(ns), draft]]);
    else await kv.write([], [key.draft(ns)]);
  } catch {
    /* rascunho é conveniência: falhar aqui não pode travar o formulário */
  }
}
