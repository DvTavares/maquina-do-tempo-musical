import { compareVersions, referencedImages, sanitizeVersion } from './records';
import type { AppData, WeekVersion } from './types';

export const BACKUP_APP = 'maquina-do-tempo-musical';
/** 1 = Top 10 de artistas e músicas; 2 = 1º lugar + ranking de amigos. Backups do esquema 1 continuam sendo aceitos. */
export const BACKUP_SCHEMA = 2;

export interface BackupFile {
  app: typeof BACKUP_APP;
  schema: number;
  exportedAt: string;
  versions: WeekVersion[];
  images: Record<string, string>;
}

export function buildBackup(data: AppData, now: string): BackupFile {
  const images: Record<string, string> = {};
  for (const id of referencedImages(data.versions)) if (data.images[id]) images[id] = data.images[id];
  return { app: BACKUP_APP, schema: BACKUP_SCHEMA, exportedAt: now, versions: data.versions, images };
}

export function backupFileName(today: string): string {
  return `maquina-do-tempo-musical-backup-${today}.json`;
}

const IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 3_000_000;

export interface ParsedBackup {
  versions: WeekVersion[];
  images: Record<string, string>;
  exportedAt: string | null;
  skipped: number;
}

export type ParseResult = { ok: true; backup: ParsedBackup } | { ok: false; error: string };

/** Mantém no máximo uma versão por semana e por dia de anotação (fica a editada por último). */
function dedupe(versions: WeekVersion[]): { versions: WeekVersion[]; dropped: number } {
  const byId = new Map<string, WeekVersion>();
  for (const v of versions) {
    const cur = byId.get(v.id);
    if (!cur || cur.updatedAt < v.updatedAt) byId.set(v.id, v);
  }
  const bySlot = new Map<string, WeekVersion>();
  for (const v of byId.values()) {
    const slot = `${v.weekStart}|${v.recordedOn}`;
    const cur = bySlot.get(slot);
    if (!cur || cur.updatedAt < v.updatedAt) bySlot.set(slot, v);
  }
  const out = [...bySlot.values()].sort(compareVersions);
  return { versions: out, dropped: versions.length - out.length };
}

export function parseBackup(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'O arquivo não é um JSON válido. Escolha o arquivo exportado pelo site.' };
  }
  if (!json || typeof json !== 'object') return { ok: false, error: 'O arquivo não tem o formato de backup do site.' };
  const obj = json as Record<string, unknown>;
  if (obj.app !== BACKUP_APP) return { ok: false, error: 'Este arquivo não é um backup da Máquina do Tempo Musical.' };
  if (typeof obj.schema !== 'number' || obj.schema > BACKUP_SCHEMA) {
    return { ok: false, error: 'Este backup foi feito por uma versão mais nova do site. Atualize o site e tente de novo.' };
  }
  if (!Array.isArray(obj.versions)) return { ok: false, error: 'O backup não tem a lista de semanas.' };
  const cleaned: WeekVersion[] = [];
  let skipped = 0;
  for (const raw of obj.versions) {
    const v = sanitizeVersion(raw);
    if (v) cleaned.push(v);
    else skipped += 1;
  }
  const { versions, dropped } = dedupe(cleaned);
  const images: Record<string, string> = {};
  if (obj.images && typeof obj.images === 'object') {
    for (const [id, url] of Object.entries(obj.images as Record<string, unknown>)) {
      if (typeof url === 'string' && url.length <= MAX_IMAGE_CHARS && IMAGE_RE.test(url) && id.length <= 80) images[id] = url;
    }
  }
  return {
    ok: true,
    backup: { versions, images, exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null, skipped: skipped + dropped },
  };
}

export interface MergeOutcome {
  data: AppData;
  added: number;
  updated: number;
}

/** Junta o backup aos dados atuais. Em conflito (mesmo registro ou mesma semana no mesmo dia), fica a edição mais recente. */
export function mergeBackup(current: AppData, backup: ParsedBackup): MergeOutcome {
  const currentIds = new Set(current.versions.map((v) => v.id));
  const before = new Map(current.versions.map((v) => [v.id, v.updatedAt] as const));
  const { versions } = dedupe([...current.versions, ...backup.versions]);
  let added = 0;
  let updated = 0;
  for (const v of versions) {
    if (!currentIds.has(v.id)) added += 1;
    else if (before.get(v.id) !== v.updatedAt) updated += 1;
  }
  return { data: { ...current, versions, images: { ...backup.images, ...current.images } }, added, updated };
}

export function replaceWithBackup(current: AppData, backup: ParsedBackup): AppData {
  return { ...current, versions: backup.versions, images: backup.images };
}
