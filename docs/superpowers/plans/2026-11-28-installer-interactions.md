# OLeaf — revisão nativa do instalador aprovado
> Execução nesta sessão, com depuração, testes e revisão final. A aprovação de 28/11 autoriza portar a prévia; não autoriza apagar dados reais, encerrar o OLeaf ou publicar.
**Goal:** reproduzir no EXE offline o hover, pressão, luzes, aviso e rodapé da prévia interativa aprovada.
**Architecture:** manter WPF e o redimensionamento atômico já verificado. Separar microinterações/luzes em Interactions.cs; modal nativo integrado em Window.xaml/App.cs. Preservar a transação, dados, reconhecimento de instalação e payload do aplicativo até definir o conteúdo da próxima versão.
**Tech Stack:** WPF/.NET Framework 4, C#, empacotador LZMA2 existente, testes C# e captura do HWND.
## Restrições globais
- Sem WebView, rede no setup, dependências novas ou áudio.
- Apagar dados antigos desmarcado; não modificar perfil real.
- Fontes e licenças e TTKPRODUCTIONS na mesma linha inferior.
- Preferências de movimento reduzido e alto contraste respeitadas.
- Não substituir artefatos anteriores; trabalhar no worktree existente.
## Tarefas
- [ ] Registrar baseline e executar testes existentes. Confirmar o que falta: estilo quase estático, ausência de luz contínua e aviso inline sem composição.
- [ ] Adicionar Interaction.Tests.cs: hover produz brilho mensurável e deslocamento; pressão altera escala; saída restaura; aviso integrado limita foco; fontes usam o mesmo modal; reset permanece desmarcado. Executar contra o host anterior e registrar falha esperada.
- [ ] Portar o visual aprovado em Window.xaml e Interactions.cs. Usar transform/opacity, animações reversíveis, sem loop de layout; pausar luzes ao minimizar/fechar.
- [ ] Implementar modal nativo para app aberto, erro, licenças e confirmação de cancelamento. Retry só após operação anterior terminar; mensagens de falha não fecham nem matam o aplicativo.
- [ ] Executar testes de interação, UI, transação, instalação/upgrade/limpeza isolados; conferir telas, DPI e captura real do EXE.
- [ ] Empacotar em pasta nova, fonte correspondente separado, hashes e notas verdadeiras. Não declarar estabilidade das salas resolvida nesta revisão visual.
## Verificação
Usar scripts/verify-installer-native.cjs, scripts/verify-offline-install.cjs e scripts/verify-oleaf-installer.cjs no pacote final. Os testes novos devem observar valores animados e pixels do controle, não apenas presença de Storyboard no XAML. Gravar a janela real e inspecionar o aviso/hover do executável.

