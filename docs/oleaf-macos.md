# OLeaf para macOS Apple Silicon

O destinatário recebe um DMG contendo `OLeaf.app` e o atalho para Aplicativos. Não instala Node, Rust, Swift, Xcode, drivers ou dependências. O desenvolvedor compila e verifica o pacote. A versão arm64 atende Apple Silicon, incluindo o M5; o mínimo escolhido para o pacote é macOS 14.2.

## Estado

A versão 0.4.5 arm64 foi compilada em macOS, incluindo o helper Swift, e o DMG foi gerado e verificado. O executável empacotado abriu a interface com um perfil isolado. Foram aprovados 83 testes desktop, 394 testes web (1 ignorado), 26 contratos de release e 8 testes de política do helper. A assinatura ad-hoc e o conteúdo do DMG montado foram verificados. A captura interativa de tela/áudio e o uso em um M5 físico ainda precisam de validação no equipamento do destinatário.

Fonte pública: [DaviTuna/OLeaf](https://github.com/DaviTuna/OLeaf). Build validado: [GitHub Actions 45891728905](https://github.com/DaviTuna/OLeaf/actions/runs/45891728905), commit `f8a22839597aa4520d49269c0b353474d7951951`. O usuário autorizou a publicação e a compilação gratuita. Foram utilizados runner padrão de repositório público, sem cache ou armazenamento de artefatos do Actions, e uma release para transferência criptografada. Nenhum serviço pago ou assinatura Apple foi contratado.

## Áudio e compatibilidade

O vídeo usa o desktopCapturer do Electron 43.4.0. Um helper nativo ScreenCaptureKit captura áudio e entrega PCM float32 estéreo a 48 kHz pelo transporte já usado no Windows. Uma janela é resolvida por seu CGWindowID e vinculada ao aplicativo proprietário. A seleção de apps usa bundle identifiers do macOS. Falhas de permissão ou ausência da fonte encerram a captura com erro; não há substituição silenciosa por todo o áudio do sistema. O próprio OLeaf é excluído para evitar retorno.

O formato de mensagens de sala e mídia permanece o mesmo para Windows/Mac. Para manter os convites curtos do ambiente Windows atual, o desenvolvedor provisiona o mesmo perfil de conexão privado no pacote. Sem esse perfil, somente o modo direto explicitamente escolhido no build fica disponível; isso não equivale a recuperar convites curtos nem garante conectividade em redes incompatíveis com P2P.

## Geração pelo desenvolvedor

Em macOS arm64 com o checkout e dependências instaladas:

```sh
OLEAF_CONNECTION_CONFIG=/caminho/privado/oleaf-connection.json node scripts/package-oleaf-mac.cjs
```

A rotina compila Swift com o SDK do Mac, executa os testes de política do helper, compila o renderer, inclui os módulos de áudio, web, fonte e licenças, confere arquitetura arm64, aplica assinatura ad-hoc, verifica o bundle e seu código de inicialização e só então gera/verifica o DMG. Temporários são removidos ao final. O recibo informa quais verificações foram feitas e não declara teste interativo de tela/áudio.

O workflow `.github/workflows/macos.yml` executa num runner padrão macOS de um repositório público. Configure `OLEAF_CONNECTION_PROFILE` como secret do repositório, nunca em arquivos públicos. O instalador configurado é criptografado com AES-256-GCM antes do upload; `OLEAF_ARTIFACT_PASSWORD` deve ser um secret privado com pelo menos 32 caracteres. Isso impede que o perfil de conexão seja extraído do arquivo público. O desenvolvedor baixa e descriptografa o pacote antes de enviar o DMG normal ao destinatário. A rotina de descriptografia rejeita alterações no arquivo e não publica uma saída parcial sem autenticação válida. O arquivo criptografado é transferido por uma prerelease, sem cache ou armazenamento de artefatos do Actions. O perfil privado e as senhas não aparecem na fonte pública.

Somente no computador do desenvolvedor, utilizando o arquivo privado de senha:

```sh
node scripts/mac-build-envelope.cjs decrypt OLeaf.dmg.enc OLeaf.dmg /caminho/privado/senha.txt
```

Esse passo não é entregue ao amigo; ele recebe somente o DMG já descriptografado.

## Assinatura e permissões

O pacote experimental usa assinatura ad-hoc, sem identificar um desenvolvedor perante a Apple. O macOS pode exigir a confirmação **Abrir Mesmo Assim** em Privacidade e Segurança. Isso é diferente de um pacote notarizado. Não desative Gatekeeper, firewall ou as proteções do sistema.

Para um pacote notarizado, a rotina aceita `--signed`, exige identidade Developer ID e habilita Hardened Runtime e notarização. O desenvolvedor fornece certificado e credenciais de notarização em um ambiente privado. A rotina falha se as verificações de assinatura/notarização não passarem; não transforma silenciosamente esse pedido num build experimental.

Em qualquer modalidade, o macOS pede permissão para gravação de tela/áudio e, caso utilizada, câmera. Essas permissões pertencem ao usuário do Mac e não podem ser concedidas pelo instalador. O aplicativo não solicita permissão de microfone para capturar áudio de aplicativos.

## Validação ainda necessária em Mac

Compilação Swift, arquitetura, assinatura, abertura do executável e integridade do DMG já foram verificadas em macOS. No M5 do destinatário ainda é necessário confirmar as permissões do sistema e testar recepção/transmissão Mac/Windows com áudio de janela e monitor, exclusão de outros apps, encerramento da janela, troca de qualidade durante captura, mini player e ativação pelo Dock. Testes de política e abertura não comprovam captura interativa nem uma transmissão entre computadores físicos.

Referências: [Electron desktopCapturer](https://www.electronjs.org/docs/latest/api/desktop-capturer), [GitHub runners padrão](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [Apple: abrir aplicativos com segurança](https://support.apple.com/en-gb/102445).
