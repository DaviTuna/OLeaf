# Correcao de movimento e resposta da Vila Conexoes

Referencia: codigo original da Vila / BV Task Assist, em `C:/Users/DaviTuna/Documents/Mineração de Ofertas/work/vila-taskassist-pilot`, consultado somente para leitura. Nenhuma janela foi aberta, focada, reiniciada ou automatizada nesta correcao.

## Comparacao realizada

| Comportamento | Referencia lida | Problema encontrado | Correcao |
| --- | --- | --- | --- |
| Navegacao | `src/lib/MainApp.svelte` | Pagina inteira escalava/transladava por 300ms | Fade de 160ms, sem transformar o conteudo inteiro |
| Entrada de cards | `src/lib/pages/Tasks.svelte` | Entrada e hover disputavam o transform do mesmo botao; fill both ficava retido | Entrada em wrapper temporario, com preenchimento somente durante o atraso; botao livre para hover |
| Hover de cards | `src/lib/tasks/TaskCard.svelte` e `src/lib/conceptions/ConceptionCard.svelte` | Apenas alteracao de fundo e deslocamento; icone estatico | Elevacao de 3px/220ms, borda dourada, sombra por tema, titulo e icone com curva de mola de 260ms |
| Paineis | `src/lib/anim.ts`, `src/lib/tasks/TaskEditor.svelte` | Conteudo comprimido desde o inicio, efeitos retidos, fechamento inconsistente | Grow quintOut/cubicIn de 520/340ms, revelacao tardia do conteudo, descarte de efeitos de entrada e saida compartilhada |
| Fundo do painel | `TaskEditor.svelte` | Fade aplicado ao ancestral de todo o dialogo | Fundo independente com 260/280ms; sem desfoque de video ativo |
| Selecao de sala | Controller e componentes atuais | Lista/modelos recriados a cada selecao | Modelos preservados; cards inalterados podem pular a renderizacao |

O movimento usa keyframes executados pelo navegador. Nao ha loop de JavaScript por frame, leitura de layout por frame, biblioteca de animacao nova, reserva permanente com will-change ou alteracao de flags de GPU. A mudanca da paleta e aplicada antes da pintura e seu calculo e reutilizado enquanto cor/tema nao mudam.

## Interrupcoes e recursos

- Escape durante a abertura inicia a saida do progresso atual, sem reiniciar do tamanho final.
- Cancelar, X, fundo, conclusao de formulario e conclusao do compartilhamento passam pelo mesmo ciclo de saida.
- Cancelar uma captura pendente invalida a operacao imediatamente; so a remocao do painel espera a animacao. Um stream que chegue durante a saida e descartado. Fechar depois de uma captura bem-sucedida preserva o stream.
- Desmontar cancela efeitos sem executar uma conclusao antiga; fechar repetidamente nao duplica a operacao.
- Desativar movimento, redimensionar ou ocultar a janela conclui a transicao atual. Reativar movimento nao repete a entrada.
- O layout permite quebra das acoes do cabecalho, detalhes abaixo dos cards em janelas estreitas, rolagem do corpo de formularios e tamanho estavel do seletor de fontes.

## Evidencia

Suite completa: 319 testes aprovados, sendo 23 desktop, 7 protocolo, 69 RTC e 220 web. Os nove testes de movimento usam doubles da API de animacao, sem navegador grafico; verificam liberacao de efeitos, revelacao de conteudo, interrupcao, fechamento unico, desmontagem, movimento desligado, origem ausente e a integracao de cancelamento/sucesso com CaptureSession. O teste de estabilidade dos modelos de sala falhou antes da correcao e passou depois. O teste de cancelamento durante a saida tambem foi observado falhando antes da correcao.

Revisao independente somente de codigo: aprovada apos corrigir o cancelamento imediato. Typecheck dos seis projetos do workspace e build web aprovados. O build mantem o aviso preexistente de chunk vazio vendor-supabase.

## Limites da verificacao

Esta etapa verifica codigo, estados e ciclo de recursos. Nao mede FPS, tempo de frame, uso de GPU, latencia de entrada ou a fluidez percebida na janela real. Nao e uma comparacao visual lado a lado com a Vila original. Esses resultados exigem executar um roteiro visual autorizado; nao foram inferidos dos testes automatizados.
