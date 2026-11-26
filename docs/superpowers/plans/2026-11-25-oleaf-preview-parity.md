# OLeaf — paridade com as prévias e correções finais

> Executar com superpowers:subagent-driven-development. Autorizado pelo pedido “analisa todas as prévias ... e faz”. Preservar alterações existentes e instalação ativa até os testes finais.

## Decisões que prevalecem

- Hospedagem, credenciais e perfil do usuário preservados; sem reestruturação geral do backend. Nova exigência posterior inclui integração específica de cor/ícone/banner compartilhados por convite, substituindo a limitação de personalização local. Nenhum processo/janela do usuário encerrado ou reiniciado. Sem ZIP novo.
- Cards, lateral e conexões sempre abrem prévia; “Entrar na sala” confirma associação e “Voltar para a sala” confirma retorno quando já conectado. Nunca abrir o palco diretamente nesses alvos. Esta correção mais recente substitui a decisão antiga de card entrar direto.
- Clique direito em sala abre menu animado no cursor. Esquerdo não abre opções. Remover reticências/sobreposição indevida. Banner e ícone continuam editáveis ao clicar na própria imagem como no editor aprovado.
- Ícone da lateral quadrado arredondado 26px, sem esticar. Editor com moldura/identificação visível, ícone esquerdo centralizado verticalmente no banner. Paleta de seis cores arredondadas e cor personalizada; cor individual reflete no card e na lateral.
- Remover Tipo de sala; manter tipo interno para compatibilidade e escolha de ícone independente. Remover campo numérico de bitrate, manter slider 1..50 Mbps + valor.
- Modais, menus, dropdowns, conteúdo expandido, etapas e entrada/troca de sala animados de forma coordenada; fechar também animado. Respeitar preferência de animações/movimento reduzido, sem atrasos artificiais nem remontar mídia em transições.
- Tela cheia no canto inferior direito dentro do vídeo, fora da barra central, ícone alternando e Esc funcionando. Retirar faixa de erro/área reservada abaixo do palco; avisos reais são contextuais.
- Dropdown de áudio próprio do app, seta centralizada/girando, hover, teclado, foco e posicionamento sem corte pelo modal.
- Créditos são exceção à remoção de artes: restaurar floresta/folhas vermelhas da referência 04, retrato 3D original e verso de óculos, Discord tiotukas_, visual: mkrbv, TTKPRODUCTIONS, sem painel técnico ou botão pausar. Demais cards continuam sem artes decorativas.
- Adições posteriores: controles direitos olho/contagem, som, mini player e tela cheia; popover de espectadores reais por origem; Parar de assistir localmente e Assistir novamente. Identidade da sala (cor, ícone e banner) compartilhada persistentemente por convite, inclusive na consulta anterior à entrada; ordem pessoal permanece local. Detalhes no escopo principal atualizado.

## Referências analisadas

`outputs/referencias-oleaf/01..09` na raiz do workspace, incluindo configurações, editor de sala/paleta, fonte/qualidade, créditos frente/verso, bandeja, avatar original, prévia antes de entrar e câmera/tela. Última prévia fullscreen `exec-e6e7da87-2645-4c77-9b6d-aa75c4fb4096.png`. Aplicar decisões textuais posteriores onde as imagens antigas divergem (sem Tipo, presets ou artes em outros cards).

## Tarefas e arquivos

- [x] 1. Salas/editor/menu: RoomMenu, CursorMenu, RoomVisualEditor, RoomVisual, RoomsView, room-final.css; corrigir portal/foco de camadas no Modal e ColorPicker. Testar posição de menu, clique esquerdo/direito, tamanho real de ícone com foto, cores/estado, teclado e persistência.
- [x] 2. Player e motion: CallView, SourcePicker, PreviewApp, components/motion, AnimatedSelect/media-final.css. Mover fullscreen e erro, transição de sala sem reiniciar captura, expandir/recolher áudio com altura real e transição de etapas, corrigir aberturas/fechamentos. Testes de fullscreen existentes e UI isolada verificam posições, animações e preferência reduzida.
- [x] 3. Créditos e consistência: asset limpo derivado da prévia aprovada por imagegen, SettingsView/settings-final.css. Preservar retratos reais; dimensões compactas e conteúdo legível nos temas. Bandeja mantém funcionalidade e recebe refinamento apenas se necessário para refletir status real da referência.
- [x] 4. Integração: chamada da prévia em ambos card/lateral, atualizar escopo consolidado, testes web/desktop/RTC pertinentes, typecheck/build, screenshots e verificação em janela isolada. Não interagir com a janela real do usuário.
- [x] 5. Revisar correções com outro agente, preparar pacote portátil 0.3.1 sem ZIP, comparar backend/perfil/conexão antes/depois, atualizar arquivos instalados sem matar processos; entregar evidências e limitações reais.

## Interfaces

Root mantém PreviewApp, editor/menu, cores, créditos, escopo, teste integrado e empacotamento. Subtarefa de mídia modifica CallView/SourcePicker/components/motion/AnimatedSelect e CSS de mídia, informa integração necessária em PreviewApp (sem editá-lo). CursorMenu usa `data-modal-layer`; Modal deve permitir foco e teclas tratados pela camada própria. O AnimatedSelect mantém foco no combobox aberto e gerencia Escape; Modal deve respeitar esse evento antes do handler de captura.

## Entrega verificada

Arquivos 0.3.1 instalados sem encerrar processos do usuário. Testes: 288 web, 41 desktop, 70 RTC e 3 persistência; 1 teste web ignorado. Typecheck, build, pacote real e verificações isoladas de salas/mídia/bandeja aprovados. Ajuste final limita a altura animada ao espaço efetivo, evitando que max-height corte a transição. Serviço público antigo preservado: ativação do serviço persistente requer decisão explícita sobre as salas/códigos atualmente só em memória. Testes físicos de dispositivos/redes e medição de desempenho real não certificados. Relatório: outputs/entrega-oleaf-0.3.1.md na raiz do workspace.

Serviço público posteriormente atualizado/reiniciado com autorização explícita, preservando túnel/endereço. Identidade e persistência verificadas no endpoint público; ZIP do amigo preparado com acesso somente de cliente, sem perfil nem configuração administrativa.
