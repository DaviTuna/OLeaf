# Reparar movimento e resposta da interface Vila

Referencia aprovada pelo usuario: Vila / BV Task Assist original, somente leitura. Corrigir o aplicativo existente, sem redesenhar a marca, sem backend e sem operar janelas.

## Evidencias no codigo

- Original: navegacao com fade de 160ms; cards com fly em wrapper temporario, hover de -3px/220ms e icone com mola de 260ms.
- Atual: escala/translacao na pagina e no proprio botao do card com fill both. A animacao retida disputa transform com o hover.
- Original: grow 520/340ms, quintOut/cubicIn, conteudo revelado via --co, backdrop independente 260/280ms.
- Atual: 21 amostras, texto comprimido desde o inicio, backdrop e dialogo no mesmo elemento animado; cancelamentos e conclusoes desmontam sem saida; efeitos WAAPI nao liberados ao terminar.
- Selecao de sala recria toda a lista de modelos, mesmo sem alteracao dos dados.

## Implementacao

- [x] Testar ciclo de animacao: liberar efeitos na entrada, interromper sem salto, fechar uma vez, cancelar no unmount, finalizar quando movimento for desligado.
- [x] Portar curvas/tempos e revelacao de conteudo; separar backdrop; todos os caminhos de fechamento compartilham a mesma saida.
- [x] Separar entrada dos cards e hover, aplicar respostas de foco/pressao/icone da referencia e corrigir largura/rolagem em janelas menores.
- [x] Evitar recriar dados e renderizar cards inalterados ao selecionar uma sala.
- [x] Executar testes sem GUI, tipos, build e revisao estatica. Documentar que fluidez percebida/FPS nao foram medidos nesta etapa.

Sem dependencias novas, monitor permanente, flags globais de GPU, reinicio do app ou automacao do computador. O usuario ja definiu e autorizou a referencia visual e a correcao; nao requer nova escolha de design.
