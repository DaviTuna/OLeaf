# OLeaf 0.4.2 — entre amigos, por conexão direta

Extraia a pasta completa e abra **OLeaf.exe**. Existem dois modos de distribuição. Sem `oleaf-connection.json` ao lado do executável, o app usa o modo direto descrito abaixo. A distribuição conectada 0.4.3 inclui esse perfil e restaura os códigos curtos pelo serviço de sinalização anterior; ela depende desse serviço e do túnel estarem disponíveis. Não é uma distribuição sem serviços externos.

No modo conectado, envie ao amigo o pacote completo configurado e compartilhe o novo código de oito caracteres da sala. Convites `OLEAF1` do modo direto não são códigos do serviço. O nome/foto/preferências são preservados; os dois modos mantêm seus históricos em escopos separados. Não há conversão silenciosa nem exclusão das salas diretas.

1. Quem vai hospedar cria uma sala e abre **Convidar** no menu da sala.
2. Copia o convite completo iniciado por **OLEAF1.** e envia ao amigo por um meio de sua escolha. O convite contém um acesso àquela sala: compartilhe só com quem pretende convidar.
3. O amigo abre **Entrar com código**, cola o convite completo, confere a prévia e entra.
4. A coordenação passa automaticamente para outro participante preparado se o anfitrião sair da sala ou encerrar o app. O aplicativo prepara essa continuidade quando os participantes entram. É necessário pelo menos um sucessor preparado e diretamente acessível; todos precisam usar a versão 0.4.2 ou mais recente. Se todos saírem, a sessão termina. Outros amigos também podem criar suas próprias salas. Não existe catálogo central.

O convite vale por até 24 horas a partir da emissão. Depois de uma troca de coordenador, copie um convite atual com alguém que ficou na sala. Um convite antigo só redireciona se o endpoint anterior ainda estiver respondendo; se ele foi encerrado, não existe um diretório externo para descobrir o novo coordenador. Excluir a sala cancela a continuidade das réplicas conectadas. Os códigos curtos das versões com piloto não localizam salas nesta versão. Salas do piloto não são copiadas automaticamente; seu nome, foto e preferências locais permanecem no perfil.

## Redes compatíveis

Na mesma rede local, o convite anuncia os endereços da instalação anfitriã. Entre redes diferentes, é preciso que o IP e a porta do anfitrião sejam diretamente acessíveis (por exemplo, IPv6 permitido pela rede). Em **Usar outro endereço de conexão**, é possível informar um IP literal e porta que você já tenha configurado como acessíveis. Não há descoberta automática de IP público, STUN, TURN ou retransmissão por terceiros.

CGNAT, NAT e firewall podem impedir conexão. Este pacote não promete atravessar essas restrições sozinho. A ausência de servidor externo torna impossível garantir que funcione em todas as operadoras. O app não altera o roteador ou desliga o firewall. Permita apenas o OLeaf na rede confiável apropriada quando o Windows perguntar.

O vídeo e áudio seguem diretamente entre participantes via WebRTC. O coordenador de sala roda dentro da instalação anfitriã e usa TLS com identidade conferida pelo convite. Nenhuma infraestrutura separada precisa ser instalada. O listener de convites abre quando você solicita um convite e fecha quando encerra o app.

O perfil privado e as chaves são criados no primeiro uso em `%APPDATA%\VilaConexoes-P2P`; não acompanham o ZIP. Não envie essa pasta privada aos amigos. O código-fonte correspondente está em `Codigo-fonte`.

O instalador Windows instala o mesmo aplicativo da distribuição portátil. Ele preserva esse perfil, e não exige que o usuário instale Node, Rust ou um servidor. Encerre o OLeaf pela bandeja antes de atualizar uma instalação em uso. Esta distribuição não tem assinatura Authenticode de editor; o Windows pode exibir aviso de editor desconhecido.

## Continuidade

A troca preserva as conexões WebRTC saudáveis entre quem ficou; as faixas e IDs de mídia continuam sendo os originais. Quem saiu deixa de enviar sua própria tela/câmera. Uma falha isolada de um convidado tenta retomar o coordenador atual, em vez de criar uma sala paralela. O sucessor só ativa uma réplica que recebeu do coordenador autenticado e para a qual foi eleito. Os direitos de edição/exclusão continuam pertencendo ao criador.

Sem um sucessor preparado ou uma rota direta até ele, a coordenação pode não ser retomada. A ausência de servidor externo não permite garantir continuidade através de partições de rede, CGNAT ou com todos os aplicativos fechados. Não há migração de mídia pela nuvem.
