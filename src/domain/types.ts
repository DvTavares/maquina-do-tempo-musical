/** Data local no formato AAAA-MM-DD (sem fuso). */
export type ISODate = string;
/** Mês no formato AAAA-MM. */
export type MonthKey = string;

/** Linhas de amigos no formulário. Você não ocupa linha: entra sozinho no ranking com os minutos da semana. */
export const FRIENDS_SIZE = 10;

/** Quantas pessoas o ranking de minutos entre amigos mostra (top 10, como no Spotify). */
export const TOP_FRIENDS = 10;

/** Artista em 1º lugar na semana. Texto vazio ou null = "não informado". */
export interface ArtistEntry {
  name: string;
  /** id da imagem no banco de imagens (ou null). */
  photo: string | null;
}

/** Música em 1º lugar na semana. */
export interface TrackEntry {
  title: string;
  artists: string[];
  streams: number | null;
  cover: string | null;
}

/** Um amigo do ranking de minutos. */
export interface FriendEntry {
  /** Nome como aparece no Spotify. */
  name: string;
  photo: string | null;
  minutes: number | null;
}

/** Como você aparece no ranking de amigos. Nome vazio = "Você". */
export interface MeEntry {
  name: string;
  photo: string | null;
}

/** Conteúdo preenchido de uma semana (o que o formulário edita). */
export interface WeekContent {
  /** Seus minutos na semana. Também são os seus minutos no ranking de amigos. */
  minutes: number | null;
  topArtist: ArtistEntry;
  topTrack: TrackEntry;
  /** Seu nome e sua foto no ranking de amigos (passam de uma semana para a outra no formulário). */
  me: MeEntry;
  /**
   * Amigos anotados, sempre 10 linhas (vazias = não informadas), na ordem em que foram digitados.
   * As posições saem dos minutos: veja `friendRanking`, que também coloca você na lista.
   */
  friends: FriendEntry[];
}

/**
 * Uma versão de anotação. Cada semana pode ter várias versões, no máximo uma por dia de anotação.
 * Nos cálculos vale só a versão mais recente (maior `recordedOn`).
 */
export interface WeekVersion extends WeekContent {
  id: string;
  /** Segunda-feira que abre a semana. */
  weekStart: ISODate;
  /** Dia em que a anotação foi feita. */
  recordedOn: ISODate;
  createdAt: string;
  updatedAt: string;
  /** Preenchido quando a versão foi corrigida depois de salva. */
  correctedAt: string | null;
}

export interface AppData {
  versions: WeekVersion[];
  /** id → data URL (JPEG/PNG/WebP). */
  images: Record<string, string>;
  lastBackupAt: string | null;
}

export const ME_NAME = 'Você';

export const emptyArtist = (): ArtistEntry => ({ name: '', photo: null });
export const emptyTrack = (): TrackEntry => ({ title: '', artists: [], streams: null, cover: null });
export const emptyFriend = (): FriendEntry => ({ name: '', photo: null, minutes: null });

export const emptyMe = (): MeEntry => ({ name: '', photo: null });

export const emptyContent = (): WeekContent => ({
  minutes: null,
  topArtist: emptyArtist(),
  topTrack: emptyTrack(),
  me: emptyMe(),
  friends: Array.from({ length: FRIENDS_SIZE }, emptyFriend),
});

export const emptyData = (): AppData => ({ versions: [], images: {}, lastBackupAt: null });
