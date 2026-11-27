# OLeaf 0.5.0 por conexão direta

> Histórico da versão 0.5.0. A versão atual usa [salas locais e encontro gratuito para P2P](oleaf-p2p-internet.md).

Instale o OLeaf no Windows x64 ou arraste **OLeaf.app** para Aplicativos no Mac Apple Silicon. Use a mesma versão nos computadores que vão entrar na sala.

1. Crie uma sala e abra **Convidar** no menu da sala.
2. Salve o arquivo de convite e envie-o a quem você quer convidar. O arquivo dá acesso a essa sala enquanto o convite estiver válido.
3. A outra pessoa abre a janela de entrada em sala no OLeaf, seleciona o arquivo de convite e confirma a entrada com alguém da sala online e acessível.

A validade do convite é de até 24 horas a partir da emissão. Depois de entrar, a sala fica salva no perfil do participante. Se nenhum par estiver acessível, ela aparece offline e pode voltar a conectar quando um par responder.

## Rede e continuidade

Na mesma rede local, o convite anuncia os endereços da instalação anfitriã. Entre redes diferentes, o IP e a porta de pelo menos um participante precisam estar diretamente acessíveis. Em **Usar outro endereço de conexão**, você pode informar um IP literal e uma porta configurados na sua rede.

NAT, CGNAT e firewall podem impedir a conexão. OLeaf usa conexão direta, sem serviço de descoberta, STUN, TURN ou retransmissão. Quando o sistema perguntar, permita o OLeaf na rede confiável apropriada.

O vídeo e o áudio seguem entre participantes via WebRTC. A coordenação da sala roda dentro do OLeaf e pode passar para um participante preparado e acessível. Quem saiu deixa de transmitir suas próprias fontes. As conexões de mídia que continuam saudáveis podem permanecer abertas.

## Salas salvas e atualização

O proprietário pode editar ou excluir uma sala para todos. Participantes offline recebem as mudanças quando alcançam um par que já as recebeu. Sair de uma sala a remove da sua própria lista.

Preferências, salas salvas e chaves ficam no perfil privado do OLeaf. No Windows, esse perfil fica em `%APPDATA%/VilaConexoes-P2P`. Encerre o aplicativo normalmente antes de atualizar, para que ele grave os dados locais. O instalador preserva o perfil e usa conexão direta mesmo que o arquivo antigo `oleaf-connection.json` tenha ficado na pasta da instalação. Os códigos curtos do serviço legado deixam de localizar salas. Use um convite emitido pelo OLeaf 0.5.0.

No Windows, o instalador pode exibir aviso de editor desconhecido. No Mac, a versão experimental tem assinatura ad-hoc e o sistema pode exigir **Abrir Mesmo Assim** em Privacidade e Segurança. O código-fonte correspondente acompanha os instaladores em `Codigo-fonte`.
