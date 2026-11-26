# Primeiro teste P2P com um amigo

> Executar nesta sessao com superpowers:subagent-driven-development. Nenhuma automacao de janelas, reinicio do app atual ou captura de tela do usuario. Abertura posterior continua sob controle do usuario.

**Objetivo:** dois aplicativos Windows entram na mesma sala por codigo e transmitem a captura real de tela/audio por WebRTC, com presenca e mensagens de erro para depurar o primeiro teste.

**Arquitetura:** servidor Node/WebSocket temporario, protegido por chave de acesso do piloto; conexao TLS via Quick Tunnel somente para sinalizacao. Reutilizar MeshWebRTCTransport do Risk, sem microfone. Configuracao local do endpoint e pacote portatil com assets compilados, runtime Electron e helper nativo existentes. Nao ha cadastro, servico pago, banco remoto, TURN inventado ou publicacao do codigo em repositorio alheio.

## Contrato de sinalizacao

JSON de pedido `{id,op,data}` e resposta `{id,ok:true,result}` ou `{id,ok:false,error:{code,message}}`. Eventos `{event:'snapshot',data:{rooms,activeRoomId,revision}}` e `{event:'signal',data:{roomId,from,kind,payload}}`.

- `hello`: `{key,name,resumeToken?}` -> `{identity,resumeToken,iceServers,rooms,activeRoomId,revision}`. Identidade e token de retomada emitidos pelo servidor, nao escolhidos pelo cliente.
- `list`: `{}` -> `RoomRecord[]`, somente salas proprias ou conhecidas por convite.
- `create`: `RoomInput` -> `RoomRecord`, cria e entra atomicamente.
- `lookup`, `join`: `{code}` -> `RoomRecord`; join valida capacidade antes de sair da sala anterior.
- `leave`: `{}` -> `null`; `update`: `{id,input}` -> `RoomRecord`; `remove`: `{id}` -> `null`.
- `name`: `{name}` -> identidade; `sharing`: `{sharing,sourceName,streamId}` -> `null`.
- `signal`: `{roomId,target,kind:'offer'|'answer'|'ice',payload}` -> `null`; somente entre membros autenticados da mesma sala.
- `ping`: `{}` -> `null`.

RoomRecord segue `rooms.ts`; membros adicionam campos opcionais `sharing:boolean`, `sourceName:string`, `streamId:string`. Segredos/tokens nao entram em logs nem no Git. Chave de piloto e configuracao de conexao sao entregues somente no pacote destinado aos dois participantes.

## Tarefas

- [x] Servidor `pilot/server.cjs`, entrada `pilot/start.cjs` e testes `pilot-server.test.ts`: handshake, codigo, capacidade atomica, permissao do criador, isolamento de sinais, parada/desconexao, validacao e limites. ws 8.23.0 fixado; sem compressao; mensagens limitadas; salas/sessoes expiram.
- [x] `pilot-client.ts` e `remote-room-service.ts`: pedidos com timeout, handshake, token de retomada, reconexao limitada, snapshots em tempo real e interface RoomService. Integrar atualizacoes/identidade no RoomController sem substituir armazenamento local quando nao configurado.
- [x] `peer-session.ts`: MeshWebRTCTransport autenticado por presenca do servidor, troca SDP/ICE, publicacao/substituicao/parada de tracks reais, receptor e diagnosticos. Testes com transporte fake para os estados; receptor real em dois contextos isolados se possivel sem GUI.
- [x] Integrar PreviewApp/CallView/SettingsView: nome, estado da conexao, participantes reais, selecao de transmissao recebida, reproducao de audio controlada pelo usuario, falha/repeticao/reconexao. Nenhuma mudanca desnecessaria no movimento aprovado.
- [x] Servidor estatico loopback e entrada portatil em Electron, configuracao tipada por IPC confiavel; limitar CSP ao endpoint configurado. ZIP portatil sem instalador, banco privado, perfil do usuario ou dependencias de desenvolvimento.
- [x] Disponibilizar somente o servidor de sinalizacao por tunel temporario; verificar handshake remoto com dois clientes sem UI. O host precisa permanecer ligado; URL muda se o tunel reiniciar. STUN configurado; falta de TURN deve ser informada, sem alegar conectividade em toda rede.
- [x] Testes/tipos/build/revisao e guia de envio/entrada/diagnostico, com evidencias honestas sobre o que depende do amigo real.

## Verificacao

Usar Vitest com um worker, typecheck com concorrencia 1, build web e validacao do conteudo do ZIP. Testes de servidor abrem portas efemeras em loopback e encerram somente seus proprios recursos. Nenhum teste solicita microfone, inicia captura do usuario ou dirige sua janela. Rotas HTTP publicas limitadas a health; SDP/ICE nao ficam persistidos. Confirmar RAM antes de compilar/compactar lotes pesados.
