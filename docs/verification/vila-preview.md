# Verificacao da primeira previa local

Data: 23/11/2026. Branch de desenvolvimento: `codex/vila-local-preview`.

## Base reproduzida

Risk-P2P `f8ae6fe7b0a11d4ecc6c172e1a5d9a5b5025677a`.

- Dependencias instaladas com pnpm 10.15.0 e lockfile congelado, inicialmente sem scripts de lifecycle.
- Typecheck dos seis pacotes com script correspondente: aprovado.
- Testes JavaScript/TypeScript originais: 265 aprovados em 64 arquivos, nenhum teste falhou.
- Build web original: aprovado.
- Backend Rust: 9 testes aprovados. O primeiro comando offline encontrou cache incompleto; o comando com acesso ao crates.io e lockfile fixo concluiu.

## Incremento da previa

- Testes novos: 7 aprovados, cobrindo armazenamento indisponivel/corrompido, normalizacao, contraste dos destaques e reinicializacao da sessao simulada.
- Suite final JavaScript/TypeScript: 272 testes aprovados em 66 arquivos.
- Typecheck final: aprovado.
- Build inclui `index.html` original e `preview.html` independente.
- A mensagem de chunk vazio `vendor-supabase` ja ocorre no build original; nao corresponde a erro da interface.

## Aceitacao interativa no navegador

Navegador interno, uma aba por vez, em `http://127.0.0.1:1470/preview.html`. Nenhuma acao foi executada no aplicativo Vila instalado.

| Cenario | Resultado observado |
| --- | --- |
| Salas | Selecionar sala altera os detalhes; busca filtra a lista; uma sala temporaria foi criada na sessao |
| Entrada e saida | Entrada mostra os controles; sair e entrar novamente reinicia microfone e compartilhamento simulados |
| Fonte | Janela e monitor podem ser selecionados; iniciar mostra conteudo sintetico e o aviso explicito de simulacao |
| Parada | Parar demonstracao devolve o player ao estado de espera |
| Temas | Claro, escuro e Sistema selecionaveis; Sistema resolveu para escuro no ambiente atual |
| Paleta | Sete selecoes, incluindo dourado, aplicadas e indicadas como selecionadas |
| Cor personalizada | HEX `#E879F9` sincronizou RGB para 232, 121, 249; valor permaneceu apos recarga |
| Digitacao incremental | Digitar `#123456` preserva os seis digitos; `#abc` expande para `#AABBCC` ao sair do campo |
| Cancelar cor | Restaurou o destaque salvo anteriormente |
| Movimento desligado | Classe `no-anim` aplicada e painel abriu com `transform: none` |
| Movimento ligado | Abertura do painel amostrada em execucao: escala aproximada de .948, .970 e .984, crescendo ate o tamanho final |
| Foco | Formulario inicia no nome; Shift+Tab fecha o ciclo dentro do painel; Escape fecha e restaura o foco no acionador |
| Fundo do painel | Fundo inteiro, incluindo barra superior e aviso, fica inert; backdrop cobre a janela e foco permanece dentro do dialogo |
| Aviso | Enviar teste mostrou o aviso local sem permissao de notificacao do sistema |
| Console | Nenhum erro capturado durante os cenarios de aceitacao |

Foram corrigidos o foco inicial do formulario, a flexao de "1 pessoa", a expansao prematura de HEX e o isolamento/retorno de foco dos paineis durante a revisao. A recarga reinicia salas e sessao de demonstracao, preservando somente preferencias visuais.

## Launcher

- Pre-condicoes verificadas sem iniciar processo.
- Inicio do servidor em loopback confirmado por resposta HTTP 200.
- Segunda consulta reutilizou o servidor com PID/caminho/horario de criacao conferidos pelo recibo, sem abrir outro processo.
- A opcao de encerramento so atua no processo que corresponda ao recibo. Nao foram encerrados aplicativos ou servidores alheios.
- Falha de gravacao do recibo provocada marcando somente o arquivo da tarefa como leitura: erro capturado e nenhum listener restante na porta 1470. A propriedade foi restaurada e o servidor reiniciado com HTTP 200.

## Revisao da apresentacao final

A pedido do usuario, removidos a carinha flutuante, status "Local", icone de informacoes do topo, badge "PREVIA", rodape de demonstracao, avisos de teste e demais textos de simulacao. As salas aparecem sem participantes ficticios; o player sintetico foi retirado. Audio, volume e compartilhamento ficam desativados ate integracao real, sem indicar chamada ou transmissao em andamento.

Runtime Electron 43.4.0 preparado pelo script do pacote fixado. Janela propria aberta no Windows, com perfil isolado e 4 processos, aproximadamente 361 MB em conjuntos de trabalho na amostra inicial (soma nao representa memoria exclusiva). A aba duplicada do navegador foi fechada. A janela atualizada foi conferida pela arvore de acessibilidade: titulo "Vila Conexoes", topo limpo, perfil sem rotulo de teste, salas sem participantes ficticios e botao "Entrar na sala". Typecheck web e build aprovados apos as alteracoes.

Os cenarios de demonstracao registrados acima sao historicos da primeira entrega e ja nao descrevem a interface atual.

## Limites atuais

Nao foram validados captura de tela/audio nativa, permissao de dispositivos, dois PCs, TURN, estabilidade de chamadas, FPS apresentado ou consumo do aplicativo durante chamadas. A abertura da janela Electron nao valida esses recursos. Os testes de backend e transporte nao substituem esses cenarios.

O modo Sistema foi testado com a preferencia atual; uma alteracao real de tema ou movimento reduzido do Windows nao foi automatizada. Nao ha instalador nem publicacao remota nesta entrega.
