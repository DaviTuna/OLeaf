# OLeaf 1.0 — instalador offline Windows x64

O Setup usa o .NET Framework e WPF já presentes no Windows 10/11. Não usa WebView, Electron adicional, instaladores de dependências ou requisições de rede. Os arquivos do aplicativo ficam em um único payload LZMA2 verificado com SHA-256 antes de extrair; cada arquivo extraído é verificado antes da atualização transacional.

## Construção

Na raiz do fonte correspondente, instale as dependências fixadas pelo lockfile com `pnpm install --frozen-lockfile`. É necessário Git, Node 22+, Rust/MSVC e o compilador do .NET Framework incluído no Windows. Se extraiu o ZIP de fonte, execute antes `git init` nessa pasta: o exportador usa o inventário do Git, incluindo arquivos locais; nenhum envio ou commit é necessário. Execute `pnpm package:win`.

A preparação de build obtém o `7zr.exe` oficial e o respectivo fonte conforme URLs e hashes fixados em `tools.json`. Essas ferramentas não são baixadas durante a instalação. O utilitário 7zr 26.06 é distribuído sem modificações. O fonte original do 7-Zip é incluído no ZIP de fonte separado.

Saídas em `apps/desktop/release`: Setup EXE, ZIP de fonte correspondente, `SHA256SUMS.txt` e recibo técnico de build. Distribua o ZIP de fonte ao lado do EXE. Nenhum perfil, sala, cache ou configuração privada pode entrar nesses arquivos.

## Comportamento

- Instalação nova por usuário, sem elevação e sem alterar o firewall. Para atualizar uma instalação protegida por administrador, o Setup informa a necessidade de executá-lo como administrador; não cria outra instalação silenciosamente.
- O instalador pede que o OLeaf seja fechado pela bandeja; não encerra processos do usuário.
- Pasta padrão: `%LOCALAPPDATA%\Programs\OLeaf`. Uma pasta vazia personalizada é permitida.
- Atualização mantém perfil, salas e arquivos adicionais; nomes conflitantes de arquivos pessoais causam recusa antes de substituir a versão anterior.
- Detecta instalações unpacked OLeaf por registro HKCU/HKLM nas duas visões e caminhos padrão, validando metadata ou recibo. Reutiliza o destino. Várias instalações exigem escolha; em `/quiet`, use `/target`. Portáteis fora dos locais conhecidos não são procurados no disco inteiro.
- Versões mais novas nunca sofrem downgrade silencioso. Instalações reconhecidas sem manifesto podem ser reparadas preservando arquivos desconhecidos. ASAR sem manifesto de posse é recusado.
- `Apagar dados antigos` é desmarcado por padrão e só aparece quando existe perfil OLeaf identificado. A limpeza move o perfil para backup temporário, restaura em falha antes do commit e remove o backup após sucesso. Originais externos referenciados pelas salas não são seguidos.
- Cancelamento antes da troca de versão preserva a instalação anterior. Falha durante a troca restaura a pasta anterior.
- Desinstalação usa a lista de arquivos pertencentes ao pacote e mantém o perfil e as salas.
- A janela começa pequena em preto e branco, reúne quatro símbolos na logo, cresce em torno do próprio centro e revela a floresta contínua. Os controles são WPF reais com hover e foco, sem texto embutido na imagem. Movimentos respeitam a configuração de acessibilidade do Windows. Não há botão de pular abertura nem diálogo redundante de opções; Escolher pasta abre o seletor diretamente.
- Criar atalho na área de trabalho aparece somente na conclusão. Fechar e Abrir OLeaf respeitam a seleção. Durante a troca final de arquivos, cancelamento/fechamento aguardam a conclusão.

## Automação e validação

`OLeaf-Setup-1.0.1-x64.exe /quiet /target "C:\Pasta\OLeaf"` instala sem interação. `/no-register /no-shortcuts` permite validação isolada sem integração com o shell. `/report "C:\Pasta\resultado.json"` escreve o resultado. Código 0 indica sucesso; 1, falha; 2, fechamento sem concluir no fluxo visual.

O desinstalador instalado abre diretamente em modo de remoção. O modo `/quiet /uninstall` aguarda a operação e propaga falhas. Somente o próprio stub é removido depois da saída do processo, por um helper oculto do Windows que valida caminho, hash e ausência de links.

Execute `node scripts/verify-installer-native.cjs --unit-only <pasta-de-relatorios>` para os testes C#. Para validar a janela e instalação real: `node scripts/verify-installer-native.cjs <Setup.exe> <pasta-de-relatorios> [ffmpeg.exe]`. `Visual.Tests.cs` mede o HWND, renderiza a janela, verifica hover e escalas e instala/atualiza/cancela/limpa em diretórios isolados. O argumento ffmpeg grava o movimento da janela real. `verify-offline-install.cjs` testa o EXE final e upgrade real de 0.5.8, inclusive sem manifesto. O verificador de artefato inspeciona o envelope e todos os hashes. Teste entre dois PCs em redes diferentes é um ensaio separado da instalação.

A revisão de fluidez troca o redimensionamento por limites atômicos aplicados entre renderizações. A captura usa GDI em uma thread separada, com fundo neutro próprio e máscara da superfície do instalador. Os gates verificam capturas reais, mudanças efetivas de tamanho, quadros diferentes no vídeo decodificado, sincronização entre largura/altura e pintura da superfície ampliada. FPS nominal do MP4 sozinho não comprova fluidez.

A revisão de interações do Setup (FileVersion 1.0.1.0) porta a prévia aprovada para WPF: luz no hover, brilho que atravessa o botão, pressão por mouse/teclado, luz ambiente e ponto luminoso discretos. As luzes param ao minimizar/fechar e respeitam movimento reduzido/alto contraste. TTKPRODUCTIONS e Fontes e licenças compartilham o rodapé. Avisos, licenças, confirmação de cancelamento e outra instância usam a composição do instalador. Um erro ao escolher pasta repete a seleção; um erro de instalação repete a instalação. O aplicativo e o Setup usam a versão1.0.1. O verificador de instalação recebe um ou mais diretórios de versões anteriores para testar a atualização e o reparo em cópias isoladas.

Execute `node scripts/verify-installer-interactions.cjs <Setup.exe> <relatorios>` para observar propriedades animadas, pressão, foco, modal, rodapé e a recusa de atualização diante de um processo de teste próprio. O teste não encerra aplicativos do usuário. `node scripts/verify-installer-native.cjs <Setup.exe> <relatorios> <ffmpeg.exe> --interactions` também grava a janela nativa com hover, clique e avisos após a abertura.

Para uma execução de build nova sem sobrescrever artefatos: `node scripts/package-oleaf-offline.cjs --prebuilt --build-id=final-r1 --out-dir=C:\SaidaNova`. O parâmetro `/reset-data` é a contraparte explícita da opção de limpeza em automação; não o use contra um perfil real para testes.
