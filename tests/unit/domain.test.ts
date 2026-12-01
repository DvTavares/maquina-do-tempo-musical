import { describe, expect, it } from 'vitest';
import {
  addMonths,
  isMonthFinished,
  isoWeekNumber,
  mondayOf,
  monthOfWeek,
  weeksOfMonth,
  weekTiming,
  yearOfWeek,
} from '../../src/domain/dates';
import { fmtPeriod, fmtPeriodShort } from '../../src/domain/format';
import { parseArtistList, TrackResolver, trackRefsFrom } from '../../src/domain/identity';
import {
  annotationDays,
  completeness,
  correctVersion,
  filledFriends,
  friendRanking,
  latestByWeek,
  myFriendPosition,
  myStanding,
  planSave,
  sanitizeContent,
  sanitizeVersion,
  saveAnnotation,
  versionsOfWeek,
  versionsOnDay,
} from '../../src/domain/records';
import {
  aggregateArtists,
  aggregateFriends,
  aggregateTracks,
  artistOrder,
  friendOrder,
  monthSummary,
  rankItems,
  rankWeeksByMinutes,
  trackOrder,
  versionsInScope,
} from '../../src/domain/aggregate';
import { artistLeaderChange, friendVariations, trackLeaderChange } from '../../src/domain/variation';
import { buildBackup, mergeBackup, parseBackup } from '../../src/domain/backup';
import { buildLibrary } from '../../src/domain/library';
import { demoData } from '../../src/domain/demo';
import { emptyContent, emptyData, emptyFriend, type AppData, type WeekContent } from '../../src/domain/types';

/** Amigo: nome, ou [nome, minutos]. Você não entra aqui: entra sozinho no ranking, com os minutos da semana. */
type FriendSpec = string | [string, number | null];

const content = (patch: {
  minutes?: number | null;
  artist?: string;
  track?: [string, string[], number | null];
  /** Seu nome no ranking de amigos. */
  me?: string;
  friends?: FriendSpec[];
}): WeekContent => {
  const c = emptyContent();
  if (patch.minutes !== undefined) c.minutes = patch.minutes;
  if (patch.me) c.me = { name: patch.me, photo: null };
  if (patch.artist) c.topArtist = { name: patch.artist, photo: null };
  if (patch.track) {
    const [title, artists, streams] = patch.track;
    c.topTrack = { title, artists, streams, cover: null };
  }
  patch.friends?.forEach((spec, i) => {
    const [name, minutes] = typeof spec === 'string' ? [spec, null] : spec;
    c.friends[i] = { name, photo: null, minutes };
  });
  return c;
};

const ranking = (c: WeekContent) => friendRanking(c).map((p) => [p.position, p.name, p.minutes]);

const resolverFor = (data: AppData) => new TrackResolver(trackRefsFrom([...latestByWeek(data.versions).values()]));

/** Uma versão gravada pela versão anterior do site (Top 10 de artistas e músicas). */
const legacyVersion = {
  id: 'v-antiga',
  weekStart: '2026-11-30',
  recordedOn: '2026-11-30',
  createdAt: '2026-11-30T19:00:00.000Z',
  updatedAt: '2026-11-30T19:00:00.000Z',
  correctedAt: null,
  minutes: 217,
  artistsTotal: 86,
  tracksTotal: 58,
  topArtists: [
    { name: 'Rudies Flacko', photo: 'img-a', weeksInTop10: 1 },
    { name: 'MC Meno K', photo: null, weeksInTop10: 4 },
  ],
  topTracks: [{ title: 'foto com o bumbum pra lua', artists: ['G.A', 'Supernova Ent'], streams: 5, cover: null, weeksInTop10: 4 }],
};

describe('datas e semanas', () => {
  it('semana vai de segunda a domingo', () => {
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
    expect(mondayOf('2026-12-02')).toBe('2026-11-30');
  });

  it('semana pertence ao mês do domingo que a encerra', () => {
    expect(monthOfWeek('2026-11-30')).toBe('2026-12');
    expect(monthOfWeek('2026-11-23')).toBe('2026-11');
    expect(yearOfWeek('2026-12-28')).toBe(2027);
  });

  it('lista as semanas de cada mês (uma por domingo)', () => {
    expect(weeksOfMonth('2026-12')).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
    expect(weeksOfMonth('2026-11')).toEqual(['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('o mês termina depois do último domingo atribuído a ele', () => {
    expect(isMonthFinished('2026-11', '2026-11-29')).toBe(false);
    expect(isMonthFinished('2026-11', '2026-11-30')).toBe(true);
    expect(isMonthFinished('2026-12', '2026-12-27')).toBe(false);
    expect(isMonthFinished('2026-12', '2026-12-28')).toBe(true);
    expect(weekTiming('2026-11-30', '2026-12-02')).toBe('current');
  });

  it('formata períodos como no Spotify', () => {
    expect(fmtPeriod('2026-11-30', 2026)).toBe('30 de nov. – 6 de dez.');
    expect(fmtPeriodShort('2026-11-30')).toBe('30/11–06/12');
    expect(fmtPeriod('2026-12-28', 2026)).toBe('28 de dez. de 2026 – 3 de jan. de 2027');
    expect(isoWeekNumber('2026-11-30')).toEqual({ week: 49, year: 2026 });
    expect(isoWeekNumber('2026-12-28')).toEqual({ week: 53, year: 2026 });
  });
});

describe('versões por dia de anotação', () => {
  it('mesma semana no mesmo dia atualiza; em outro dia cria nova versão e preserva a anterior', () => {
    let data = emptyData();
    const first = saveAnnotation(data, '2026-11-30', content({ minutes: 217 }), '2026-11-30', '2026-11-30T19:00:00Z');
    expect(first.outcome).toBe('created-week');
    data = first.data;

    const sameDay = saveAnnotation(data, '2026-11-30', content({ minutes: 230 }), '2026-11-30', '2026-11-30T22:00:00Z');
    expect(sameDay.outcome).toBe('updated-today');
    expect(sameDay.data.versions).toHaveLength(1);
    data = sameDay.data;

    expect(planSave(data.versions, '2026-11-30', '2026-12-03').kind).toBe('new-version');
    const otherDay = saveAnnotation(data, '2026-11-30', content({ minutes: 640 }), '2026-12-03', '2026-12-03T12:00:00Z');
    expect(otherDay.outcome).toBe('created-version');
    data = otherDay.data;

    const versions = versionsOfWeek(data.versions, '2026-11-30');
    expect(versions.map((v) => [v.recordedOn, v.minutes])).toEqual([
      ['2026-11-30', 230],
      ['2026-12-03', 640],
    ]);
    expect(latestByWeek(data.versions).get('2026-11-30')?.minutes).toBe(640);
    expect(annotationDays(data.versions)).toEqual(['2026-12-03', '2026-11-30']);
    expect(versionsOnDay(data.versions, '2026-11-30')[0].minutes).toBe(230);
  });

  it('correção altera o registro sem criar versão e mantém o dia da anotação', () => {
    const { data, version } = saveAnnotation(emptyData(), '2026-11-30', content({ minutes: 21 }), '2026-11-30', '2026-11-30T19:00:00Z');
    const fixed = correctVersion(data, version.id, content({ minutes: 217 }), '2026-12-05T10:00:00Z');
    expect(fixed.ok).toBe(true);
    if (!fixed.ok) return;
    expect(fixed.data.versions).toHaveLength(1);
    expect(fixed.version.minutes).toBe(217);
    expect(fixed.version.recordedOn).toBe('2026-11-30');
    expect(fixed.version.correctedAt).toBe('2026-12-05T10:00:00Z');
  });

  it('não deixa mover uma correção para semana que já tem anotação no mesmo dia', () => {
    let data = saveAnnotation(emptyData(), '2026-11-30', content({ minutes: 1 }), '2026-12-07', 't1').data;
    const b = saveAnnotation(data, '2026-12-07', content({ minutes: 2 }), '2026-12-07', 't2');
    data = b.data;
    const moved = correctVersion(data, b.version.id, content({ minutes: 2 }), 't3', '2026-11-30');
    expect(moved.ok).toBe(false);
  });

  it('campo vazio é "não informado" e entra no aviso de anotação parcial', () => {
    const c = completeness(content({ minutes: 217, artist: 'A' }));
    expect(c.complete).toBe(false);
    expect(c.missing).toEqual(['música mais ouvida', 'ranking de amigos']);
    const full = content({ minutes: 1, artist: 'A', track: ['T', [], null], friends: [['Lucas', 10]] });
    expect(completeness(full).complete).toBe(true);
  });
});

describe('formato antigo (Top 10)', () => {
  it('anotações antigas ficam com o 1º lugar, sem total de artistas nem "semanas no Top 10"', () => {
    const v = sanitizeVersion(legacyVersion);
    expect(v).not.toBeNull();
    if (!v) return;
    expect(v.minutes).toBe(217);
    expect(Object.keys(v)).not.toContain('tracksTotal'); // o total de músicas saiu do site
    expect(v.me).toEqual({ name: '', photo: null });
    expect(v.topArtist).toEqual({ name: 'Rudies Flacko', photo: 'img-a' });
    expect(v.topTrack).toEqual({ title: 'foto com o bumbum pra lua', artists: ['G.A', 'Supernova Ent'], streams: 5, cover: null });
    expect(v.friends).toEqual(Array.from({ length: 10 }, emptyFriend));
    expect(Object.keys(v)).not.toContain('artistsTotal');
    expect(Object.keys(v)).not.toContain('topArtists');
  });

  it('backup do formato antigo continua sendo importado', () => {
    const file = { app: 'maquina-do-tempo-musical', schema: 1, exportedAt: '2026-11-30T20:00:00Z', versions: [legacyVersion], images: {} };
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.versions[0].topArtist.name).toBe('Rudies Flacko');
    expect(parseBackup(JSON.stringify({ ...file, schema: 99 })).ok).toBe(false);
  });
});

describe('identidade das faixas', () => {
  const resolver = new TrackResolver([
    { title: 'Mensagem', artists: ['MC Meno K', 'MC Tuto'], when: '2026-11-30' },
    { title: 'mensagem', artists: ['MC Meno K'], when: '2026-11-23' },
    { title: 'Mensagem', artists: ['Outra Banda'], when: '2026-11-16' },
  ]);

  it('mesmo título com artista em comum é a mesma faixa; sem artista em comum é outra', () => {
    const a = resolver.resolve('Mensagem', ['MC Meno K', 'MC Tuto']);
    expect(resolver.resolve('MENSAGEM', ['mc meno k'])).toBe(a);
    expect(resolver.resolve('Mensagem', ['Outra Banda'])).not.toBe(a);
    expect(resolver.displayOf(a)).toEqual({ title: 'Mensagem', artists: ['MC Meno K', 'MC Tuto'] });
  });

  it('artistas separados por vírgula, remontando nomes conhecidos com vírgula', () => {
    expect(parseArtistList('G.A, Supernova Ent,  ')).toEqual(['G.A', 'Supernova Ent']);
    expect(parseArtistList('Tyler, The Creator, Frank Ocean', ['Tyler, The Creator'])).toEqual(['Tyler, The Creator', 'Frank Ocean']);
  });
});

describe('ranking de minutos entre amigos', () => {
  it('você entra sozinho, com os minutos da semana, na posição certa pelos minutos', () => {
    // a tela do Spotify de 23 a 29/11: empate com bacelar, que fica acima
    const c = content({
      minutes: 1198,
      friends: [['bernardo durães', 1299], ['manodobbin', 1474], ['p1trrichslime', 1274], ['Lucas', 1214], ['bacelar', 1198], ['Sem Minutos', null]],
    });
    expect(ranking(c)).toEqual([
      [1, 'manodobbin', 1474],
      [2, 'bernardo durães', 1299],
      [3, 'p1trrichslime', 1274],
      [4, 'Lucas', 1214],
      [5, 'bacelar', 1198],
      [6, 'Você', 1198],
      [7, 'Sem Minutos', null], // sem minutos: fim da lista
    ]);
    expect(myFriendPosition(c)).toBe(6);
    expect(filledFriends(c)).toBe(6);
  });

  it('mostra só o top 10: abaixo dele, você não aparece (nada de 11º)', () => {
    const tenAbove = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((n, i) => [n, 200 - i] as [string, number]);
    const out = content({ minutes: 12, friends: tenAbove });
    expect(friendRanking(out)).toHaveLength(10);
    expect(friendRanking(out).some((p) => p.isMe)).toBe(false);
    expect(myStanding(out)).toEqual({ kind: 'out' });
    expect(myFriendPosition(out)).toBeNull();
    // com você no top 10, quem cairia para 11º sai da lista
    const inside = content({ minutes: 196, friends: tenAbove });
    expect(myStanding(inside)).toEqual({ kind: 'in', position: 6 });
    expect(friendRanking(inside)).toHaveLength(10);
    expect(friendRanking(inside).map((p) => p.name)).not.toContain('J');
  });

  it('seu nome e sua foto aparecem no lugar de "Você"; seu nome numa linha de amigo não duplica você', () => {
    const c = { ...content({ minutes: 1198, friends: [['manodobbin', 1474], ['ana', 1198]] }), me: { name: 'Ana', photo: 'img-eu' } };
    expect(friendRanking(c).map((p) => [p.name, p.isMe, p.photo])).toEqual([
      ['manodobbin', false, null],
      ['Ana', true, 'img-eu'],
    ]);
    expect(filledFriends(c)).toBe(1);
    expect(sanitizeContent({ me: { name: '  Ana ', photo: 'img-eu' } }).me).toEqual({ name: 'Ana', photo: 'img-eu' });
    expect(sanitizeContent({ me: { name: 'Você' } }).me).toEqual({ name: '', photo: null });
  });

  it('o nome escolhido passa para as semanas seguintes e vale nos rankings', () => {
    let data = saveAnnotation(emptyData(), '2026-11-23', content({ minutes: 50, me: 'Ana', friends: [['A', 10]] }), '2026-11-23', 't1').data;
    data = saveAnnotation(data, '2026-11-30', content({ minutes: 60, friends: [['A', 70]] }), '2026-11-30', 't2').data;
    expect(buildLibrary(data.versions).me).toEqual({ name: 'Ana', photo: null });
    expect(aggregateFriends(data.versions).find((f) => f.isMe)?.name).toBe('Ana'); // semana sem nome não apaga o escolhido
  });

  it('sem os seus minutos ou sem minutos dos amigos, não dá para saber sua posição', () => {
    expect(myFriendPosition(content({ friends: [['Lucas', 1214]] }))).toBeNull();
    expect(myFriendPosition(content({ minutes: 90, friends: ['Lucas'] }))).toBeNull();
    expect(friendRanking(content({ minutes: 90 }))).toEqual([]); // sem amigos anotados, não há ranking
  });

  it('"Você" digitado numa linha, ou marcado como você na versão anterior, não vira amigo', () => {
    const c = sanitizeContent({
      minutes: 1198,
      friends: [
        { name: 'manodobbin', photo: null, minutes: 1474, isMe: false },
        { name: 'Você', photo: null, minutes: null, isMe: true },
        { name: 'voce', minutes: 5 },
        { name: 'Lucas', minutes: 1214 },
      ],
    });
    expect(c.friends.slice(0, 3)).toEqual([{ name: 'manodobbin', photo: null, minutes: 1474 }, { name: 'Lucas', photo: null, minutes: 1214 }, emptyFriend()]);
    expect(ranking(c)).toEqual([
      [1, 'manodobbin', 1474],
      [2, 'Lucas', 1214],
      [3, 'Você', 1198],
    ]);
  });

  it('setas pelas posições do ranking (você incluído); "entrou" só quando a semana anterior tinha 10 amigos', () => {
    const prev = content({ minutes: 15, friends: [['A', 30], ['B', 20], ['C', 10]] }); // A, B, Você, C
    const cur = content({ minutes: 35, friends: [['b', 40], ['A', 30], ['Z', 5]] }); // B, Você, A, Z
    expect(friendRanking(cur).map((p) => p.name)).toEqual(['b', 'Você', 'A', 'Z']);
    expect(friendVariations(cur, prev)).toEqual([
      { kind: 'up', by: 1, from: 2 },
      { kind: 'up', by: 1, from: 3 },
      { kind: 'down', by: 2, from: 1 },
      null, // só 3 amigos na semana anterior: não prova que Z entrou
    ]);
    const full = content({ friends: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((n, i) => [n, 100 - i] as [string, number]) });
    expect(friendVariations(content({ friends: [['Z', 1]] }), full)[0]).toEqual({ kind: 'new' });
    expect(friendVariations(cur, null).every((x) => x === null)).toBe(true);
  });
});

describe('1º lugar em relação à semana anterior', () => {
  it('manteve, mudou ou sem comparação', () => {
    const resolver = new TrackResolver([]);
    const prev = content({ artist: 'Rudies Flacko', track: ['Nova Fase', ['DJ Noiskita'], 4] });
    expect(artistLeaderChange(content({ artist: 'rudies flacko' }), prev)).toEqual({ kind: 'kept' });
    expect(artistLeaderChange(content({ artist: 'G.A' }), prev)).toEqual({ kind: 'changed', before: 'Rudies Flacko' });
    expect(artistLeaderChange(content({ artist: 'G.A' }), null)).toBeNull();
    expect(artistLeaderChange(content({}), prev)).toBeNull();
    expect(trackLeaderChange(content({ track: ['nova fase', ['DJ Noiskita'], 1] }), prev, resolver)).toEqual({ kind: 'kept' });
    expect(trackLeaderChange(content({ track: ['Mensagem', ['MC Meno K'], 1] }), prev, resolver)).toEqual({ kind: 'changed', before: 'Nova Fase' });
  });
});

describe('fechamento mensal e rankings', () => {
  // Semana 30/11–06/12 anotada duas vezes (30/11 e 03/12) + semana 07/12–13/12.
  const build = () => {
    let data = emptyData();
    data = saveAnnotation(
      data,
      '2026-11-30',
      content({ minutes: 217, artist: 'Rudies Flacko', track: ['foto com o bumbum pra lua', ['G.A'], 5], friends: [['manodobbin', 300]] }),
      '2026-11-30',
      '2026-11-30T19:00:00Z',
    ).data;
    data = saveAnnotation(
      data,
      '2026-11-30',
      content({ minutes: 900, artist: 'Rudies Flacko', track: ['foto com o bumbum pra lua', ['G.A'], 12], friends: [['manodobbin', 800]] }),
      '2026-12-03',
      '2026-12-03T19:00:00Z',
    ).data;
    data = saveAnnotation(
      data,
      '2026-12-07',
      content({ minutes: 500, artist: 'G.A', track: ['Nova Fase', ['DJ Noiskita'], 6], friends: [['bacelar', 600], ['manodobbin', 700]] }),
      '2026-12-13',
      '2026-12-13T19:00:00Z',
    ).data;
    return data;
  };

  it('usa só a versão mais recente de cada semana e conta cada semana uma vez', () => {
    const data = build();
    const s = monthSummary(data.versions, '2026-12', '2026-12-14', resolverFor(data));
    expect(s.recorded).toBe(2);
    expect(s.expected).toBe(4);
    expect(s.missing).toBe(2);
    expect(s.missingEnded).toBe(0);
    expect(s.missingOpen).toBe(2);
    expect(s.finished).toBe(false);
    expect(s.minutesTotal).toBe(1400);
    expect(s.minutesAverage).toBe(700);
    expect(s.bestMinutes.map((v) => v.weekStart)).toEqual(['2026-11-30']);
    // G.A e Rudies Flacko: 1 semana em 1º cada (empate)
    expect(s.artistNo1.items.map((a) => a.name)).toEqual(['G.A', 'Rudies Flacko']);
    expect(s.artistNo1.value).toBe(1);
    expect(s.trackNo1.items.map((t) => t.title)).toEqual(['foto com o bumbum pra lua', 'Nova Fase']);
    expect(s.trackStreams.items[0].title).toBe('foto com o bumbum pra lua');
    expect(s.trackStreams.value).toBe(12); // não 17 (5 + 12): vale só a versão mais recente
    // amigos: você em 1º na semana 30/11 (versão de 03/12) e manodobbin em 1º em 07/12
    expect(s.friendNo1.items.map((f) => f.name)).toEqual(['manodobbin', 'Você']);
    expect(s.myBest).toEqual({ position: 1, weeks: ['2026-11-30'] });
    expect(s.friendsWeeks).toBe(2);
  });

  it('rankings com empate e semanas que explicam a posição', () => {
    const data = build();
    const scoped = versionsInScope(data.versions, { kind: 'month', month: '2026-12' });
    expect(scoped).toHaveLength(2);
    const artists = rankItems(aggregateArtists(scoped), (a) => a.weeksAtNo1, artistOrder);
    expect(artists.map((r) => [r.item.name, r.rank, r.tied])).toEqual([
      ['G.A', 1, true],
      ['Rudies Flacko', 1, true],
    ]);
    const tracks = rankItems(aggregateTracks(scoped, resolverFor(data)), (t) => t.streams, trackOrder.streams);
    expect(tracks.map((r) => [r.item.title, r.value])).toEqual([
      ['foto com o bumbum pra lua', 12],
      ['Nova Fase', 6],
    ]);
    const friends = rankItems(aggregateFriends(scoped), (f) => f.minutes, friendOrder.minutes);
    expect(friends.map((r) => [r.item.name, r.value])).toEqual([
      ['manodobbin', 1500],
      ['Você', 1400],
      ['bacelar', 600],
    ]);
    const me = aggregateFriends(scoped).find((f) => f.isMe);
    expect(me?.weeks.map((w) => [w.weekStart, w.position, w.value])).toEqual([
      ['2026-12-07', 3, 500],
      ['2026-11-30', 1, 900],
    ]);
    const minutes = rankWeeksByMinutes(scoped);
    expect(minutes.map((r) => [r.item.weekStart, r.rank])).toEqual([
      ['2026-11-30', 1],
      ['2026-12-07', 2],
    ]);
  });

  it('dedupe: o mesmo amigo repetido na lista conta uma vez, na melhor posição', () => {
    const data = saveAnnotation(emptyData(), '2026-11-30', content({ friends: [['Lucas', 10], ['B', 9], ['lucas', 8]] }), '2026-11-30', 't').data;
    const lucas = aggregateFriends(data.versions).find((f) => f.name === 'Lucas');
    expect(lucas?.appearances).toBe(1);
    expect(lucas?.bestPosition).toBe(1);
    expect(lucas?.minutes).toBe(10);
  });
});

describe('backup em JSON', () => {
  it('exporta e importa sem perder nada', () => {
    const data = demoData();
    const file = buildBackup(data, '2026-11-30T20:00:00Z');
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.versions).toEqual(data.versions);
    const merged = mergeBackup(emptyData(), parsed.backup);
    expect(merged.added).toBe(1);
    const again = mergeBackup(merged.data, parsed.backup);
    expect(again.added).toBe(0);
    expect(again.data.versions).toHaveLength(1);
  });

  it('leva junto as fotos usadas, inclusive as dos amigos', () => {
    const c = content({ friends: [['Lucas', 10]] });
    c.friends[0].photo = 'img-amigo';
    const base = { ...emptyData(), images: { 'img-amigo': 'data:image/png;base64,AAAA', 'img-solta': 'data:image/png;base64,BBBB' } };
    const { data } = saveAnnotation(base, '2026-11-30', c, '2026-11-30', 't');
    expect(Object.keys(buildBackup(data, 'agora').images)).toEqual(['img-amigo']);
  });

  it('recusa arquivos que não são backup do site', () => {
    expect(parseBackup('não é json').ok).toBe(false);
    expect(parseBackup('{"app":"outro"}').ok).toBe(false);
  });
});
