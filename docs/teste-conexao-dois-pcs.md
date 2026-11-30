# Teste do OLeaf 0.5.8 com dois PCs Windows

**Situação:** roteiro preparado. A 0.5.8 corrige recuperação automática de mídia fechada e encerramento tardio da sessão. Ensaios locais não equivalem a uma queda física de rede. Esta rodada prepara somente a atualização local do usuário; a versão do amigo deve ser combinada antes da sessão externa. A sessão com o amigo em outra rede ainda precisa acontecer. Reserve cerca de 15 minutos. Cada pessoa usa a mesma versão, com seu próprio perfil. Para testar a internet, use conexões de internet diferentes e anote se algum PC usa VPN. Separe uma janela com um vídeo de teste com movimento e som reconhecível e use fones.

1. No PC A, abra **Salas → Nova sala**, dê um nome e clique em **Criar sala**. Confirme que a sala aparece sem ninguém conectado. Abra o cartão e clique em **Entrar na sala**.
2. Em **Salas**, clique com o botão direito no cartão e escolha **Copiar convite**. Envie o código curto ao amigo em conversa privada. No PC B, cole-o em **Início → Cole um convite ou código → Entrar**. Na prévia, confira o nome da sala e clique em **Entrar na sala**. Os dois devem ver os dois participantes. Anotem quanto tempo levou e qualquer erro exibido.
3. No PC A, clique em **Compartilhar tela**. Em **Aplicativos**, selecione somente a janela do vídeo. Ative **Compartilhar áudio**, clique em **Transmitir** e dê play no vídeo. Em B, selecione o vídeo de A, abra **Volume da transmissão** e clique em **Ouvir áudio**. Cada fonte recebida começa silenciada. B deve reconhecer o movimento e o som por pelo menos 15 segundos. Pause o vídeo em A para confirmar que o som para em B. Se B vir **Assistir novamente**, use o botão e registre essa intervenção.
4. Repitam com B transmitindo outro trecho para A. Mantenham as duas transmissões ligadas por 15 segundos. Cada participante deve reconhecer a fonte do outro e conseguir atribuir o som à janela correta.
5. Em B, clique com o botão direito no vídeo de A e escolha **Parar de assistir**. A fonte deve ficar pausada apenas para B. Abra **Início** e volte à sala. Verifique se **Assistir novamente** continua disponível e se a imagem e o som param. Clique para voltar e confirme ambos.
6. Com A transmitindo, B pode interromper **sua própria conexão** por 10 segundos e voltar à mesma rede, desde que isso não interrompa outro trabalho. Aguardem até um minuto. Registrem se a mídia voltou sozinha, quantos segundos levou e o que aconteceu à lista de participantes. Se necessário, use o menu do vídeo **Reconectar esta transmissão**, ou o menu do palco **Reconectar mídia**. Registre separadamente o resultado após a ação manual. Mantenham o firewall ativo durante o teste.
7. Feche o aplicativo em B por completo, inclusive na bandeja se continuar aberto. Abra de novo com o mesmo perfil, procure a sala salva em **Salas**, entre e confira em A se B retorna uma só vez, com o nome anterior. Encerrem as transmissões. Invertam a criação: B cria outra sala, entra, copia seu código e A entra pelo Início. Verifiquem presença e transmissão de B para A.

**Se houver falha**, no menu de contexto do palco abra **Diagnóstico da conexão** e use **Atualizar**. Registre apenas os campos disponíveis de estado, rota, mídia e atualização dos contadores nos dois PCs. Anote a etapa, hora local, versão em cada PC, tipo de rede, direção A→B ou B→A, mensagem curta e resultado da tentativa manual. Guarde esse resumo junto aos resultados. Antes de enviar capturas ou textos, oculte convites, códigos, IPs, nomes reais e dados de outras janelas.

| Verificação | Resultado observado / segundos |
| --- | --- |
| A cria, entra e B entra por código | |
| Vídeo e áudio A → B | |
| Vídeo e áudio B → A | |
| Parar de assistir e retomar | |
| Queda breve e recuperação automática ou manual | |
| Reabertura de B sem participante duplicado | |
| B cria e A entra por outro código | |

Marque cada linha como passou, falhou ou pendente. Para aceitar a conexão entre estes dois PCs, confirme presença nos dois lados e imagem em movimento com som reconhecível nas duas direções. Registre recuperação e retorno como resultados próprios. Um teste na mesma rede mede apenas essa rede. A disponibilidade da conexão direta depende das redes em uso.

## Evidência local da rodada 0.5.8

Duas instâncias em um PC passaram em publicação e busca de convite curto no serviço público, presença, vídeo e áudio nos dois sentidos, parar/retomar, reentrada com identidade e criação invertida. O encerramento forçado de uma RTCPeerConnection passou a se recuperar automaticamente. A captura WASAPI de uma janela também foi testada com dois processos próprios emitindo tons distintos, com isolamento do processo escolhido e encerramento ao fechar a fonte. Esses ensaios não validam o NAT dos dois provedores, a interrupção física de internet, microfone/câmera físicos ou a percepção de som no PC do amigo.
