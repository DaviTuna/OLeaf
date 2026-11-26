# TURN para o teste com amigo

Estado em 24/11/2026: TURN Metered ativado e validado. A credencial vila-piloto-amigo foi criada no workspace vila-conexoes, salva somente em .risk e entregue pelo hello autenticado. O painel real ofereceu Free Trial Global de 500 MB, sem cartao, diferente dos 20 GB publicados na pagina Open Relay. Nenhum plano pago foi contratado. O pacote 0.1.1 recebe TURN na sinalizacao; nao precisa de outro instalador.

## Credencial necessaria

Criar uma conta em https://dashboard.metered.ca/signup e escolher o plano gratuito Open Relay. A documentacao anuncia 20 GB mensais. No painel TURN Server → Credentials, gerar uma credencial dedicada ao piloto e salvar o JSON iceServers (urls, username e credential) num arquivo local. Informar seu caminho ao agente. Nao enviar senha de login, cookies ou chave administrativa da API. Nao ativar plano pago ou cobranca automatica sem autorizacao.

## Aplicacao pelo agente

Na raiz do codigo, executar:

```powershell
rtk proxy node pilot/configure-turn.cjs C:/caminho/iceServers.json --check-only
```

O importador aceita array de servidores ou objeto com iceServers. O teste usa Electron isolado, sem janela visivel, dois peers com iceTransportPolicy=relay, video gerado num canvas e mensagem de eco. Exige frame recebido, mensagem correta e par selecionado com candidatos relay em ambos os lados. Nao captura tela, microfone ou audio reais.

Somente apos sucesso, repetir sem --check-only para salvar em .risk/vila-pilot-server.json. STUN, porta e chave de sinalizacao sao preservados. As credenciais nao entram em Git nem no pacote do amigo. Falha ou timeout preservam a configuracao anterior.

Depois, reiniciar somente o processo de sinalizacao com posse confirmada pelo recibo .risk/vila-pilot-processes.json, preservando o processo/tunel existente e atualizando somente PID/start do servidor. Nao usar Start-Pilot.ps1 -Stop: encerra tambem o tunel e muda o endereco publico. Avisar que salas ficam na memoria e sera necessario criar outra sala. Nao controlar ou reiniciar a janela do usuario.

Verificar /health publico com turn=true e hello autenticado de dois clientes recebendo ICE atualizado. O aplicativo precisa reconectar a sinalizacao e sair/entrar na sala para recriar os peers. Confirmar midia entre os dois PCs separadamente da prova isolada do relay.

## Evidencias e limites

- Sem credencial TURN preexistente no projeto ou nas variaveis relevantes do ambiente.
- Endpoint de demonstracao static-auth oficialmente publicado testado no Electron 43.4: sem candidato relay; prova completa retornou success=false, erro 701, mensagem nao entregue, zero frames. Nao foi ativado.
- Cinco testes do importador passaram: preservacao da chave, STUN e porta; rejeicao de credenciais ausentes e STUN-only; prova obrigatoria antes de salvar; check-only sem alteracao.
- Dezessete testes de servidor e peers passaram, incluindo entrega TURN para dois clientes autenticados e health sem credenciais.
- O Electron 43.4 confirmou relay em ambos os candidatos do par selecionado, transporte UDP, mensagem de eco correta e frame de video gerado recebido. O teste passou novamente usando ICE obtido do hello publico autenticado, em vez do arquivo original do provedor.
- Health publico confirmou turn=true e quatro entradas TURN; configuracao entregue ao cliente igual a configuracao privada. Dois clientes reais do aplicativo passaram pelos testes de sala/presenca/sinalizacao no endpoint WSS publico.
- Os processos antigos nao estavam mais rodando; o PID antigo do servidor havia sido reutilizado por outro aplicativo. Nenhum processo alheio foi encerrado. Foram iniciados novos processos de sinalizacao/tunel com recibo de posse atualizado. Nenhuma janela do aplicativo Vila do usuario foi controlada ou reiniciada.
- Ainda falta a confirmacao do compartilhamento entre os dois PCs reais do usuario e do amigo. A prova isolada de video/dados pelo TURN nao substitui esse teste.

TURN nao elimina falhas de credencial, cota, captura ou indisponibilidade. A sinalizacao deste piloto ainda depende do PC ligado e do tunel temporario. Monitorar a cota do provedor.

Fontes primarias: [Open Relay](https://www.metered.ca/tools/openrelay/), [Coturn e autenticacao temporaria](https://github.com/coturn/coturn/wiki/turnserver).
