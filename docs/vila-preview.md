# Vila Conexões em desenvolvimento local

Esta entrega executa a Vila em janela desktop, com captura real de janela/monitor e audio dos aplicativos no Windows. O seletor permite transmitir todos os aplicativos, apenas os escolhidos, todos exceto os escolhidos ou nenhum audio. O filtro nao silencia os programas no Windows. Nao ha microfone, camera, participantes ficticios ou player sintetico. Sem configuracao de sinalizacao, continua disponivel o modo local. Com `vila-pilot.json`, o aplicativo utiliza salas remotas, presenca e transporte WebRTC Mesh para o primeiro teste entre computadores. O pacote portatil usa os assets compilados e nao depende do Vite. Veja `docs/friend-test.md` para o roteiro do amigo e `docs/product-scope.md` para os limites.

O roteiro abaixo registra o desenvolvimento local anterior. Para testar a conexao pela internet, ambos devem usar o pacote portatil atualizado e seu arquivo de configuracao, nao uma janela antiga que tenha sido aberta antes da integracao.

## Preparar o codigo

Requer Node.js 22 ou superior, npm, pnpm 10.15.0 e Rust com ferramentas C++ do Windows para compilar o modulo nativo. Na raiz deste repositorio:

```powershell
rtk proxy npx --yes pnpm@10.15.0 install --frozen-lockfile --ignore-scripts --child-concurrency=1 --network-concurrency=4
```

Sem RTK, execute o mesmo comando a partir de `npx`. A opcao `--ignore-scripts` evita baixar/iniciar o Electron nesta entrega; o Vite usa o esbuild precompilado fornecido pelo pacote da plataforma. Nao use esta preparacao como prova de que o desktop Electron foi testado.

## Abrir e encerrar

Para a janela desktop no Windows, prepare o runtime fixado no projeto uma vez e abra o launcher:

```powershell
rtk proxy node apps/desktop/node_modules/electron/install.js
rtk proxy npx --yes pnpm@10.15.0 build:audio
rtk proxy powershell -NoProfile -File scripts/Start-Desktop-Preview.ps1
```

Alternativamente, abra `Abrir-Vila-Desktop.cmd`. Nao ha instalador; o perfil Electron fica separado em `.risk/vila-preview/desktop-profile`. Fechar a janela encerra o aplicativo. O servidor local permanece disponivel para o desenvolvimento e pode ser encerrado com `Start-Preview.ps1 -Stop` depois de fechar a janela.

Para abrir somente no navegador:

```powershell
rtk proxy powershell -NoProfile -File scripts/Start-Preview.ps1
```

Abra **http://127.0.0.1:1470/preview.html** no navegador. Alternativamente, abra `Abrir-Previa.cmd`. O servidor escuta somente em loopback e atualiza a interface ao salvar alteracoes no codigo.

```powershell
rtk proxy powershell -NoProfile -File scripts/Start-Preview.ps1 -CheckOnly
rtk proxy powershell -NoProfile -File scripts/Start-Preview.ps1 -Stop
```

O launcher nao instala dependencias, nao cria instalador, nao encerra processos alheios e recusa a porta ocupada por servidor sem recibo correspondente. Logs e recibo ficam em `.risk/vila-preview/`, excluido do Git. Para iniciar manualmente em um terminal, use `rtk proxy npx --yes pnpm@10.15.0 dev:preview`; nesse caso, encerre com Ctrl+C no mesmo terminal, pois o launcher nao adota o processo manual.

## Roteiro de teste

1. Na primeira abertura, clique em Criar minha primeira sala. Informe nome, descricao opcional, tipo e capacidade. Criar e entrar salva a sala e abre a transmissao automaticamente.
2. Em Salas, confira o indicador da sala atual. Os cards selecionam os detalhes; Entrar na sala ou um item da barra lateral abre a sala. Use Convidar para copiar o codigo, saia e teste Entrar com codigo. Edite a sala ou exclua com confirmacao. Os codigos encontram somente salas salvas neste dispositivo ate a implementacao do backend.
3. Na transmissao, clique em Compartilhar tela. Escolha uma janela ou monitor real.
4. Em Audio da transmissao, escolha Todos os aplicativos, Somente os aplicativos escolhidos ou Todos, exceto os aplicativos escolhidos. Nos filtros, marque os programas. Abra um programa e reproduza um som caso ainda nao apareca; depois use Atualizar fontes.
5. Clique Compartilhar. A imagem aparece no player. Use Ouvir audio/Volume para escutar o resultado localmente; a reproducao comeca silenciada para evitar retorno.
6. Use Audio da transmissao para alterar o filtro; a fonte de imagem anterior ja aparece selecionada. Parar compartilhamento e Sair da sala encerram tambem a captura de audio. Trocar de sala durante o compartilhamento pede confirmacao.
7. Em Configuracoes, troque claro/escuro/Sistema e as cores; teste HEX/RGB, Salvar/Cancelar e recarregue.
8. Ligue/desligue Animacoes e compare o painel e as transicoes. O movimento reduzido do sistema tambem prevalece.
9. Abra um painel, use Tab e Shift+Tab, feche com Escape e confira o retorno do foco. Durante o salvamento, o painel permanece aberto ate a operacao terminar.

O movimento foi revisado diretamente contra o codigo da Vila: fade curto ao navegar, entrada dos cards separada do hover, elevacao/icone ao passar o mouse e crescimento dos paineis com revelacao do conteudo. Cancelar, salvar e concluir o compartilhamento usam a mesma saida. O seletor mantem tamanho estavel ao carregar fontes e os detalhes de sala passam para baixo da lista em janelas menores. Veja `docs/verification/vila-motion-repair.md` para as evidencias e limites; esta correcao foi verificada sem automatizar janelas e ainda nao constitui medicao de FPS.

As preferencias visuais usam a chave `vila.communication.preview.preferences.v1`; os dados das salas usam `vila.connections.rooms.v1`. Nome, descricao, tipo, capacidade e codigo sobrevivem ao recarregamento e a reabertura no mesmo perfil/origem. A presenca e o compartilhamento nao sao retomados automaticamente. Perfis ou origens diferentes possuem seus proprios dados. Nenhum banco ou configuracao da Vila original e usado.

O frontend usa `RoomService` como contrato assincrono. `LocalRoomService` implementa persistencia e validacao; `RoomController` publica um estado consistente para as telas. O backend futuro implementara esse contrato, autenticacao, autorizacao, presenca e eventos em tempo real. Veja `docs/verification/rooms-frontend.md`.

## Verificacoes

```powershell
rtk proxy npx --yes pnpm@10.15.0 --workspace-concurrency=1 -r typecheck
rtk proxy npx --yes pnpm@10.15.0 --workspace-concurrency=1 -r test --maxWorkers=1 --minWorkers=1
rtk proxy npx --yes pnpm@10.15.0 build:web
rtk cargo test --manifest-path desktop-backend/Cargo.toml --locked -j 1
rtk cargo test --manifest-path native/audio-router/Cargo.toml --locked -j 1
rtk proxy python native/audio-router/tests/verify-routing.py
```

O build web inclui tanto `index.html` (aplicacao upstream preservada) quanto `preview.html`. Nao execute scripts `package:*` para testar esta previa.

## Proximas etapas

A etapa seguinte e enviar os streams reais para outro computador e validar salas, reconexao, qualidade e sincronizacao de audio/video. A captura local nao comprova conectividade P2P.

O filtro opera por aplicativo e sua arvore de processos, nao pelo conteudo do som. Se um cliente de acesso remoto ou outro programa reproduzir novamente a mistura inteira do computador, exclua esse programa tambem. A copia reprocessada do FxSound e omitida automaticamente para evitar duplicacao e reintroducao de fontes excluidas. Uma falha do filtro interrompe o audio, sem substitui-lo pelo audio geral do sistema. Ao trocar a fonte, uma falha na nova captura de audio pode deixar o video anterior ativo e sem o audio anterior ate uma nova tentativa.

Veja `VILA_ATTRIBUTION.md` e a licenca AGPL-3.0 na raiz antes de redistribuir.
