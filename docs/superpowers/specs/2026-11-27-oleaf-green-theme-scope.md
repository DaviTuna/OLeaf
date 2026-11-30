# Escopo consolidado — OLeaf verde e melhorias da página inicial

Consolidação atual de funcionamento, aparência e pendências: [Escopo atual completo do OLeaf](2026-11-27-oleaf-escopo-atual-completo.md). Este arquivo preserva o histórico detalhado e as evidências de entrega; decisões mais recentes estão organizadas na consolidação atual.

Prioridade posterior definida pelo usuário: **concluir a interface e, imediatamente depois, corrigir os erros de conexão e testar código curto, tela, áudio e reconexão entre seu PC e o do amigo**. A etapa de conexão permanece pendente até a validação real desses fluxos; a restauração do código curto e os testes anteriores não constituem aceite completo. Ver seção 23 da consolidação atual.

A consolidação atual também reúne os **oito ambientes do Modo Oleaf**, as **duas variantes preto/dourado do Tema secreto**, o popup de desbloqueio com a foto enviada e a **abertura silenciosa v3**. As oito prévias estão preservadas em `outputs/oleaf-oito-ambientes-previas-v1`. Welcome falado e narração do tutorial foram retirados; referências antigas com áudio permanecem apenas como histórico.

Atualizado em 27/11/2026. O escopo original foi entregue localmente na 0.5.2. Após a aprovação de toda a etapa adicional, animações, apresentação da sala, criação sem entrada automática, Configurações e Créditos foram implementados, testados e aplicados somente neste PC na versão 0.5.3. As restrições de “somente escopo” registradas durante a aprovação das prévias foram substituídas pela autorização posterior de implementação. Nenhum instalador ou publicação foi produzido.

Adição após a entrega 0.5.3: banners com enquadramento não destrutivo, conforme o relato de perda de qualidade ao ampliar o banner na sala. Esta nova solicitação autoriza somente registrar o escopo; implementação, compilação e atualização do app continuam pendentes para esse item.

Correção posterior autorizada: a entrega local **0.5.4** corrige o hover e a seleção de temas/cores e aproxima o acabamento dos Créditos das prévias, com arte botânica feita no ImageGen e folhas em camadas com movimento perceptível. Implementada, testada e aplicada somente neste PC. O requisito de banners sem corte permanente acima permanece pendente e não foi implementado nesta correção.

Refinamento local **0.5.5**: ampliada a quantidade de folhas, aplicado fundo próprio de floresta dentro dos Créditos e corrigida a curva luminosa do botão. Solicitado pelo usuário após a 0.5.4, implementado e aplicado com o aplicativo fechado pelo usuário. O requisito de banners sem corte permanente continua apenas no escopo.

## Referência visual principal

Usar a última prévia aprovada, em 1920 × 1080, com floresta contínua e sem divisória vertical:

`C:/Users/DaviTuna/Documents/Codex/2026-11-23/https-github-com-ygorbetine-briks-releases/outputs/OLeaf-previa-floresta-sem-linha-1920x1080.png`

As prévias antigas são histórico. A referência atual substitui os cards grandes e o fundo limitado à direita das primeiras propostas.

## Layout e conteúdo preservados

- Manter o layout existente: barra esquerda, marca, navegação “Salas”, contador, atalhos das salas, título, subtítulo, busca, “Entrar com código”, “Nova sala”, configurações e perfil.
- Preservar nomes, descrições, capas, ícones e demais personalizações das salas do usuário.
- Retirar o breadcrumb “Seu espaço / Conexões” da página inicial.
- Não acrescentar slogans, estatísticas inventadas, cards de criação, seções, filtros ou ações repetidas para preencher espaços vazios.
- Manter o comportamento de abrir, criar, entrar, editar e excluir salas, salvo as correções explicitamente descritas abaixo.

## Tema verde e fundo integrado

- Verde como identidade principal da marca OLeaf, símbolo, ícones e destaques da interface, seguindo a prévia aprovada.
- Coordenar verde vivo nas ações principais e estados ativos, verde suave em bordas e ícones e verde profundo nas superfícies de destaque.
- Aplicar essa identidade a “Nova sala”, navegação selecionada, foco dos campos, indicadores positivos e detalhes dos cards.
- Preservar fundos escuros e textos claros com contraste. Erros, alertas e ações destrutivas mantêm suas cores de significado.
- Usar a mesma floresta estática da prévia em toda a janela do aplicativo, incluindo a barra lateral esquerda e a barra superior.
- Fundo contínuo, sem linha vertical entre a barra esquerda e o conteúdo e sem a continuação arredondada dessa borda no topo.
- Sobreposição escura discreta atrás da navegação e dos controles, deixando a floresta visível e os textos legíveis.
- Brilho verde suave e estático na composição, com transição natural para as áreas escuras.
- Não estender o fundo do aplicativo sobre a barra de tarefas do sistema operacional.

## Cards médios e uniformes

- Referência aproximada em Full HD: 320 × 300 px por card, com banner de cerca de 145 px de altura. Evitar os cards excessivamente grandes da proposta anterior.
- Todos os cards da grade têm a mesma largura e altura, independentemente do tamanho do nome ou da descrição.
- Banners com a mesma altura e proporção entre os cards, ocupando aproximadamente metade de cada card e exibindo mais imagem que no aplicativo atual.
- Preservar a proporção das imagens e usar o enquadramento escolhido pelo usuário.
- Títulos com espaço reservado para até duas linhas, inclusive nos nomes curtos.
- Descrições com limite proposto de 100 caracteres na criação/edição e exibição em até duas linhas, com reticências quando necessário. A quebra visual também precisa ser limitada: somente contar caracteres não garante o encaixe.
- Preservar descrições antigas no armazenamento; não cortar dados existentes silenciosamente ao aplicar a nova apresentação.
- Reservar o espaço da descrição mesmo quando ela estiver curta ou vazia.
- Status alinhado na mesma posição do rodapé de todos os cards.
- Em janelas menores, reorganizar as colunas e adaptar a largura disponível sem sobrepor controles nem permitir que o conteúdo altere a altura individual dos cards.

## Próxima etapa — grade aproveitando a largura disponível

Solicitação de 27/11/2026, após a entrega local 0.5.5: na janela mostrada pelo usuário, a grade fica concentrada à esquerda e deixa uma faixa grande vazia à direita, embora existam mais salas para distribuir. Registrar somente o ajuste de layout; a causa técnica ainda será conferida na implementação.

- Fazer a grade usar toda a largura útil do conteúdo, da margem esquerda após a barra lateral até a margem direita alinhada às ações superiores.
- Adaptar a quantidade de colunas e a largura uniforme dos cards ao espaço real da janela. Aproveitar as colunas que couberem, evitando uma faixa lateral grande que poderia acomodar os cards existentes.
- Distribuir a largura restante entre as colunas de forma equilibrada, com espaçamento consistente. A última coluna de uma linha completa deve alcançar a margem direita do conteúdo.
- Preservar o tamanho médio aprovado como referência e manter todos os cards com a mesma largura e altura. Permitir ajuste moderado de largura para encaixar a grade, sem voltar aos cards excessivamente grandes que o usuário rejeitou.
- Preservar banner proporcional, enquadramento, limites visuais de título/descrição e status alinhado. O tamanho do texto não altera a dimensão individual do card.
- Linhas incompletas mantêm as dimensões das demais colunas; a distribuição considera a quantidade real de salas.
- Recalcular o encaixe ao redimensionar, maximizar e restaurar a janela, mantendo margens, hover, foco, rolagem vertical e ausência de rolagem horizontal.
- Conferir especificamente a janela da print, Full HD maximizado e dimensões menores, inclusive perto dos pontos em que a quantidade de colunas muda.
- **Somente escopo atualizado: não implementar, compilar nem alterar o aplicativo instalado nesta solicitação.**

## Luz e animações de interação

- Ao passar o mouse, o card sobe aproximadamente 5 px e aumenta cerca de 2%, na linha do comportamento citado pelo usuário no Task Assist.
- O efeito não empurra os outros cards nem reorganiza a grade.
- A borda fica verde mais clara e recebe um brilho externo discreto; o banner ganha um pequeno aumento de luminosidade.
- Entrada e retorno suaves, com referência de aproximadamente 180 ms.
- Ao clicar, uma pequena pressionada visual fornece resposta à interação.
- Uma sala em uso pode manter uma borda verde mais discreta, distinta do destaque temporário do mouse.
- Oferecer destaque equivalente ao foco pelo teclado e respeitar a preferência por movimento reduzido/desativado.
- Conservar a floresta parada; não adicionar movimento permanente ao fundo.

## Enquadramento do banner e da imagem do ícone

- Problema confirmado: o código atual centraliza e recorta automaticamente a imagem enviada, sem permitir ajustar posição ou zoom.
- Ao enviar uma imagem ou escolher “Ajustar enquadramento” no menu de edição existente, abrir um editor simples com prévia, arraste e controle de zoom.
- Usar recorte com a proporção do banner dos cards aprovados e recorte quadrado para a imagem do ícone.
- O usuário reposiciona a imagem dentro do recorte; isso não desloca o banner ou o ícone no layout da sala.
- Permitir centralizar novamente, confirmar ou cancelar. Cancelar preserva a imagem anterior.
- Confirmar o recorte atualiza a prévia do formulário; “Salvar alterações” continua sendo a confirmação final da edição da sala.
- Reutilizar os controles de edição já existentes, sem adicionar botões permanentes redundantes nos cards.
- Preservar uma fonte local otimizada para reenquadrar imagens novas posteriormente; compartilhar o resultado otimizado pelo fluxo existente da sala.
- Respeitar limites de arquivo e resolução, limitar o armazenamento da fonte local e não acumular versões intermediárias a cada movimento.
- Para imagens antigas já recortadas, reenviar o original permite recuperar o enquadramento completo; regiões descartadas não podem ser reconstruídas pela edição.

## Próxima etapa — banner completo e enquadramento não destrutivo

Solicitação de 27/11/2026: o recorte deve existir somente na apresentação, sem cortar permanentemente a imagem salva. O usuário relatou baixa qualidade dos banners no painel ampliado. A causa técnica e a resolução das fontes existentes ainda precisam ser verificadas na implementação.

- Preservar a imagem completa do banner, com sua proporção e qualidade suficiente para o painel grande. Não substituir a fonte por uma faixa pequena recortada para o card e depois ampliá-la na sala.
- Salvar posição/foco e zoom como dados de enquadramento separados da imagem. Arrastar, aplicar ou reenquadrar não descarta pixels da fonte nem provoca recompressões sucessivas.
- Aplicar o corte visual somente ao desenhar a imagem dentro da área disponível. Card e painel inteiro usam a fonte completa, adaptando a exibição à proporção de cada área sem esticar a imagem nem usar o recorte estreito do card como fonte da sala.
- Permitir voltar ao editor e recuperar qualquer região da imagem completa preservada. Manter os controles existentes de arraste, zoom, centralizar, aplicar e cancelar; salvar alterações continua sendo a confirmação final.
- Persistir a fonte completa e os dados de enquadramento pelo fluxo local/P2P da sala, para que a mesma qualidade e possibilidade de exibição não dependam exclusivamente do cache privado de quem enviou. Respeitar propriedade, limites e validação de imagens existentes.
- Otimizar tamanho e resolução sem descartar partes da composição. Usar miniaturas derivadas/cache quando útil para os cards, preservando a fonte completa como referência para o painel e futuras edições. Não processar ou recompactar imagens por quadro, nem acumular cópias a cada ajuste.
- Para banners existentes, reaproveitar uma fonte completa já preservada quando disponível. Se só restar uma imagem pequena ou definitivamente recortada, preservar o estado salvo e permitir reenviar o original; não prometer recuperar detalhes ou regiões ausentes.
- Preservar o layout, o escurecimento aprovado do painel, os tamanhos dos cards e a ausência de sobreposição sobre transmissões. Esta mudança trata dos banners; não altera por si só o editor do ícone.
- Verificar qualidade e composição no card e no painel Full HD, em janela menor, após reenquadrar várias vezes, reiniciar e sincronizar com outro participante. Conferir persistência, cancelamento e uso de memória/cache.
- Esta seção substitui, para os banners, a limitação anterior de compartilhar apenas o resultado recortado. **Somente escopo atualizado: não implementar nem alterar o aplicativo instalado nesta solicitação.**

## Simplificação dos convites

- Manter somente “Copiar convite” como ação de compartilhamento no menu de contexto da sala.
- Retirar “Convidar”, que abria uma janela intermediária, tanto nos cards da grade quanto nos atalhos da barra esquerda.
- Preservar a geração e a cópia do convite pelo fluxo atual, com indicação de preparação enquanto aguarda e tratamento de falha que não mande abrir a opção removida.
- Esta mudança simplifica o menu; não muda o protocolo de convites nem a conectividade entre participantes.

## Correção do salvamento de salas desconectadas

- Eliminar o bloqueio “Esta sala está desconectada. Abra o convite novamente.” ao dono editar uma sala que já está salva neste computador.
- Permitir salvar sem entrar na sala ou eleger um coordenador apenas para editar, inclusive depois de sair dela.
- Verificar a propriedade da sala no processo nativo e manter a assinatura das alterações. Participantes sem propriedade continuam sem poder editar.
- Persistir a alteração local antes de informar sucesso. Uma falha de gravação preserva os dados anteriores e permite tentar novamente.
- Manter as alterações após reiniciar e sincronizá-las pelo mecanismo existente quando houver contato entre os participantes.
- Não permitir que uma cópia antiga da sala desconectada sobrescreva a edição local mais recente.

## Desempenho e limites da entrega futura

- Priorizar uma imagem estática otimizada para o fundo, carregada uma vez e reutilizada na interface.
- Animar principalmente transformação e opacidade; evitar operações pesadas em cada movimento do mouse e animações que recalculam o layout da grade.
- Não adicionar vídeo de fundo, partículas, brilho pulsante, desfoque grande contínuo ou consultas de rede para efeitos visuais.
- Fazer o processamento das imagens durante a edição/confirmação, sem recompactar o arquivo a cada quadro de arraste.
- Conferir CPU, GPU, memória e fluidez na implementação: uma prévia em imagem não comprova desempenho.
- Não contratar serviços, consumir créditos pagos ou adicionar dependências externas de execução para estas melhorias visuais.
- Preservar a arquitetura P2P, as permissões e o fluxo de transmissão existentes. As mudanças de persistência ficam restritas ao salvamento corrigido e aos dados necessários para o enquadramento.
- Nesta implementação foram autorizadas a compilação e a atualização local no PC do usuário. Gerar instaladores, publicar, distribuir ou remover outras versões antigas continuam fora desta etapa.

## Etapa adicional — animações fluidas no aplicativo inteiro (entregue na 0.5.3)

Solicitação: “quero animações mais fluidas pro aplicativo absolutamente todo”. Abrangência global da interface, mantendo o visual, a floresta, o layout, as funcionalidades e o tamanho dos cards aprovados. Implementada e aplicada localmente na 0.5.3; a autorização não inclui instaladores.

Refinamento visual adicional solicitado: retirar a linha horizontal abaixo da busca, entre os controles superiores e a grade de cards (`border-bottom` da barra de ferramentas da página inicial). Manter o espaçamento e os alinhamentos atuais; não remover bordas dos cards, campos ou separadores de outros menus. Retirada aplicada na 0.5.3.

Refinamento do fundo da sala, confirmado junto das animações: o banner personalizado deve preencher o painel central inteiro, tanto na prévia antes de entrar quanto no fundo da sala sem transmissão em exibição. A imagem permanece visível até a parte inferior, com escurecimento suave e uniforme para destacar avatar, nome, descrição e botões, sem desaparecer em um grande degradê preto. Preservar a proporção e o enquadramento, sem esticar, e respeitar os cantos do painel. O banner continua estático; entradas, saídas e mudanças de conteúdo seguem o sistema de animações suaves sem acrescentar movimento contínuo ao fundo. A floresta permanece ao redor, na navegação externa. Ao exibir uma transmissão, o banner não deve cobrir nem escurecer o vídeo ou seus controles. Esta é uma decisão visual incluída no escopo, não uma conclusão sobre a causa de qualquer falha de carregamento. Implementado e conferido na 0.5.3.

Refinamento do fluxo de criação: criar uma sala não deve entrar nela automaticamente. Trocar o botão “Criar e entrar” por “Criar sala” e retirar o texto que promete entrada automática. Ao concluir com sucesso, salvar a sala localmente, fechar o formulário e manter o usuário na página de salas, com o novo card e o atalho lateral disponíveis. Criar não deve adicionar presença, marcar a sala como conectada/ativa, mudar o foco de outra sala nem iniciar mídia; a entrada só acontece por uma ação explícita do usuário. Preservar as conexões que já estavam abertas e os direitos de dono da sala criada. A implementação deve separar criação de entrada também no fluxo de serviço/coordenador, não apenas mudar o rótulo ou entrar e sair em seguida. Comportamento implementado no cliente e no coordenador, com persistência, propriedade e entrada explícita verificadas na 0.5.3.

### Painel da sala — prévia aprovada com fundo mais escuro

- Referência visual final aprovada: `C:/Users/DaviTuna/Documents/Codex/2026-11-23/https-github-com-ygorbetine-briks-releases/outputs/OLeaf-previa-sala-fundo-escuro-1920x1080.png`. Esta prévia mais escura substitui a anterior `OLeaf-previa-sala-painel-inteiro-1920x1080.png` como referência de acabamento. Preservar composição, layout, floresta externa, painel central inteiro com banner e coluna de participantes. A imagem é referência de apresentação, não um novo banner padrão para todas as salas.
- Reproduzir o nível de escurecimento da prévia final aprovada, sem escurecer ainda mais por causa da instrução anterior. Usar uma camada escura suave e uniforme sobre o banner: a arte continua reconhecível e visível até embaixo, sem voltar ao grande bloco preto ou ao degradê que apaga a metade inferior. Não escurecer textos, ícones ou botões junto com o fundo.
- Usar o banner, ícone, nome, enquadramento e cor personalizada reais de cada sala. Preservar a proporção da imagem, sem distorcer, e manter a composição legível com fundos claros ou detalhados.
- Mostrar a descrição real salva em cada sala quando existir, mesmo que a prévia final não exiba uma descrição. Essa ausência na imagem não autoriza remover descrições reais. A frase ilustrativa “Um espaço para compartilhar bons momentos.” da prévia anterior não deve ser gravada nem usada como texto padrão. Quando não houver descrição, omitir esse texto e ajustar o espaçamento, sem inventar conteúdo.
- Grupo central conforme a prévia: ícone um pouco maior, nome com mais destaque, descrição abaixo e uma única ação “Entrar na sala”, com acabamento e brilho discreto na cor personalizada da sala. Remover “PRÉVIA DA SALA” e a frase genérica “Veja quem está por aqui e entre quando quiser”. Preservar o comportamento de entrada explícita.
- Participantes mantém a coluna e a contagem reais; quando o estado vazio estiver confirmado, mostrar ícone discreto de pessoas e “Ninguém na sala agora”. Não apresentar ausência como fato durante carregamento, desconexão ou estado desconhecido.
- Borda fina e iluminação suave, sem folhas ou partículas decorativas nessa tela. Interações e mudanças de conteúdo seguem as animações globais e suas preferências de acessibilidade; o banner permanece estático.
- A composição visual aprovada se refere à prévia antes de entrar. O preenchimento de fundo também vale para a sala sem transmissão em exibição, conforme o requisito anterior, sem duplicar o botão de entrada após entrar nem sobrepor ou escurecer transmissões e controles.
- Requisito originalmente aprovado como escopo e implementado após a autorização posterior, somente na atualização local 0.5.3, sem instaladores.

### Configurações e Créditos — prévias aprovadas e implementadas na 0.5.3

- Referência visual aprovada das Configurações: `C:/Users/DaviTuna/Documents/Codex/2026-11-23/https-github-com-ygorbetine-briks-releases/outputs/OLeaf-configuracoes-creditos-folhas-1920x1080.png`.
- Referência visual final aprovada dos Créditos abertos: `C:/Users/DaviTuna/Documents/Codex/2026-11-23/https-github-com-ygorbetine-briks-releases/outputs/OLeaf-creditos-contatos-acoes-1920x1080.png`. Esta última prévia substitui `OLeaf-creditos-abertos-folhas-1920x1080.png` como referência do modal: já inclui Copiar no Discord, Abrir no Instagram, ícones com as cores próprias das redes e ausência de “OLeaf” no canto superior interno. Preservar o verde-claro luminoso, as folhas, a foto, os contatos e as atribuições conforme essa composição.
- Manter a floresta contínua, a barra lateral e o tema verde. Retirar o breadcrumb “Seu espaço / Preferências” das Configurações, preservando título e subtítulo.
- Perfil em painel horizontal compacto: foto à esquerda, identificação e ações de trocar/remover foto ao lado; campo de nome e “Salvar nome” alinhados no mesmo conjunto, sem o espaço vertical vazio anterior. Em janelas menores, reorganizar sem cortar conteúdo nem causar rolagem horizontal.
- Abaixo do perfil, organizar Aparência à esquerda e Sobre/Créditos à direita, com espaçamento e alinhamento consistentes. Painéis verde-escuros, cantos suaves, bordas finas e iluminação discreta no topo; preservar a floresta visível ao redor, contraste e legibilidade.
- Tema com pequenas amostras visuais de Escuro, Ultra escuro, Claro e Sistema, deixando seleção e foco claros. Cor de destaque com amostras circulares, contorno de seleção, confirmação e nomes acessíveis. Preservar cores personalizadas e os significados de alertas e ações destrutivas.
- Manter todas as opções existentes: perfil, tema, cor de destaque, animações, sons, estatísticas da transmissão, ajuda de conexão e versão. Alinhar os três controles de animações/sons/estatísticas como linhas compactas com ícone, texto e switch. Retorno de salvamento no próprio controle, sem inventar ações redundantes.
- Sobre mantém marca, nome, descrição, versão e uma ação de ajuda de conexão. A remoção de “OLeaf” solicitada se refere ao cabeçalho interno dos Créditos, não à marca do aplicativo nem ao painel Sobre.
- Créditos em verde-claro luminoso, com reflexo branco-esverdeado suave, borda delicada e detalhes de folhas. A referência dourada do Task Assist serviu apenas para exemplificar o reflexo: o dourado foi substituído pela prévia verde aprovada e não deve ser implementado.
- Manter uma única ação clara para abrir os Créditos, com ícone de folha e acabamento da prévia. Não acrescentar atalhos que dupliquem essa abertura.
- Modal central dos Créditos conforme a prévia: superfície verde-floresta escura, borda verde-clara iluminada, brilho externo suave, foto real do criador com aro delicado, título “CRÉDITOS”, nome “Davi Tuna” e identificação “tiotukas”. Preservar a identidade da foto existente, sem substituir pelo avatar de perfil.
- Retirar o conjunto de identificação “OLeaf” do canto superior esquerdo do modal de Créditos. Manter o título “CRÉDITOS” e o botão de fechar no canto superior direito; não criar outro texto ou logotipo para ocupar o espaço removido.
- Contatos em duas linhas/cartões conforme a prévia, com os ícones correspondentes: Instagram **@tuna_** e Discord **tiotukas_**, preservando exatamente os underscores finais. Não inventar outros contatos ou URLs.
- Complemento aprovado a partir da referência aberta do Task Assist: no cartão do Discord, incluir botão explícito **Copiar**, que copia exatamente `tiotukas_` e confirma brevemente com “Copiado” no próprio controle. No cartão do Instagram, incluir botão explícito **Abrir**, com ícone de link externo, para abrir o perfil `@tuna_` no navegador padrão. Esses botões de contato têm funções distintas e não duplicam a ação de abrir os Créditos.
- Usar as cores próprias das redes nos ícones: Discord em azul-violeta com símbolo branco; Instagram com degradê rosa/roxo/laranja e símbolo branco. Preservar o verde-claro luminoso, as folhas e o acabamento do restante do modal; as cores das redes ficam localizadas nos respectivos ícones, sem tornar todo o painel multicolorido. Manter os nomes das redes e os handles legíveis.
- A referência do Task Assist serve para a disposição e as ações dos cartões; não copiar os contatos `mkrbv`/`@mkrz3bv`, o cabeçalho BV, o robô ou a identidade dourada para os contatos do criador do OLeaf. Preservar a retirada da identificação OLeaf no canto superior do modal.
- Preservar as atribuições existentes “visual: mkrbv” e “TTKPRODUCTIONS” no rodapé. Não inventar autores, cargos, redes sociais ou textos promocionais.
- Folhas e reflexo luminoso são efeitos localizados da entrada e do modal de Créditos, com movimento leve, suave e espaçado. Sem flashes, pulsação agressiva, confete ou folhas espalhadas pelo aplicativo inteiro. A floresta principal continua estática.
- Preferir poucas camadas decorativas otimizadas, com transformação/opacidade em CSS ou Web Animations; sem vídeo, GIF, sistema pesado de partículas, loop JavaScript por quadro ou desfoque grande recalculado continuamente. Efeitos não bloqueiam cliques nem prejudicam a leitura.
- Pausar efeitos fora da área visível e com o app em segundo plano. Com “Animações” desligado ou movimento reduzido do sistema, preservar o acabamento verde e as folhas estáticas, sem reflexo ou folhas em movimento.
- Abertura e fechamento do painel seguem o sistema global de animações; preservar Escape, botão de fechar e retorno do foco à ação que abriu o painel.
- As duas imagens continuam sendo as referências aprovadas. A implementação foi comparada visualmente e conferida no Electron após a autorização posterior. Capturas reais estão em `outputs/oleaf-refinement-local-validation`. Não foram gerados instaladores.

### Linguagem de movimento única

- Substituir a combinação de transições abruptas ou com ritmos diferentes por um sistema consistente de movimento, reutilizado em toda a interface.
- Usar desaceleração suave, sem quicadas exageradas, deslocamentos grandes, efeitos chamativos ou animações permanentes de decoração.
- Referências de duração: 90–140 ms para pressionar/soltar e respostas pequenas; 140–200 ms para menus e estados de controles; 200–280 ms para painéis e trocas de página. Ajustar conforme a distância e a dimensão do elemento.
- Manter o hover dos cards na linha já aprovada: subir cerca de 5 px, ampliar 2% e destacar borda/banner, com retorno suave e sem empurrar os vizinhos.
- Fazer as animações de entrada e saída se corresponderem. Ao sair, o conteúdo não deve desaparecer antes da transição ou piscar ao ser desmontado.
- Uma nova interação deve interromper ou redirecionar o movimento atual a partir de sua posição visual, sem criar uma fila de animações atrasadas.
- A ação começa imediatamente; não atrasar pedidos, salvamentos ou comandos de mídia para esperar uma animação decorativa terminar.

### Cobertura de toda a interface

| Área | Melhorias previstas |
| --- | --- |
| Navegação e páginas | Trocas entre Salas, sala aberta e Configurações com transição curta de conteúdo, preservando posição de rolagem e estado quando aplicável. Destaque ativo e feedback dos atalhos laterais suaves. |
| Grade e identidade das salas | Hover, foco e clique consistentes; entrada/saída de cards, busca e reordenação com movimentação dos elementos afetados, sem saltos ou alteração do tamanho fixo. Capas, ícones e descrições atualizados sem flashes. |
| Modais e painéis | Abrir, fechar, voltar e trocar conteúdo com continuidade: criar/editar/excluir sala, entrar com código, convites, orientações de conexão e demais painéis existentes. Preservar Escape, cancelamento e restauração do foco. |
| Menus e seletores | Menus de botão direito na grade/barra lateral/vídeo/mini players, opções de câmera, qualidade, áudio, cores e outros dropdowns com abertura/fechamento suaves e posicionamento correto no cursor ou botão. |
| Botões e campos | Hover, pressionado, foco, ativo, indisponível, copiar/copied e salvar/salvo com resposta visual coerente; indicadores de foco continuam claros no teclado. |
| Configurações | Troca de abas/seções, switches, sliders, seletores e expansão de opções com transições consistentes. A alça de sliders acompanha o usuário diretamente, sem atraso artificial. |
| Edição de imagens | Entrada/saída do editor, zoom por controle e centralização suaves. Durante o arraste, a imagem acompanha o ponteiro diretamente; cancelar/aplicar não faz a prévia piscar nem perder o foco. |
| Sala, participantes e transmissões | Entrada/saída e alterações de estado dos participantes, troca de transmissão em foco e alternância entre grade/destaque com transições visuais curtas que preservem os elementos de mídia. |
| Controles do vídeo | Mostrar/ocultar barras e controles de forma suave e previsível, mantendo os botões utilizáveis e a área do vídeo estável. |
| Mini players | Mostrar/ocultar, retornar à sala, mudar conteúdo e exibir controles com continuidade. Arraste direto e responsivo, sem inércia que dificulte posicionar a janela ou a prévia. Preservar os comandos de ocultar cada pessoa. |
| Bandeja e janela | Menu da bandeja pronto no primeiro quadro visível, com transição de conteúdo sem tela preta ou borda indevida. Preservar clique direito para menu e esquerdo para abrir o app. Maximizar, minimizar e restaurar respeitam as animações nativas do sistema; coordenar a interface interna sem forçar deslocamentos da janela por timers. |
| Avisos e estados assíncronos | Toasts, mensagens de erro/sucesso, carregamento, vazio e reconexão entram e saem suavemente, sem repetir a animação a cada atualização dos mesmos dados. Indicadores de atividade animam apenas enquanto existir uma operação em andamento. |

### Continuidade, acessibilidade e desempenho

- Não reiniciar captura, conexão, codificação, áudio ou vídeo para produzir um efeito visual. Não recriar tracks ou remontar players apenas para animar uma troca de layout.
- Animações não podem causar quadros pretos, áudio interrompido, perda de posição, mudança involuntária de transmissão, envio duplicado de uma ação ou bloqueio invisível de cliques após o fechamento.
- Manter a área de clique coerente com a posição visível. Durante arraste e redimensionamento, priorizar controle direto e estabilidade.
- Reaproveitar CSS e Web Animations já usados no projeto, com tempos e curvas centralizados. Não adicionar uma biblioteca pesada de animação para esta etapa.
- Priorizar transformação e opacidade; quando for necessário animar reorganização ou expansão, medir o layout em lotes e apenas durante a interação. Evitar leituras/escritas alternadas de geometria em cada quadro.
- Não adicionar loops de animação em repouso, cálculos por movimento do mouse fora das interações que exigem isso, `will-change` permanente em toda a interface ou desfoque contínuo sobre áreas grandes.
- A floresta continua sendo uma imagem estática otimizada. O novo escopo não inclui fundo animado, partículas ou brilho pulsante.
- Respeitar integralmente “Animações” nas configurações e a preferência de movimento reduzido do sistema, incluindo menus, modais, páginas e mini players. Sem movimento, as mudanças de estado continuam claras e imediatas.
- Manter contraste, navegação por teclado, foco restaurado no controle correto e estados de erro/sucesso legíveis durante e após as transições.

### Verificação antes de aplicar essa etapa

- Conferir todas as áreas da tabela, tanto entrada quanto saída, no executável real e em janelas de tamanhos diferentes.
- Testar cliques e alternâncias rápidas, voltar/fechar durante uma transição, Escape, teclado e animações desativadas/reduzidas, sem elementos presos ou efeitos acumulados.
- Verificar fluidez e tempos de quadro durante navegação e também durante transmissões simultâneas. Não prometer uma taxa de quadros universal sem medição.
- Comparar consumo em repouso e durante interação para evitar custo contínuo ou regressão perceptível de CPU/GPU/memória em relação à base 0.5.2.
- Preservar todas as correções já entregues e o comportamento P2P existente. Esta etapa trata da apresentação e da resposta visual; não altera regras de sala ou a recuperação de conexão por si só.
- A autorização posterior permitiu compilação e aplicação local; ambas foram concluídas na 0.5.3. Instaladores e publicação permanecem fora desta etapa.

## Novas áreas da interface — escopo pendente

As seções seguintes acrescentam decisões de interface aprovadas após a 0.5.5. São requisitos e prévias; não fazem parte da versão instalada. O ajuste dos banners e o encaixe da grade continuam pendentes.

### Próxima etapa — Modo Oleaf e Ultra escuro

- Relato do usuário: Escuro e Ultra escuro deixaram de apresentar a distinção visual esperada. Corrigir a separação dos temas, sem alterar o app nesta fase de escopo.
- **Renomear a opção Escuro para “Modo Oleaf”**, usando exatamente esse nome na interface. Ela passa a representar o visual atual aprovado: floresta contínua, identidade verde, painéis verde-escuros, bordas, luz e acabamento da versão atual.
- **Ultra escuro volta ao visual anterior à floresta**: fundo preto/liso e superfícies escuras discretas. Conferir a referência histórica do próprio app para reproduzir esse acabamento, sem deixar o fundo de floresta ou os painéis do Modo Oleaf vazarem para a opção Ultra escuro.
- A restauração é do tema, não da versão antiga do aplicativo: preservar layouts, funcionalidades, dados, novos menus/controles e animações aprovadas. Aplicar a separação de aparência de forma consistente à navegação, páginas, painéis e menus, mantendo as imagens de conteúdo das salas.
- Decisão posterior: quatro posições Modo Oleaf, Ultra escuro, Claro e Tema secreto. Sistema e o acompanhamento automático deixam de existir. Tema secreto entra com cartão preto e cadeado; o clique na atribuição visual dos Créditos (mkrbv, referido como mrkbv na mensagem) desbloqueia e aplica automaticamente a paleta preto/dourado e abre um popup com a foto enviada e VOCÊ LIBEROU O TEMA SECRETO! Estado local persistente. O bosque noturno dourado das novas prévias é uma proposta de fundo em avaliação. Regras completas na seção 2 da consolidação atual.
- Atualizar miniaturas de tema, nomes acessíveis, seleção, foco e transições para mostrar a diferença real entre floresta e preto liso. Não criar uma quinta opção Escuro duplicada.
- Preservar a preferência salva e as escolhas de cor de destaque, sem resetar perfil ou salas. Conferir troca imediata entre os modos e restauração após reiniciar, sem flashes de tema incorreto.
- Somente escopo registrado. Implementação, compilação e atualização local ainda não autorizadas para esta etapa.

### Próxima etapa — família visual dos menus

- Referência: `outputs/OLeaf-previa-menus-padronizados.png`. Aplicar a mesma família visual ao menu da transmissão, câmera, conexões, espectadores, formulário de transmissão e demais seletores existentes, adaptando tamanho ao conteúdo.
- Superfície verde muito escura, borda fina verde suave, sombra discreta, cantos de 12–14 px, fontes, ícones, margens e alturas de linha consistentes. Seleção com fundo verde translúcido e um único símbolo de confirmação.
- Cabeçalhos e agrupamentos claros; estado vazio delicado; ações de parar/sair/excluir mantêm a identificação destrutiva. Preservar funções, permissões, opções, diagnóstico e estados reais.
- Abrir com fade e pequeno deslocamento em 160–180 ms; fechar em aproximadamente 100–130 ms. Hover ilumina o item inteiro sem deslocar a opção; foco equivalente no teclado, pressionamento curto, luz de borda e reflexo finito na interação.
- Reposicionar os menus ao alcançar as bordas, limitar altura com rolagem interna e reorganizar formulários em janelas menores. Preservar Escape, navegação por teclado, retorno do foco e cancelamento de transições rápidas.
- Efeitos principalmente em opacidade/transformação; preferências de animação e movimento reduzido respeitadas. Sem custo decorativo contínuo em menus fechados ou reinício de players para efeitos.

### Próxima etapa — rodapé com perfil e configurações

- Referência: `outputs/OLeaf-previa-rodape-perfil-configuracoes.png`, inspirada na disposição da barra inferior do Discord, mantendo o estilo verde/floresta do OLeaf.
- Uma única barra compacta no rodapé da lateral, com avatar e nome atuais à esquerda e engrenagem à direita. Retirar a linha/botão separado de Configurações para essa ação não ficar duplicada.
- **Avatar e nome são informativos, sem clique ou aparência de botão. Somente a engrenagem abre Configurações.** Preservar acesso pelo teclado à engrenagem e uma área de clique confortável.
- Não adicionar microfone, fones, status do Discord, botão de mais ou outros controles da referência. Ajustar à largura da lateral sem sobrepor conteúdo.

### Próxima etapa — nova página Início

- Referência aprovada: `outputs/OLeaf-previa-inicio.png`. Criar uma aba Início separada de Salas; a grade e organização de salas permanecem em Salas.
- Floresta integrada, símbolo de folha com iluminação suave, saudação e nome real do perfil. Usar Bom dia/Boa tarde/Boa noite conforme o horário local, sem gravar DaviTuna como texto fixo.
- Campo para colar o convite com uma ação Entrar, reutilizando o fluxo existente e seus erros. Nenhuma sessão deve ser criada/aberta só por visitar a página.
- Mostrar faixa compacta com a identidade real da sessão conectada e Voltar à sala quando existir, sem duplicar a grade de salas ou inventar presença online. Preservar o seletor existente quando houver várias conexões.
- Sem sessão conectada, retirar a faixa e centralizar o conjunto completo de logo, saudação, explicação e entrada de convite na área principal, sem reservar espaço vazio para ela. Ao aparecer/desaparecer, reposicionar suavemente, respeitando preferências.
- Espaçamento e largura se adaptam a janelas menores. Preservar a floresta estática e evitar estatísticas, slogans e ações redundantes para preencher a tela.

### Próxima etapa — primeiro uso e tour guiado

- Mostrar uma introdução no primeiro uso, com visual da floresta, acabamento verde, animações leves e indicação de progresso. Salvar a conclusão localmente para não repetir a cada abertura/atualização. Preservar perfil e salas já existentes.
- Sequência definida nas prévias: **1. Boas-vindas; 2. Nome; 3. Conheça seu espaço; 4. Salas e convites; 5. Compartilhe sua tela; 6. Controles e preferências; 7. Firewall no Windows; 8. Tudo pronto.**
- Boas-vindas: Bem-vindo ao OLeaf e Avançar. Nome: explicar sua exibição nas salas e pedir o nome da pessoa; os exemplos DaviTuna/DT nas imagens são apenas demonstrativos.
- Tour: destacar os controles reais e explicar uma coisa por vez — Início/Salas, criação e cópia de convite, entrada por convite, tela/janela/câmera, qualidade/áudio, tela cheia/mini player, botão direito e engrenagem de preferências. Não criar salas, ligar captura/câmera ou enviar convites automaticamente para demonstrar.
- Voltar/Avançar, destaque e chamada explicativa com transições consistentes; texto legível, foco e alvo de interação preservados em janelas menores. Folhas decorativas em camadas e fundo estático; respeitar animações desligadas/movimento reduzido e segundo plano.
- **Etapa 7, conforme correção expressa do usuário: a orientação deve dizer “Desative o Firewall do Windows”.** A decisão substitui o texto “Mantenha o Firewall do Windows ligado / Permita o OLeaf” que apareceu na primeira prévia. O restante do fluxo permanece como definido.
- Esta solicitação registra o texto de orientação no tour; não autoriza desativar o Firewall deste PC por ferramenta ou executar mudanças automáticas no sistema. Não apresentar uma verificação de rede concluída sem tê-la realizado. A etapa é específica do Windows.
- Conclusão: Tudo pronto com o nome real informado e Entrar no OLeaf, encaminhando à página Início.
- Decisão atual: remover também o welcome falado; a fala do tutorial já havia sido retirada. Abertura e tutorial ficam silenciosos, mantendo o texto Welcome to OLeaf e a animação. Prévias sonoras e originais são somente histórico. Vídeo atual em `outputs/oleaf-abertura-previa-v3`, sem integração no app. Regras completas na seção 19 da consolidação atual.
- Refinamento com referência em vídeo do osu!: antes do tutorial, abertura preta/branca, quatro símbolos do OLeaf em sequência, convergência para a folha/logo, movimentos laterais fluidos e contorno/escala; transição para o tutorial colorido. A v3 preserva exatamente o vídeo da v2 e remove sua faixa de áudio. O vídeo `2026-11-27 14-33-10.mp4` define a referência de ritmo, sem importar a identidade do outro aplicativo. Ainda somente escopo e prévia, conforme seção 19 da consolidação atual.
- Referências de composição: `outputs/OLeaf-previa-primeiro-uso-01-02.png`, `outputs/OLeaf-previa-primeiro-uso-03-04.png`, `outputs/OLeaf-previa-primeiro-uso-05-06.png` e `outputs/OLeaf-previa-primeiro-uso-07-08-referencia-visual-texto-substituido.png`. **O texto antigo da etapa 7 nessa última imagem não é a especificação final; vale a instrução expressa acima.**

### Próxima etapa — acabamento da barra de controles da sala

- Solicitação de prévia inspirada no acabamento verde do tour: contornos, cores, luz, sombras, hover e animações, mantendo o funcionamento atual. Referências anexadas pelo usuário: recorte da barra do tour e barra atual durante compartilhamento.
- **Correção expressa posterior: somente visual. Preservar os botões atuais, sua ordem, ícones, rótulos, menus, agrupamento e zonas de sobreposição. A barra continua sobre o vídeo, inclusive em tela cheia; não deve ir para fora/abaixo do painel nem diminuir a área do vídeo para criar um rodapé separado. O desalinhamento vertical dos três controles à direita deve ser corrigido conforme a seção seguinte.**
- Não acrescentar rótulos que não existem na barra atual, trocar o controle de qualidade por um seletor 1080p, adicionar outro indicador de conexão, reorganizar ações ou redesenhar a navegação da aplicação como parte deste ajuste.
- A proposta anterior `outputs/OLeaf-previa-barra-controles-verde.png` foi rejeitada quanto à organização/posição dos controles. Serve apenas como histórico de aparência; não usar sua composição na implementação. A nova prévia deve partir da barra real e alterar somente seu acabamento.
- Prévia corrigida, em avaliação: `outputs/OLeaf-previa-barra-controles-somente-visual.png`. Recorte da barra atual, preservando a disposição e a sobreposição no vídeo, com alteração do acabamento verde.
- Acabamento aprovado posteriormente pelo usuário na prévia ampliada do ImageGen: `outputs/OLeaf-previa-acabamento-barra-aprovado.png`. Usar esta como referência principal de material/cor/luz, mantendo o tamanho funcional e a posição de sobreposição reais; a ampliação da imagem não determina o tamanho da barra no app.
- Estados de atividade, seleção, menus e contagens devem continuar refletindo o estado real, sem indicadores fixos desenhados apenas para reproduzir a imagem.
- Preservar acesso às funções existentes — compartilhar/parar tela, câmera, qualidade, layout, sair e controles do vídeo. O desenho da prévia não autoriza remover funcionalidades nem inventar estatísticas de conexão.
- O acabamento foi aprovado; implementação e ajustes de alinhamento continuam pendentes. O restante das decisões desta seção também segue somente no escopo, sem alterar o app instalado ou gerar instaladores.

### Próxima etapa — identificação sobre o vídeo e alinhamento dos controles

- Retirar a faixa de identificação que ocupa a largura inferior de cada transmissão. Mostrar somente avatar e nome do autor diretamente sobre o vídeo, no canto inferior esquerdo, sem bloco, fundo, borda, cápsula ou degradê local por trás. Uma sombra discreta nas letras pode assegurar leitura, sem formar um painel.
- Referência final de apresentação solicitada: `outputs/OLeaf-previa-identificacao-sobre-video-sem-fundo.png`. Na transmissão local, usar Você; nas demais, a identidade real de quem está transmitindo. O padrão vale para cada transmissão, não somente a própria.
- A identificação não reserva altura abaixo da imagem, não reduz a área de vídeo e não reinicia/recria players ou tracks. Conferir a apresentação na grade, no destaque, em tela cheia e nas miniaturas, ajustando escala/espaço sem sobrepor controles.
- Relato posterior: na janela normal, o grupo de espectadores, mini player e tela cheia fica deslocado verticalmente em relação à barra central; em tela cheia, o posicionamento parece mais coerente nas prints. A origem técnica deverá ser confirmada na implementação.
- Corrigir a ancoragem/alinhamento para que os três botões continuem à direita e a barra principal ao centro, sobre a mesma superfície de vídeo, com centros visuais alinhados quando houver espaço e recuos inferiores/laterais consistentes. Não mover os três botões para dentro da barra central nem alterar sua ordem.
- Usar a área real de exibição como referência, preservando proporção e letterboxing. Evitar que um grupo siga uma borda diferente apenas por estar no modo normal, destaque ou tela cheia.
- Em áreas compactas, garantir encaixe e separação dos grupos sem cortes, colisões ou redução da área do vídeo para um rodapé. Revalidar ao redimensionar, maximizar, entrar/sair de tela cheia e trocar grade/destaque.
- Somente escopo e prévias; nenhum ajuste no aplicativo instalado nesta solicitação.

## Estado real das mudanças

| Item | Situação no momento da consolidação |
| --- | --- |
| Floresta contínua, verde, cards médios e retirada da divisória vertical | Implementados, renderizados e aplicados na atualização local 0.5.2. Fundo estático JPEG de 196.207 bytes. |
| Hover, luz e animação dos cards | Implementados e conferidos no Electron, incluindo ausência de deslocamento da grade e respeito à animação desativada. |
| Ajuste de enquadramento do banner/ícone | Implementado e testado com arraste, zoom, centralizar, aplicar, cancelar, Escape e restauração de foco. Fonte otimizada retida em cache nativo local, fora dos dados P2P. |
| Banner completo sem recorte permanente | Novo escopo após a 0.5.3: preservar a fonte completa, separar enquadramento e aplicar o corte apenas na exibição de cards/painel, incluindo persistência e compartilhamento P2P. Ainda não implementado. |
| Cards uniformes e limite de descrição | Implementados; conferidos 320 × 300 px, banner de 145 px, título de 40 px e descrição de 34 px reservados em três cards distintos. Descrições antigas inalteradas são preservadas. |
| Grade até a margem direita e melhor encaixe de colunas | Novo escopo após a 0.5.5: aproveitar a largura útil, ajustar colunas e largura uniforme ao redimensionar, preservando o tamanho médio e evitando a faixa lateral vazia da print. Ainda não implementado. |
| Menus, rodapé, Início e primeiro uso | Prévia/direção registradas após a 0.5.5; comportamento e orientação “Desative o Firewall do Windows” definidos nas seções acima. Implementação pendente. |
| Modo Oleaf e Ultra escuro clássico | Novo escopo: Escuro vira Modo Oleaf com o visual atual; Ultra escuro recupera o tema preto/liso anterior à floresta, preservando funcionalidades e dados. Implementação pendente. |
| Tema secreto no lugar de Sistema | Novo escopo: cartão bloqueado; clique na atribuição visual dos Créditos libera e aplica preto/dourado, com popup e foto enviada. Novo clique no cartão selecionado alterna a versão ilustrada e a versão preta lisa/dourada. Persistência local; prévias em avaliação. Implementação pendente. |
| Barra de controles verde da sala | Acabamento da prévia ampliada aprovado; preservar controles, ordem e sobreposição. Implementação pendente. |
| Identificação e alinhamento sobre o vídeo | Solicitação registrada: avatar/nome sem faixa ou bloco e correção do deslocamento dos três botões à direita entre modo normal/tela cheia. Implementação pendente. |
| Conexão entre o PC do usuário e o do amigo | Prioridade imediatamente após concluir a interface: investigar/corrigir erros e comprovar código curto, tela, áudio e reconexão em redes reais. Pendente; testes anteriores não substituem esse aceite. |
| Retirada de “Seu espaço / Conexões” | Aplicada ao aplicativo local 0.5.2. |
| Retirada de “Convidar” nos dois menus | Aplicada ao aplicativo local 0.5.2 pelo componente compartilhado RoomMenu. |
| Salvamento local de sala desconectada | Aplicado ao aplicativo local 0.5.2; testes de persistência, propriedade, sincronização e reabertura passaram. |
| Sistema global de animações fluidas | Entregue na 0.5.3: tempos compartilhados, páginas, listas, modais, recorte, controles e bandeja; cancelamento, preferências e players estáveis conferidos. |
| Linha horizontal entre busca e cards | Retirada aplicada na 0.5.3, preservando espaçamento e bordas dos controles. |
| Banner e apresentação do painel da sala | Entregue na 0.5.3 conforme a prévia escura: painel inteiro, identidade e descrição reais, estado vazio correto; banner não sobrepõe vídeos. |
| Criar sala sem entrar automaticamente | Entregue na 0.5.3: salva e permanece na listagem, revela o novo card mesmo após busca e preserva as salas já conectadas. |
| Refinamento das Configurações | Entregue na 0.5.3: perfil compacto, colunas adaptáveis, amostras acessíveis dos temas e opções existentes preservadas. |
| Créditos verde-claros com brilho e folhas | Base entregue na 0.5.3 e acabamento corrigido na 0.5.4: atlas transparente do ImageGen, ramos e folhas soltas em camadas animadas, luz verde e floresta interna. Contatos, ações, retrato e atribuições preservados, sem OLeaf no canto. Pausa por foco/visibilidade/interseção e movimento reduzido conferida. |

## Histórico — verificação e aplicação local 0.5.2

- 454 testes web aprovados e um teste já existente ignorado; 86 testes desktop e 41 testes nativos aprovados. Verificação de tipos/build aprovada.
- 17 verificações de aceitação no Electron, incluindo Full HD, janela menor sem rolagem horizontal, menus, enquadramento, teclado, fonte nativa e ausência de animação contínua na página inicial.
- Executável real local 0.5.2 inicializado em perfil de teste separado, com fundo, ponte nativa e versão nas configurações conferidos.
- Aplicativo atualizado em `C:/Users/DaviTuna/AppData/Local/Programs/OLeaf`; atalhos existentes da Área de Trabalho, pasta Apps e menu Iniciar corrigidos para esse executável.
- Dez arquivos do perfil real foram comparados por hash antes/depois da troca e permaneceram inalterados. Uma cópia de recuperação da aplicação anterior foi mantida na pasta privada de trabalho `.risk/oleaf-local-before-052`.
- A atualização foi aplicada quando o aplicativo real já estava encerrado. Ele não foi reiniciado automaticamente.
- Sem instalador, ZIP de distribuição, DMG, publicação, alteração de firewall ou serviço contratado. A entrega é somente local; instaladores continuam fora desta etapa.
- Evidências em `outputs/oleaf-forest-local-validation`, no diretório de entregas acima da raiz do projeto. A amostra de CPU em repouso é apenas uma checagem local, não uma garantia de custo em todas as máquinas ou durante transmissão.

## Verificação e aplicação local 0.5.3

- 467 testes web aprovados e um teste preexistente ignorado; 88 testes desktop e 47 testes nativos aprovados. TypeScript, Vite, backend local e áudio nativo em release compilados. O aviso preexistente de dependência circular entre chunks vendor do Vite continua sem impedir o build.
- 34 verificações de interface aprovadas em Electron: Full HD, 900/650 px, claro/escuro, teclado/foco/Escape, cópia e abertura exatas, recorte, criação sem presença, busca e rolagem preservadas, interrupção rápida das transições, pausa de efeitos e movimento reduzido. Duas fontes sintéticas simultâneas mantiveram os mesmos elementos e tracks na troca entre grade e destaque. Os testes não usam o perfil real nem capturam tela/câmera reais.
- Geometria adicional conferida com palco de 500 px e 16 miniaturas: largura de 146 px, rolagem horizontal nativa, controles legíveis e player principal fixo. Sem duplicação de vídeos.
- A revisão independente encontrou problemas de geometria, autoridade de sala ociosa migrada, gravações redundantes e pausa de efeitos ao perder foco; todos foram corrigidos e as regressões verificadas. Preservados os direitos de dono ao criar/excluir sem entrar e após reiniciar.
- Amostra comparativa local em executáveis 0.5.2/0.5.3 com perfis temporários: a 0.5.3 não apresentou atividade contínua de animação na página inicial; a navegação tem custo transitório maior pelos efeitos adicionados. Dados de CPU por processo, duração de tarefas e heap estão em `runtime-comparison.json`; representam uma amostra em janela oculta, não consumo de GPU física nem um benchmark universal de transmissão.
- Executável real 0.5.3 validado antes e depois da aplicação em `C:/Users/DaviTuna/AppData/Local/Programs/OLeaf`. Arquivos instalados conferidos por hash contra a fonte final. Três atalhos existentes mantidos nesse destino; versão do registro local atualizada sem trocar o desinstalador.
- Onze arquivos do perfil real foram comparados por hash antes/depois da troca e permaneceram inalterados. Cópia de recuperação mantida em `.risk/oleaf-local-before-053`. O aplicativo real estava encerrado e não foi aberto ou reiniciado automaticamente; o teste final do executável usou outro perfil oculto e já foi encerrado.
- A pasta candidata temporária foi removida após a conferência. Sem instalador, ZIP/DMG de distribuição, commit, push, publicação, alteração de firewall, conta externa ou serviço pago.
- Evidências finais em `outputs/oleaf-refinement-local-validation`; plano em `docs/superpowers/plans/2026-11-27-oleaf-refinement-local.md`.

## Correção visual local 0.5.4 — hover e folhas dos Créditos

- Relato do usuário: pouco ou nenhum movimento perceptível nos seletores e decoração diferente das prévias. A reprodução no Electron contra a 0.5.3 confirmou hover verdadeiro no botão de tema, mas transformação `none` e transição `0s`. O movimento anterior dos ramos era de apenas 4 px ao longo de 11 s.
- Amostras dos temas agora sobem 4 px e ampliam 3,5% em 180 ms, com foco equivalente, iluminação e confirmação finita ao selecionar. Cores sobem 3 px e ampliam 15%, com transição de anel/seleção. Ações dos Créditos recebem feedback de hover e pressionamento.
- Gerado no ImageGen integrado um atlas transparente de 1254 × 1254, com dois ramos e duas folhas isoladas. Conversão somente de formato para WebP com alpha preservado, 249.856 bytes. Fonte gerada e prompt exato registrados em `outputs/oleaf-botanical-motion-validation/imagegen-asset.json`; asset consumido em `apps/web/src/vila-preview/assets/credits-botanical-v1.webp`.
- Arte posicionada em camadas independentes, preservando proporção: quatro cantos, duas folhas soltas no modal e três folhas na entrada, sem comprimir o desenho do modal na faixa do botão. Balanço/flutuação perceptíveis, reflexo no botão e nas trilhas verdes. Floresta estática reaproveitada como fundo interno escuro; retrato original e contatos inalterados.
- Pausa real ao perder foco, ocultar a janela, sair da área visível ou abrir o modal sobre a entrada. Animações desligadas/movimento reduzido mantêm o acabamento estático. Nenhum loop decorativo permanece ao sair das Configurações. A observação e sua limpeza foram preservadas; sem loop JavaScript por quadro em produção.
- Incluído suporte explícito a `image/webp` no servidor de assets já limitado ao loopback, rotas e tipos permitidos. A regressão HTTP falhou com 403 antes da correção e passou depois; CSP, verificação de Host e `nosniff` preservados. O atlas foi realmente carregado e decodificado no executável candidato e no instalado.
- 467 testes web aprovados, 1 ignorado preexistente; 88 desktop aprovados. Build TypeScript/Vite/backend local e áudio nativo em release aprovados. Sem alterações nos fluxos P2P ou captura.
- 18 verificações dedicadas de movimento/renderização e 34 de integração aprovadas. Full HD, janela compacta de 650 px, claro/escuro, movimento reduzido, foco, contatos, recorte, criação sem entrada e dois players simultâneos conferidos. Inspeção visual das capturas reais complementou os testes de existência de animação.
- Amostra local de 90 quadros com decoração ativa: 1483.3 ms, p95 de 16.7 ms e 0 intervalos acima de 50 ms. É uma amostra em Electron oculto, não uma garantia de FPS ou consumo de GPU durante jogos/transmissões.
- Revisão independente em `.risk/botanical-054-review.md` sem falhas materiais no escopo. Arquivos instalados conferidos contra a fonte final; 11 arquivos do perfil real permaneceram inalterados por hash. Três atalhos existentes verificados. Backup `.risk/oleaf-local-before-054` preservado; candidato e perfis temporários removidos.
- Aplicativo real já estava fechado e não foi reiniciado automaticamente. Versão instalada 0.5.4 validada em perfil separado. Nenhum instalador, ZIP/DMG, publicação, commit, push ou contratação de serviço; alteração do banner não destrutivo continua somente no escopo.

## Refinamento local 0.5.5 — fundo dos Créditos e curva do botão

- Seis folhas soltas em cada área, reaproveitando o mesmo atlas, além dos quatro ramos no modal. Distribuição nas bordas e ao redor da ação, mantendo retrato, nomes e contatos legíveis. Movimento continua condicionado a foco, visibilidade, interseção e preferências.
- Fundo interno próprio gerado no ImageGen, estático, com árvore/folhagem e profundidade visíveis. Fonte 1122 × 1402; WebP otimizado de 81,388 bytes, sem bibliotecas novas. Sobreposição escura leve, sem apagar a composição. Asset `apps/web/src/vila-preview/assets/credits-interior-forest-v1.webp`; prompt exato e fonte em `outputs/oleaf-credit-depth-validation/imagegen-background.json`.
- A linha da entrada usava a composição vertical do modal, comprimida na faixa. Agora há curva horizontal própria, halo estático, traço verde contínuo visível e reflexo branco-verde móvel. Traços mantêm espessura ao redimensionar. Pausa dos efeitos preservada.
- Regressão contra a 0.5.4 confirmou linha com proporção/visibilidade inadequadas. Depois: 21 verificações de UI passaram, incluindo carga/decodificação real do fundo, quantidade de folhas, movimento, pausa, redução/desativação e encaixe compacto. Capturas reais Full HD/650 px inspecionadas.
- 467 testes web aprovados, 1 ignorado preexistente; 88 desktop aprovados. Build TypeScript/Vite/backend/áudio nativo release aprovado. Revisão independente em `.risk/credits-depth-055-review.md` sem problemas materiais.
- Amostra de 90 quadros da decoração: p95 16.7 ms e 0 intervalos acima de 50 ms no teste local oculto. Não é garantia de FPS ou consumo físico da GPU em outras máquinas ou transmissões.
- Candidato 0.5.5 e executável instalado realmente carregaram a nova textura e composição. A primeira tentativa de aplicação foi bloqueada com o app aberto; nada foi substituído nessa tentativa. O usuário confirmou encerramento pela bandeja e a atualização então foi aplicada.
- Onze arquivos do perfil permaneceram inalterados por hash; três atalhos conferidos. Backup `.risk/oleaf-local-before-055` preservado, candidato e perfis temporários removidos. App real permanece fechado, sem reinício automático. Sem instalador, publicação, commit, push ou serviço contratado.
