# OLeaf — implementação do escopo aprovado

Executar nesta cópia preservando o trabalho existente. Recuperação em `.risk/recovery-2026-11-25-ui`. Não alterar backend/servidor, infraestrutura ou credenciais, não reiniciar aplicações do usuário. Não gerar ZIP para entrega. Especificação completa em `../../../../../outputs/escopo-completo-oleaf.md` (caminho relativo a este documento deve ser resolvido pela raiz do workspace).

## Alterações finais que prevalecem

- Remover todas as imagens decorativas de cards e modais. Preservar fotos reais de perfil e personalização por banner/ícone enviado pelo usuário nas salas.
- Remover o seletor Melhor leitura/Vídeo mais fluido e Prioridade. Adaptação automática equilibrada; controles diretos de resolução/FPS/bitrate permanecem.
- Sem backend nesta entrega. Personalizações ausentes no protocolo devem persistir localmente e suas limitações devem ser informadas.

## Tarefas

- [x] 1. Salas: cards compactos, sem ordinais/todas as salas/aside gigante; clique direto entra; menu contextual e arrastar/reordenar com alternativa teclado; participantes em fotos sobrepostas até cinco e excedente, mantendo status textual. Personalização ícone/cor/banner nos cards, menu e criação/edição. Sidebar clique em sala desconectada mostra prévia antes de entrar. Salas conectadas em menu pesquisável limitado.
- [x] 2. Configurações/perfil/créditos: persistência robusta do nome, layout centralizado, retirar conexão entre computadores, sons persistentes com seis eventos aprovados, créditos sem pausar/licenças, visual:mkrbv, foto com óculos no verso. Nenhuma arte decorativa.
- [x] 3. Mídia: controles camera/tela separados em sidebar, câmera imediata e troca pelo menu, fontes reais em dois passos, controles diretos 480p..4K/15..120FPS/1..50Mbps e sem seletor de prioridade. Barra sobe no hover; fullscreen reversível; menu contextual volume 0..200 com amplificação real e sem duplicação; múltiplas fontes em grid/foco.
- [x] 4. Desktop: fechar esconde para bandeja, menu próprio, restaurar janela, saída explícita, ícone de app; mini player reaproveita fluxo e escala áudio até 200%; persistir/clamp limites existentes. Sem interromper janela atual.
- [x] 5. Integração e verificação: testes comportamentais, typecheck/build, verificação UI isolada sem acessar câmera/tela real, revisão do diff, pacote portátil sem ZIP se seguro. Atualizar escopo e registrar o que exige backend e o que foi validado.

## Verificação

Testar primeiro comportamentos críticos: restauração de perfil; isolamento de sala; normalização sem prioridade e FPS120; ganho 2x; estado fullscreen; ordenação/personalização local; fechamento/restauração de bandeja. Testes existentes devem continuar passando ou serem atualizados somente quando a expectativa anterior foi explicitamente revogada. Não criar testes que apenas repitam CSS.

## Evidência e limites

Revisão independente em `.risk/final-ui-review.md`; correções de isolamento entre salas, foco por teclado e referência de janela destruída aplicadas. Foto do verso com óculos integrada. Personalização de salas local por exclusão explícita do backend. O código do servidor e bundle local permaneceram idênticos à recuperação inicial (SHA256 comparado). Backend/infra não foram alterados. Validação final e entrega registradas em `outputs/oleaf-validacao` na raiz do workspace.
