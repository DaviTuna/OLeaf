# Verificacao do filtro de audio por aplicativo

Data: 23/11/2026. Ambiente real: Windows 10 Home Single Language, build 19045.

## Captura nativa real

O probe compilado abriu, inicializou, iniciou e parou um cliente WASAPI de loopback por processo neste PC: suportado, float32, 48 kHz, stereo. Isso e evidencia deste ambiente, sem generalizar suporte a todos os builds do Windows 10. A documentacao da Microsoft informa build 20348 como minimo oficial; a amostra/implementacao do win-capture-audio relata funcionamento em Windows 10 atualizado. A decisao de habilitar usa o probe real.

Teste reproduzivel: `python native/audio-router/tests/verify-routing.py`. Duas copias temporarias do binario, com nomes de executavel diferentes, produziram tons baixos de 440 Hz e 660 Hz. O teste capturou PCM real e mediu componentes espectrais, sem gravar arquivos de audio ou alterar volumes do Windows. As copias foram encerradas e removidas pela propria tarefa.

| Rota | Tom A, 440 Hz | Tom B, 660 Hz |
| --- | ---: | ---: |
| Incluir A e B | 0.0099972 | 0.0099966 |
| Incluir somente A | 0.0099994 | 0.00000349 |
| Excluir B | 0.0099998 | 0.00000566 |
| Excluir A | 0.00000566 | 0.0099992 |
| Todos | 0.0110138 | 0.0085149 |

Nos testes de exclusao, outros aplicativos do PC foram explicitamente excluidos para isolar as duas fontes controladas, incluindo clientes que podem reproduzir uma mistura recebida por acesso remoto. Os programas fonte continuaram reproduzindo: nenhuma mudanca no mixer global. O componente excluido ficou aproximadamente 65 dB abaixo do permitido; os pequenos residuos sao da medicao espectral com janela finita.

O primeiro teste detectou recopia do som por FxSound; a fonte de mistura desse programa foi retirada da selecao automatica. Um teste adicional por aplicativo detectou componentes dos tons em clientes de retransmissao, reforcando que o filtro identifica processos, nao conteudo repetido dentro de outro aplicativo.

## Verificacoes de codigo

- Sete testes Rust: inclusao, exclusao, arvores de processos, deduplicacao, reinicio de executavel, filtros vazios/invalidos e recopia FxSound.
- Suite JavaScript/TypeScript completa: 293 testes aprovados antes da regressao final de encerramento do video durante a inicializacao do audio; essa regressao adicional tambem passou nos testes focados (9 de captura e 3 de PCM).
- Typecheck de todos os pacotes: aprovado.
- Build web: aprovado; worklet emitido em arquivo proprio, sem URL data bloqueada pela CSP.
- Revisao independente somente leitura: aprovados revogacao de grant, parada apos queda do renderer, encerramento antecipado do video e worklet separado.
- Fila de cada fonte, IPC e worklet limitadas. Captura ID impede que encerramento antigo mate a fonte substituta. Erros param audio, sem fallback geral.

## Aceitacao desktop

A conferir na janela atualizada: lista real de aplicativos, exclusao de um programa, inicio de tela com faixa PCM, troca de filtro e parada pelo controle da interface. Os testes reais de audio acima nao substituem esta verificacao de interface.

## Limites

Captura e reproducao locais. Esta etapa nao valida transporte entre computadores, TURN, sincronizacao remota, jogos/DRM ou todos os dispositivos e versoes de Windows. Programas que reproduzem uma mistura de outros apps precisam ser excluidos tambem. Uma falha de audio ao trocar a fonte pode interromper o audio anterior enquanto mantem o video anterior.

Referencias tecnicas: [Microsoft Application Loopback](https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/), [win-capture-audio](https://github.com/bozbez/win-capture-audio), [Briks v1.6.5](https://github.com/ygorbetine/Briks/blob/6bd680c3ee907524a283e53c0039f2da2fb08f91/desktop-backend/src/p2p/process_audio.rs).
