# OLeaf 0.4.2 — correções da auditoria e instalador

> **For agentic workers:** Use superpowers:subagent-driven-development ou execução no checkout atual autorizado. O relatório outputs/oleaf-audit-041/relatorio.md foi apresentado e o usuário aprovou sua implementação com “Ent faz isso”. Não repetir aprovação de escopo.

**Goal:** Corrigir os quatro problemas prioritários, hidratar imagens tardias de continuidade e entregar o pacote/instalador OLeaf atual com validação.

**Architecture:** Preservar as conexões diretas e o perfil existentes. Troca de áudio será transacional em frontend e roteador nativo; operações de mídia terão filas por sala, mantendo ordem SDP; hidratação de imagens atualizará somente dados autorizados do standby. Uma sequência de build produzirá web, bundles Node e áudio release e empacotará a entrada preview.cjs usando NSIS, sem configuração de infraestrutura legada.

**Tech Stack:** TypeScript/React19, Electron43.4, WebRTC, Node/ws, Rust WASAPI, PowerShell, electron-builder/NSIS existentes.

## Global Constraints

- Versão entregue 0.4.2. Preservar identidade/armazenamento em VilaConexoes-P2P e os dados de salas/perfil; não encerrar/reiniciar apps do usuário.
- Nenhum servidor externo, STUN/TURN, serviço pago, certificado pago ou alteração automática de firewall/roteador. Instalação por usuário, desinstalação preserva dados por padrão.
- Checkout tem alterações anteriores autorizadas; trabalhar no estado atual e tirar baseline em .risk, sem reset/stash/clean/commits automáticos ou trocar de branch.
- Prefixar todo comando shell com rtk. Um worker para testes; builds pesados sequenciais. Consultar RAM antes de lotes pesados.
- Escrever testes de regressão e observar falha antes da implementação. Preservar sinais/IDs e vídeo saudável na sucessão e mídia entre salas.
- Não afirmar 120 FPS/4K em jogos ou WAN apenas a partir de teste local/sintético. Não embutir configurações, chaves, perfis ou logs privados na distribuição.

## Task 1: Troca de áudio transacional

**Files:** apps/web/src/vila-preview/capture-session.ts e capture-session.test.ts; apps/desktop/preview-audio.cjs e src/preview-audio.test.ts.

- [ ] Regressão: fonte inicial com áudio, nova inicialização falha; vídeo e áudio originais continuam vivos e rota permanece coerente. Testar falha nativa antes de ready, cancelamento, falha posterior e sucesso que encerra somente a fonte substituída.
- [ ] Executar testes direcionados e registrar a falha que corresponde ao probe da auditoria.
- [ ] Roteador mantém captura ativa enquanto prepara nova; apenas ready confirma substituição. Identificar pending/active por ID para cancelar sem interromper captura anterior; backpressure/ACK continuam limitados.
- [ ] CaptureSession mantém áudio anterior até confirmação da nova fonte; liberar a sessão antiga somente no commit. Falha/cancelamento deve limpar somente a tentativa. Não parar track/publicação anterior por callbacks de uma tentativa obsoleta.
- [ ] Executar testes web e desktop direcionados, relatar comandos e resultados em .risk/042-audio-report.md. Revisão independente da alteração.

## Task 2: Isolamento da mídia por sala e imagens tardias

**Files:** peer-session.ts/test.ts; room-succession.ts/test.ts; direct-client.ts; pilot/direct-runtime.cjs e testes se necessário; bundles Node gerados.

- [ ] Regressão: primeira sala com admissão pendente, segunda deve negociar sem aguardar a primeira; sinais da mesma sala permanecem ordenados. Saída/close durante admissão não recria transporte ou publica captura indevida.
- [ ] Introduzir filas por sala e barreira settled que aguarde tarefas atuais; coalescer reconciliações redundantes, preservar ordenação por conexão e invalidar trabalho em sala encerrada.
- [ ] Regressão: preparar standby sem imagem; imagem autorizada chega depois com mesmo stateId; standby recebe bytes por hash sem bloquear prontidão. Reutilizar prepareSuccession autenticado quando o conjunto de hashes disponíveis mudar, evitando nova API de confiança. Deduplicar hidratação, ignorar dados obsoletos e cancelar ao sair. Não autorizar importação de checkpoint arbitrário pelo renderer.
- [ ] Executar regressões e testes de sucessão, gerar bundles e validar. Relatar em .risk/042-media-report.md e revisar.

## Task 3: Pipeline e instalador atuais

**Files:** package.json, manifestos/locks ativos, pilot/Build-Portable.ps1, novos scripts de build/release, config NSIS OLeaf, versão central usada pela UI/diagnóstico; testes do pipeline.

- [ ] Regressão do contrato de release: entrada preview.cjs e seus recursos, versão única0.4.2, build de áudio release com target correto, web/bundles gerados antes do staging. Gate deve falhar no caminho antigo.
- [ ] Unificar versão consumida pela UI/diagnóstico/pacote e alinhar manifestos verificados pela release. Manter ferramentas legadas explicitamente separadas.
- [ ] Pipeline Windows gera web dist, bundles e áudio release via comandos locais; constrói pasta nova, valida hashes/manifesto e NSIS com --publish never. O comando principal package:win deve usar esse pipeline.
- [ ] Config NSIS instala OLeaf por usuário, permite diretório, usa executável/ícone reais, preserva perfil na desinstalação; nenhum piloto/Supabase é exigido para OLeaf.
- [ ] Rodar gate, testes do pipeline e build real. Verificar extração/conteúdo do instalador antes de executá-lo. Não instalar por cima do app atual nem desligá-lo automaticamente. Relatar em .risk/042-package-report.md.

## Task 4: Integração e entrega

- [ ] Revisar alterações contra baseline e resolver achados críticos/importantes.
- [ ] TypeScript, suítes web/desktop/RTC/backend relevantes em um worker e builds. Verificar regressões nativas61 de UI e17 de sucessão no pacote, default launch, áudio com fixture isolada.
- [ ] Validar instalador e aplicação extraída com perfil temporário. Se não houver VM Windows limpa, declarar esse limite e não simular prova de instalação/desinstalação limpa.
- [ ] Gerar ZIP e recibo com versão, SHA256 e integridade; excluir segredos/perfil/arquivos de teste. Atualizar local com backup somente ao terminar, sem encerrar processos; orientar saída/reabertura.
- [ ] Registrar progresso e pendências reais; entregar links absolutos do ZIP, instalador e recibo. Não afirmar ganhos de FPS não medidos.

Melhorias não bloqueantes do relatório (orçamento agregado no modo automático, proporção dinâmica, cache e ponteiro) podem ser incorporadas após correções se couberem em regressões claras; não mudar tetos explícitos do modo personalizado ou a origem de armazenamento sem migração.
