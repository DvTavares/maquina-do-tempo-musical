# Máquina do Tempo Musical

Site pessoal para anotar, semana a semana, as estatísticas do Spotify ("Estatísticas musicais") e ver o fechamento de cada mês. Cada semana guarda os **minutos ouvidos**, o **artista** e a **música** em 1º lugar e o **ranking de minutos entre amigos**. Tudo é preenchido à mão e fica guardado no seu navegador.

Feito com React 19, TypeScript e Vite.

**No ar:** https://dvtavares.github.io/maquina-do-tempo-musical/

Cada envio para a branch `main` roda os testes, gera o site e publica de novo no GitHub Pages (`.github/workflows/deploy.yml`). Leva uns dois minutos; o andamento aparece na aba Actions do repositório.

## Como usar

```bash
npm install
npm run dev
```

Abra o endereço que aparecer (normalmente http://localhost:5173). Para abrir no celular na mesma rede Wi-Fi: `npm run dev -- --host` e use o endereço "Network".

### Gerar o site para publicar

```bash
npm run build
```

A pasta `dist/` pode ir para qualquer hospedagem estática (Netlify, Vercel, GitHub Pages, Cloudflare Pages). Os caminhos são relativos, então funciona em subpastas.

### Versão em um único arquivo

```bash
npm run build:single
```

Gera `dist-single/index.html` com tudo embutido (código, estilos, fontes e ícone). Dá para abrir direto no navegador ou hospedar sozinho. `dist-single/artifact.html` é o mesmo conteúdo no formato usado para publicar a página no claude.ai.

> O arquivo `.npmrc` liga `legacy-peer-deps` para contornar um erro do npm 10 ao resolver as dependências opcionais do Vitest.

## O que o site faz

**Minha semana** — mostra o período, os minutos, o artista e a música mais ouvidos (com "Manteve o 1º lugar" ou "Novo no 1º lugar" em relação à semana anterior) e uma prévia do ranking entre amigos. Tocar em "Minutos ouvidos" abre o top 10 de minutos entre amigos, como na tela do Spotify, com você incluído: setas mostram quem subiu ou caiu em relação à semana anterior. Se você ficou abaixo do 10º lugar, não aparece na lista e um aviso diz que você não ficou no top 10.

**Anotar semana** — escolha a semana (segunda a domingo) e preencha:
- minutos ouvidos;
- artista mais ouvido (nome e foto opcional);
- música mais ouvida (título, artistas, streams, capa opcional);
- minutos entre amigos: até 10 amigos (nome, foto opcional e minutos). Você não precisa se colocar na lista: entra sozinho no ranking com os minutos de "Minutos ouvidos", com o nome e a foto que escolher em "Você no ranking" (sem nome, aparece "Você"). Nome e foto passam para as semanas seguintes. As posições saem dos minutos; no empate, o amigo fica acima de você, como no Spotify.

Campo vazio = "não informado". Dá para salvar parcialmente e reaproveitar nomes, fotos e capas já cadastrados. O que você digita fica guardado como rascunho no aparelho até salvar, mesmo se a página recarregar no meio do preenchimento.

Anotações feitas em versões anteriores do site continuam abrindo: do Top 10 de artistas e de músicas fica o 1º lugar, e os totais de artistas e de músicas diferentes são ignorados.

**Histórico** — cada anotação guarda o dia em que foi feita. Escolha um dia no calendário para rever exatamente o que foi salvo naquele dia.
- Atualizar a mesma semana em **outro dia** cria uma nova versão; a anterior fica guardada.
- Atualizar no **mesmo dia** atualiza a anotação de hoje.
- **Corrigir** conserta um registro já salvo sem criar versão nova.
- Nos cálculos vale só a versão mais recente de cada semana.

**Resumo mensal** — montado sozinho a partir das semanas. Cada semana entra no mês do **domingo** que a encerra (a semana de 30/11 a 06/12 entra em dezembro). Mostra "Parcial do mês" enquanto o mês não acabou e "Resumo do mês" depois do último domingo, quais semanas entraram na conta e quantas faltam. Inclui total e média de minutos, semana com mais minutos, artista e música que mais vezes ficaram em 1º, música com mais streams registrados, quem mais vezes ficou em 1º entre amigos, sua melhor posição entre amigos, gráfico de minutos por semana e comparação com o mês anterior (com aviso quando algum mês está incompleto).
- Streams: soma só o que foi anotado para a música em 1º lugar de cada semana ("streams registrados").
- A sua posição no top 10 de amigos aparece semana a semana ("fora do top 10" quando você ficou abaixo do 10º lugar).

**Rankings** — filtros por mês, ano e histórico completo. Minutos (semanas da maior para a menor), artistas (semanas em 1º), músicas (semanas em 1º ou streams registrados, sempre com título e artistas) e amigos (semanas em 1º ou minutos somados, você incluído). Empates aparecem com a mesma posição. Tocar num resultado mostra as semanas que explicam a posição. Cada semana conta uma única vez.

**Demonstração** — no menu (⋯) ou na tela inicial vazia: a semana de 30/11 a 06/12 do vídeo (217 minutos, Rudies Flacko em 1º, "foto com o bumbum pra lua" em 1º com 5 streams). O vídeo não mostra o ranking de amigos, então ele fica sem anotar. Fica guardada separada das suas anotações reais.

## Onde ficam os dados

No navegador do aparelho (IndexedDB; se não houver, localStorage). Nada é enviado para servidor. Por isso:
- outro navegador, outro aparelho ou outro endereço começa vazio (o que foi anotado em `localhost` não aparece no site publicado; leve com o backup);
- limpar os dados do site apaga as anotações.

Use **⋯ → Exportar backup (JSON)** de vez em quando. **Importar backup** junta o arquivo com os dados atuais ou substitui tudo. O menu mostra um aviso quando o último backup tem mais de 30 dias.

Identidade das faixas: mesmo título (sem diferenciar acentos e maiúsculas) com pelo menos um artista em comum é a mesma faixa; mesmo título sem artista em comum são faixas diferentes.

## Testes

```bash
npm test            # regras: semanas, versões, ranking de amigos, fechamento mensal, rankings, backup
npm run build && npm run test:e2e    # fluxo completo num celular emulado (Playwright), sobre o site gerado em dist/
```

Na primeira vez, o Playwright pode pedir `npx playwright install chromium`.

O teste de ponta a ponta cadastra a semana de 30/11 a 06/12 em 02/12, atualiza em 05/12, consulta a versão antiga no histórico, confere que o resumo de dezembro e os rankings contam a semana uma vez só (640 minutos, não 217 + 640) e corrige um registro sem criar versão nova. Também testa a demonstração separada, o backup (exportar, apagar, importar), o rascunho, você entrando sozinho no ranking de amigos com o seu nome e a sua foto, o corte do top 10, as setas de posição e a reutilização de nomes e fotos.

## Estrutura

```
src/domain/     regras puras: datas, versões, identidade, variação, fechamento, rankings, backup, demo
src/storage/    IndexedDB, imagens (recorte e compressão), arquivos
src/state/      estado do app e rotas (#minha-semana, #minutos, #anotar, #historico…)
src/screens/    Minha semana, Minutos ouvidos, formulário, Histórico, Resumo mensal, Rankings
src/components/ cartões, ranking de amigos, gráfico, calendário, menu
tests/          unitários (Vitest) e ponta a ponta (Playwright)
```
