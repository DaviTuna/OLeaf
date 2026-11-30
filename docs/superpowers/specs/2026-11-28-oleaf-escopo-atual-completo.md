# OLeaf — escopo completo consolidado
**Atualizado em 28/11/2026 · Prioridade: estabilidade das salas, convites e transmissões**

Este é o documento vigente. Consolida as decisões mais recentes da conversa e substitui, como referência de trabalho, o escopo de 27/11/2026 e seus adendos. Os documentos anteriores continuam como histórico.

**Esta rodada é de escopo e análise. Não inicia implementação, atualização do aplicativo, publicação ou contratação de serviços.**

## 1. Prioridades e situação real

| Ordem | Frente | Situação |
| --- | --- | --- |
| P0 | Existência e disponibilidade da sala sem exigir participação do criador | Falha relatada; correção pendente |
| P0 | Copiar convite de uma sala recém-criada, antes de entrar | Falha reproduzida pelo usuário; condição incompatível encontrada no código |
| P0 | Todos os participantes aptos a continuar hospedando a mesma sala | Requisito obrigatório; o comportamento atual não atende de forma confiável |
| P0 | Quedas, telas que não aparecem, áudio e reconexão sem sair/reabrir | Falhas recorrentes relatadas pelos amigos; correção e aceite real pendentes |
| P1 | Barra de controles ancorada no centro inferior do vídeo | Deslocamento para cima relatado; correção pendente |
| P1 | Parágrafo “Um espaço…” centralizado no estado vazio de Salas | Desalinhamento identificado; correção pendente |
| Preservar | Identidade visual, ambientes, temas, menus, Início, tutorial e recursos existentes | Base já entregue; preservar o aprovado e corrigir regressões |
| Preservar | Instalador offline 1.0 e abertura corrigida | Última revisão entregue: FileVersion 1.0.0.2; não é prova de estabilidade das salas |

### O que os testes anteriores significam

- Houve testes locais e automatizados, inclusive com dois clientes e mídia sintética. Eles não encerraram a validação em uso real.
- O usuário e os amigos já testaram o aplicativo e encontraram falhas. Portanto, o aceite real de conexão, continuidade e transmissão **não foi atingido**.
- Não continuar afirmando “tudo resolvido” com base apenas em testes locais, criação de sala, código gerado ou canal de dados conectado.
- Priorizar o funcionamento das salas e transmissões antes de novas decorações ou recursos.
- Não declarar uma correção aplicada no PC ou distribuída quando apenas o fonte, o escopo ou uma prévia tiver sido alterado.

## 2. Prioridade P0 — existência, hospedagem e continuidade das salas

### 2.1. Comportamento exigido

São estados distintos:

| Estado | Significado |
| --- | --- |
| Sala criada | Identidade e dados persistidos; a sala existe |
| Sala hospedada | Uma ou mais instâncias elegíveis podem atender descoberta, convite e continuidade |
| Participação | O usuário escolheu entrar e aparece como participante |
| Publicação | O usuário confirmou uma transmissão de tela, câmera ou áudio autorizado |

- Criar uma sala salva os dados e prepara sua disponibilização, sem entrar automaticamente.
- Copiar ou compartilhar o convite não exige clicar em “Entrar na sala”.
- Uma sala criada não pode parecer inexistente até o criador entrar.
- Sair da sala encerra a participação e as publicações daquela pessoa. Não equivale a apagar a sala nem a desativar automaticamente sua hospedagem.
- Uma sala sem participantes deve poder continuar disponível enquanto houver uma instância elegível do OLeaf aberta, inclusive na bandeja, apta a hospedá-la.
- A saída do criador não pode tornar a sala indisponível enquanto outro anfitrião apto estiver online.
- Fechar o aplicativo de um anfitrião não encerra as réplicas dos demais.
- Quando todas as instâncias hospedeiras estiverem desligadas ou sem rede, preservar os dados e retomar a mesma sala quando uma réplica elegível voltar.
- Disponibilidade de serviço com todos os computadores desligados exige uma instância externa/sempre online. Isso é uma decisão de infraestrutura separada, não uma capacidade a prometer sem hospedagem.

### 2.2. Cada participante como anfitrião independente

- Cada participante admitido deve obter e manter uma réplica válida e atualizada do estado necessário para sustentar a mesma sala.
- O funcionamento não pode depender exclusivamente do PC do criador nem de um coordenador fixo.
- Todos os anfitriões elegíveis precisam estar preparados para continuidade. Uma transferência apenas presumida não atende ao requisito.
- Se houver coordenação temporária, outro anfitrião apto deve assumi-la automaticamente quando necessário; se o primeiro candidato falhar, tentar outro apto.
- Preservar identidade da sala, código aplicável, membros, identidade dos participantes, permissões e informações necessárias à mídia.
- Descoberta e convites devem alcançar um anfitrião disponível após a mudança de coordenação.
- Coordenar versões do estado, tentativas e eventos atrasados para evitar salas divergentes, participantes duplicados e sessões antigas sobrescrevendo as novas.
- Hospedar uma réplica não transfere a propriedade da sala nem concede permissões extras de edição ou exclusão.
- Persistir e restaurar a mesma sala, sem criar silenciosamente outra sala com aparência semelhante.

### 2.3. Relatos que devem virar cenários de regressão

- O criador sai e ainda há amigos conectados: a sala ficou indisponível.
- O último participante sai: a sala também ficou indisponível, mesmo quando deveria continuar hospedada.
- O criador ainda não entrou na sala recém-criada: não consegue copiar o convite nem fazê-la funcionar.
- Esses cenários permanecem pendentes até serem corrigidos e validados.

## 3. Prioridade P0 — convite e código curto funcionando de ponta a ponta

- Manter código curto e o fluxo de convite já definido.
- “Copiar convite” deve funcionar imediatamente após criar a sala, sem entrada automática e sem exigir participação.
- Validar o caminho completo: sala persistida, hospedagem/disponibilização, descoberta/publicação, obtenção de convite válido, cópia efetiva na área de transferência do Windows e entrada do destinatário.
- Confirmar a cópia colando o conteúdo e usando-o em outro cliente.
- Mostrar sucesso somente depois de copiar de verdade. Se falhar, identificar a etapa e apresentar erro útil, sem sucesso falso.
- Preservar somente a ação “Copiar convite”; não reintroduzir “Convidar” duplicado.
- Abrir o menu ou copiar não muda a sala em foco nem inicia participação, câmera ou transmissão.
- Tratar código inválido, indisponível, desatualizado ou com tempo excedido de forma coerente, preservando os dados existentes.
- A continuidade precisa manter o convite/código aplicável alcançável, sem depender de um endereço antigo do criador.

**Achado de leitura do código:** em apps/web/src/vila-preview/internet-gateway.ts, publishRoom rejeita uma sala sem rota serving com “Entre na sala para disponibilizar o código de convite.”. Essa exigência contraria o comportamento solicitado. O achado explica esse bloqueio; não comprova a causa de todas as quedas de mídia.

## 4. Prioridade P0 — estabilidade de tela, áudio e reconexão

### 4.1. Falhas relatadas

- Participantes caem da sala repetidamente.
- Uma pessoa não consegue ver a tela de outra.
- Clicar em reconectar faz a transmissão desaparecer.
- Para recuperar, as pessoas precisam sair/entrar da sala ou fechar/reabrir o aplicativo.
- Esses contornos não são o comportamento aceito.

### 4.2. Recuperação esperada

- Separar sinalização/coordenação, participação na sala, captura local, publicação e conexões de mídia.
- Recuperar apenas o participante ou fluxo afetado, preservando as conexões saudáveis.
- Uma falha de mídia não deve desmontar indiscriminadamente a sala inteira.
- Tentar recuperar a conexão e renegociar; reconstruir somente a conexão afetada quando necessário.
- Preservar e reaplicar as faixas ainda válidas, identidade da origem, intenção de publicar/assistir, estados de volume e áudio e informações de espectadores.
- Não exigir nova captura ou nova seleção de fonte quando a captura existente continua válida.
- Impedir cliques/tentativas concorrentes, negociações sobrepostas e eventos atrasados de removerem a transmissão recuperada.
- Distinguir oscilação transitória, falha persistente, saída voluntária e parada explícita da fonte.
- Fazer recuperação automática com espera progressiva e limites observáveis, sem expulsar participantes por uma breve oscilação.
- Não deixar o aplicativo eternamente “conectando”, esconder falhas ou mostrar uma sala vazia quando o estado ainda é desconhecido.
- “Reconectar esta transmissão” deve reparar aquela origem; os outros vídeos e áudios continuam.
- Recuperação não pode religar uma câmera, tela ou origem que o usuário parou voluntariamente, nem desfazer “Parar de assistir”.
- Trocar grade/destaque, tema, tamanho da janela ou abrir menus não recria conexão, captura, tracks ou players.

**Ponto concreto para investigação:** em PreviewApp.tsx, onRetryMedia passa por recoverRoom antes de peers.retry, inclusive quando uma transmissão específica foi indicada. Reproduzir e avaliar esse acoplamento; não tratá-lo como causa comprovada de todas as falhas.

### 4.3. Diagnóstico e capacidade

- Registrar etapa, motivo, tempos e identificadores de correlação para distinguir descoberta, sinalização, admissão, negociação, transporte, recebimento e decodificação.
- Não expor convites completos, tokens, credenciais ou dados privados nos relatórios.
- Medir vídeo efetivamente recebido/decodificado e áudio recebido; não usar apenas FPS configurado, conexão estabelecida ou envio anunciado como prova.
- Medir upload, CPU, memória, perdas e comportamento com múltiplos participantes/telas.
- Verificar os caminhos diretos e a disponibilidade/configuração de TURN para redes em que a conexão P2P direta não funciona.
- TURN complementa o transporte; não substitui a correção da existência e continuidade da sala.
- Avaliar SFU se múltiplos envios P2P forem um limite real de upload/CPU. Essa avaliação não autoriza migrar a arquitetura automaticamente.
- Não contratar, provisionar serviços pagos ou consumir créditos nesta rodada de escopo.

### 4.4. Aceite obrigatório com os usuários

| Cenário | Resultado exigido |
| --- | --- |
| Criar sem entrar | Sala salva e disponibilizada; convite copiável e utilizável por um amigo |
| Convite | Conteúdo realmente copiado e colado; entrada na sala correta |
| Criador sai com amigos presentes | Mesma sala continua, com mídia e possibilidade de novas entradas |
| Último participante sai | Sala continua atendida se ainda há anfitrião elegível aberto |
| Coordenador fecha/cai | Outro anfitrião apto mantém/retoma a mesma sala |
| Primeiro sucessor falha | Outro candidato apto é utilizado, sem duplicação de sala |
| Tela nos dois sentidos | Ambos conseguem iniciar, ver, parar e retomar fontes |
| Áudio nos dois sentidos | Recebido corretamente, sem duplicação ou retorno na prévia própria |
| Reconectar repetidamente | Não apaga a fonte nem exige sair da sala/reiniciar o aplicativo |
| Interromper/restaurar rede | Estados reais e recuperação da sala/mídia sem intervenção destrutiva |
| Entrada tardia | Novo participante vê publicações existentes e recebe o estado correto |
| Múltiplas telas e participantes | Conexões independentes, sem um fluxo quebrar os demais |
| Bandeja/minimização | Preservar hospedagem e atividades que já estavam autorizadas |
| Reabrir | Recuperar sala salva, identidade e preferências sem perda de dados |

- Executar em PCs e redes diferentes, com versões compatíveis, invertendo quem cria/transmite.
- Incluir pelo menos o par real do usuário/amigo e cenários com mais participantes para sucessão e transmissões simultâneas.
- Repetir as rodadas; registrar quantidade, duração, resultados, causas identificadas e limitações.
- Perfis isolados, loopback e mídia sintética são complementares.
- Se um cenário obrigatório continuar falhando, manter a estabilidade em aberto. Não aprovar tudo porque uma tentativa deu certo.

## 5. Prioridade P1 — correções visuais específicas pendentes

### 5.1. Parágrafo “Um espaço…”

- Centralizar horizontalmente “Um espaço para compartilhar sua tela e acompanhar quem está junto.” no estado vazio “Crie sua primeira sala”.
- Alinhar seu eixo central ao ícone, título e botões, preservando largura de leitura e quebra de linhas.
- Corrigir a cascata de CSS que sobrescreveu as margens laterais automáticas.
- O pedido é sobre o parágrafo puxado para a esquerda. Não mover o painel inteiro, mudar sua altura ou reposicionar o cabeçalho para compensar.

### 5.2. Barra de controles que sobe

- A barra de tela/câmera/layout/saída fica ancorada no **centro inferior da área do vídeo/transmissão**, sobre a imagem.
- Manter recuo consistente da borda inferior; usar o vídeo como referência, não a janela inteira com lateral/participantes.
- Não subir sozinha, saltar ao mudar estado, redimensionar ou abrir menus.
- Menus e seletores abrem em sobreposição, sem reservar espaço que empurre a barra.
- Preservar ordem e funções dos controles e o visual aprovado.
- Conferir janela normal, maximizada, tela cheia, grade/destaque e tamanhos suportados.
- Controles direitos usam a mesma superfície de referência, recuos coerentes e encaixe sem colisões.

## 6. Identidade, temas e ambientes a preservar

- Nome: **OLeaf**, com sua própria folha/logo, ícone e janela integrada.
- Quatro opções principais: **Modo Oleaf, Ultra escuro, Claro e Tema secreto**.
- O antigo Escuro virou Modo Oleaf. Não criar outro Escuro duplicado.
- Ultra escuro recupera a base preta/lisa anterior à floresta, preservando os recursos e animações.
- Claro mantém a apresentação clara própria.
- Sistema foi substituído pelo Tema secreto; não reintroduzir acompanhamento automático do tema do Windows.
- Seletores têm miniaturas, nomes acessíveis, foco e seleção reais.
- Fundo, superfícies, menus, botões, logo, ícones, bordas e luzes acompanham o tema/ambiente, inclusive a bandeja.
- Fotos, banners, cores próprias das salas e ícones das redes sociais preservam sua identidade.
- Ações destrutivas/erros continuam distinguíveis, com contraste e sem realces fixos incompatíveis.
- Salvar/restaurar tema, ambiente, cor personalizada e preferências sem flashes, reset de dados ou alteração de mídia.

### 6.1. Oito ambientes do Modo Oleaf

| Cor | Ambiente | Direção visual |
| --- | --- | --- |
| Verde | Floresta | Árvores, vegetação, profundidade e luz verde |
| Azul | Mar | Oceano, ondas, rochas e iluminação azul |
| Turquesa | Subaquático | Recifes e luz atravessando a água |
| Laranja | Deserto | Dunas, rochas, pôr do sol, areia/cobre |
| Vermelho | Vulcânico | Rocha escura, lava e destaques vermelhos |
| Roxo | Floresta encantada | Cristais, vegetação e névoa violeta |
| Rosa | Reino Doce | Castelo da Princesa Jujuba e paleta rosa/ameixa |
| Preto | Espaço | Estrelas/planetas e detalhes claros/prateados |

- São oito ambientes dentro do Modo Oleaf, mantendo a interface, posições e funções.
- A escolha coordena fundo contínuo e superfícies; não troca só o papel de parede deixando os menus verdes.
- Usar o ambiente na lateral, barra superior, Início, Salas e Configurações.
- O ambiente Espaço é normal; não desbloqueia nem substitui o Tema secreto.
- Preservar cor personalizada sem tentar gerar um ambiente para cada HEX.
- Fundos locais, estáticos, otimizados e carregados conforme necessário, com transição suave.

### 6.2. Tema secreto

- Cartão inicialmente preto com cadeado, como personagem bloqueado; não aplica o tema nem entrega a instrução do segredo.
- Desbloqueio em Créditos ao clicar na atribuição visual **mkrbv**, referida pelo usuário como “mrkbv”.
- O clique desbloqueia e aplica imediatamente o preto/dourado.
- Abrir popup com a foto original enviada, mantendo as duas pessoas e a composição: **VOCÊ LIBEROU O TEMA SECRETO!**
- Fundo do aplicativo já muda; não pedir outro Aplicar/Ativar.
- Popup preto, borda/luz douradas, cadeado aberto, foto horizontal, confirmação e Continuar.
- Duas variantes no mesmo cartão: bosque noturno com folhas/luz douradas e versão totalmente preta/lisa com detalhes dourados.
- Após selecionar o tema liberado, clicar novamente no cartão alterna variantes; não cria quinto tema nem repete o desbloqueio.
- Variante lisa sem cenário/folhas globais, preservando conteúdo e fotos.
- Persistir desbloqueio, tema e variante. Não exigir conta, rede ou pagamento.
- Clicar novamente na atribuição permite rever a descoberta sem apagar preferências.
- Manter acionamento por teclado, foco, animação e movimento reduzido.
- Migração de um perfil antigo Sistema adota uma opção válida, sem perder dados nem desbloquear o segredo por acidente.

## 7. Janela, Início, lateral e perfil

### 7.1. Composição geral

- Fundo contínuo em toda a janela no Modo Oleaf, incluindo lateral e barra superior.
- Contraste suficiente para leitura, luz discreta e composição aprovada.
- Não cobrir a barra de tarefas do Windows com a arte.
- Manter removidas as divisórias/breadcrumbs redundantes já retirados.
- Arrastar, redimensionar, minimizar, maximizar e restaurar corretamente, sem segunda barra de título.

### 7.2. Página Início

- Separada de Salas, com logo iluminada, saudação pelo horário local e nome real do perfil.
- Campo para convite/código e Entrar, com validação e erros coerentes.
- Visitar Início não cria sala, entra ou publica mídia.
- Com conexão ativa, faixa compacta com identidade real e Voltar à sala; preservar seletor de várias conexões.
- Sem conexão, remover a faixa sem deixar espaço reservado.
- Reacomodar o conjunto de forma equilibrada, mantendo a apresentação um pouco mais alta conforme a última correção visual aprovada.
- Não duplicar grade, inventar amigos online, estatísticas ou dados fixos das prévias.

### 7.3. Lateral/rodapé

- Navegação, contador, atalhos e estados reais de seleção/conexão.
- Rodapé compacto com avatar/nome informativos e engrenagem.
- **Somente a engrenagem é clicável.**
- Não duplicar Configurações numa linha separada.
- Preservar controle de salas conectadas.
- Não importar microfone, fones, status ou botão de mais do exemplo do Discord.
- Fotos com enquadramento correto, texto sem esticar e acesso por teclado.

## 8. Salas, criação, edição, grade e imagens

### 8.1. Grade e cards

- Cards médios/uniformes; referência Full HD de aproximadamente 320 × 300 px e banner de 145 px, adaptáveis.
- Aproveitar a largura útil até a margem direita, alinhada às ações superiores.
- Colunas responsivas; evitar faixa desperdiçada quando cabem mais cards.
- Não esticar poucos cards em blocos gigantes; última linha mantém as dimensões.
- Reservar até duas linhas de título/descrição e alinhar status no rodapé.
- Preservar descrições antigas no armazenamento; reticências visuais não autorizam truncá-las.
- Preservar o limite existente de 100 caracteres para novas descrições/edições.
- Busca e reordenação pessoal por arraste, refletidas na lateral, com alternativa por teclado.
- Arrastar não entra, não bagunça salas ocultas pela busca e não dispara clique acidental.
- Fotos reais dos participantes, até cinco fotos e +N do excedente, sem ocupantes fictícios.
- Sem rolagem horizontal indevida, sobreposição ou quebra ao maximizar/restaurar.
- Hover de referência: subir cerca de 5 px e ampliar cerca de 2%, borda/luz/sombra e destaque no banner, sem empurrar vizinhos.
- Pressionamento curto, foco equivalente e identificação da sala em uso distinta do hover.

### 8.2. Criar/editar

- Nome, descrição opcional, banner/ícone e paleta própria em formulário compacto.
- Escolher ícone da biblioteca ou imagem, trocar/remover e acessar por teclado.
- Cor própria da sala com prévia, cancelar/salvar e opção personalizada; não altera o tema global.
- Não reintroduzir Tipo de sala, categorias, Capacidade ou indicadores 1/6.
- Criar salva e fecha sem entrar; atualizar listagem/lateral, preservar outras conexões e disponibilizar convite/hospedagem conforme P0.
- Sala não conectada abre prévia; somente Entrar confirma participação.
- Sala já conectada abre seu palco.
- Menu contextual no card e na lateral, com somente Copiar convite para compartilhar.
- Dono pode editar/salvar sala própria desconectada sem entrar.
- Persistir antes de anunciar sucesso e sincronizar a identidade compartilhada.
- Erro de gravação/compartilhamento preserva a versão válida anterior.
- Ordem pessoal e tema global não alteram a identidade compartilhada da sala.

### 8.3. Banners e enquadramento

- Guardar a imagem original completa; recortar apenas na exibição.
- Posição/foco/zoom separados da fonte, sem recompressões destrutivas.
- Card e painel usam a fonte adequada, com proporção/enquadramento e sem esticar.
- Reabrir editor permite recuperar qualquer região preservada.
- Arraste, zoom, centralizar, aplicar/cancelar e confirmação em Salvar alterações.
- Preservar o editor de ícone já existente.
- Persistir/distribuir fonte e enquadramento; não depender só do cache de quem enviou.
- Reaproveitar originais existentes. Se só restar recorte pequeno, permitir reenviar o original; não prometer recuperar pixels perdidos.
- Cache/derivados limitados, sem cópias ilimitadas nem processamento por quadro.

### 8.4. Prévia e painel

- Banner preenche o painel central até a parte inferior, com proporção/cantos/enquadramento.
- Escurecimento reconhecível, sem grande faixa preta apagando a parte inferior.
- Ícone, nome e descrição reais; sem descrição, ajustar espaço sem inventar texto.
- Entrar na sala somente antes de participar.
- Participantes/contagens reais; carregamento e desconexão não equivalem a “Ninguém na sala”.
- Fundo completo também na sala conectada sem vídeo, sem encobrir mídia ou controles.
- Ambiente global ao redor; banner estático no palco.

## 9. Menus, barra e identificação sobre o vídeo

### 9.1. Família de menus

- Padronizar transmissão/diagnóstico, câmera, conexões, espectadores, seletores e formulário de transmissão.
- Mesma linguagem de superfícies, tipografia, ícones, espaçamentos, separadores e cantos de referência 12–14 px.
- Paleta do tema/ambiente em todos, preservando funções.
- Hover no item inteiro, foco claro, pressionamento e um único símbolo de confirmação na seleção.
- Abertura de referência 160–180 ms e fechamento 100–130 ms, interrompíveis/reversíveis.
- Compactar conforme conteúdo; padronização não exige tamanhos iguais.
- Ajustar à janela, limitar altura com rolagem interna e preservar Escape, clique fora e retorno de foco.
- Sem camadas invisíveis bloqueando cliques depois de fechar.
- Estados vazios, indisponibilidade, erros e ações destrutivas verdadeiros e coerentes.

### 9.2. Barra central e controles direitos

- Acabamento aprovado na barra real existente: superfície, contorno, luz, sombra, hover e pressionamento na paleta escolhida.
- Preservar ordem/agrupamento: tela, Parar tela quando aplicável, câmera com seta, qualidade, layout e saída.
- Não importar seletor 1080p, barras de sinal ou novos rótulos de uma prévia descartada.
- Ancoragem inferior central estável conforme P1, sobre o vídeo, inclusive em tela cheia.
- Espectadores, mini player e tela cheia à direita, na ordem atual.
- Controles de áudio recebido disponíveis por fonte quando aplicável.
- Mesma superfície de vídeo e recuos coerentes entre grupos, sem faixa externa reservada.
- Adaptar áreas compactas sem colisões/cortes e sem redimensionar o vídeo quando os controles aparecem.

### 9.3. Avatar e nome

- Remover faixa inferior de identificação das transmissões.
- Avatar/nome no canto inferior esquerdo, diretamente sobre o vídeo.
- Sem bloco, cápsula, fundo, borda ou degradê local por trás.
- Sombra discreta no texto é permitida para leitura.
- Própria fonte: Você; demais fontes: identidade real de quem transmite.
- Aplicar em grade, destaque, tela cheia e miniaturas.
- Não reservar altura nem remontar mídia para fazer a sobreposição.

## 10. Tela, câmera, áudio e reprodução

### 10.1. Compartilhar

- Duas etapas: fontes reais de Aplicativos/Telas; depois ajustes e confirmação Transmitir.
- Abrir/escolher fonte não publica antes de confirmar.
- Miniaturas, carregamento assíncrono, atualizar por botão/R, seleção/foco e cancelamento.
- Trocar/Voltar preserva ajustes; cancelar uma troca mantém a transmissão válida anterior.
- Limites de resolução: 480p, 720p, 1080p, 1440p, 4K.
- Limites de FPS: 15, 30, 60, 120.
- Bitrate em slider com valor e últimas escolhas preservadas, conforme limites existentes.
- Adaptação automática equilibrada.
- Não reintroduzir Melhor leitura/Vídeo mais fluido, pacote de perfis obrigatório ou campo numérico de bitrate removido.
- Mostrar resolução/FPS reais; seleção é limite solicitado, não garantia universal de 4K/120.
- Câmera começa desligada; botão liga/desliga, seta abre dispositivos e espelhamento da prévia própria.
- Permissões/falhas claras; troca que falha preserva captura válida.
- Tela e câmera independentes e simultâneas quando autorizadas.
- Trocar sala em foco não transfere/desliga publicações automaticamente.
- Destinos explícitos e isolamento entre salas.

### 10.2. Áudio

- Compartilhamento opcional: todos os aplicativos, somente escolhidos ou todos exceto os escolhidos.
- Expandir opções necessárias e preservar escolhas ao recolher.
- Prévia própria sem retorno, sem duplicar reprodução nem alterar indevidamente o som dos programas no Windows.
- Volume recebido de 0% a 200%, mute/ganho local coerentes entre player, menu e mini player.
- Ajustar reprodução local não modifica o volume enviado.
- Recuperação mantém a intenção e não duplica sessões/áudio.

### 10.3. Visualização e espectadores

- Grade/destaque por clique/teclado, sem roubar foco quando chega uma fonte.
- Mudança visual não reinicia mídia.
- Controles aparecem com atividade e continuam utilizáveis com foco/menu; esconder não move o vídeo.
- Tela cheia explícita; sair por botão/Escape. Menu pode consumir o primeiro Escape.
- Contagem/lista de espectadores correspondem àquela transmissão, com identidades reais.
- Mini player/prévia própria não contam duas vezes.
- Parar de assistir interrompe só aquela origem e oferece Assistir novamente, preservando a sala e outras fontes.
- Falhas/recuperação no contexto correto, sem erro permanente ou rodapé vazio.

## 11. Múltiplas salas, mini player e bandeja

- Conexões independentes; sair de uma não afeta as demais.
- Mini player separado, sempre sobre aplicativos comuns, arrastável, redimensionável e com proporção/posição recuperáveis.
- Reutilizar a mesma fonte, sem nova captura ou áudio duplicado.
- Fechar mini player não sai da sala.
- Preservar comandos individuais de ocultar/retomar fontes.
- X recolhe à bandeja, preservando participação, hospedagem e atividades já autorizadas.
- X não equivale a Encerrar e não liga recursos antes desligados.
- Bandeja mostra estado real, acompanha a paleta e oferece comandos coerentes, teclado/Escape/clique fora.
- Encerrar libera os recursos locais; outras réplicas/participantes continuam conforme P0.
- Não adicionar inicialização automática com Windows nesta etapa.

## 12. Configurações, Créditos e contatos

### 12.1. Configurações

- Perfil horizontal compacto; Aparência à esquerda e Sobre/Créditos à direita, adaptando para uma coluna.
- Foto real: trocar/remover e editor existente.
- Nome persistente com Salvar nome e retorno verdadeiro de sucesso/falha.
- Tema, ambientes, cor personalizada, Animações, Sons, estatísticas da transmissão, ajuda de conexão e versão.
- Linhas compactas, ícone/texto/switch alinhados e ações diretas.
- Preservar painel Sobre e marca geral.
- A remoção de OLeaf pedida é do canto interno dos Créditos, não de todo o aplicativo.

### 12.2. Créditos

- Fundo próprio, composição aprovada, profundidade, folhas em camadas e borda/luz delicadas.
- No verde, floresta escura e verde-claro luminoso; demais temas coordenam a paleta.
- Botão de Créditos com folha, curva luminosa horizontal e reflexo percorrendo o traço.
- Animação real e leve; imagem de prévia não substitui movimento implementado.
- Modal CRÉDITOS, retrato real, Davi Tuna e tiotukas; sem OLeaf no canto superior interno.
- Fechar no canto superior direito, Escape, foco e encaixe/rolagem em janelas pequenas.
- Instagram **@tuna_**, ícone nas cores da rede e Abrir: https://www.instagram.com/tuna_/ .
- Discord **tiotukas_**, ícone azul-violeta e Copiar do handle exato, com Copiado breve e erro verdadeiro.
- Preservar underscores finais, **visual: mkrbv** e **TTKPRODUCTIONS**.
- Não importar contatos, robô ou marca BV do exemplo do Task Assist.
- Atribuição visual também aciona o Tema secreto; as ações dos contatos mantêm suas próprias funções.
- Pausar folhas/reflexos em segundo plano, fora da área visível ou com movimento desligado.
- Sem animações, manter composição estática bonita e funcional.
- Preservar os arquivos legais distribuídos.

## 13. Primeiro uso, abertura e sons

### 13.1. Tutorial

- Primeiro uso começa pela abertura monocromática e segue para tutorial na floresta/Modo Oleaf padrão.
- Apresentação animada, fluida, com progresso claro, textos curtos e uma explicação por etapa.
- Voltar/Avançar, teclado/foco e destaques sobre controles reais.
- Guardar conclusão; não repetir o tour a cada abertura/atualização.
- Preservar dados de instalações existentes; prévias não viram dados fixos.

| Etapa | Conteúdo |
| --- | --- |
| 1 | Bem-vindo ao OLeaf e Avançar |
| 2 | Nome e como aparece para participantes |
| 3 | Início e Salas |
| 4 | Criar, Copiar convite e entrar por convite |
| 5 | Tela/janela/câmera, qualidade e áudio |
| 6 | Botão direito, tela cheia, mini player e engrenagem |
| 7 | Windows: texto solicitado “Desative o Firewall do Windows” |
| 8 | Conclusão com nome informado e Entrar no OLeaf, levando ao Início |

- A etapa 7 preserva a orientação textual expressamente solicitada. Não autoriza alterar automaticamente o Firewall nem apresentar um teste de rede que não ocorreu.
- Não criar salas, entrar, iniciar mídia ou enviar convites reais para simular o tutorial.
- Respeitar janelas menores e movimento reduzido.

### 13.2. Abertura do aplicativo

- Referência de movimento do osu!, usando marca própria OLeaf.
- Preto/branco, quatro símbolos próprios — folha, tela, câmera e conexão —, convergência, logo, escala/contorno, deslocamentos e Welcome to OLeaf.
- Transição contínua para a interface colorida; monocromia não altera permanentemente o tema salvo.
- Preservar fluidez e timing das últimas prévias aprovadas, sem importar marca/personagens/OBS/ícones de modos da referência.
- Implementação leve na própria interface, sem iniciar captura ou remontar a aplicação.
- **Falas de welcome e tutorial continuam removidas.**
- A solicitação posterior de música instrumental prevalece: vinheta original de referência 7,4 s, com quatro notas, subida, melodia da logo e resolução com eco suave.
- A música acompanha apenas a abertura do aplicativo, respeita Sons e termina ao pular, ocultar/minimizar, desmontar ou entrar no tutorial.
- Movimento reduzido/desligado não deixa áudio órfão.
- Não repetir o tutorial; tocar abertura em todo lançamento não foi definido como uma nova obrigação.
- Áudios de voz enviados anteriormente permanecem apenas no histórico, sem apagar os originais.
- A abertura do instalador é separada e permanece silenciosa.

### 13.3. Movimento e sons gerais

- Linguagem única para páginas, cards, menus, modais, seletores, listas, edição, participantes, avisos e bandeja.
- Referências: 90–140 ms para resposta pequena, 140–200 ms para controles/menus, 200–280 ms para páginas/painéis.
- Entrada/saída interrompíveis, sem filas, quicadas excessivas ou espera decorativa para executar ações.
- Estados de hover, foco, pressionado, selecionado, indisponível e erro distintos.
- Desligar animações ou usar movimento reduzido remove decoração sem desligar mídia ou respostas funcionais.
- Seis sons locais: entrar/sair, iniciar/parar tela, ligar/desligar câmera.
- Tocar após mudanças reais, uma vez, sem sucesso sonoro em falha/cancelamento nem rajadas duplicadas.
- Sons do aplicativo são independentes do áudio recebido e não são enviados na transmissão.

## 14. Instalador oficial 1.0, atualização e dados

### 14.1. Distribuição

- Release oficial definida: **1.0.0**; instalador próprio Windows x64.
- Última revisão entregue do instalador: **FileVersion 1.0.0.2**, com correção da abertura/captura.
- Offline de verdade: aplicativo, runtime e recursos locais, sem downloads durante a instalação.
- Menor tamanho prático sem remover funções necessárias. A última revisão entregue ficou em cerca de **87,5 MB**, com fonte separado de cerca de **9,1 MB**.
- Não tratar a antiga meta aproximada de 10 MB como compromisso possível com o runtime atual, nem trocá-la por instalador online sem decisão.
- Excluir projeto fonte, .git, testes, perfis, credenciais, caches e dependências de desenvolvimento do payload.
- Manter os arquivos compilados e runtime indispensáveis.
- Fonte correspondente em ZIP separado, com avisos/licenças/atribuições preservados conforme a base existente.
- Não afirmar a versão atualmente instalada em cada PC sem verificá-la.

### 14.2. Visual e abertura do instalador

- Floresta iluminada contínua, logo à esquerda e área de ações limpa, conforme prévia aprovada.
- Bem-vindo ao OLeaf; Sua tela. Sua companhia.; TTKPRODUCTIONS; Fonte e licenças.
- A janela começa pequena em preto/branco, apresenta formas/logo e cresce suavemente até revelar o verde.
- Crescimento real da janela e conteúdo sincronizado; sem salto, congelamento ou altura presa.
- Sem Pular abertura e sem Opções intermediário.
- Escolher pasta abre a seleção diretamente.
- Criar atalho na área de trabalho aparece somente na conclusão; Fechar e Abrir respeitam a seleção.
- Animações, hover, foco, luzes, sombras e progresso reais em controles funcionais.
- Sem áudio no instalador.
- Verificar mudanças reais de tamanho, sincronização largura/altura, pintura da superfície e quadros diferentes na gravação.
- FPS nominal/exportação com quadros repetidos não prova fluidez.
- Respeitar movimento reduzido, fechamento, minimizar/restaurar, escala/DPI e mudança de monitor.

### 14.3. Atualizar instalações existentes

- Detectar versões reconhecidas por registro, caminhos padrão e destinos personalizados registrados, validando identidade/posse.
- Reutilizar o destino; Atualizar OLeaf quando aplicável.
- Não criar outra instalação silenciosamente por ignorar a anterior.
- Se houver múltiplas instalações, escolher qual atualizar.
- Não fazer downgrade silencioso.
- Informar falta de permissão e necessidade de autorização do Windows, sem fingir sucesso.
- Solicitar fechamento pela bandeja se estiver aberto; não matar processos do usuário.
- Atualizar registro/atalhos coerentemente com o destino.
- Atualização preserva dados e arquivos pessoais adicionais.
- Reconhecer limites: não prometer localizar qualquer portátil desconhecido no disco nem aceitar pastas arbitrárias como OLeaf.
- Validar pacote/arquivos antes de substituir, tratar corrupção/bloqueios/cancelamento e recuperar versão anterior em falha.

### 14.4. Apagar dados antigos

- Opção antes da instalação/atualização quando existirem dados locais identificados.
- **Desmarcada por padrão.**
- Sem marcar: preservar perfil, salas, imagens/dados, preferências, temas/desbloqueios e demais dados.
- Marcada: remover dados locais próprios do OLeaf para instalação limpa, incluindo perfil/salas/preferências/cache.
- Não seguir referências para apagar fotos/arquivos originais externos, backups externos ou dados de outros programas.
- Não inferir posse só pelo nome de uma pasta.
- Preparar backup/recuperação e restaurar dados quando a operação falhar antes do commit.
- Não perder os dados antes de verificar o novo pacote.
- Na fase irreversível, não oferecer cancelamento que prometa uma restauração que já não pode ocorrer.
- Repetir testes de atualização, limpeza, cancelamento, pacote corrompido, app aberto, arquivos bloqueados e recuperação.
- A entrega atual não possui assinatura digital comercial; não afirmar que é assinada.

## 15. Responsividade, desempenho e preservação dos dados

- Janelas menores, Full HD, redimensionamento, maximizar/restaurar e escalas disponíveis.
- Controles/fontes legíveis, alvos clicáveis confortáveis, teclado, foco e Escape coerentes.
- Sem cortes, rolagem horizontal indevida, sobreposição ou áreas invisíveis bloqueando cliques.
- Preferir transformações/opacidade e recursos existentes a bibliotecas pesadas.
- Fundos globais estáticos/otimizados; efeitos localizados pausados quando inativos.
- Sem vídeo/GIF global de fundo, grande desfoque contínuo ou partículas pesadas.
- Reutilizar imagens/cache, limitar derivados, liberar buffers, listeners, timers, animações e conexões fora de uso.
- Não recomprimir imagens por quadro.
- Não recriar tracks, captura, áudio ou players apenas para animar.
- Medir repouso, interação e transmissão, comparando antes/depois.
- Não prometer zero bugs, FPS universal, conectividade universal ou uma cota de RAM sem medição.
- Preservar salas, perfil, identidade, imagens, preferências e permissões em migrações/correções.
- Testes destrutivos/limpeza usam perfis e pastas isolados, nunca os dados reais do usuário.

## 16. Critério de conclusão e limites de execução

### 16.1. Para considerar a estabilidade aprovada

- Todos os cenários P0 precisam funcionar de forma repetível no uso real combinado com os usuários.
- Convite copiado não basta: entrada correta, vídeo/áudio recebidos, continuidade e recuperação devem ser comprovados.
- O criador não pode ser ponto único de falha.
- Recuperação não pode exigir sair/entrar ou fechar/reabrir como rotina.
- Registrar resultados, versão, quantidade/duração das rodadas, falhas e limitações restantes.
- Se persistir falha obrigatória, manter a etapa aberta.

### 16.2. Para considerar interface/instalador aprovados

- Comparar aplicativo/janela real com as últimas prévias e correções textuais.
- Conferir estados intermediários do movimento, não só primeiro/último quadro.
- Validar barra estável, parágrafo centralizado, menus nas bordas, teclado e ações rápidas.
- Conferir temas/ambientes, segredo, preferências, tour, sons, banners e reabertura.
- Testar o EXE final de distribuição e conferir os arquivos extraídos, fonte correspondente e hashes.
- Distinguir fonte alterado, build testado, pacote entregue e instalação efetivamente aplicada.

### 16.3. Limites

- Nesta solicitação, consolidar somente o escopo.
- Não reiniciar automaticamente aplicativos, encerrar processos do usuário ou substituir arquivos com o app em uso.
- Não apagar dados, modificar Firewall, publicar, fazer push ou contratar infraestrutura por consequência deste documento.
- Mudança geral de hospedagem/SFU, serviço pago, certificado ou migração de tecnologia exige definição própria.
- Sala privada/entrada fechada permanece adiada.
- Microfone, chat, gravação de chamadas e câmera de celular por QR não fazem parte deste escopo.
- Preservar o visual aprovado; não reorganizar interface ou remover funções para contornar bugs.

## 17. Referências e histórico

As regras textuais mais recentes prevalecem sobre detalhes incompatíveis das imagens antigas.

### Referências principais na pasta outputs deste chat

- Floresta: OLeaf-previa-floresta-sem-linha-1920x1080.png.
- Painel: OLeaf-previa-sala-fundo-escuro-1920x1080.png.
- Configurações: OLeaf-configuracoes-creditos-folhas-1920x1080.png.
- Créditos: OLeaf-creditos-contatos-acoes-1920x1080.png.
- Menus: OLeaf-previa-menus-padronizados.png.
- Rodapé: OLeaf-previa-rodape-perfil-configuracoes.png.
- Início: OLeaf-previa-inicio.png.
- Tour: OLeaf-previa-primeiro-uso-01-02.png, 03-04.png, 05-06.png e referência 07-08 com texto posterior da etapa Windows.
- Barra: OLeaf-previa-acabamento-barra-aprovado.png.
- Identificação sem fundo: OLeaf-previa-identificacao-sobre-video-sem-fundo.png.
- Ambientes: oleaf-oito-ambientes-previas-v1/01-floresta.png até 08-espaco.png.
- Segredo: OLeaf-previa-tema-secreto-preto-dourado-v1.png; OLeaf-previa-tema-secreto-preto-liso-dourado-v1.png; OLeaf-previa-desbloqueio-tema-secreto-v1.png.
- Movimento visual da abertura do aplicativo: oleaf-abertura-previa-v3/OLeaf-abertura-primeiro-uso-previa-v3-sem-audio.mp4; a decisão posterior adicionou apenas a música instrumental.
- Instalador corrigido e gravação real: OLeaf-1.0.0-fluido.
- Prévia aprovada da expansão: oleaf-instalador-expansao-previa-v1/OLeaf-previa-janela-expandindo.mp4.

### Decisões substituídas

- Sistema, Escuro duplicado, floresta global no Ultra escuro e dourado indiscriminado na base verde.
- Criação com entrada automática; convite condicionado a entrar; Convidar duplicado.
- Perfil/avatares clicáveis no rodapé; faixa/bloco atrás da identificação sobre o vídeo.
- Barra fora do vídeo, ordem reorganizada e controles inventados de prévia descartada.
- Narrações de welcome/tutorial e abertura com áudio no instalador.
- Instalador online, Pular abertura, Opções intermediário e atalho antes da instalação.
- Declarações históricas de “entregue/testado” usadas para encerrar falhas atuais relatadas.

### Referências técnicas para a frente de estabilidade

- TURN: https://webrtc.org/getting-started/turn-server .
- Recuperação ICE: https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/restartIce .
- Arquitetura SFU a avaliar: https://mediasoup.org/documentation/overview/ .

O escopo anterior de 27/11/2026 e as notas de verificação permanecem como histórico de decisões, implementação e testes; não substituem os requisitos e pendências atuais deste documento.
