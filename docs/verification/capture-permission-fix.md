# Correcao da captura de tela — 0.1.1

Data: 24/11/2026. Sintoma informado: a fonte e listada/selecionada, mas Compartilhar retorna cancelado ou nao autorizado e o player continua vazio.

## Causa reproduzida

O runtime fixado e Electron 43.4.0. Nessa versao, RequestMediaAccessPermission reporta captura de tela como permissao `media` e `details.mediaTypes=[]`. Somente dispositivos de microfone/camera adicionam `audio`/`video` ao array. A politica do aplicativo permitia apenas `display-capture` e recusava qualquer `media`. Por isso, a captura era negada antes de chegar ao handler que fornece a fonte selecionada.

Referencia primaria da versao utilizada: [web_contents_permission_helper.cc v43.4.0](https://github.com/electron/electron/blob/v43.4.0/shell/browser/web_contents_permission_helper.cc). O comportamento foi alterado em versoes posteriores, conforme [breaking changes](https://www.electronjs.org/docs/latest/breaking-changes/).

## Alteracao

A excecao de compatibilidade aceita `media` somente quando o array de tipos esta explicitamente vazio, a origem/pagina e confiavel, o pedido vem do frame principal proprietario e existe uma fonte conhecida selecionada dentro do prazo. A concessao de video continua de uso unico, consumida pelo display handler. Microfone, camera, frames alheios e pedidos sem fonte/apos revogacao continuam recusados.

Erros de captura agora identificam etapa (preparo, imagem ou audio) e codigo original. A mensagem nao mistura mais cancelamento, permissao e falha do filtro de audio.

## Evidencias

- O novo teste de permissao falhou antes da correcao e passou depois. Cobre fonte ausente, selecao valida, rejeicao de audio/video de dispositivo, subframe e revogacao.
- Dois testes novos de erro falharam antes e passaram depois, distinguindo NotAllowedError de video e falha de audio nativo.
- O teste `apps/desktop/tests/verify-display-permission.cjs` executou o Electron 43.4.0 de verdade, em perfil isolado e sem janela visivel. Antes da correcao, observou `mediaTypes=[]`, granted=false, e falhou. Depois, granted=true e recebeu um frame 640x400 com uma track de video e nenhuma de audio.
- O mesmo teste executou a classe CaptureSession e o AudioWorklet reais com uma rota de exclusao e PCM gerado pelo teste. Resultado: started=true, videoTracks=1, audioTracks=1, error vazio.
- A imagem capturada e somente a pagina gerada no proprio WebFrameMain de teste. Nenhuma tela, microfone, camera ou audio do sistema do usuario foi capturado. A camada WASAPI nao participa desse PCM sintetico; sua verificacao anterior permanece separada.
- Revisao de codigo independente: aprovada. Nenhuma janela ou processo do aplicativo do usuario foi fechado/reiniciado ou dirigido.
- Suite completa: 347 testes passaram e um teste publico opcional foi ignorado. Typecheck dos seis projetos passou. Build de producao web concluido, com 1778 modulos transformados.

## Entrega

Pacote portatil 0.1.1. A politica roda no processo principal, portanto a versao anterior precisa ser fechada pelo usuario antes de abrir o novo executavel. O codigo e os testes nao substituem a confirmacao final da janela/monitor real escolhidos pelo usuario.
