# Correção visual aprovada — Configurações e Créditos

O usuário autorizou corrigir agora a fidelidade às prévias aprovadas, incluindo ImageGen para a arte e movimento realmente perceptível. Preservar o layout, floresta, retrato original, contatos, opções e comportamento P2P. O novo requisito de banners sem corte permanente continua apenas no escopo.

## Diagnóstico e direção
- Amostras de tema não têm regra de hover; seleção aparece sem transição. Swatches têm apenas aumento de 8%.
- Os ramos atuais são SVGs simples com deslocamento de 4 px em 11 s; a entrada comprime a composição do modal em uma faixa, diminuindo ainda mais as folhas. O brilho passa só ao final de um ciclo de 9 s.
- Referências finais: `OLeaf-configuracoes-creditos-folhas-1920x1080.png` e `OLeaf-creditos-contatos-acoes-1920x1080.png`, na pasta outputs acima do projeto.
- Usar atlas transparente feito no ImageGen, com dois ramos detalhados e duas folhas isoladas. Cada elemento será uma camada independente, com proporção preservada; o atlas não será uma captura do painel inteiro.
- Ramos com balanço suave e folhas soltas visivelmente flutuantes; trilhas verdes com reflexo curto. Entrada usa composição própria, sem achatar a arte do modal. Fundo da floresta estático; animações somente na pequena área decorativa visível e com foco.
- Temas, cores e ações com hover/foco perceptíveis e pressionamento curto; seleção com anel e confirmação animados. Continuar respeitando Animações desligado e movimento reduzido.

## Execução
- [x] Reproduzir no Electron o hover ausente antes da correção e guardar snapshot da fonte 0.5.3.
- [x] Persistir e otimizar o atlas ImageGen no projeto, documentando prompt/origem. Sem serviço/API pago adicional.
- [x] Implementar folhas em camadas, luz e movimentos; manter observação de foco/visibilidade/interseção e limpeza existentes.
- [x] Conferir hover/seleção, deslocamento real das folhas, pausa/retomada, movimento reduzido e dimensões Full HD/compactas em testes de navegador oculto com perfil independente.
- [x] Verificar regressões, build e executável candidato local. Sem instalador ou publicação.
- [x] Aplicar somente quando o app real estiver fechado; não matar/reiniciar a instância do usuário automaticamente. Preservar perfil, atalhos e backup.

Concluído em 27/11/2026 na versão local 0.5.4. Evidências em `outputs/oleaf-botanical-motion-validation`, acima da raiz do projeto; aplicativo real fechado, dados preservados e nenhum instalador.
