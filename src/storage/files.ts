// Salvar arquivos: quando o site roda dentro do claude.ai, o download direto é bloqueado e
// o pedido passa pela capacidade "downloads" do visualizador. Fora dele, usa o download normal.

interface DownloadsApi {
  save(req: { filename: string; data: string | Blob }): Promise<{ status: 'saved' | 'delivered' }>;
}

declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}

let downloads: Promise<DownloadsApi | null> | null = null;

/** Prepara a capacidade de download do claude.ai (resolve null fora dele). */
export function warmUpDownloads(): Promise<DownloadsApi | null> {
  if (!downloads) {
    const host = typeof window !== 'undefined' ? window.claude : undefined;
    downloads = host?.use ? host.use('downloads').then((d) => (d as DownloadsApi | null) ?? null).catch(() => null) : Promise.resolve(null);
  }
  return downloads;
}

export const insideClaude = () => typeof window !== 'undefined' && Boolean(window.claude?.use);

export type SaveFileResult = { ok: true } | { ok: false; reason: 'declined' | 'unavailable' };

export async function saveTextFile(filename: string, text: string, mime = 'application/json'): Promise<SaveFileResult> {
  if (insideClaude()) {
    const api = await warmUpDownloads();
    if (!api) return { ok: false, reason: 'unavailable' };
    try {
      await api.save({ filename, data: text });
      return { ok: true };
    } catch (e) {
      const code = (e as { code?: string })?.code;
      return { ok: false, reason: code === 'declined' ? 'declined' : 'unavailable' };
    }
  }
  try {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o arquivo.'));
    reader.readAsText(file);
  });
}
