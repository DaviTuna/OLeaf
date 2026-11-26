# OLeaf 0.3.12 — usar com um amigo

## Orientação no primeiro uso0.3.12

Perfis novos recebem um card com a orientação **Permita o OLeaf no Firewall do Windows**. O texto recomenda autorizar o aplicativo na rede privada confiável e manter o firewall ativado. O botão Ver instruções mostra os passos locais para selecionar OLeaf.exe na lista de aplicativos permitidos. Nenhuma configuração do Windows é alterada automaticamente.

Entendi, continuar, X ou Escape fecham o card e salvam a confirmação. Se o primeiro aviso ficar pendente, ele reaparece na próxima abertura. Perfis que já utilizavam o OLeaf não recebem essa interrupção após atualizar. A ajuda fica disponível em **Configurações → Ajuda de conexão**; consultá-la novamente não reativa o aviso automático.

Essa permissão não garante acesso direto em redes bloqueadas pela operadora/roteador. Este card não muda a arquitetura de descoberta ou elimina a dependência atual do serviço de salas.

## Ocultar suas miniaturas0.3.11

Ao assistir a outra pessoa, passe o mouse sobre sua própria miniatura no canto e use **Ocultar minha prévia** (ícone de olho riscado). O botão também aparece ao navegar pelo teclado. Isso remove a prévia local e mantém sua transmissão ativa, com a tela do amigo selecionada.

Para recuperar, clique com o botão direito no vídeo e use **Mostrar minha prévia**, ou ative **Configurações → Mostrar minhas miniaturas**. A escolha fica salva no seu perfil e vale para suas miniaturas de tela/câmera ao assistir outras transmissões. A visualização em grade e as miniaturas de outras pessoas permanecem disponíveis.

## Mini player e diagnóstico de FPS0.3.10

O mini player mostra apenas o vídeo quando o ponteiro está fora. Arraste pelo vídeo ou por qualquer área livre; os botões e o volume continuam independentes. Voltar e fechar ficam sobrepostos no canto superior direito, com parar/áudio no canto inferior direito. Os controles aparecem ao entrar com o mouse, por teclado ou por um toque e somem ao sair/perder foco. A janela não usa moldura ou sombra externa do Windows, mantém a proporção e fica acima das janelas comuns. O botão de mini player no app alterna de volta para o player principal, preservando a captura.

Diagnóstico da conexão agora mede por aproximadamente1 segundo os quadros entregues pela captura e os exibidos na prévia, mesmo sem outra pessoa na sala. O relatório distingue essas taxas dos FPS configurados. A medição ocorre somente ao abrir/atualizar o diagnóstico, libera seu clone e não armazena imagens. Uma fonte sem movimento pode entregar poucos quadros. Se o mecanismo de medição não estiver disponível, a taxa aparece como indisponível.

Os testes locais ultrapassaram100 FPS em FullHD com movimento controlado. Isso exclui um teto fixo de60 neste caminho testado; não comprova120 FPS constantes em jogos ou em cada computador. Os120 FPS selecionados continuam sendo uma solicitação máxima, não uma medição. Para investigar uma sessão lenta, copie o relatório atualizado durante movimento, com a prévia visível.

## Menu da bandeja 0.3.9

Botão esquerdo no ícone abre e foca o OLeaf; apenas o botão direito abre o menu. O painel mantém o formato arredondado, sem sombra externa recortada nem moldura do Windows. Após a página principal carregar, um único menu oculto é preparado e reutilizado para retirar a inicialização do primeiro clique. Se você clicar antes desse preparo, a abertura ainda aguarda o carregamento. Alterações repetidas sem mudança de estado não reposicionam nem redimensionam a janela. Ações, posição no monitor, rolagem em telas pequenas e fechamento por Escape permanecem disponíveis.

## Menu de opções da câmera 0.3.8

O card abre a partir da seta da câmera e fecha retornando a ela, com animação no navegador. A barra de transmissão permanece visível durante a interação e o fechamento. Clicar na seta novamente ou pressionar Escape fecha o menu; Escape devolve o foco ao botão. Movimento reduzido e a preferência de animações são respeitados. O menu permanece dentro da área visível em tela cheia e não abre outra janela do sistema. Dispositivos sem identificação não geram opções duplicadas.

## Altura real do painel da bandeja 0.3.7

A posição agora considera a parte visível do menu e sua altura medida, sem a área transparente excedente da janela anterior. O painel cresce e encolhe ao iniciar/parar tela e câmera, inclusive quando o nome da sala quebra linha. A abertura aguarda a medição; cliques rápidos e respostas de layout antigas respeitam o último comando de abrir/fechar. A área útil do monitor continua limitando a posição.

## Posição do painel da bandeja 0.3.6

O painel abre junto ao cursor capturado no clique, incluindo quando o ícone está nos ícones ocultos do Windows. A posição usa a área útil do monitor do clique, sem deslocamento horizontal fixo. Quando falta espaço abaixo, abre acima; nas bordas, fica limitado à área útil. As coordenadas são mantidas em DIP, sem aplicar a escala de DPI duas vezes.

## Barra simplificada 0.3.5

O botão de três pontinhos saiu da barra de transmissão. Reconectar mídia e Diagnóstico da conexão estão no menu de botão direito da área de transmissão ou do vídeo. Com o card de vídeo focado, Shift+F10 também abre esse menu. Os comandos individuais de volume, espectadores, mini player e tela cheia continuam separados.

## Correção de navegação 0.3.4

- Clicar numa transmissão da grade abre o destaque. Clicar novamente nela retorna aos quadradinhos, sem entrar em tela cheia.
- Cards de pessoas e Enter/Espaço seguem a mesma regra. Os botões de volume, espectadores e mini player mantêm suas ações próprias.
- Tela cheia é acionada pelo botão próprio ou pela ação explícita no menu da transmissão.
- Encerre o OLeaf pela bandeja e abra novamente para carregar os arquivos atualizados.

1. Extraia o ZIP inteiro para uma pasta. Não execute de dentro do ZIP.
2. Encerre uma versão antiga pela bandeja, caso esteja aberta, e execute **OLeaf.exe**.
3. Em Configurações, salve seu nome/foto e confira a conexão. Não precisa criar conta.
4. Uma pessoa cria a sala e usa **botão direito → Convidar** para copiar o código. A outra usa **Entrar com código**, vê a prévia e confirma em **Entrar na sala**.
5. Sala ainda não conectada mostra prévia e exige **Entrar na sala**. Se já estiver conectado, card, lateral e lista de conexões abrem diretamente seu conteúdo, sem uma etapa Voltar para a sala.
6. Tela e câmera são independentes. Ao transmitir tela, escolha janela/monitor, áudio dos aplicativos e ajustes. Não há microfone. Sua própria prévia permanece sem retorno de áudio.
7. Quem assiste tem volume de 0–200%, silenciar, mini player e tela cheia nos controles à direita. Botão direito oferece **Parar de assistir**; para retomar, use **Assistir novamente**.
8. Configurações permitem desativar os seis sons do aplicativo. Fechar pelo X mantém o OLeaf na bandeja; **Encerrar OLeaf** sai completamente.

Ícone, banner e cor da sala são compartilhados pelo serviço atualizado, inclusive na consulta do convite. Só o responsável pode editar. As salas e imagens passam a ser persistidas em disco no computador que hospeda o serviço. Preferências, nome e foto do amigo ficam no perfil próprio dele; o ZIP não inclui o perfil de Davi.

O serviço e o túnel são de teste e continuam hospedados no PC de Davi, que precisa permanecer ligado, conectado e sem suspender. Não foi migrada a hospedagem. Reiniciar só o serviço preserva o endereço e, nesta versão, os dados persistidos; reiniciar o túnel temporário pode gerar outro endereço e exigir atualizar **vila-pilot.json** nos dois computadores. Salas/códigos da instância antiga em memória podem precisar ser recriados após a atualização.

Os valores configuráveis são máximos: 480p a 4K, 15/30/60/120 FPS e 1–50 Mbps por receptor. A taxa efetiva depende da fonte, computador e rede. A adaptação de qualidade é automática e equilibrada.

P2P direto é usado quando possível, com TURN como alternativa conforme a configuração do serviço. A conta de teste tem cota gratuita limitada; prefira testes breves. Não foi contratado plano pago. Dispositivos e duas redes reais ainda precisam de teste pelos participantes.

**Compartilhe este ZIP somente com o amigo convidado.** O arquivo **vila-pilot.json** contém o acesso de cliente necessário para conectar ao teste; não publique esse arquivo nem o ZIP. Credenciais administrativas do servidor/TURN, perfis pessoais e banco de salas não acompanham o pacote.

Aplicativo portátil: não precisa instalar. Código-fonte correspondente e licenças incluídos.

## Correções desta versão

- Card Transmitindo removido da lateral. Compartilhar, parar tela e câmera continuam nos controles do player.
- Cabeçalhos e rótulos fixos removidos. Em Configurações, **Mostrar estatísticas da transmissão** controla o indicador opcional.
- Controles direitos separados e painéis por clique. Os três pontos mantêm ações adicionais. Pelo botão direito, **Reconectar esta transmissão** atua somente no transmissor escolhido; Reconectar mídia na sala procura conexões com falha.
- Mini player sem faixas permanentes, com controles sobrepostos; segundo clique traz a fonte de volta. Não recaptura nem duplica áudio.
- Seletor utilizável em tela cheia, participação sem vídeo com foto/iniciais, painel de conexões mais compacto e diagnóstico por pessoa/fonte.
- Corrigida admissão parcial de participante e limpeza de erros de quem já saiu. Entrada tardia e reprodução com janela oculta verificadas em teste sintético de três clientes.

O pico de CPU relatado durante jogos pesados não foi reproduzido nesse teste sintético. Não há garantia de 120 FPS, ganho de CPU ou fim dos engasgos no hardware de vocês. Para verificar, compare o mesmo jogo/configuração e use **Mais opções → Diagnóstico da conexão → Atualizar / Copiar relatório**. Capture dados quando estiver fluido e quando travar. Não inclua credenciais ao compartilhar o relato.


## Atualização de otimização 0.3.3

Negociação prefere H.264 quando disponível, mantendo alternativas compatíveis. Isso não garante encoder por GPU nem uma redução fixa de CPU. Parar de assistir comunica a suspensão de vídeo apenas ao remetente afetado; o botão Assistir novamente retoma a origem. Clientes antigos mantêm compatibilidade. O limite de bitrate continua por receptor; o seletor mostra também o teto agregado estimado.

O diagnóstico coleta duas amostras por solicitação, sem monitor permanente, e mostra taxas medidas, tempo de codificação/decodificação e filas quando fornecidos pelo Chromium. Configuração da captura não equivale aos FPS medidos. Falta de quadros num intervalo não comprova travamento de uma tela estática; não há reinício automático de toda a sala por esse indício.
