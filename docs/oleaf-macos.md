# OLeaf para macOS Apple Silicon

O destinatário recebe um DMG contendo `OLeaf.app` e o atalho para Aplicativos. Não instala Node, Rust, Swift, Xcode, drivers ou dependências. O desenvolvedor compila e verifica o pacote. A versão arm64 atende Apple Silicon, incluindo o M5; o mínimo escolhido para o pacote é macOS 14.2.

## Distribuição

A versão 1.0.3 usa o mesmo código de interface e conexão direta da versão Windows 1.0.3. O instalador recebe o nome `OLeaf-1.0.3-macOS-arm64-EXPERIMENTAL.dmg`. O código-fonte correspondente é entregue separadamente; não fica dentro do aplicativo nem do DMG. [Fonte pública](https://github.com/DaviTuna/OLeaf). O recibo de cada build registra a validação realmente executada, sem tratar a compilação como um teste físico de tela/áudio.

## Áudio e compatibilidade

O vídeo usa o desktopCapturer do Electron 43.4.0. Um helper nativo ScreenCaptureKit captura áudio e entrega PCM float32 estéreo a 48 kHz pelo transporte já usado no Windows. Uma janela é resolvida por seu CGWindowID e vinculada ao aplicativo proprietário. A seleção de apps usa bundle identifiers do macOS. Falhas de permissão ou ausência da fonte encerram a captura com erro; não há substituição silenciosa por todo o áudio do sistema. O próprio OLeaf é excluído para evitar retorno.

Use a mesma versão do OLeaf nos dois computadores. O pacote guarda salas e preferências localmente e usa encontro público gratuito PeerJS e STUN para negociar P2P. Não há TURN nem relay pago; redes restritivas ainda podem impedir a rota direta. Veja [salas locais e conectividade](oleaf-p2p-internet.md).

## Geração pelo desenvolvedor

Em macOS arm64 com o checkout e dependências instaladas:

```sh
node scripts/package-oleaf-mac.cjs
```

A rotina compila Swift com o SDK do Mac, executa os testes de política do helper, compila o renderer, inclui os módulos de áudio, web e licenças, confere arquitetura arm64, aplica assinatura ad-hoc, verifica o bundle e seu código de inicialização e só então gera/verifica o DMG. O fonte fica separado. Temporários são removidos ao final. O recibo informa quais verificações foram feitas e não declara teste interativo de tela/áudio.

O workflow manual `.github/workflows/macos.yml` usa o runner padrão `macos-15` de um repositório público. Ele executa os testes, empacota o aplicativo direto com assinatura ad-hoc e transfere o DMG e o recibo em um rascunho de prerelease, sem publicação automática. O token automático do GitHub autoriza a transferência em tempo de build. O workflow não exige credenciais de conexão nem de assinatura.

## Assinatura e permissões

O pacote experimental usa assinatura ad-hoc, sem identificar um desenvolvedor perante a Apple. O macOS pode exigir a confirmação **Abrir Mesmo Assim** em Privacidade e Segurança. Isso é diferente de um pacote notarizado. Não desative Gatekeeper, firewall ou as proteções do sistema.

Para um pacote notarizado, a rotina aceita `--signed`, exige identidade Developer ID e habilita Hardened Runtime e notarização. O desenvolvedor fornece certificado e credenciais de notarização em um ambiente privado. A rotina falha se as verificações de assinatura/notarização não passarem; não transforma silenciosamente esse pedido num build experimental.

Em qualquer modalidade, o macOS pede permissão para gravação de tela/áudio e, caso utilizada, câmera. Essas permissões pertencem ao usuário do Mac e não podem ser concedidas pelo instalador. O aplicativo não solicita permissão de microfone para capturar áudio de aplicativos.

## Validação ainda necessária em Mac

O recibo do build registra a compilação Swift, a arquitetura, a assinatura, a abertura do executável e a integridade do DMG quando essas etapas passam. No M5 do destinatário, confirme as permissões do sistema e teste a transmissão Mac/Windows com áudio de janela e monitor, encerramento da janela, troca de qualidade, mini player e ativação pelo Dock.

Referências: [Electron desktopCapturer](https://www.electronjs.org/docs/latest/api/desktop-capturer), [GitHub runners padrão](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [Apple: abrir aplicativos com segurança](https://support.apple.com/en-gb/102445).
