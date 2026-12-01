import { sanitizeContent } from './records';
import type { AppData } from './types';

// Dados das telas do vídeo de 30/11/2026 ("Estatísticas musicais", semana de 30/11 a 06/12):
// minutos e o 1º lugar de artistas e de músicas.
// O vídeo não mostra o ranking de minutos entre amigos, então ele fica sem anotar.

export const DEMO_WEEK_START = '2026-11-30';

/** Muda quando o formato da demonstração muda, para ela ser montada de novo com os dados atuais. */
export const DEMO_SEED = 2;

export function demoData(): AppData {
  const content = sanitizeContent({
    minutes: 217,
    topArtist: { name: 'Rudies Flacko', photo: null },
    topTrack: { title: 'foto com o bumbum pra lua', artists: ['G.A', 'Supernova Ent'], streams: 5, cover: null },
  });
  return {
    versions: [
      {
        id: 'demo-2026-11-30',
        weekStart: DEMO_WEEK_START,
        recordedOn: '2026-11-30',
        createdAt: '2026-11-30T19:18:38.000Z',
        updatedAt: '2026-11-30T19:18:38.000Z',
        correctedAt: null,
        ...content,
      },
    ],
    images: {},
    lastBackupAt: null,
  };
}
