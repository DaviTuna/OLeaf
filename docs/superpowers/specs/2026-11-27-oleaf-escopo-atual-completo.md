> **Documento histórico.** O escopo vigente está em [2026-11-28-oleaf-escopo-atual-completo.md](2026-11-28-oleaf-escopo-atual-completo.md). Os registros abaixo preservam decisões e estados anteriores; para prioridades e pendências atuais, siga a consolidação de 28/11/2026.

# Escopo atual completo do OLeaf

Atualizado em 27/11/2026. Interface instalada neste PC: **0.5.8**. Base anterior: 0.5.7. Atualização local com backup, salas e perfil preservados.

Este documento reúne o funcionamento a preservar, o visual aprovado e as próximas mudanças definidas na conversa. As decisões mais recentes substituem os detalhes incompatíveis de propostas antigas. Uma imagem de prévia representa a aparência pretendida; não comprova implementação ou funcionamento.

**Situação atual:** a interface 0.5.7 foi aprovada visualmente pelo usuário. A atualização 0.5.8 foi aplicada somente neste PC com backup completo da versão anterior e do perfil. Adiciona a vinheta instrumental original sincronizada à abertura e corrige recuperação de mídia inesperadamente fechada e corridas no encerramento da sessão. Todos os 241 arquivos do perfil permaneceram idênticos ao backup após o teste isolado da cópia instalada; salas, identidade, preferências e atalhos foram preservados. O aplicativo real não foi reiniciado automaticamente. O teste externo com o amigo continua preparado e pendente.

**Rodada 0.5.8 autorizada:** música instrumental original de 7,4 s integrada à abertura aprovada, sem restaurar as falas. Notas para os quatro símbolos, subida na convergência, melodia da logo e resolução na floresta; encerramento ao pular, ocultar/minimizar ou entrar no tutorial, respeitando Sons e movimento reduzido. O usuário aprovou visualmente a 0.5.7; essa apresentação foi preservada. Também foram corrigidas a recuperação de conexão de mídia inesperadamente fechada e corridas de encerramento da sessão.

**Ordem de prioridade definida pelo usuário:** primeiro concluir a interface; imediatamente depois, priorizar a correção dos erros de conexão e validar código curto, tela, áudio e reconexão entre o PC do usuário e o do amigo, em redes reais. A conexão não está considerada integralmente resolvida.

## 1. Estado da base e da próxima etapa

| Área | Estado registrado |
| --- | --- |
| Floresta contínua, identidade verde, cards médios e hover | Base entregue localmente |
| Editor de enquadramento de banner e ícone | Entregue; banner completo e enquadramento separado implementados na 0.5.6, preservando o editor do ícone |
| Edição de sala própria desconectada e somente Copiar convite | Entregues |
| Animações gerais, painel da sala inteiro e criação sem entrada automática | Entregues na base local |
| Configurações reorganizadas e Créditos verdes com contatos | Entregues, com refinamentos até a 0.5.5 |
| Fundo próprio dos Créditos, mais folhas e curva luminosa do botão | Refinamento entregue na 0.5.5 |
| Banners completos sem recorte permanente | Implementado; fonte inteira, enquadramento separado, transporte e reinício verificados |
| Grade aproveitando a largura útil | Implementado com colunas responsivas |
| Modo Oleaf e separação do Ultra escuro clássico | Implementado e conferido na janela real |
| Oito ambientes do Modo Oleaf | Implementados com fundos locais otimizados e paletas próprias |
| Substituição de Sistema pelo Tema secreto e desbloqueio nos Créditos | Implementado; foto original, aplicação imediata, duas variantes e persistência verificados |
| Padronização visual dos menus | Revisada na 0.5.7: superfícies, hierarquia, linhas de hover inteiras, seleção/ícones, divisórias, estados vazios e movimento; funções preservadas |
| Rodapé com perfil informativo e engrenagem | Implementado; somente a engrenagem é clicável |
| Página Início e tour de primeiro uso | Corrigidos na 0.5.7: floresta padrão no primeiro tour, saída/entrada por etapa e Início mais alto; nome, conexões e progresso reais preservados |
| Abertura com quatro símbolos e música de entrada | Vinheta original integrada, testada e aplicada localmente na 0.5.8; Sons, replay e encerramento conferidos |
| Acabamento verde da barra atual da sala | Implementado; acompanha a paleta e mantém ordem/overlay |
| Avatar/nome sobre o vídeo sem fundo e alinhamento dos controles direitos | Implementados; normal, fullscreen, ultrawide e parada verificados |
| Correção de conexão e teste completo entre o PC do usuário e o do amigo | Correções locais de recuperação e encerramento testadas na 0.5.8; convite/vídeo/áudio nos dois sentidos passaram em duas instâncias. Teste em redes reais com amigo segue preparado e pendente |

Os requisitos seguintes descrevem o resultado completo a preservar ou alcançar. O estado acima evita tratar tudo como trabalho novo ou considerar as prévias já implementadas.

## 2. Identidade e temas

- Nome do aplicativo: **OLeaf**. Preservar a identidade de folha, ícone próprio, janela integrada e dados existentes.
- **Escuro passa a se chamar Modo Oleaf**, exatamente assim na opção de tema. É a família de ambientes ilustrados: a floresta atual é a opção verde, acompanhada dos sete ambientes definidos abaixo.
- **Ultra escuro recupera o tema anterior à floresta:** fundo preto/liso e superfícies escuras discretas. Restaurar a aparência, preservando recursos, layouts, correções e animações atuais.
- Quatro posições: **Modo Oleaf, Ultra escuro, Claro e Tema secreto**. A decisão mais recente remove a opção Sistema e seu acompanhamento automático; não criar uma opção Escuro duplicada.
- Atualizar as amostras, nomes acessíveis, seleção e foco para mostrar a diferença real entre os temas.
- A floresta e as superfícies do Modo Oleaf não devem aparecer indevidamente no Ultra escuro. Imagens das salas continuam sendo conteúdo das salas em qualquer tema.
- Preservar cor de destaque personalizada, seleção salva e restauração após reiniciar, com transição imediata e sem flashes de tema incorreto.
- Preservar a identidade de folha do OLeaf. Cores de superfícies, bordas, luzes e controles acompanham o ambiente/tema escolhido. Parar, sair, excluir e erros mantêm diferenciação funcional, sem confundir uma ação destrutiva com mera seleção de ambiente.

### Oito ambientes do Modo Oleaf

Cada cor pronta passa a selecionar um ambiente ilustrado, mantendo a mesma interface, posições e funções. A proposta foi apresentada em oito prévias e o usuário aprovou a direção visual antes de definir o Tema secreto.

| Cor | Ambiente | Direção visual |
| --- | --- | --- |
| Verde | Floresta | Vegetação, árvores, profundidade e luz verde; base da identidade atual |
| Azul | Mar | Oceano, ondas, rochas costeiras e iluminação azul |
| Turquesa | Subaquático | Água turquesa, recifes e luz atravessando a superfície |
| Laranja | Deserto | Dunas, formações rochosas, pôr do sol e tons de areia/cobre |
| Vermelho | Vulcânico | Rochas escuras, lava e destaques vermelhos |
| Roxo | Floresta encantada | Cristais, vegetação e névoa violeta |
| Rosa | Reino Doce | Castelo da Princesa Jujuba, paisagem rosa e superfícies em tons de ameixa |
| Preto, nova opção | Espaço | Fundo cósmico escuro, estrelas e planetas, com detalhes claros/prateados |

- Selecionar um ambiente muda o fundo contínuo da janela e coordena painéis, menus, botões, ícones, bordas e luzes. Não se limitar a trocar o papel de parede deixando todas as superfícies verdes.
- Manter quatro opções principais de tema. Os oito ambientes pertencem ao Modo Oleaf; Ultra escuro, Claro e Tema secreto permanecem distintos.
- O preto/Espaço é uma opção normal de ambiente. Ele não desbloqueia nem substitui o Tema secreto preto/dourado.
- Usar o fundo do ambiente selecionado na lateral, barra superior, Início, Salas e Configurações. A miniatura do Modo Oleaf e o indicador da cor refletem o ambiente ativo.
- Preservar o seletor de cor personalizada e as preferências existentes, sem tratar cada valor HEX como um novo ambiente que precise gerar arte. Não apagar a escolha de ambiente ao salvar perfil ou salas.
- Fundos estáticos, otimizados e carregados conforme necessário; transição suave, preferência persistente, sem iniciar captura ou interromper mídia.
- Banners, ícones, nomes e cores próprias das salas continuam sendo conteúdo das salas. Não substituir fotografias, retratos ou os ícones coloridos de Instagram/Discord pela arte do ambiente.
- Referências preservadas em `outputs/oleaf-oito-ambientes-previas-v1`, arquivos 01 a 08. As prévias orientam composição e paleta; não são prova de implementação, acessibilidade ou desempenho.

### Tema secreto e desbloqueio

- Substituir o cartão Sistema pelo **Tema secreto**, inicialmente com miniatura totalmente preta e cadeado, como um personagem bloqueado. O preto e o cadeado descrevem o cartão bloqueado, não a aparência final do tema liberado.
- Antes do desbloqueio, o cartão não aplica o tema. Não revelar nele uma instrução que entregue o segredo.
- O gesto definido é abrir Créditos e clicar no nome da atribuição visual existente, atualmente **mkrbv**, referido pelo usuário como “mrkbv” na solicitação. O alvo é essa atribuição, não o Instagram, Discord ou o retrato; não alterar a autoria por causa da variação de digitação.
- Decisão posterior: esse clique **desbloqueia e aplica automaticamente o Tema secreto**, com acabamento preto e dourado inspirado na paleta da Vila, preservando a interface própria do OLeaf. Registrar desbloqueio e seleção localmente para preservá-los após reiniciar; não exigir conta, rede ou serviço pago.
- No mesmo momento, abrir um popup sobre os Créditos com a fotografia enviada pelo usuário (`487461204_2085040958624722_8599115100562887305_n.jpg`), mantendo as duas pessoas visíveis e a identidade/composição da foto original. Mostrar **VOCÊ LIBEROU O TEMA SECRETO!**. O aplicativo atrás já estará em preto e dourado.
- Composição do popup conforme a prévia: superfície preta, borda e luz douradas, cadeado aberto, foto horizontal, confirmação de tema ativado e Continuar para fechar. Não pedir Aplicar/Ativar novamente. O popup e seus efeitos respeitam acessibilidade e preferências de movimento.
- O acionamento discreto nos Créditos continua acessível pelo teclado. O retorno de desbloqueio deve seguir o padrão curto de animação/foco e respeitar movimento reduzido/desligado.
- A paleta do tema liberado está definida: preto, carvão e dourado, distinta do Ultra escuro liso e do ambiente Espaço. O cartão deixa de apresentar o cadeado fechado e mostra sua miniatura quando desbloqueado.
- A versão ilustrada segue a referência do bosque noturno com árvores escuras, folhas douradas e luz âmbar suave. Manter a geometria da interface e adaptar superfícies, botões, bordas, ícones e luzes à paleta dourada. A versão lisa segue a prévia preta/dourada apresentada depois.
- Adição posterior: o Tema secreto terá **duas variantes no mesmo cartão**. Após desbloqueado e já selecionado, clicar novamente no cartão alterna entre a versão ilustrada preto/dourado e uma versão de **preto liso com detalhes dourados**, sem criar uma quinta opção de tema.
- Após o desbloqueio, clicar novamente na atribuição mkrbv permite rever a descoberta sem apagar preferências. A decoração dessa apresentação aparece também sobre a variante lisa; o fundo global continua preto e o cartão segue alternando variantes sem abrir popup.
- A variante lisa usa fundo totalmente preto, painéis pretos, bordas finas e controles dourados, sem cenário ou folhas decorativas de fundo. Preservar fotos, imagens de conteúdo e contraste dos textos. Registrar a variante escolhida junto da seleção; a alternância não repete o desbloqueio nem exige outro clique na atribuição dos Créditos.
- Para perfis anteriormente configurados como Sistema, a migração deverá manter uma opção válida, adotando Modo Oleaf sem apagar acento, perfil ou salas e sem desbloquear o tema secreto por consequência.
- Implementado na interface 0.5.6; clique, variantes, foto original e foco verificados.

## 3. Fundos e composição da janela

- No Modo Oleaf, usar o fundo do ambiente escolhido em toda a janela, incluindo lateral e barra superior, com continuidade entre as áreas. No verde, preservar a floresta aprovada; nos demais, aplicar as referências da seção 2.
- Manter removidas a divisória vertical da lateral, sua continuação arredondada no topo e a linha horizontal abaixo da busca de salas.
- Fundo estático e otimizado, com escurecimento suficiente para leitura e iluminação discreta na paleta escolhida. Não estender a arte sobre a barra de tarefas do Windows.
- Preservar arrastar a janela, redimensionar, minimizar, maximizar e restaurar, sem uma segunda barra de título redundante.
- Remover breadcrumbs redundantes já retirados de Salas e Configurações. Não preencher vazios com números, slogans ou ações inventadas.

## 4. Página Início

- Criar **Início** como página separada. **Salas** permanece como biblioteca e grade das salas.
- Composição conforme a prévia aprovada: fundo do ambiente/tema escolhido, símbolo de folha iluminado, saudação, nome real do perfil e entrada por convite. A floresta continua sendo a referência da opção verde.
- Saudação conforme o horário local: Bom dia, Boa tarde ou Boa noite. O nome vem do perfil; DaviTuna nas prévias é apenas exemplo.
- Campo para colar convite e ação Entrar, reutilizando a validação e os erros do fluxo existente. Visitar a página não cria nem conecta uma sessão.
- Havendo conexão ativa, exibir uma faixa compacta com a identidade real da sala e Voltar à sala. Preservar o seletor existente para várias conexões.
- **Sem sala conectada, remover essa faixa e centralizar todo o conjunto principal**, sem reservar o espaço dela.
- Reacomodar suavemente quando a situação mudar, com encaixe em janelas menores e respeito às preferências de movimento.
- Não duplicar a grade de salas, inventar amigos online, estatísticas ou uma nova dependência de servidor.

## 5. Lateral e rodapé do perfil

- Preservar navegação, contador, atalhos das salas, identificação visual e estados reais de seleção, conexão e foco.
- Uma única barra compacta no rodapé da lateral: avatar e nome à esquerda, engrenagem de Configurações à direita.
- **Avatar e nome são somente informativos, sem clique e sem aparência de botão. Somente a engrenagem abre Configurações.**
- Retirar a linha separada de Configurações para não duplicar o acesso. Preservar o controle de salas conectadas quando aplicável.
- Não importar microfone, fones, status, botão de mais ou outros controles do exemplo do Discord.
- Engrenagem acessível pelo teclado e área de clique confortável, sem truncar ou esticar indevidamente o avatar.

## 6. Salas e grade responsiva

- Cards médios e uniformes. Referência aprovada em Full HD: aproximadamente 320 × 300 px, com banner de cerca de 145 px; não são medidas rígidas para toda janela.
- **Aproveitar toda a largura útil até a margem direita**, alinhada às ações superiores. Adaptar colunas e ajustar moderadamente a largura dos cards para eliminar a faixa lateral desperdiçada quando cabem mais colunas.
- Não transformar poucos cards em blocos gigantes. Linhas incompletas mantêm as dimensões das demais colunas.
- Todos os cards têm a mesma altura e largura em uma grade: título com espaço para até duas linhas, descrição com espaço para até duas linhas e status alinhado no rodapé.
- Preservar descrições antigas integralmente no armazenamento. A apresentação pode usar reticências; o limite de 100 caracteres para novas descrições/edições não autoriza truncar dados antigos silenciosamente.
- Nome, descrição, ícone, cor e banner são os reais de cada sala. Reservar o espaço necessário mesmo com descrição curta ou vazia.
- Preservar busca e reordenação pessoal por arraste, refletida na lateral, com alternativa por teclado. Arrastar não entra na sala e não embaralha salas ocultas por uma busca.
- Participantes usam fotos reais com cantos arredondados; até cinco fotos e +N somente para o excedente. Sem ocupantes fictícios ou contagem duplicada de tela/câmera.
- Recalcular o encaixe ao redimensionar, maximizar e restaurar, com espaçamento consistente e sem rolagem horizontal da página ou sobreposição de controles.

## 7. Hover e resposta dos cards

- Ao passar o mouse, subir aproximadamente 5 px e ampliar cerca de 2%, com borda iluminada, sombra suave e pequeno destaque no banner.
- Transição de referência de 180 ms, com retorno suave e pressionamento curto ao clicar.
- O efeito não empurra os vizinhos nem reorganiza a grade. Sala em uso mantém destaque próprio, distinto do hover.
- Foco de teclado oferece resposta equivalente; movimento reduzido/desligado mantém a informação funcional clara.

## 8. Criar, editar e compartilhar salas

- Nome, descrição opcional, composição conjunta de banner/ícone e paleta de cor, em formulário compacto.
- Ícone da biblioteca ou imagem enviada; permitir trocar/remover ícone e banner, com menus junto ao alvo e acesso por teclado.
- Paleta própria da sala e seletor de cor personalizado com prévia e cancelar/salvar. A cor da sala não altera a cor global do aplicativo.
- Não reintroduzir Tipo de sala, categorias de funcionamento, Capacidade ou números como 1/6.
- **Criar sala salva e fecha o formulário sem entrar automaticamente.** Mostrar a nova sala na listagem/lateral e preservar outras conexões. Não criar presença, mudar o foco ou iniciar mídia por essa ação.
- Sala não conectada abre prévia; somente Entrar na sala confirma participação. Sala já conectada abre diretamente seu palco.
- Ações por menu contextual tanto no card quanto na lateral. **Manter somente Copiar convite**, retirando a opção Convidar que duplicava a finalidade.
- Abrir o menu ou copiar um convite não entra na sala. Preservar preparação, confirmação de cópia e tratamento de falha.
- O dono pode editar e salvar uma sala própria desconectada sem entrar nela. Persistir antes de anunciar sucesso, preservar permissões e sincronizar a edição pelo mecanismo existente.
- Cor, ícone e banner pertencem à identidade compartilhada da sala. Ordem da grade, tema e destaque geral continuam sendo preferências pessoais.
- Falha ao gravar ou compartilhar preserva a versão válida anterior, com mensagem e possibilidade de tentar novamente.

## 9. Banners completos e qualidade

- **Preservar a imagem completa; recortar somente na exibição.** Não salvar uma faixa pequena para o card e depois ampliá-la no painel grande.
- Guardar posição/foco e zoom separados da fonte. Reenquadrar não descarta regiões nem recomprime sucessivamente a mesma imagem.
- Card e painel usam a fonte completa conforme suas proporções, sem esticar. Derivados menores/cache para os cards são permitidos, mantendo a fonte adequada ao painel.
- Reabrir o editor permite recuperar qualquer região preservada. Manter arraste, zoom, centralizar, aplicar e cancelar; Salvar alterações continua confirmando a edição final da sala.
- Persistir e distribuir fonte e enquadramento pelo fluxo existente da sala. A qualidade não pode depender apenas do cache privado do computador que enviou a imagem.
- Reaproveitar originais completos já guardados. Se restar apenas um arquivo pequeno ou definitivamente recortado, permitir reenviar o original; não prometer recuperar pixels ausentes.
- Limitar armazenamento, tamanho e resolução de forma consciente, sem cópias ilimitadas ou processamento por quadro.
- Esta mudança trata do banner. Preservar o editor de ícone já entregue, sem transformar o requisito em um redesenho não solicitado.
- A implementação anterior salvava o resultado recortado para reutilização no painel grande. A 0.5.6 separa a fonte completa do enquadramento. Originais já disponíveis no cache local são reaproveitados; se apenas o recorte antigo existir, o usuário precisa reenviar a imagem original. O aumento de resolução não recupera detalhes ausentes.

## 10. Painel e prévia da sala

- Banner preenchendo **todo o painel central**, até a parte inferior, preservando proporção, cantos e enquadramento.
- Escurecimento suave conforme a última prévia aprovada: fundo mais escuro, reconhecível, sem apagar a metade inferior num grande degradê preto.
- Ícone em destaque, nome e descrição real quando existir. Sem descrição, ajustar o espaço; não inventar frase genérica.
- Manter a ação explícita Entrar na sala na prévia. Não repetir esse botão depois de entrar.
- Participantes e contagens reais. Quando o vazio estiver confirmado, mostrar Ninguém na sala agora; carregamento/desconexão não equivalem automaticamente a sala vazia.
- O fundo completo também vale para sala conectada sem transmissão em exibição. **Não cobrir ou escurecer o vídeo e seus controles.**
- O ambiente global escolhido fica ao redor. O banner permanece estático; não espalhar folhas decorativas pelo palco.

## 11. Família visual de menus

- Padronizar menu da transmissão/diagnóstico, câmera, conexões, espectadores, seletores e formulário de transmissão, preservando suas funções.
- Mesma linguagem de superfícies, tipografia, ícones, margens, alturas de linha, separadores e cantos de aproximadamente 12–14 px.
- No Modo Oleaf, superfícies escuras, bordas, luz e sombras discretas acompanham a paleta do ambiente. No verde, preservar a referência verde-escura. Ultra escuro, Claro e Tema secreto adaptam as superfícies às suas próprias paletas sem perder a consistência.
- Seleção com fundo suave e **um único símbolo de confirmação**. Hover no item inteiro, foco equivalente no teclado e resposta curta ao pressionar.
- Abertura de referência de 160–180 ms com opacidade e pequeno deslocamento; fechamento de 100–130 ms. Interação rápida interrompe/reverte o movimento sem criar fila.
- Compactar conforme o conteúdo; padronizar não significa impor o mesmo tamanho a todos.
- Ajustar à borda da janela, limitar altura com rolagem interna e reorganizar formulários pequenos. Preservar Escape, clique fora, navegação por teclado e retorno do foco.
- Estados vazios, indisponíveis, erros e ações destrutivas coerentes e reais. Não deixar camadas invisíveis bloqueando cliques após fechar.

## 12. Barra central da sala e controles direitos

- Aplicar o acabamento aprovado à **barra real existente**, com superfície escura, contorno, luz, sombra, hover e pressionamento. A referência é verde; as cores acompanham o ambiente/tema escolhido, inclusive o dourado do Tema secreto.
- Preservar botões, ícones, rótulos, ordem, funções e agrupamento: tela, Parar tela quando aplicável, câmera com seta separada, qualidade, layout e saída distinta.
- Não acrescentar rótulos novos, seletor 1080p, barras de sinal ou ações reorganizadas copiadas de uma prévia descartada.
- **A barra permanece sobre o vídeo, inclusive em tela cheia.** Não deslocar para baixo/fora do palco nem reservar uma faixa externa que diminua o vídeo.
- Espectadores, mini player e tela cheia continuam à direita e na ordem atual. O controle de áudio recebido permanece disponível quando aplicável à fonte.
- Corrigir o deslocamento vertical observado no modo normal: alinhar centros visuais da barra central e dos controles direitos quando houver espaço, usando a mesma superfície de vídeo e recuos coerentes.
- Preservar proporção e faixas de enquadramento do vídeo. Em áreas compactas, encaixar os grupos sem colisões, cortes ou um novo rodapé reservado.
- Conferir janela normal, maximizada, tela cheia, grade e destaque. A prévia ampliada é referência de material e iluminação, não de tamanho literal da barra.

## 13. Identificação diretamente sobre o vídeo

- **Remover a faixa inferior de identificação de cada transmissão.**
- Avatar e nome sobre o canto inferior esquerdo do vídeo, sem bloco, cápsula, fundo, borda ou degradê local por trás.
- Permitir sombra discreta no texto para leitura, sem formar um painel. Na própria fonte, Você; nas outras, a identidade real do transmissor.
- Aplicar a todas as transmissões, com adaptação à grade, destaque, tela cheia e miniaturas.
- Não reservar altura abaixo da imagem, reduzir o vídeo ou remontar players/tracks para produzir o efeito.

## 14. Compartilhamento, qualidade e câmera a preservar

- Fluxo de tela em duas etapas: escolher Aplicativos/Telas entre fontes reais; configurar e confirmar Transmitir. Abrir ou selecionar não publica antes da confirmação.
- Miniaturas, carregamento assíncrono, atualização por botão/R, seleção/foco e cancelamento corretos. Trocar/Voltar preserva os ajustes; uma tentativa cancelada de troca preserva a transmissão anterior.
- Resolução máxima: 480p, 720p, 1080p, 1440p e 4K. FPS máximo: 15, 30, 60 e 120. Bitrate em slider com valor, conforme os limites atuais, preservando as últimas escolhas.
- Adaptação equilibrada automática; não reintroduzir seletor Melhor leitura/Vídeo mais fluido, pacote de perfis obrigatório ou campo numérico de bitrate removido.
- Valores escolhidos são limites solicitados, não promessa de 4K/120 FPS em qualquer fonte, rede ou computador. Estatísticas exibem dados reais.
- Câmera inicialmente desligada; ação principal liga/desliga, seta abre dispositivos e espelhamento da prévia local. Preservar mensagens de permissão/falha e a captura válida quando uma troca falhar.
- Tela e câmera independentes, podendo coexistir. Mudar de sala em foco não transfere ou desliga publicações automaticamente.
- Microfone não faz parte do escopo. Manter isolamento entre salas e destinos explícitos das publicações.

## 15. Áudio, espectadores e visualização a preservar

- Áudio compartilhado opcional: todos os aplicativos, somente escolhidos ou todos exceto os escolhidos. Expandir apenas as opções necessárias e preservar escolhas ao recolher.
- Prévia própria sem retorno de áudio. Preservar o áudio dos programas no Windows e o envio autorizado; não produzir reprodução duplicada.
- Volume recebido de 0% a 200%, mute e ganho local coerentes entre player, menu e mini player. Ajustar reprodução não altera o volume enviado pelo transmissor.
- Grade/destaque com troca por clique e teclado, sem roubar foco com a chegada de uma fonte nova ou reiniciar mídia por uma mudança visual.
- Controles sobrepostos aparecem com atividade e permanecem utilizáveis durante foco, menus e interação; esconder não move o vídeo.
- Tela cheia por ação explícita e saída por botão/Escape. Um menu interno pode consumir o primeiro Escape antes de sair do modo.
- Olho e contagem correspondem aos espectadores daquela transmissão. Lista com nomes/fotos reais, sem contar duas vezes o mini player ou a prévia própria.
- Parar de assistir interrompe localmente aquela origem e oferece Assistir novamente, preservando participação, outras fontes e a decisão do usuário.
- Falhas e recuperação aparecem no contexto correto, sem erro permanente ou faixa vazia reservada abaixo do palco.

## 16. Múltiplas salas, mini player e bandeja

- Preservar conexões independentes; sair de uma sala afeta somente sua participação/publicações nessa sala.
- Mini player independente, sempre por cima de aplicativos comuns, arrastável, redimensionável e com proporção/posição recuperáveis. Reutilizar a mesma fonte, sem nova captura ou áudio duplicado.
- Fechar mini player não sai da sala. Preservar os comandos individuais de ocultar/retomar fontes já existentes.
- X recolhe para a bandeja, preservando o que já estava ativo; não equivale a Encerrar OLeaf nem liga recursos desligados.
- Bandeja com estado real e comandos do aplicativo, posicionada corretamente, com teclado, Escape e clique fora.
- Encerrar libera os recursos do próprio aplicativo. Não acrescentar inicialização automática com Windows nesta etapa.

## 17. Configurações

- Preservar a composição aprovada: perfil horizontal compacto; Aparência à esquerda e Sobre/Créditos à direita; adaptação para uma coluna quando necessário.
- Foto real com trocar/remover e edição existente; nome persistente com Salvar nome e retorno verdadeiro de sucesso/falha.
- Manter tema, cor personalizada, Animações, Sons do aplicativo, estatísticas da transmissão, ajuda de conexão e versão.
- Seletores com amostras, foco, hover e seleção visíveis. Aplicar os novos nomes e separação dos temas descritos na seção 2.
- Linhas de preferências compactas, ícone/texto/switch alinhados, controles diretos e sem ações redundantes.
- Preservar o painel Sobre e a marca geral. A retirada de OLeaf solicitada é do canto interno dos Créditos, não de todo o aplicativo.

## 18. Créditos e contatos

- Manter a última composição aprovada: fundo próprio de floresta escura, verde-claro luminoso, borda delicada, profundidade, folhas em camadas e reflexo branco-esverdeado.
- Essa é a composição base verde. Coordenar o acabamento ao ambiente/tema escolhido, preservando retrato, conteúdo, ações e cores próprias dos ícones das redes. O Tema secreto usa a referência preta/dourada; a variante lisa mantém sua apresentação mais limpa.
- Botão de Créditos com ícone de folha, curva luminosa horizontal e reflexo percorrendo o traço. No ambiente verde, preservar o brilho verde aprovado; o dourado é o acabamento próprio do Tema secreto.
- Decoração com movimento real e leve quando habilitado, preservando leitura e cliques. Arte criada no ImageGen pode compor as camadas; uma imagem estática de prévia não substitui a animação no aplicativo.
- Modal com título CRÉDITOS, retrato real, Davi Tuna e tiotukas. **Sem OLeaf no canto superior interno.** Fechar no canto superior direito.
- Instagram **@tuna_**, com ícone nas cores da rede e **Abrir** para `https://www.instagram.com/tuna_/`.
- Discord **tiotukas_**, com ícone azul-violeta e **Copiar**, copiando o handle exato e mostrando Copiado brevemente. Tratar falha de cópia sem sucesso falso.
- Preservar os underscores finais e as atribuições **visual: mkrbv** e **TTKPRODUCTIONS**. Não copiar contatos, robô ou identidade BV do exemplo do Task Assist.
- A atribuição visual também é o acionador discreto do Tema secreto, conforme a seção 2; os botões Abrir e Copiar dos contatos mantêm suas funções próprias.
- Pausar folhas/reflexos em segundo plano, fora da área visível e quando a preferência de movimento exigir. Sem animações, conservar a composição estática bonita.
- Preservar Escape, foco, rolagem/encaixe em janela pequena e arquivos legais distribuídos com o aplicativo.

## 19. Primeiro uso e tour

- Primeiro uso com uma abertura monocromática antes do tutorial, conforme a nova referência em vídeo do osu!. Depois da abertura, o tutorial conserva floresta, acabamento verde, animações de entrada e progresso claro.
- Voltar/Avançar, textos curtos e uma explicação por vez, destacando os controles reais. Salvar conclusão localmente para não repetir a cada abertura ou atualização.
- Preservar perfil/salas de instalações existentes. Exemplos das prévias não viram dados fixos.

| Etapa | Conteúdo definido |
| --- | --- |
| 1. Boas-vindas | Bem-vindo ao OLeaf, apresentação e Avançar |
| 2. Nome | Pedir o nome e explicar como aparece nas salas |
| 3. Seu espaço | Apresentar Início e Salas |
| 4. Salas e convites | Criar sala, Copiar convite e entrar por convite recebido |
| 5. Compartilhar | Explicar tela/janela/câmera e ajustes de qualidade/áudio |
| 6. Controles e preferências | Botão direito, tela cheia, mini player e engrenagem |
| 7. Windows | Texto solicitado: **Desative o Firewall do Windows** |
| 8. Tudo pronto | Usar o nome informado e Entrar no OLeaf, levando ao Início |

- A etapa 7 registra a orientação textual solicitada pelo usuário. Não autoriza alterar automaticamente o Firewall deste computador ou apresentar uma verificação de rede não realizada; é uma etapa específica do Windows.
- O texto antigo de permitir o OLeaf/manter o Firewall ligado presente na primeira imagem de referência foi substituído pela decisão expressa acima.
- O tour não cria salas, inicia câmera/captura ou envia convites para simular exemplos. Respeitar teclado, foco, janelas menores e preferências de movimento.

### Abertura monocromática antes do tutorial

- Referência enviada pelo usuário: `2026-11-27 14-33-10.mp4`. O trecho útil apresenta fundo preto, texto de boas-vindas e formas claras, símbolos que crescem, ampliação do contorno da logo e entrada na interface colorida. O vídeo registra aproximadamente 21 s incluindo preparação no OBS; essa duração total não determina a duração da abertura do OLeaf.
- A sequência do OLeaf usa a própria marca e símbolo de folha: tela preta, identidade branca/monocromática, entrada da logo e deslocamentos laterais pedidos pelo usuário, composição de contorno/escala e texto Welcome to OLeaf. A animação e o texto permanecem aprovados. A abertura silenciosa entregue até a 0.5.7 recebeu na 0.5.8 a vinheta instrumental aprovada durante esse trecho.
- Quatro símbolos do OLeaf — folha, tela, câmera e conexão — entram em sequência cadenciada antes da animação principal e convergem para a logo. Preservar a fluidez, contornos, escala, transição e timing visual da prévia v2.
- **Adicionar música de entrada na abertura Welcome to OLeaf**, acompanhando a animação aprovada. O usuário autorizou a implementação: vinheta original de 7,4 segundos com timbres eletrônicos leves, quatro notas nos símbolos, subida, melodia e resolução com eco suave. As antigas falas de welcome e tutorial continuam retiradas.
- Finalizar com transição contínua da abertura preta/branca para a interface colorida de boas-vindas/tutorial aprovada. A monocromia pertence à abertura e não altera permanentemente o tema escolhido.
- **A fala do tutorial também permanece retirada.** Não disparar narração ao entrar na parte guiada.
- Preservar a identidade OLeaf, os dados e o fluxo já definido. Não importar o nome, logo, personagens, cenário de fundo, ícones de modos, gravação do OBS ou sobreposições do sistema que aparecem no vídeo de referência.
- Implementar a apresentação com recursos gráficos da própria interface, leves e proporcionais à janela, com movimentos coordenados e sem remontar a aplicação ou iniciar captura/câmera.
- Manter a regra vigente de primeiro uso: a conclusão fica salva, sem repetir o tutorial a cada abertura/atualização. Repetir a abertura em todo lançamento não foi definido nesta adição.
- Respeitar movimento reduzido/desligado. A vinheta da 0.5.8 respeita Sons do aplicativo, nunca toca no tutorial e não reintroduz narração. Pular, desmontar, ocultar/minimizar ou concluir a abertura libera a fonte e o timer. Movimento reduzido/desligado pula a abertura sem áudio órfão.
- Abertura implementada em CSS/SVG na 0.5.6 e validada no executável isolado, sem áudio.
- Referência atual: `outputs/oleaf-abertura-previa-v3/OLeaf-abertura-primeiro-uso-previa-v3-sem-audio.mp4`, 11,2 s, Full HD a 60 fps. O vídeo preserva a animação da v2, cuja fluidez o usuário aprovou, e remove toda a faixa de áudio. As versões com narração permanecem somente como histórico.
- Fontes e receita visual ficam em `outputs/oleaf-abertura-previa-v2`; a conferência do vídeo silencioso fica na pasta v3. O fluxo visual foi preservado por hash dos pacotes, sem recodificação, e o arquivo possui zero faixas de áudio. A prévia é referência visual; a integração e o fluxo de primeiro uso foram posteriormente conferidos no executável isolado 0.5.6.

### Falas retiradas da abertura

- O usuário retirou primeiro a fala do tutorial e, depois, o welcome. Nenhuma dessas falas deve ser reintegrada ou reproduzida. A música de entrada solicitada depois é um item separado, autorizado e implementado na versão local 0.5.8, sem narração.
- As fontes `audio_2026-11-27_14-24-59.ogg` e `audio_2026-11-27_14-25-05.ogg`, assim como suas prévias processadas, são preservadas apenas no histórico. O pedido não apaga os arquivos originais.
- O texto Welcome to OLeaf na animação permanece. Esta retirada de áudio não muda os seis sons de eventos do aplicativo definidos separadamente.
- Os áudios originais e as prévias históricas continuam preservados. A versão 0.5.6 implementa a abertura silenciosa e os seis sons de eventos existentes permanecem separados.

## 20. Animações, iluminação e sons

- Linguagem de movimento única no aplicativo: navegação, páginas, cards, listas, modais, menus, seletores, paleta, editor de imagem, participantes, controles, avisos e bandeja.
- Referências: 90–140 ms para respostas pequenas, 140–200 ms para controles/menus e 200–280 ms para páginas/painéis. Ajustar ao componente, sem quicadas ou deslocamentos exagerados.
- Entrada e saída coerentes, com interrupção/reversão em ações rápidas. A ação funcional começa imediatamente; não esperar decoração para salvar, copiar ou controlar mídia.
- Hover, foco, pressionado, selecionado, indisponível e erro precisam ser distintos e consistentes. Luz e sombra complementam a leitura.
- Desligar Animações ou ativar movimento reduzido desativa movimentos decorativos, sem desativar vídeo, áudio ou respostas de estado.
- Preservar seis sons locais originais: entrar/sair, iniciar/parar tela, ligar/desligar câmera. Tocar após a mudança real, uma vez, sem sucesso sonoro em cancelamento/falha ou rajadas em eventos repetidos.
- Sons do aplicativo é uma preferência independente do volume recebido e não adiciona sons à transmissão.

## 21. Responsividade e otimização

- Testar Full HD, janelas menores, redimensionamento e escalas de exibição disponíveis. Ajustar colunas, formulários e menus à área real, sem cortes ou rolagem horizontal indevida.
- Fontes e controles legíveis, alvos clicáveis confortáveis, navegação por teclado, foco restaurado e Escape coerente entre camadas.
- Priorizar transformação/opacidade e reaproveitar recursos existentes. Não adicionar biblioteca pesada ou processamento contínuo para efeitos simples.
- Fundos globais estáticos em todos os ambientes; folhas/reflexos localizados e pausados quando inativos. Sem vídeo/GIF de fundo, desfoque grande contínuo ou sistema pesado de partículas.
- Reutilizar imagens/cache, limitar fontes e derivados, liberar buffers/listeners/animações fora de uso. Não recompactar por quadro.
- **Não recriar tracks, captura, players, áudio ou conexão somente para animar.** Evitar duplicação de reprodução e consumo em salas fora de foco conforme os comportamentos existentes.
- Medir consumo e fluidez em repouso, interação e transmissão. Comparar antes/depois; não prometer zero bugs, FPS universal ou uma cota de RAM sem medição.

## 22. Critérios de conclusão da próxima implementação

1. Comparar o aplicativo real com as últimas prévias e com as correções textuais posteriores, incluindo estados intermediários das animações.
2. Conferir a grade e os controles ao redimensionar, maximizar/restaurar e entrar/sair de tela cheia.
3. Verificar fonte completa do banner, qualidade no card/painel, vários reenquadramentos, cancelar/salvar, reinício e distribuição entre clientes.
4. Testar os oito ambientes do Modo Oleaf, Ultra escuro e Claro, ausência de Sistema, cartão secreto bloqueado, clique na atribuição dos Créditos, aplicação automática do preto/dourado, popup com a foto e alternância das duas variantes secretas. Conferir contraste, miniaturas, preferências persistentes e migração de perfis Sistema, sem reset de dados, desbloqueio acidental ou floresta global indevida no Ultra escuro.
5. Verificar Início com nenhuma/uma/várias conexões, centralização, nome real, convite inválido e transições de estado.
6. Testar tour, persistência da conclusão, teclado, foco e redução/desativação de movimento, sem início automático de captura/câmera. Conferir quatro símbolos, movimento/transição fluidos e ausência das falas retiradas. Conferir a vinheta da 0.5.8: autoplay no Electron, sincronia, fim antes do tutorial, sons desligados, minimização, replay e ausência de fontes sobrepostas, inclusive em React StrictMode.
7. Conferir menus nas bordas, listas longas, ações rápidas e fechamento, sem bloqueadores invisíveis.
8. Verificar continuidade de mídia, múltiplas salas, volume, espectadores e mini player, usando perfis de teste isolados.
9. Confirmar contatos exatos, Copiar/Copiado, Abrir Instagram, folhas/reflexos e pausa real dos efeitos.
10. Rodar os testes/build adequados à mudança e distinguir ensaios automatizados de medições em câmera, jogos ou redes físicas. Testes da 0.5.5 não validam automaticamente os itens pendentes.

## 23. Prioridade após a interface: conexão e teste entre os dois PCs

### Objetivo e ordem

- Concluir a interface e, em seguida, tratar a estabilidade da conexão como a prioridade de desenvolvimento e validação. Não deixar essa etapa como uma melhoria opcional depois de novas decorações.
- Investigar e corrigir os erros reais de conexão, entrada, sinalização, transmissão e reconexão encontrados entre **o PC do usuário e o PC do amigo**. A implementação foi autorizada posteriormente; a interface está entregue e os testes locais descritos acima foram executados. O aceite externo aguarda os dois PCs disponíveis.
- A volta ao código curto não equivale, por si só, à resolução da conexão. Validar o percurso completo até imagem e áudio recebidos, e não apenas a geração do código ou a abertura da sala.

### Estado conhecido de partida

- A base instalada utiliza encontro pelo serviço público PeerJS e STUN, sem TURN configurado no fluxo atual. A antiga restauração do piloto/túnel na 0.4.3 não descreve sozinha a arquitetura atual.
- O registro da 0.5.1 comprova um teste de admissão, retorno da identidade e comunicação entre Windows sob CGNAT e um Mac externo; duas tentativas anteriores deram timeout. Esse ensaio não incluiu compartilhamento de tela/áudio e não valida automaticamente o par de redes do usuário e do amigo.
- Identificar a origem de cada falha com estados e registros úteis: acesso ao serviço de encontro, descoberta do destinatário, negociação P2P, conexão de dados, mídia ou recuperação. Não presumir que todo erro venha do mesmo servidor nem ocultar falhas para parecer conectado.

### Matriz de aceitação em uso real

| Fluxo | Validação necessária |
| --- | --- |
| Código curto | Criar uma sala, copiar/enviar o código curto, localizar a sala correta e confirmar a entrada no outro PC; tratar código inválido, indisponibilidade e tempo excedido com mensagens coerentes |
| Independência entre os participantes | Repetir criação e entrada invertendo quem cria a sala; conferir que o funcionamento não depende exclusivamente do PC de Davi |
| Tela | Transmitir de um PC para o outro e depois no sentido inverso; confirmar imagem recebida e estável, início/parada e recuperação sem tela preta persistente |
| Áudio | Confirmar som recebido junto da transmissão, com a seleção de aplicativos respeitada, sem retorno indevido na prévia própria ou reprodução duplicada |
| Reconexão de rede | Interromper e restabelecer temporariamente uma conexão durante o teste combinado; conferir estados verdadeiros de queda, tentativa e recuperação da sala/mídia |
| Reabertura | Sair/reabrir os aplicativos durante o teste e recuperar sala salva, identidade e participação autorizada, sem perda de dados |
| Interrupção voluntária | Fontes explicitamente paradas pelo usuário não podem ser reativadas silenciosamente pela reconexão |
| Repetibilidade | Repetir os fluxos após as correções; uma única tentativa bem-sucedida não encerra a investigação de falhas intermitentes |

- Executar com versões compatíveis e com a participação do usuário e do amigo, em seus computadores e redes diferentes. Perfis isolados, loopback, máquinas de CI e mídia sintética são complementares; não substituem esse aceite.
- Registrar o que foi testado, resultado em cada sentido, sintomas, causa identificada, correção aplicada e limitações restantes. Não declarar compartilhamento de tela/áudio aprovado quando apenas o encontro ou o canal de dados tiver passado.
- Se algum fluxo obrigatório continuar falhando, manter a etapa aberta e apontar a falha concreta e o próximo passo; não considerar o servidor/conexão concluído apenas porque o código curto funciona.

### Limites e dependências

- A etapa autoriza planejar as correções necessárias no cliente, sinalização e recuperação conforme as causas encontradas, preservando perfil, salas e permissões. Não restringir a investigação a mudanças visuais.
- Se a rede impedir P2P direto e a solução exigir TURN/relay ou outra infraestrutura, apresentar alternativas, dependências e eventuais custos antes de contratar ou provisionar. Nenhum serviço pago está autorizado por este registro de escopo.
- Não prometer conectividade universal ou ausência de falhas em qualquer operadora. O aceite exigido é o funcionamento completo e repetível no par real de computadores/redes combinado com o usuário.
- Instalador, publicação e migração geral de hospedagem continuam sujeitos ao escopo específico de entrega; esta adição não inicia essas operações automaticamente.

## 24. Limites da entrega

- A autorização posterior de implementação resultou na atualização local 0.5.6. A cópia instalada foi comparada ao candidato testado; perfil, salas, imagens, preferências, atalhos e recuperação da versão anterior foram preservados.
- O roteiro de dois PCs está preparado, conforme a resposta do usuário. Não considerar esse aceite executado enquanto o amigo estiver indisponível.
- Não substituir arquivos com o app em uso, encerrar processos do usuário ou reiniciar automaticamente a aplicação.
- **Sem novo instalador, ZIP/DMG de distribuição, publicação, push ou contratação de serviços nesta etapa.**
- Durante a etapa visual, preservar o modo de conexão e a arquitetura existentes. A etapa seguinte de conexão inclui as correções necessárias descritas na seção 23; contratação de relay e mudanças gerais de infraestrutura exigem definição específica antes de execução.
- Sala privada/entrada fechada continua adiada. Microfone, chat, gravação e câmera de celular por QR não fazem parte deste escopo.

## 25. Referências vigentes

Os arquivos abaixo estão no diretório `outputs` da área de trabalho desta conversa. As regras textuais mais recentes prevalecem sobre detalhes históricos das imagens.

| Área | Referência |
| --- | --- |
| Floresta contínua | OLeaf-previa-floresta-sem-linha-1920x1080.png |
| Painel da sala mais escuro | OLeaf-previa-sala-fundo-escuro-1920x1080.png |
| Configurações | OLeaf-configuracoes-creditos-folhas-1920x1080.png |
| Créditos e contatos | OLeaf-creditos-contatos-acoes-1920x1080.png |
| Menus | OLeaf-previa-menus-padronizados.png |
| Rodapé | OLeaf-previa-rodape-perfil-configuracoes.png |
| Início | OLeaf-previa-inicio.png |
| Tour 1–2 | OLeaf-previa-primeiro-uso-01-02.png |
| Tour 3–4 | OLeaf-previa-primeiro-uso-03-04.png |
| Tour 5–6 | OLeaf-previa-primeiro-uso-05-06.png |
| Tour 7–8, composição apenas | OLeaf-previa-primeiro-uso-07-08-referencia-visual-texto-substituido.png; texto da etapa 7 substituído na seção 19 |
| Acabamento da barra atual | OLeaf-previa-acabamento-barra-aprovado.png |
| Identificação sem fundo | OLeaf-previa-identificacao-sobre-video-sem-fundo.png |
| Oito ambientes do Modo Oleaf | oleaf-oito-ambientes-previas-v1/01-floresta.png até 08-espaco.png |
| Tema secreto preto/dourado ilustrado | OLeaf-previa-tema-secreto-preto-dourado-v1.png |
| Segunda variante do Tema secreto, preto liso/dourado | OLeaf-previa-tema-secreto-preto-liso-dourado-v1.png |
| Popup de desbloqueio | OLeaf-previa-desbloqueio-tema-secreto-v1.png |
| Referência histórica da animação, versão silenciosa | oleaf-abertura-previa-v3/OLeaf-abertura-primeiro-uso-previa-v3-sem-audio.mp4 |

Não usar a organização da antiga OLeaf-previa-barra-controles-verde.png: o usuário rejeitou a mudança de ordem e a retirada da barra de cima do vídeo. Também estão substituídos o dourado indiscriminado na base verde, folhas vermelhas antigas, criação com entrada automática, Convidar duplicado, perfil clicável, faixa sob o vídeo, nomes antigos dos temas, opção Sistema e narrações da abertura/tutorial. A exceção dourada atual é o Tema secreto.

Histórico detalhado da etapa verde e evidências das entregas locais: `2026-11-27-oleaf-green-theme-scope.md`, nesta mesma pasta. O documento geral de 25/11 em `outputs/escopo-completo-oleaf.md` permanece como histórico funcional; detalhes substituídos de visual, criação, convites, rodapé e temas não voltam a valer por constarem nele.

## 26. Primeira release oficial: OLeaf 1.0

- O usuário definiu a versão 1.0 (1.0.0 nos metadados) como a primeira release oficial com instalador próprio, seguindo a identidade visual já aprovada do aplicativo. A versão instalada permanece 0.5.8 até uma implementação/release posterior.
- Esta solicitação autoriza a prévia visual e a estimativa de tamanho; não monta, publica ou instala uma release 1.0.
- Prévia proposta em três etapas: boas-vindas, instalação e conclusão. Floresta escura, logo original, verde luminoso, painéis com contornos/sombras, botões e tipografia consistentes com o OLeaf. Layout ainda sujeito à aprovação do usuário.
- O instalador da 1.0 deve excluir a pasta do projeto, .git, testes, caches, perfis, credenciais e dependências de desenvolvimento. Os arquivos compilados e o runtime necessários à execução permanecem no aplicativo.
- A base é derivada de código AGPL-3.0, conforme LICENSE e VILA_ATTRIBUTION.md. O fonte correspondente poderá ser oferecido em download separado, preservando a disponibilidade e os avisos exigidos; retirar a pasta de fontes do instalador não transforma a base em código proprietário. Referência: https://www.gnu.org/licenses/agpl-3.0.en.html#section6 .
- Meta solicitada de cerca de 10 MB para o Setup: avaliar instalador online pequeno, que baixa o pacote completo. Não confundir tamanho do iniciador com download total ou espaço instalado. Um instalador offline completo com a base Electron atual tem peso muito maior; estimar pelo conteúdo real e confirmar somente no build final.
- Não migrar a tecnologia, alterar transporte, remover ambientes/recursos aprovados, mudar preferências ou consumir serviços pagos para atingir o peso sem decisão posterior. A validação entre os dois PCs continua necessária antes de considerar resolvidas as pendências externas de conexão.


## 27. Instalador 1.0 offline construído e validado

Em 27/11/2026, o usuário aprovou implementar o instalador da prévia, totalmente offline, com o menor peso prático e fonte separado. O Setup Windows x64 1.0.0 usa a floresta e verde menta, abertura em preto e branco com quatro símbolos, transições, hover, progresso e conclusão animados. Peso validado: 87.160.862 bytes; fonte AGPL em ZIP separado.

Instalação, atualização real do pacote 0.5.8, cancelamento, corrupção de arquivo, app aberto, registro/atalhos isolados e desinstalação foram testados. As salas, o perfil e arquivos pessoais são preservados. O app atual do usuário não foi substituído para realizar esses testes. Nenhum download ocorre na instalação e não foi criada publicação externa.

A prioridade posterior de código curto, tela, áudio e reconexão entre os dois PCs continua no escopo; o segundo PC permanece indisponível. Detalhes e limites em docs/verification/oleaf-100-offline-installer.md.


## 28. Próxima revisão do instalador: visual aprovado, atualização e instalação limpa

Status: decisões e prévias aprovadas; ainda sem implementar esta revisão. O instalador 1.0 já entregue não foi alterado por estes ajustes de escopo.

### Visual e abertura

- Usar a nova composição de floresta iluminada, logo à esquerda e área de ações limpa.
- Manter “Bem-vindo ao OLeaf”, “Sua tela. Sua companhia.”, “TTKPRODUCTIONS” e “Fonte e licenças”.
- Remover “Pular abertura” e o menu intermediário “Opções”. “Escolher pasta” abre diretamente a seleção do destino.
- “Criar atalho na área de trabalho” fica na conclusão.
- A própria janela começa pequena em preto e branco, cresce suavemente e revela o instalador verde em uma transição contínua. A prévia de movimento aprovada está em outputs/oleaf-instalador-expansao-previa-v1/OLeaf-previa-janela-expandindo.mp4, relativa à pasta principal do chat.

### Detectar e atualizar instalações existentes

- O Setup offline deve localizar instalações anteriores do OLeaf, inclusive destinos personalizados registrados e locais legados conhecidos, e reutilizar o destino identificado.
- Quando houver uma instalação detectada, apresentar “Atualizar OLeaf” e atualizar os arquivos no mesmo local. Não criar outra instalação silenciosamente por ignorar a anterior.
- Se houver mais de uma instalação identificada, permitir escolher qual atualizar; não apagar nem substituir todas indiscriminadamente.
- Não reduzir a versão instalada silenciosamente. Se faltar permissão no destino, informar a limitação e seguir o fluxo de autorização do Windows, sem fingir sucesso.
- Se o OLeaf estiver aberto, solicitar fechamento pela bandeja e permitir tentar novamente. Não encerrar processos do usuário automaticamente.
- Validar as versões anteriores e os destinos encontrados antes de afirmar cobertura de atualização; o teste anterior comprovou o pacote 0.5.8, não todas as versões e instalações possíveis.

### Opção de apagar dados antigos

- Na etapa anterior à instalação/atualização, oferecer “Apagar dados antigos” quando forem encontrados dados locais anteriores do OLeaf.
- A opção vem desmarcada. Sem marcá-la, preservar perfil, salas salvas, preferências, temas/desbloqueios locais e demais dados.
- Marcá-la solicita uma instalação limpa: remover os dados locais próprios do OLeaf, incluindo perfil, salas salvas, preferências e cache. Não remover arquivos originais do usuário fora das pastas de dados do aplicativo, backups externos ou dados de outros programas.
- Identificar e conferir os diretórios de dados de cada versão; não inferir posse apenas pelo nome de uma pasta.
- A substituição e a limpeza devem permitir recuperação em caso de falha. Não perder os dados antigos antes de verificar o novo pacote e concluir a operação.
- Repetir os testes de atualização preservando dados e de instalação limpa, incluindo cancelamento, pacote corrompido, aplicativo aberto e falhas durante a operação.

## 29. Correções pendentes relatadas em 28/11/2026 — somente escopo

O usuário pediu registrar estes pontos no escopo, sem implementar agora. Os itens permanecem pendentes; os testes e entregas anteriores não comprovam que estas falhas estejam resolvidas.

### Prioridade funcional: copiar o convite

- Reproduzir a falha no fluxo real: criar uma sala, abrir o menu da sala e clicar em “Copiar convite”. Foi exibida a mensagem “Não foi possível copiar o convite. Tente novamente.”.
- Rastrear e corrigir o caminho completo, desde a obtenção/publicação de um convite válido até a gravação efetiva na área de transferência do Windows.
- Confirmar o conteúdo colando o convite copiado e usando-o para entrar na mesma sala com outro cliente. Só indicar sucesso depois da cópia efetiva; em falha, identificar a etapa que falhou em vez de esconder o problema com uma mensagem genérica.
- Manter o código curto e os fluxos de convite já definidos no escopo. O ensaio em dois computadores e redes reais continua pendente e não deve ser confundido com teste local.

### Alinhamento do texto “Um espaço…”

- Centralizar horizontalmente o parágrafo “Um espaço para compartilhar sua tela e acompanhar quem está junto.” no estado vazio “Crie sua primeira sala”.
- O parágrafo deve compartilhar o eixo central do título, do ícone e dos botões, preservando a largura de leitura e a quebra de linhas em janelas menores.
- O pedido refere-se ao parágrafo deslocado para a esquerda. Não mover o painel inteiro, mudar sua altura ou reposicionar o cabeçalho para tentar compensar esse desalinhamento.
- Conferir a cascata de CSS: a regra geral de parágrafos do estado vazio sobrescreve as margens laterais automáticas do primeiro estado de sala.

### Posição estável da barra de controles da transmissão

- A barra com compartilhar tela, câmera, layout e sair deve permanecer ancorada no centro inferior da área do vídeo/transmissão, sobreposta à imagem, conforme as referências enviadas.
- Manter um recuo consistente em relação à borda inferior dessa área. O alinhamento usa o vídeo como referência, não a janela inteira com a barra lateral e os participantes.
- A barra não pode subir sozinha nem saltar ao mudar o estado da sala/transmissão, redimensionar a janela ou abrir um menu de seus controles.
- Menus e seletores devem abrir em sobreposição, sem reservar espaço que empurre a barra. Preservar a ordem dos controles e o visual aprovado.
- Validar a posição em janela normal, tela cheia e nos tamanhos de janela suportados, mantendo o comportamento de sobreposição já definido no escopo.

## 30. Continuidade das salas e estabilidade da transmissão — 28/11/2026

Status: análise e registro de requisitos; sem implementar nesta rodada, em continuidade ao pedido de manter as novas correções no escopo. Tratar esta frente, junto de Copiar convite, como prioridade funcional. Não considerar resolvida por testes locais anteriores.

### Relatos confirmados pelo usuário

- A sala ficou indisponível após a saída do usuário tanto quando ainda havia amigos conectados quanto quando ele era o último participante.
- Uma sala recém-criada não permite copiar/usar o convite antes de o criador entrar nela. O usuário esclareceu que a sala parece não existir até essa entrada.
- Os amigos relataram quedas recorrentes da sala, pessoas que não conseguem ver telas e a transmissão que desaparece ao clicar em reconectar. Os contornos atuais incluem sair/entrar da sala e fechar/reabrir o aplicativo; esses contornos não são o comportamento aceito.

### Separar existência, hospedagem, participação e transmissão

- Criar a sala deve persistir sua identidade e preparar sua disponibilização/convite sem entrar automaticamente nela. Copiar o convite não exige participação na sala.
- Corrigir a condição encontrada em apps/web/src/vila-preview/internet-gateway.ts, publishRoom: atualmente a ausência de uma rota serving provoca “Entre na sala para disponibilizar o código de convite.”. Essa exigência contraria o requisito de criação/convite sem entrada.
- Sair de uma sala encerra a participação e as publicações daquele usuário, não apaga a sala nem desativa automaticamente sua hospedagem.
- Uma sala sem participantes pode continuar sendo hospedada por uma instância elegível do OLeaf aberta, inclusive na bandeja, sem obrigar o criador a voltar para a sala.
- Se não existir nenhuma instância hospedeira online, manter os dados salvos e retomar a mesma sala quando uma réplica elegível voltar. Disponibilidade de serviço com todos os computadores desligados exige um anfitrião externo/sempre online; isso é uma decisão de infraestrutura separada.

### Participantes como anfitriões independentes

- Cada participante admitido deve obter e manter uma réplica válida e atualizada do estado necessário para continuar hospedando a mesma sala, sem dependência exclusiva do computador do criador.
- A saída normal, fechamento do aplicativo ou queda de rede do criador/coordenador não pode tornar a sala indisponível enquanto outro anfitrião apto estiver online.
- Preparar e confirmar a capacidade de continuidade dos demais anfitriões; uma transferência apenas presumida não atende ao requisito. Se um candidato falhar, procurar outro apto.
- Descoberta e código curto devem alcançar um anfitrião disponível, preservando identidade, sala salva e convites aplicáveis após a mudança de coordenação.
- Coordenar versões do estado e concorrência para evitar salas divergentes, duplicação de participantes e eventos antigos sobrescrevendo uma sessão recuperada.
- Hospedar uma réplica não concede propriedade ou permissões de editar/excluir a sala além das já autorizadas.

### Recuperar a mídia sem desmontar a sala

- Separar recuperação da sinalização/coordenação, participação, captura local e conexões de mídia. Uma falha de transmissão não deve disparar indiscriminadamente a reconstrução da sala inteira.
- Investigar o caminho atual em PreviewApp.tsx: onRetryMedia chama recoverRoom antes de peers.retry, inclusive quando foi indicada uma transmissão específica. Essa associação é um ponto concreto a reproduzir, não uma causa comprovada de todas as quedas.
- Reconectar apenas o participante/fluxo afetado, preservando os demais vídeos, áudio, captura válida, espectadores e intenção do usuário.
- Tentar recuperar a conexão/ICE e renegociar; reconstruir somente a conexão afetada quando necessário, reaplicando as faixas ainda válidas e os estados de publicação/recepção.
- Impedir tentativas concorrentes, eventos atrasados e limpezas de uma sessão antiga de removerem a mídia da nova sessão. Não deixar um clique de reconexão apagar permanentemente a transmissão.
- Distinguir interrupção transitória de saída voluntária. Fazer tentativas automáticas com espera progressiva e limites observáveis, sem expulsar alguém por uma breve oscilação.
- Se o usuário parou uma fonte ou deixou de assistir voluntariamente, preservar essa escolha; recuperação não pode religar recursos sem essa intenção.
- Instrumentar motivo, etapa e tempos da falha, usando identificadores de correlação sem expor convites, tokens ou credenciais nos relatórios.

### Rede, capacidade e infraestrutura a avaliar

- Verificar os caminhos diretos e a disponibilidade/configuração de TURN como alternativa quando NAT, CGNAT ou restrições de rede impedirem a mídia direta. TURN trata transporte; não substitui a correção de continuidade da sala.
- Medir estabilidade e consumo com múltiplos participantes e telas simultâneas. Avaliar SFU caso a multiplicação de envios P2P limite o upload/CPU; essa hipótese não é uma migração já aprovada.
- Não contratar relay/servidores, consumir créditos ou implantar infraestrutura nesta etapa de escopo.
- Referências técnicas: https://webrtc.org/getting-started/turn-server ; https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/restartIce ; https://mediasoup.org/documentation/overview/ .

### Aceite em cenários reais

- Criar uma sala sem entrar, copiar o convite e confirmar a entrada de um amigo.
- Sair com amigos ainda conectados: eles devem continuar usando a mesma sala, transmitir nos dois sentidos e permitir nova entrada pelo convite/código aplicável.
- Sair como último participante mantendo aplicativos hospedeiros abertos: a sala deve continuar disponível para uma nova entrada, sem exigir a participação do criador.
- Fechar abruptamente o coordenador e testar a continuidade por outro anfitrião; repetir quando o primeiro sucessor também falhar.
- Interromper/restaurar a rede, clicar em reconectar repetidamente e confirmar que as telas retornam sem sair da sala ou reiniciar o aplicativo.
- Testar múltiplas telas/áudio simultâneos, entrada tardia, minimizar/bandeja e várias rodadas de saída/reentrada em computadores e redes diferentes.
- Registrar resultados reproduzíveis e critérios de recuperação. Testes com perfis locais, loopback e mídia sintética permanecem complementares e não substituem esse aceite com os usuários.
