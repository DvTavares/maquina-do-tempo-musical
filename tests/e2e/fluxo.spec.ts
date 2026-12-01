import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Horário de Brasília. O relógio do navegador é controlado para simular anotações em dias diferentes.
const at = (iso: string) => new Date(`${iso}-03:00`);

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAA8klEQVR4nO2Zuw3DMAxEncBzZIjUmSRVRss4qTJEJkkhQIVtGNDdEaRAvtKfM09HC5Z8+Tyey8xcvQtgKQPelAFvyoA3q5Hu/X3bH/y+fvIHiQ0c1r0/K3QiM3Be+uHFEhuad2CoevKuDWwCZBF8FFQCkiEkdaafRnEDquEn1UAD2uoZzZQtZDH8sHLKBEIxbMCufzD9fAlEowx4Uwa8GTZgsa5l9PMlEA3EgF0XAcopE1hsQsA08QS0HmC1rC3UUIXA6LAbW+3Z8CKBHwJNC2F1SAKUbe4ORRFxd7rRK5v1/0DH+puvk3sajUAZ8KYMePMH7wRF3sBbzpEAAAAASUVORK5CYII=',
  'base64',
);

async function openAt(page: Page, iso: string, path = '/') {
  await page.clock.setFixedTime(at(iso));
  await page.goto(path);
  await expect(page.getByText('Máquina do Tempo Musical').first()).toBeVisible();
}

async function tab(page: Page, name: 'Minha semana' | 'Histórico' | 'Resumo mensal' | 'Rankings') {
  await page.getByRole('navigation', { name: 'Seções' }).getByRole('button', { name }).click();
}

const friendsForm = (page: Page) => page.getByRole('region', { name: 'Minutos entre amigos' });

test('cadastrar, atualizar em outro dia, consultar versão antiga e contar a semana uma vez', async ({ page }) => {
  // 1) Quarta, 02/12/2026: primeira anotação da semana 30/11–06/12 (parcial: sem o artista mais ouvido)
  await openAt(page, '2026-12-02T10:00:00');
  await expect(page.getByRole('heading', { name: 'Sua máquina do tempo está vazia' })).toBeVisible();
  await page.getByRole('button', { name: 'Anotar semana' }).click();
  await expect(page.getByRole('heading', { name: 'Anotar semana' })).toBeVisible();
  await expect(page.locator('.stepper-label').first()).toContainText('30 de nov. – 6 de dez.');
  await expect(page.getByText('Semana ainda não anotada')).toBeVisible();
  // o formulário não pede totais de artistas e músicas nem "semanas no Top 10"
  await expect(page.getByText('Total de artistas diferentes')).toHaveCount(0);
  await expect(page.getByText('Total de músicas diferentes')).toHaveCount(0);
  await expect(page.getByText('Semanas', { exact: true })).toHaveCount(0);

  await page.locator('#f-minutes').fill('217');
  await page.locator('#track-title').fill('foto com o bumbum pra lua');
  await page.locator('#track-artists').fill('G.A, Supernova Ent');
  await page.locator('#track-streams').fill('5');
  await page.locator('#friend-name-0').fill('manodobbin');
  await page.locator('#friend-minutes-0').fill('1474');
  await page.locator('#friend-name-1').fill('Lucas');
  await page.locator('#friend-minutes-1').fill('100');
  // você entra sozinho no ranking, com os seus minutos (217)
  await expect(friendsForm(page).locator('.me-line')).toContainText('217 min · 2º lugar no top 10');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  await expect(page.getByText('Semana salva.')).toBeVisible();
  await expect(page.locator('.hero-number')).toHaveText('217');
  await expect(page.getByRole('region', { name: 'Música mais ouvida' })).toContainText('5 streams');
  const friendsCard = page.getByRole('button', { name: /Minutos entre amigos/ });
  await expect(friendsCard.locator('.mini-name')).toHaveText(['manodobbin', 'Você', 'Lucas']);
  await expect(page.getByText('Anotação parcial')).toBeVisible();
  await expect(page.getByText('Falta informar: artista mais ouvido.')).toBeVisible();

  // os dados continuam lá depois de recarregar (salvos no navegador)
  await page.reload();
  await expect(page.locator('.hero-number')).toHaveText('217');

  // 2) Sábado, 05/12/2026: atualizar a mesma semana → nova versão
  await openAt(page, '2026-12-05T21:00:00');
  await page.getByRole('button', { name: 'Atualizar números' }).click();
  await expect(page.getByText('Esta semana foi anotada em 02/12')).toBeVisible();
  await expect(page.getByText('Salvar hoje (05/12) cria a versão 2')).toBeVisible();
  await expect(page.locator('#f-minutes')).toHaveValue('217'); // vem preenchido com a última versão
  await page.locator('#f-minutes').fill('640');
  await page.locator('#artist-name').fill('Rudies Flacko');
  await page.locator('#track-streams').fill('12');
  await expect(page.locator('#friend-name-0')).toHaveValue('manodobbin');
  await page.locator('#friend-minutes-0').fill('600');
  // seu nome e sua foto no lugar de "Você"
  await page.locator('#me-name').fill('Ana');
  await page.locator('#me-photo').setInputFiles({ name: 'eu.png', mimeType: 'image/png', buffer: PNG });
  await expect(friendsForm(page).locator('.me-line img')).toBeVisible();
  await expect(friendsForm(page).locator('.me-line')).toContainText('640 min · 1º lugar no top 10');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Nova versão salva. A anotação de 02/12 continua no histórico.')).toBeVisible();
  await expect(page.locator('.hero-number')).toHaveText('640');
  await expect(page.getByRole('button', { name: /Anotada em 05\/12/ })).toContainText('versão 2 de 2');
  await expect(page.getByText('Anotação parcial')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Artista mais ouvido' })).toContainText('Rudies Flacko');
  await expect(friendsCard.locator('.mini-name')).toHaveText(['Ana', 'manodobbin', 'Lucas']);

  // 3) Histórico: rever exatamente os dados de 02/12
  await tab(page, 'Histórico');
  await page.getByRole('button', { name: /qua\., 2 de dez\./ }).click();
  const old = page.locator('article.version');
  await expect(old).toHaveCount(1);
  await expect(old.locator('.kv').first()).toContainText('217');
  await expect(old.locator('.kv').nth(1)).toContainText('2º');
  await expect(old).toContainText('Versão antiga · substituída em 05/12');
  await expect(old).toContainText('Versão 1 de 2');
  await expect(old.locator('.top-list').first()).toContainText('Não informado'); // artista ainda não tinha sido anotado
  await expect(old.locator('.top-list').first()).toContainText('5 streams');
  await expect(old.locator('.top-list').nth(1).locator('.top-title')).toHaveText(['manodobbin', 'Você', 'Lucas']);
  await expect(old.locator('.top-list').nth(1).locator('.top-value')).toHaveText(['1.474 min', '217 min', '100 min']);

  await page.getByRole('button', { name: /sáb\., 5 de dez\./ }).click();
  const fresh = page.locator('article.version');
  await expect(fresh.locator('.kv').first()).toContainText('640');
  await expect(fresh).toContainText('Versão mais recente · usada nos cálculos');
  await expect(fresh.locator('.top-list').first()).toContainText('12 streams');
  await expect(fresh.locator('.top-list').nth(1).locator('.top-title')).toHaveText(['Ana', 'manodobbin', 'Lucas']);
  await expect(fresh.locator('.top-list').nth(1).locator('.top-value')).toHaveText(['640 min', '600 min', '100 min']);
  await expect(fresh.locator('.top-item.is-me .art img')).toBeVisible(); // sua foto

  // 4) Resumo mensal: dezembro conta a semana uma única vez (versão de 05/12)
  await tab(page, 'Resumo mensal');
  await expect(page.locator('.stepper-label').first()).toContainText('Dezembro de 2026');
  await expect(page.getByText('Parcial do mês').first()).toBeVisible();
  await expect(page.getByText('1 de 4 semanas registradas')).toBeVisible();
  await expect(page.getByText('Faltam registrar 3 semanas')).toBeVisible();
  await expect(page.locator('.stat .hero-number')).toHaveText('640'); // não 857 (217 + 640)
  await expect(page.getByText('Média de 640 min por semana registrada')).toBeVisible();
  await expect(page.locator('button.slot', { hasText: '30/11–06/12' })).toContainText('entrou na conta (anotada em 05/12)');
  await expect(page.locator('.highlight', { hasText: 'Música com mais streams registrados' })).toContainText('12 streams registrados');
  await expect(page.locator('.highlight', { hasText: 'Artista que mais vezes ficou em 1º' })).toContainText('Rudies Flacko');
  await expect(page.locator('.highlight', { hasText: 'Quem mais vezes ficou em 1º entre amigos' })).toContainText('Ana');
  await expect(page.locator('.highlight', { hasText: 'Sua melhor posição entre amigos' })).toContainText('1º lugar');

  // 5) Rankings: mês, ano e histórico completo baseados em 1 semana
  await tab(page, 'Rankings');
  for (const scope of ['Mês', 'Ano', 'Histórico completo']) {
    await page.getByRole('group', { name: 'Período' }).getByRole('button', { name: scope }).click();
    await expect(page.getByText(/Baseado em 1 semana anotada/)).toBeVisible();
  }
  const category = page.getByRole('group', { name: 'Categoria' });
  await category.getByRole('button', { name: 'Minutos' }).click();
  await expect(page.locator('.rank-item')).toHaveCount(1);
  await expect(page.locator('.rank-item').first()).toContainText('640');

  await category.getByRole('button', { name: 'Artistas' }).click();
  await expect(page.locator('.rank-item')).toHaveCount(1);
  await expect(page.locator('.rank-item').first()).toContainText('Rudies Flacko');
  await expect(page.locator('.rank-item').first()).toContainText('1semana em 1º');

  await category.getByRole('button', { name: 'Músicas' }).click();
  const first = page.locator('.rank-item').first();
  await expect(first).toContainText('foto com o bumbum pra lua');
  await expect(first).toContainText('G.A, Supernova Ent');
  await expect(first.locator('.rank-value')).toContainText('semana em 1º');
  await page.getByRole('button', { name: 'Streams registrados' }).click();
  await expect(first.locator('.rank-value strong')).toHaveText('12'); // não 17 (5 + 12)
  await first.getByRole('button').first().click();
  await expect(page.locator('.rank-detail .hit')).toHaveCount(1);
  await expect(page.locator('.rank-detail')).toContainText('12 streams');

  await category.getByRole('button', { name: 'Amigos' }).click();
  await expect(page.locator('.rank-list').first().locator('.rank-item')).toHaveCount(1);
  await expect(page.locator('.rank-item').first()).toContainText('Ana');
  await expect(page.locator('.rank-item').first()).toContainText('1semana em 1º');
  await page.getByRole('button', { name: 'Minutos somados' }).click();
  await expect(page.locator('.rank-item .top-title')).toHaveText(['Ana', 'manodobbin', 'Lucas']);
  await expect(page.locator('.rank-item').first().locator('.rank-value strong')).toHaveText('640');

  // 6) Corrigir um erro sem criar versão nova
  await tab(page, 'Histórico');
  await page.getByRole('button', { name: /sáb\., 5 de dez\./ }).click();
  await page.getByRole('button', { name: 'Corrigir este registro' }).click();
  await expect(page.getByRole('heading', { name: 'Corrigir registro' })).toBeVisible();
  await expect(page.getByText('não cria versão nova')).toBeVisible();
  await page.locator('#f-minutes').fill('641');
  await page.getByRole('button', { name: 'Salvar correção' }).click();
  await expect(page.getByText('Registro corrigido. Nenhuma versão nova foi criada.')).toBeVisible();
  await expect(page.locator('article.version .kv').first()).toContainText('641');
  await expect(page.locator('article.version')).toContainText('Corrigida em 05/12');
  await expect(page.locator('article.version')).toContainText('Versão 2 de 2');
  await expect(page.locator('.chips').first().getByRole('button')).toHaveCount(2); // continuam 2 dias de anotação
});

test('mesma semana no mesmo dia atualiza a anotação de hoje (sem nova versão)', async ({ page }) => {
  await openAt(page, '2026-12-02T10:00:00');
  await page.getByRole('button', { name: 'Anotar semana' }).click();
  await page.locator('#f-minutes').fill('100');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Semana salva.')).toBeVisible();
  await expect(page.getByText('Anotação parcial')).toBeVisible();
  await expect(page.getByText('Falta informar: artista mais ouvido, música mais ouvida, ranking de amigos.')).toBeVisible();
  await page.getByRole('button', { name: 'Atualizar números' }).click();
  await expect(page.getByText('Você já anotou esta semana hoje')).toBeVisible();
  await page.locator('#f-minutes').fill('150');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Anotação de hoje atualizada.')).toBeVisible();
  await tab(page, 'Histórico');
  await expect(page.locator('article.version')).toHaveCount(1);
  await expect(page.locator('article.version')).not.toContainText('Versão 1 de');
  await expect(page.locator('article.version .kv').first()).toContainText('150');
});

test('demonstração separada com os dados do vídeo', async ({ page }) => {
  await openAt(page, '2026-11-30T16:30:00');
  await page.getByRole('button', { name: /Ver demonstração/ }).click();
  await expect(page.locator('.demo-banner')).toContainText('Demonstração com os dados do vídeo');
  await expect(page.getByRole('heading', { name: 'Esta semana' })).toBeVisible();
  await expect(page.getByText('30 de nov. – 6 de dez.')).toBeVisible();
  await expect(page.locator('.hero-number')).toHaveText('217');
  await expect(page.getByRole('region', { name: 'Artista mais ouvido' })).toContainText('Rudies Flacko');
  const song = page.getByRole('region', { name: 'Música mais ouvida' });
  await expect(song).toContainText('foto com o bumbum pra lua');
  await expect(song).toContainText('5 streams');
  await expect(page.getByText('Músicas diferentes')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Minutos entre amigos/ })).toContainText('Ranking não anotado.');

  await page.getByRole('button', { name: /Minutos ouvidos: 217/ }).click();
  await expect(page.getByRole('heading', { name: 'Você ouviu 217 minutos esta semana.' })).toBeVisible();
  await expect(page.getByText('O ranking de minutos entre amigos não foi anotado nesta semana.')).toBeVisible();
  await page.getByRole('button', { name: 'Voltar' }).click();

  // as anotações reais continuam vazias
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sua máquina do tempo está vazia' })).toBeVisible();
  await expect(page.locator('.demo-banner')).toHaveCount(0);
});

test('backup em JSON: exportar e importar', async ({ page }, info) => {
  await openAt(page, '2026-12-02T10:00:00');
  await page.getByRole('button', { name: 'Anotar semana' }).click();
  await page.locator('#f-minutes').fill('321');
  await page.locator('#artist-name').fill('Rudies Flacko');
  await page.locator('#artist-photo').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('.art-btn img').first()).toBeVisible();
  await page.locator('#friend-name-0').fill('Lucas');
  await page.locator('#friend-minutes-0').fill('1214');
  await page.locator('#me-name').fill('Ana');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Semana salva.')).toBeVisible();

  await page.getByRole('button', { name: /Opções/ }).click();
  await page.getByRole('button', { name: /Exportar backup/ }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Baixar maquina-do-tempo-musical-backup-2026-12-02\.json/ }).click();
  const download = await downloadPromise;
  const file = info.outputPath('backup.json');
  await download.saveAs(file);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  expect(json.app).toBe('maquina-do-tempo-musical');
  expect(json.schema).toBe(2);
  expect(json.versions).toHaveLength(1);
  expect(json.versions[0].minutes).toBe(321);
  expect(json.versions[0].friends[0]).toEqual({ name: 'Lucas', photo: null, minutes: 1214 });
  expect(json.versions[0].me).toEqual({ name: 'Ana', photo: null });
  expect(json.versions[0]).not.toHaveProperty('tracksTotal');
  expect(Object.keys(json.images)).toHaveLength(1);

  // apaga tudo do navegador e importa de volta
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('maquina-do-tempo-musical');
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      }),
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sua máquina do tempo está vazia' })).toBeVisible();

  await page.getByRole('button', { name: /Opções/ }).click();
  await page.getByRole('button', { name: /Importar backup/ }).click();
  await page.locator('#import-file').setInputFiles(file);
  await expect(page.getByText(/com 1 semana \(1 versão\) e 1 imagem/)).toBeVisible();
  await page.getByRole('button', { name: 'Juntar com meus dados' }).click();
  await expect(page.locator('.hero-number')).toHaveText('321');
  await expect(page.locator('.card .art img')).toBeVisible(); // foto voltou junto
  await expect(page.getByRole('button', { name: /Minutos entre amigos/ }).locator('.mini-name')).toHaveText(['Lucas', 'Ana']);
});

test('top 10: abaixo do 10º lugar você não aparece e um aviso explica', async ({ page }) => {
  await openAt(page, '2026-12-02T10:00:00');
  await page.getByRole('button', { name: 'Anotar semana' }).click();
  await page.locator('#f-minutes').fill('12');
  for (let i = 0; i < 10; i++) {
    await page.locator(`#friend-name-${i}`).fill(`Amigo ${i + 1}`);
    await page.locator(`#friend-minutes-${i}`).fill(String(500 - i * 10));
  }
  await expect(friendsForm(page).locator('.me-line')).toContainText('12 min · fora do top 10 nesta semana');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Semana salva.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Minutos entre amigos/ })).toContainText('Você não ficou no top 10 nesta semana.');

  await page.getByRole('button', { name: /Minutos ouvidos: 12/ }).click();
  const list = page.getByRole('list', { name: 'Ranking de minutos entre amigos' });
  await expect(list.locator('.top-item')).toHaveCount(10); // nada de 11º lugar
  await expect(list.locator('.top-item.is-me')).toHaveCount(0);
  await expect(page.getByText('Você não ficou no top 10 nesta semana.')).toBeVisible();

  await tab(page, 'Histórico');
  await expect(page.locator('article.version .kv').nth(1)).toContainText('fora do top 10');
});

test('formulário: rascunho, você entra sozinho no ranking, reaproveitar nomes e fotos', async ({ page }) => {
  await openAt(page, '2026-11-25T12:00:00'); // semana 23/11–29/11
  await page.getByRole('button', { name: 'Anotar semana' }).click();
  await expect(friendsForm(page).locator('.me-line')).toContainText('Preencha lá em cima para entrar no ranking');
  await page.locator('#f-minutes').fill('90');
  await page.locator('#me-name').fill('Ana');
  await page.locator('#me-photo').setInputFiles({ name: 'eu.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('#artist-name').fill('Rudies Flacko');
  await page.locator('#artist-photo').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('#track-title').fill('Nova Fase');
  await page.locator('#track-artists').fill('DJ Noiskita, Mc IG');
  await page.locator('#friend-name-0').fill('bernardo durães');
  await page.locator('#friend-photo-0').setInputFiles({ name: 'amigo.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('#friend-minutes-0').fill('1299');
  await page.locator('#friend-name-1').fill('Amigo X');
  await page.locator('#friend-minutes-1').fill('50');
  await expect(friendsForm(page).locator('.me-line')).toContainText('90 min · 2º lugar no top 10');
  // escrever "Você" ou o seu nome numa linha de amigo não duplica você no ranking
  await page.locator('#friend-name-2').fill('Você');
  await expect(friendsForm(page).getByText('você já entra sozinho no ranking')).toBeVisible();
  await page.locator('#friend-name-2').fill('ana');
  await expect(friendsForm(page).getByText('você já entra sozinho no ranking')).toBeVisible();
  await friendsForm(page).getByRole('button', { name: 'Limpar amigo 3' }).click();
  await expect(friendsForm(page).getByText('você já entra sozinho no ranking')).toHaveCount(0);
  // rascunho sobrevive a um recarregamento no meio do preenchimento
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByText(/Rascunho recuperado/)).toBeVisible();
  await expect(page.locator('#f-minutes')).toHaveValue('90');
  await expect(page.locator('#artist-name')).toHaveValue('Rudies Flacko');
  await expect(page.locator('#friend-name-0')).toHaveValue('bernardo durães');
  await expect(page.locator('#friend-minutes-1')).toHaveValue('50');
  await expect(page.locator('#me-name')).toHaveValue('Ana');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Semana salva.')).toBeVisible();

  // semana seguinte: sugestões reaproveitam nomes e fotos; a ordem sai dos minutos
  await openAt(page, '2026-12-01T12:00:00');
  await page.getByRole('button', { name: 'Anotar semana' }).first().click();
  await page.locator('#artist-name').fill('Rud');
  await page.getByRole('option', { name: /Rudies Flacko/ }).click();
  await expect(page.locator('#artist-name')).toHaveValue('Rudies Flacko');
  await expect(page.getByRole('region', { name: 'Artista mais ouvido' }).locator('.art-btn img')).toBeVisible(); // foto reaproveitada
  await page.locator('#track-title').fill('Nova');
  await page.getByRole('option', { name: /Nova Fase/ }).click();
  await expect(page.locator('#track-artists')).toHaveValue('DJ Noiskita, Mc IG');

  // seu nome e sua foto vêm da semana anterior
  await expect(page.locator('#me-name')).toHaveValue('Ana');
  await expect(friendsForm(page).locator('.me-line img')).toBeVisible();
  await page.locator('#f-minutes').fill('120');
  await page.locator('#friend-name-0').fill('Lucas');
  await page.locator('#friend-minutes-0').fill('1214');
  await page.locator('#friend-name-1').fill('bern');
  await page.getByRole('option', { name: /bernardo durães/ }).click();
  await expect(page.locator('#friend-name-1')).toHaveValue('bernardo durães');
  await expect(friendsForm(page).locator('.entry').nth(1).locator('.art-btn img')).toBeVisible(); // foto reaproveitada
  await page.locator('#friend-minutes-1').fill('1300');
  await expect(friendsForm(page).locator('.me-line')).toContainText('120 min · 3º lugar no top 10');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Semana salva.')).toBeVisible();

  // mesmo 1º lugar da semana anterior
  await expect(page.getByRole('region', { name: 'Artista mais ouvido' })).toContainText('Manteve o 1º lugar');
  await expect(page.getByRole('region', { name: 'Música mais ouvida' })).toContainText('Manteve o 1º lugar');
  // você era 2º e agora é 3º entre os amigos
  const friendsCard = page.getByRole('button', { name: /Minutos entre amigos/ });
  await expect(friendsCard).toContainText('Caiu 1 posição');
  await friendsCard.click();
  await expect(page.getByRole('heading', { name: 'Você ouviu 120 minutos esta semana.' })).toBeVisible();
  const list = page.getByRole('list', { name: 'Ranking de minutos entre amigos' });
  await expect(list.locator('.top-title')).toHaveText(['bernardo durães', 'Lucas', 'Ana']);
  await expect(list.locator('.top-item.is-me .art img')).toBeVisible(); // sua foto
  await expect(list.locator('.top-value')).toHaveText(['1.300 min', '1.214 min', '120 min']);
  await expect(list.locator('.top-item').nth(0).locator('.var')).toHaveCount(0); // manteve: sem seta, como no Spotify
  await expect(list.locator('.top-item').nth(1).locator('.var')).toHaveCount(0); // Lucas: lista anterior incompleta, sem seta
  await expect(list.locator('.top-item.is-me .var-down')).toBeVisible();
  await expect(page.getByText('Setas comparam com a semana de 23/11–29/11')).toBeVisible();
});
