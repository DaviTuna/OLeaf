# Vila Conexoes: tela e audio dos aplicativos

Atualizacao de 24/11/2026: primeiro piloto P2P implementado, com servidor temporario autenticado, convite entre computadores, presenca, Mesh WebRTC e pacote portatil. O modo local anterior foi preservado. A sinalizacao foi verificada com dois clientes pelo endpoint WSS publico; midia entre duas redes reais depende do teste dos participantes. Ainda nao existe TURN configurado, infraestrutura permanente, conta de usuario ou banco remoto. O texto das etapas anteriores abaixo deve ser lido como historico do desenvolvimento local.

Direcao confirmada pelo usuario em 23/11/2026. Substitui a previsao anterior de voz opcional.

O produto compartilha janelas/monitores e o audio escolhido pelo usuario. Nao possui microfone, chamada de voz, camera, seletor de entrada ou controles de mute de microfone. Comunicacao de voz pode continuar em outro aplicativo.

## Captura de audio

- **Tudo:** transmitir o audio dos aplicativos do computador.
- **Somente selecionados:** transmitir apenas os aplicativos escolhidos.
- **Exceto selecionados:** transmitir o audio dos aplicativos, retirando os escolhidos da mistura.
- Permitir tambem desligar o audio da transmissao e controlar o volume de reproducao ao assistir.
- A escolha de audio e independente da janela ou monitor de video; compartilhar a imagem de um aplicativo nao deve obrigar a capturar somente o som dele.

## Criterios de aceitacao

1. Listar fontes reais de audio, sem nomes de aplicativos ficticios.
2. Incluir/excluir aplicativos com varios processos de forma consistente. Reavaliar as fontes quando um aplicativo iniciar, encerrar ou reiniciar.
3. Garantir, por gravacao e comparacao no receptor, que os aplicativos excluidos nao chegam a transmissao.
4. Impedir realimentacao do audio reproduzido pelo proprio Vila na transmissao.
5. Nunca substituir silenciosamente um filtro indisponivel pela captura de todo o sistema. Se nao puder cumprir a selecao, interromper o audio e informar a falha.
6. Parar o compartilhamento encerra captura de tela e audio. Sair da sala tambem libera os recursos.
7. Nenhuma permissao de microfone e solicitada e nenhum fluxo de compartilhamento adiciona track de microfone.
8. Verificar os tres modos em dois computadores, troca de dispositivo de saida, silencio, reinicio dos aplicativos e inicio/parada repetidos.

## Estado atual

Microfone removido da interface e do estado de sessao do Vila. Icones de chamada foram substituidos por tela/saida da sala. Captura de janela/monitor e mixer WASAPI por aplicativo integrados a entrada desktop, com audio PCM convertido para MediaStream por AudioWorklet. Inclui selecao/exclusao de executaveis, acompanhamento de processos, parada ao sair e controles de reproducao local. A API real iniciou no Windows 10 build 19045 deste PC. A conexao P2P entre computadores continua separada desta etapa local.

A base Risk permanece isolada. Modulos de voz herdados continuam no repositorio upstream, mas nao sao importados pela entrada do Vila. A integracao seguinte deve expor somente as capacidades deste escopo.

## Salas antes do backend

Criacao com entrada automatica, busca, selecao de detalhes, entrada pela barra lateral ou codigo, convite copiavel, edicao e exclusao confirmada usam o contrato assincrono `RoomService`. O adaptador local salva os metadados; a interface mostra apenas a presenca local real. Nao existem salas iniciais ou participantes artificiais. A sala selecionada para consulta e a sala em uso possuem indicadores distintos. Trocar de sala durante uma captura pede confirmacao; sair ou excluir a sala ativa encerra os recursos de captura.

O codigo de convite continua igual ao editar. Nomes tem 3–40 caracteres, descricao ate 160, capacidade de 2–6 incluindo o criador. Essas regras sao validadas na camada de servico e nos formularios. Falhas ao salvar mantem o formulario com erro e nao anunciam sucesso; dados corrompidos nao sao sobrescritos automaticamente. Fechar e reabrir preserva as salas, sem reentrar ou retomar uma captura.

Ainda faltam autenticacao, identidade por usuario, persistencia no servidor, convites entre computadores, aplicacao de capacidade com concorrencia, autorizacao no servidor, presenca/eventos em tempo real e transporte da tela/audio. O adaptador local nao comprova esses recursos. O backend devera entrar no contrato existente, com assinatura de eventos para atualizar lista e participantes.
