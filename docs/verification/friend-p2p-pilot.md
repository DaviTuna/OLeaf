# Verificacao do primeiro piloto com um amigo

Data: 24/11/2026. Codigo posterior a `8c3b53f`, na branch `codex/vila-local-preview`.

## Entrega

- Servidor de sinalizacao Node/ws 8.23.0, autenticado por chave do teste, identidades e tokens emitidos pelo servidor, permissoes do criador, capacidade atomica, limites de mensagens/sessoes e expiracao em memoria.
- Cliente WebSocket com timeout, retomada de identidade, reconexao limitada, substituicao de janela detectada e snapshots de presenca. Nenhuma operacao de criacao/edicao e repetida silenciosamente apos perder a resposta.
- MeshWebRTCTransport da base Risk integrado a captura existente. Somente tracks de tela e audio escolhido; nenhuma solicitacao de microfone. Publicacao, substituicao de fonte, parada, receptor e diagnostico sob demanda.
- Fluxos de captura validados contra a sala autenticada antes e depois da aquisicao. Perder a sala/conexao fecha o seletor e revoga a captura. Sinais de conexoes anteriores sao descartados pelo connectionId do servidor.
- Desktop com servidor de assets compilados em loopback, CSP limitada ao endpoint configurado, configuracao por IPC somente para o main frame proprietario e helper de audio em release com CRT estatico. Pacote portatil sem instalador ou dependencias de desenvolvimento no computador do amigo.

## Evidencias executadas

1. Doze testes de servidor com sockets reais: autenticacao, entrada/presenca, capacidade, permissoes, isolamento de sinais, metadados de compartilhamento, desconexao/retomada, limites, substituicao e encerramento.
2. Cinco testes do cliente: handshake, identidade emitida, snapshots ordenados, recusas, timeout, reconexao sem repetir mutacoes e URL segura.
3. Quatro testes de integracao do transporte com doubles: membros autorizados, tracks de tela, troca/parada, isolamento, desconexao e nova geracao de um participante.
4. Teste de captura condicionado a sala: nenhuma aquisicao por seletor antigo e parada se a autorizacao desaparecer durante a espera.
5. Dois clientes reais de aplicativo, sem navegador grafico, fizeram criar/entrar, presenca, sinalizacao, compartilhamento de metadados e exclusao tanto em loopback como no endpoint WSS publico real.
6. Dois testes desktop verificaram assets, CSP, rejeicao de arquivos privados/Host indevido/metodo, configuracao segura e IPC restrito ao frame proprietario.
7. Suite geral observada: 343 testes aprovados e um teste publico opcional omitido. Apos acrescentar o teste de nova geracao de participante, sete testes focados passaram, incluindo os dois casos de sinalizacao real (loopback e WSS publico). Typecheck dos seis projetos aprovado.
8. Helper de audio release compilado com `RUSTFLAGS=-C target-feature=+crt-static`, target `x86_64-pc-windows-msvc`, um job, lockfile fixado. `probe` respondeu supported=true, 48000 Hz, stereo neste Windows. Esse probe nao substitui um teste de audio recebido pelo amigo.
9. Build web aprovado, mantendo somente o aviso preexistente de chunk vazio vendor-supabase. Entradas Node e scripts PowerShell passaram na validacao de sintaxe. A revisao independente de codigo foi aprovada apos fechar e revogar o seletor quando a sala e perdida.

O cloudflared 2026.11.2 foi obtido da release oficial e verificado contra o SHA256 publicado no GitHub: `555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113`. O tunel expoe somente a porta de sinalizacao; a interface/arquivos de desenvolvimento nao sao expostos. O servico funciona enquanto este PC e os processos do teste estiverem ativos. Os recibos privados em `.risk` permitem encerrar somente esses processos.

## Limites

Nao foi realizada uma chamada de midia em dois PCs/redes distintos. Os testes de transporte usam doubles; o teste publico usa sockets reais para controle, sem transmitir tela/audio do usuario. Nenhuma janela do usuario foi dirigida, aberta ou reiniciada durante a implementacao. A primeira validacao de video/audio na rede real deve seguir `docs/friend-test.md`.

Nao existe TURN configurado; redes com CGNAT/firewall restritivo podem estabelecer presenca e falhar na midia. Nao ha garantia de uptime do Quick Tunnel, persistencia das salas apos reiniciar o servidor, assinatura do executavel ou atualizador automatico.

Referencias primarias: [Quick Tunnels da Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), [WebSocket ws](https://github.com/websockets/ws), [distribuicao manual do Electron](https://www.electronjs.org/docs/latest/tutorial/application-distribution).
