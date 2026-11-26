# OLeaf 0.3.2 — gameplay, conexões e controles

Autorizado pelo usuário: “faz tudo”, após a revisão das 17 capturas e remoção final do card de mídia lateral. O plano anterior permanece histórico; estas decisões mais recentes prevalecem.

## Regras

- Preservar identidade/arte/créditos/sons já aprovados, perfis e configuração pública. Não reiniciar janela nem serviço em uso por conta própria. Sem contratação/custo. Não mexer no barulho do Windows, adiado.
- Não resetar checkout sujo nem criar commits automáticos. Registrar baseline dos arquivos tocados. Shell sempre via RTK. Carga adaptativa; cerca de 5 GB livres inicialmente, um agente além do root, testes locais pesados sequenciais.
- CPU reportada ~46% no transmissor ao sair do OLeaf, jogos com 3–40 FPS e perda de nitidez; ainda não há causa confirmada. Medir captura/encoder/rede/reprodução separadamente e não prometer 120 FPS ou redução de CPU sem evidência. Verificar segundo plano e entrada tardia com três clientes.
- Fontes por pessoa/sala, recuperação por conexão sem derrubar outras; diagnóstico per origem com dados reais, indisponível quando ausente.
- Remover card inteiro Transmitindo/câmera/tela da lateral. Preservar controles necessários no player. Conectadas → Configurações → Perfil.
- Sala já conectada abre diretamente; não conectada exige prévia + Entrar. Retirar Voltar para a sala redundante.
- Remover cabeçalho fixo sala/pessoa/fonte e labels fixos Pessoa...Tela...; estatísticas opcionais via Configurações, persistentes, sem faixa reservada. Não misturar bitrate local com fonte remota.
- Controles direitos separados: espectadores, som, mini, fullscreen. Painéis por clique/Enter/Space, nunca hover/foco automático; fechar toggle/Esc/fora. Três pontos só ações extras; clique direito mantém mídia. Barra some por inatividade, inclusive ponteiro parado no vídeo, não presa pelo foco de um clique.
- Modal e dropdowns utilizáveis em fullscreen. Seleção da fonte avança ao clicar inclusive selecionada; cancelar preserva anterior, confirmar fecha seletor e retorna ao destaque da sala. Fontes novas atualizam grade/miniaturas sem roubar escolha explícita. Pessoa sem vídeo tem card com foto/iniciais e pode destacar. Grade→clique destaque→clique vídeo destacado fullscreen.
- Mini independente só vídeo em repouso, overlays em hover/toque/teclado, sem cabeçalho/rodapé permanente. Toggle mesma origem abre/retorna; sempre por cima das janelas comuns, proporção sem +72px de chrome, sem áudio duplo.
- Conectadas com contraste legível, nome truncado, badge discreto e saída separada; busca só quando útil. Sem artes novas.

## Tarefas

- [x] A. Investigar/melhorar transporte, recepção tardia/recuperação e diagnóstico RTC; reproduzir antes de corrigir; testes e evidência de desempenho.
- [x] B. Root: UI CallView/Modal/menus, stats, participantes/layout e atividade dos controles; regressões em renderer.
- [x] C. Root: PreviewApp/navegação/rodapé, settings, conectadas e mini player independente.
- [x] D. Revisão integrada independente, testes apropriados, build, instalação reversível com backup e ZIP 0.3.2 verificado. Limitações físicas explícitas.

## Interfaces e posse

Agente A: packages/rtc/src, apps/web/src/vila-preview/peer-session.ts e seus testes, script de medição novo; pode investigar outros arquivos sem editar root. Root: restantes UI/Desktop, integração, artifacts. Dados adicionais de diagnóstico devem ser opcionais para compatibilidade, informar contrato ao root. Não executar captura de tela/câmera reais nem serviço público para bench; somente mídia/servidor sintéticos isolados. Não editar qualidade/defaults arbitrariamente ou capar silenciosamente FPS para mascarar causa.

Nova correção autorizada: entrada/saída de fullscreen provoca lag; verificar continuidade do mesmo elemento vídeo e srcObject, layout/composição e quadros, sem recapturar/renegociar por fullscreen.

## Evidências e limite da conclusão

Transporte: admissão parcial revertida, repetição e limpeza de erro, recuperação por peer e métricas por stream. Testes RTC 71; PeerSession 15 após regressão adicional. Probe de três clientes com mídia sintética movimentada manteve B/C recebendo ao ocultar a janela; não mede GPU/captura física nem o jogo do amigo. Não houve alteração arbitrária de codec/FPS/defaults ou backgroundThrottling.

UI: regressões Electron para controles por clique/teclado, inatividade, stats de vídeo em reprodução, recuperação direcionada, seleção de fonte, fullscreen com continuidade do nó/vídeo e overlays. Integração completa com dois clientes e mini nativo: 28 verificações. Smoke do pacote 0.3.2: inicialização/versão/sons/serviço isolado. Revisão independente repetida após quatro correções; sem pendência importante encontrada na revisão estática.

Pendente fora do ambiente sintético: medir CPU no PC do transmissor ao alternar para desktop/jogo e frame times ao entrar/sair de fullscreen; comparar diagnóstico dos destinatários afetados. Isso impede afirmar que desempenho em jogos foi integralmente resolvido. Barulho do Windows continua adiado a pedido do usuário.
