# TURN no piloto Vila Conexoes

**Objetivo:** ativar um relay TURN real para o teste remoto autorizado pelo usuario, sem despesas nem controle das janelas do usuario.

**Arquitetura:** manter sinalizacao e P2P atuais. O servidor ja entrega iceServers autenticados no hello e o transporte os repassa ao RTCPeerConnection. Preferir configuracao do servidor, sem redistribuir o cliente. TURN gerenciado gratuito evita expor portas de midia no PC; Coturn proprio exigiria um servidor publico. Chaves administrativas ficam somente em .risk, fora de Git e pacotes.

## Validacao do recurso

- [x] Conferir suporte ICE no servidor, cliente e transporte, configuracao e variaveis sem imprimir segredos. Nenhum TURN existente encontrado.
- [x] Consultar documentacao oficial Open Relay e Coturn. Avaliar static-auth publicado gratuitamente antes de exigir conta do usuario.
- [x] Testar alocacao com Electron isolado, sem janela visivel, iceTransportPolicy=relay e canal de dados gerado. Endpoint de demonstracao sem relay (701).
- [x] Preparar importacao validada de credenciais e pedir somente a configuracao de uma conta gratuita. Nao usar credenciais achadas em terceiros nem contratar planos.

## Ativacao e evidencias

- [x] Testar a entrega autenticada de TURN e ausencia de credenciais em health/erros. Cinco testes do importador e 17 testes do servidor/peer passaram.
- [x] Provar transferencia entre dois peers com relay obrigatorio e selectedCandidatePair do tipo relay. Mensagem e frame gerado recebidos; prova repetida com ICE entregue pelo servidor publico.
- [x] Aplicar configuracao somente apos a prova e conferir recibo de posse. Processos antigos ja encerrados; PID antigo reutilizado por outra aplicacao, preservada. Novo servidor/tunel iniciados sem dirigir janelas do usuario.
- [x] Conferir health publico e hello autenticado; dois clientes passaram no fluxo publico de salas e sinalizacao. Documentado trial real de 500 MB e atualizado arquivo de conexao.

Concluido: credencial obtida pelo painel autorizado, guardada em .risk e TURN ativado. Confirmacao entre os PCs reais permanece etapa do teste com amigo.
