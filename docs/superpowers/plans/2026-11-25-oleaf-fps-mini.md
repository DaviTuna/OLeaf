# OLeaf FPS e mini player — plano

**Goal:** analisar o limite relatado de FPS e cumprir o mini player já aprovado pelo usuário.
**Architecture:** medir taxas reais separadas da configuração; mini usa uma janela própria já autorizada e segura, com CSS mínimo próprio, arraste por pointer e controles sobrepostos.
**Tech Stack:** Electron43.4, React19, TypeScript, Vitest, fixtures Electron isoladas.

## Restrições

Continuar no workspace sujo preservando trabalho anterior. Não reiniciar aplicativo/serviço do usuário. Nenhum recurso pago. Nenhuma alteração especulativa de flags GPU/captura. Testes locais limitados; nenhum pixel de tela salvo pelos probes de FPS. Autorização já fornecida pelo pedido de arraste em qualquer lugar, vídeo sem moldura, controles no hover, sempre acima e toggle para voltar.

## 1. Análise FPS

- [x] Rastrear qualidade, captura, sender e contador sem presumir teto60.
- [x] Probe isolado em janela própria e monitor, contando e descartando frames; repetir60/120 e troca60→120.
- [x] Comparar relatório real: configurado120, FullHD, zero receptores. Configuração não é taxa medida; taxa real dessa sessão permanece desconhecida.
- [x] Acrescentar amostragem local limitada ao diagnóstico para medir quadros recebidos da captura e quadros exibidos sem depender de peers. Sem polling permanente; clones liberados ao terminar/fechar.
- [x] Testes de liberação, falha e cancelamento; relatório explicita origem e intervalo.

## 2. Mini player

- [x] Baseline independente da0.3.9.
- [x] Teste de arraste: vídeo/fundo movem janela, controle não move, botão direito não move, pequeno clique não inicia movimento, cancelamento solta.
- [x] Usar pointer capture e window.moveTo da própria janela, somente durante arraste; sem loop contínuo. Se API não mover na fixture nativa, usar ponte owner-scoped existente com comando restrito à janela mini.
- [x] Remover shadow/thickFrame nativos sem desabilitar segurança. Sempre acima já existe; preservar.
- [x] CSS exclusivo da mini janela, cobrindo toda a viewport. Sem copiar CSS global do app. Vídeo ocupa a janela inteira; botões sobrepostos no hover/teclado/toque e desaparecem ao sair/perder foco. Texto/cabeçalho permanentes removidos.
- [x] Preservar volume, silenciar, parar compartilhamento, voltar/fechar, proporção, persistência e o toggle existente no player principal.
- [x] Validar movimento real, geometria sem margem, estados hover/leave/blur, áudio e retorno com stream original vivo na fixture Electron.

## 3. Entrega0.3.10

- [x] Typecheck e suites desktop/web afetadas; build sequencial.
- [x] Revisão focada conforme requesting-code-review; corrigir achados importantes.
- [x] Smoke do pacote isolado. Atualização local com backup sem reiniciar usuário. ZIP com CRC/hashes e exclusão de perfis/segredos.
- [x] Relatório com medições e limite explícito: não chamar120 estáveis de comprovados, nem chamar limite do usuário resolvido sem medição correspondente.
