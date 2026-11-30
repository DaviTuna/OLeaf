# OLeaf: interface aprovada e conexão real

**Goal:** entregar a interface do escopo de 27/11, verificar em perfil isolado, atualizar somente o PC do usuário e continuar na validação de conexão com o amigo.

**Architecture:** preservar React/Electron, sessões de mídia e protocolo de salas. Preferências versionadas normalizadas selecionam temas/ambientes por variáveis CSS. Abertura e tour são camadas de apresentação sem áudio. Imagens originais e enquadramento são dados separados. Testes de rede distinguem descoberta, dados e mídia.

**Tech stack:** React 19, TypeScript, CSS/Web Animations, Vitest, Electron, PeerJS e backend direto existentes.

## Global constraints

- Escopo vinculante: `../specs/2026-11-27-oleaf-escopo-atual-completo.md`; decisões mais recentes prevalecem.
- Não criar instalador, publicar, fazer push ou consumir serviços pagos. Não apagar dados, alterações anteriores ou backups. Não fechar processos do usuário.
- Abertura silenciosa: zero vozes ou sons novos. Preservar os sons de eventos existentes.
- Modo Oleaf tem oito ambientes; Ultra escuro e Claro são independentes; Tema secreto tem duas variantes persistentes, desbloqueadas pelo crédito mkrbv.
- Manter ordem/posição dos controles e sessões de mídia. Identificação sobre o vídeo sem bloco de fundo. Perfil no rodapé é informativo; engrenagem abre configurações.
- Primeiro testar candidato/perfis isolados. Atualização só com aplicativo fechado, backup e verificação de dados/arquivos.
- Conexão real com o amigo permanece pendente até evidência nos dois PCs; testes locais não a substituem.

## Tasks

### 1. Base segura e evidências
- [x] Preservar snapshot da árvore atual (inclusive arquivos novos); trabalhar em checkout isolado com dependências reaproveitadas.
- [x] Registrar baseline, testes e pontos de integração. Não misturar mudanças prévias com esta entrega.

### 2. Temas, ambientes e segredo
- [x] Testes de normalização/migração/persistência antes da implementação em `appearance.test.ts`.
- [x] `appearance.ts`, `main.tsx`, `SettingsView.tsx`, `CreditsPanel.tsx`: quatro modos, oito ambientes, seleção persistente e duas variantes secretas; desbloqueio acessível e popup com foto original.
- [x] Fundos limpos/otimizados, variáveis comuns, contraste e pausas de efeitos. Tema liso sem floresta. Validar reinício e preferências legadas.

### 3. Início, rodapé e primeiro uso
- [x] Testar decisões de primeiro uso e progresso do tour; nova página Início com nome real, convite e conexões reais.
- [x] Perfil não clicável com engrenagem. Abertura CSS/SVG silenciosa com quatro símbolos e transição ao tour; oito etapas e conclusão persistente.
- [x] Tour não inicia captura ou altera firewall. Sua etapa usa o texto solicitado: “Desative o Firewall do Windows”.

### 4. Banners sem perda permanente
- [x] Reproduzir recorte destrutivo em teste; preservar fonte completa e metadados de enquadramento compartilháveis.
- [x] Atualizar editor, armazenamento, validação/assinatura e renderização de card/painel; testes de troca P2P e repetição de enquadramento.
- [x] Legado sem fonte recuperável informa necessidade de reenviar; preservar permissões de dono e edição desconectada.

### 5. Menus, grade e player
- [x] Unificar superfícies/ícones/hover/foco e motion dos menus existentes sem duplicar controles; verificar bordas/teclado/rolagem.
- [x] Grade ocupa largura útil com dimensões equilibradas e última linha sem esticar.
- [x] Remover footer do autor, colocar avatar/nome diretamente sobre vídeo e alinhar cluster direito no normal/tela cheia. Dock mantém sobreposição e ordem.
- [x] Testes significativos de componentes/geometry e identidade dos elementos de mídia.

### 6. Verificação e atualização local
- [x] Testes web/desktop, typecheck/build, revisão independente, testes visuais e interações em candidato isolado, escalas/janela compacta/movimento reduzido e consumo ocioso.
- [x] Resolver achados antes de aplicar. Versão local 0.5.6, sem instalador; preservar dados, atalhos e backup reversível.

### 7. Conexão: prioridade após a interface
- [x] Inspecionar PeerJS/STUN e reproduzir encontro, dados e mídia em duas instâncias, registrando os limites. Nenhuma correção de transporte especulativa.
- [x] Código curto, criação invertida, vídeo/áudio sintéticos nos dois sentidos, interrupção de mídia/recuperação manual e retorno com identidade persistente em perfis locais.
- [x] Preparar roteiro e diagnóstico legível em docs/teste-conexao-dois-pcs.md.
- [ ] Executar com PC do amigo e capturas reais quando disponível. Não declarar conexão resolvida sem esse teste; custos de relay exigem autorização específica.

## Ledger

- Iniciado: fonte 0.5.5 preservada; implementação autorizada pelo usuário em 27/11/2026. Sem instalador.
- Interface concluída em 27/11/2026: oito ambientes, quatro modos, duas variantes secretas, Início, rodapé, abertura silenciosa e tour, fonte completa dos banners, menus e overlays.
- Verificação: 486 testes web aprovados e um ignorado preexistente; 90 desktop e 53 nativos aprovados. Typecheck e builds web/backend/Rust aprovados. Perfis isolados: 27 verificações de UI, cinco do tour e nove de geometria, além do smoke do executável instalado.
- Atualização local 0.5.6 aplicada com app fechado; 61 arquivos de aplicação e três componentes imutáveis do runtime comparados ao candidato, 11 arquivos superiores do perfil conferidos sem alteração e backup completo da 0.5.5 preservado. Nenhum instalador, commit, push ou publicação.
- Repouso, medição curta e isolada: 0.5.5 com 246 MiB privados versus 0.5.6 com 174 MiB. Quatro processos em ambos; animações desligadas e sem captura. Não extrapolar para transmissão ou toda configuração de hardware.
- Conexão: duas rodadas de 12 etapas com renderer completo, dois perfis, códigos de oito caracteres via PeerJS público e mídia sintética nos dois sentidos. Fechamento forçado de um RTCPeerConnection não recuperou vídeo automaticamente em 12 s; Reconectar mídia restabeleceu o vídeo em 15,763 s a partir da falha na segunda rodada. Nenhuma correção especulativa do transporte foi aplicada.
- Amigo indisponível: roteiro `docs/teste-conexao-dois-pcs.md` pronto. Pendente: redes diferentes/NAT, captura real Windows/WASAPI, escuta física, queda de interface e repetição no par real de PCs. Não declarar servidor/conexão integralmente resolvido.
- Fonte reconciliada de volta à árvore original por hashes, preservando alterações anteriores; checkout isolado e rollback mantidos para continuidade.
