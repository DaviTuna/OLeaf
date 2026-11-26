# Construção e distribuição do OLeaf Windows

A versão de release fica no package.json da raiz. UI e diagnóstico recebem esse valor pelo Vite; os manifestos de workspace e dos binários Rust devem concordar com ela. `node scripts/verify-release-version.mjs v0.4.3` verifica o contrato.

`pnpm dev` e `pnpm dev:desktop` constroem a versão OLeaf e abrem `apps/desktop/preview.cjs` com o Electron local. Reinicie o comando após editar os recursos compilados. O perfil de desenvolvimento fica em `.risk/vila-preview/desktop-profile`. Para desenvolver o aplicativo legado com o backend anterior e o Vite na porta 5173, use `pnpm dev:legacy`.

O caminho atual é `pnpm package:win` na raiz, ou `pnpm --filter @risk/desktop build:win`. Ambos executam scripts/package-oleaf.cjs. O fluxo não exige configurações de Supabase, piloto ou serviço externo. A distribuição atual é Windows x64; o comando Linux não empacota silenciosamente o aplicativo legado.

Para provisionar intencionalmente a distribuição conectada com códigos curtos, defina `OLEAF_CONNECTION_CONFIG` como o caminho de um perfil cliente validado contendo somente `signalUrl` WSS, `accessKey` de cliente e `profileScope` opcional. O pipeline grava `oleaf-connection.json` ao lado do executável e inclui seus bytes no manifesto. Essa distribuição depende do serviço de sinalização indicado e não funciona como um serviço autônomo sem infraestrutura externa. Não publique o perfil em Git ou no código-fonte: o exportador o exclui em qualquer profundidade. Campos de configuração do servidor e opções de teste são recusados. Sem provisionamento explícito, o pacote permanece em modo direto.

Pré-requisitos da máquina de construção: Node, dependências do lockfile pnpm, toolchain Rust com target x86_64-pc-windows-msvc e ferramentas de compilação C++/SDK Windows. Esses componentes não são exigidos no PC de quem instala o OLeaf. O electron-builder pode baixar ferramentas NSIS gratuitas no primeiro build; o instalador final contém os arquivos do aplicativo para uso offline.

O pipeline executa, em sequência:

1. Verificação das versões de release.
2. Construção de áudio com `--locked --release --target x86_64-pc-windows-msvc -j 1`.
3. TypeScript e build web, seguido dos bundles locais de coordenação direta.
4. Staging novo do executável OLeaf com web, preload, bandeja, áudio, licenças e código-fonte correspondente. A exportação exclui configurações privadas, chaves, perfis e logs e preserva os exemplos públicos.
5. Validação recursiva de `preview.cjs`, do JavaScript e CSS referenciados, do worklet PCM e dos ícones. O arquivo `release-manifest.json` dentro do pacote registra os caminhos relativos e SHA-256 dos demais arquivos.
6. Instalador NSIS OLeaf por usuário. O builder compila com uma cópia temporária dos templates em um caminho curto. A compilação libera essa cópia e o pipeline confirma o executável NSIS novo antes de gravar o recibo. O instalador preserva os dados e deixa a inicialização do aplicativo a cargo do usuário.

Artefatos e recibo local ficam em apps/desktop/release. O recibo oleaf-release.json também aponta para a pasta temporária de staging conferida. Um recibo com caminhos locais pertence à máquina de construção; não deve ser publicado como configuração de execução.

O perfil permanece em `%APPDATA%/VilaConexoes-P2P`. A política padrão do instalador preserva os dados na desinstalação. Para atualizar uma instalação em uso, encerre o aplicativo normalmente pela bandeja antes de executar o instalador. A tarefa de build não encerra aplicativos ou processos existentes.

O instalador desta distribuição não utiliza certificado Authenticode pago. Windows pode informar que o editor é desconhecido. Isso deve constar do recibo entregue; não afirmar que o arquivo está assinado ou que foi validado em uma VM limpa quando houve apenas inspeção/execução isolada do pacote extraído.

Referências das opções utilizadas: [CLI do electron-builder](https://www.electron.build/cli/) e [NSIS](https://www.electron.build/nsis/). A versão instalada do builder é fixada pelo pnpm-lock.yaml.
