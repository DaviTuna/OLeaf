# OLeaf 1.0 — instalador final conforme prévia

## Escopo desta entrega

Janela WPF real com fundo de floresta contínuo, logo vetorial, controles próprios, abertura monocromática compacta, expansão da janela e revelação verde. Escolher pasta abre o seletor direto. Apagar dados antigos começa desmarcado; criar atalho aparece na conclusão. Acessibilidade do Windows desativa o movimento quando necessário.

Detecção por registro HKCU/HKLM (visões 32/64) e destinos padrão, validando metadata/recibo. O destino existente é reutilizado. Instalações múltiplas exigem escolha. A instalação protegida exige permissão de administrador, sem destino alternativo silencioso. Os registros antigos reconhecidos são atualizados no próprio local.

Preservação por padrão, bloqueio de downgrade, nomes pessoais conflitantes recusados, verificação integral do payload, atualização transacional e recuperação de perfil independente da restauração dos arquivos. Limpeza opcional considera somente o perfil OLeaf identificado, sem seguir referências externas. ASAR desconhecido é recusado. Não se promete descoberta de todo portátil existente no disco.

## Evidência e limites

Os relatórios produzidos por `verify-installer-native.cjs`, `verify-offline-install.cjs` e `verify-oleaf-installer.cjs` identificam o EXE/hashes testados. Os testes usam diretórios, perfis, atalhos e chaves próprios; a instalação e o perfil reais do usuário não são atualizados nem limpos.

As medições de movimento usam as dimensões do HWND e do layout. A revisão de fluidez captura a superfície nativa por GDI em outra thread, com fundo neutro próprio e máscara, sem bloquear o dispatcher WPF. Os gates também contam mudanças reais de tamanho e imagens diferentes no vídeo decodificado. As escalas de 150%/200% são renderizações WPF; não substituem uma sessão em todos os modelos de monitor e escalas do Windows.

Não houve teste numa VM recém-instalada nesta rodada nem teste em redes reais entre os dois PCs. O pacote é Windows 10/11 x64 e depende do .NET Framework/WPF do Windows, sem downloads de dependências durante o Setup. Compartilhamento entre computadores requer rede; instalação offline não implica comunicação offline entre redes distintas. O EXE não possui certificado de assinatura comercial e o Windows pode alertar sobre editor desconhecido.

O fonte correspondente e as licenças são entregues separadamente. O payload inclui os arquivos compilados/runtime necessários ao funcionamento, sem o projeto TypeScript/Rust, repositório ou dependências de desenvolvimento. Hashes e tamanho devem ser obtidos do arquivo final de distribuição.

## Teste preparado para o amigo

1. Instalar em Windows x64; observar abertura, destino e conclusão; abrir o app e concluir o primeiro uso.
2. Com os dois PCs disponíveis, criar uma sala e compartilhar o código curto. Registrar resultado e mensagem exata caso falhe.
3. Transmitir tela com texto e movimento; confirmar nitidez e áudio no receptor. Repetir invertendo quem transmite.
4. Desconectar e restaurar a rede; confirmar reconexão, retomada de mídia e permanência dos dados da sala.
5. Testar tela cheia, mini player, fechar pela bandeja e reabrir. Comparar código curto em redes distintas.

Esse ensaio depende do segundo computador e permanece pendente até os dois estarem disponíveis.
