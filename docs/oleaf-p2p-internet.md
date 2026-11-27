# OLeaf 0.5.1: salas locais e conexão pela internet

Instale a mesma versão nos computadores Windows x64 e Mac Apple Silicon.

1. Crie ou abra uma sala e escolha **Convidar**.
2. Envie o código de oito caracteres.
3. A outra pessoa escolhe **Entrar com código**. Alguém que já possui a sala precisa estar online.

## Dados locais e continuidade

Salas, preferências, identidade e permissões ficam no perfil privado. No Windows: `%APPDATA%/VilaConexoes-P2P`. No Mac: `~/Library/Application Support/VilaConexoes-P2P`. O instalador preserva esses dados. Não envie o perfil a outras pessoas.

Qualquer participante autorizado com a sala salva pode retomar sua coordenação se não houver outro coordenador disponível. Isso não exige o PC do desenvolvedor nem o PC de quem criou a sala. Se todos fecharem o aplicativo, a sala fica offline; seus dados continuam salvos.

Quem criou a sala mantém a permissão para editar e excluir. A exclusão é assinada e propagada entre participantes. Um computador offline recebe a exclusão quando se conecta a um participante que já a conhece; não existe entrega instantânea para computadores desligados.

## Encontro gratuito e vídeo P2P

O serviço público gratuito do PeerJS registra identificadores temporários para os aplicativos se encontrarem e trocarem a negociação WebRTC. STUN ajuda a descobrir uma rota direta. O serviço de encontro não hospeda as salas nem recebe o conteúdo da tela. O controle da sala usa TLS dentro de um DataChannel P2P; áudio e vídeo usam conexões WebRTC diretas.

O aplicativo substitui explicitamente as configurações padrão do PeerJS por STUN apenas: não usa TURN, conta de cobrança nem relay com franquia de GB. O serviço público de encontro precisa estar disponível para novas conexões. Uma interrupção dele não apaga suas salas.

Redes com NAT simétrico, CGNAT restritivo ou bloqueio de UDP ainda podem impedir P2P. Esta versão não promete conectar todo par de redes sem retransmissão. Não desative o firewall inteiro; permita o aplicativo quando o sistema solicitar.

Convites completos `OLEAF1` continuam compatíveis como alternativa. Códigos de um antigo serviço central de salas não recuperam salas que não existam no perfil local desta versão.

## Instalação

O Windows pode informar editor desconhecido. O DMG arm64 experimental usa assinatura ad-hoc, sem notarização Apple; o macOS pode exigir **Abrir Mesmo Assim** em Privacidade e Segurança. O destinatário não compila nem configura servidor.

Referências: [PeerJS Cloud](https://peerjs.com/server/cloud), [PeerJS FAQ e limites de NAT](https://peerjs.com/client/faq).
