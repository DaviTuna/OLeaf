# OLeaf 1.0 — verificação do instalador offline

Data: 27/11/2026. Windows x64 deste PC; diretórios, perfis e integração de shell de teste isolados. A instalação real 0.5.8 não foi substituída e nenhum processo do usuário foi encerrado. Nenhuma publicação foi feita.

## Artefato

- `OLeaf-Setup-1.0.0-x64.exe`: **87.160.862 bytes** (87,16 MB / 83,12 MiB).
- SHA-256: `e6dafa7a06fd068c8b70f03f1a2732666490e32907d26b3d7cd601c9aec17f9d`.
- Payload LZMA2: 86.231.518 bytes. Arquivos instalados: aproximadamente 324 MB.
- Fonte correspondente em `OLeaf-1.0.0-Codigo-fonte.zip`, separado do Setup. Licenças e instruções de acesso preservadas.
- Host nativo WPF/.NET Framework do Windows; sem WebView, segundo Electron ou downloads na instalação. Extrator oficial 7zr 26.06 sem modificações, compactado como recurso; fonte original incluído no ZIP separado.
- Somente locales pt-BR e en-US. Codecs, áudio nativo, aceleração gráfica, fallback de GPU, oito ambientes e demais recursos do app mantidos.

## Evidências executadas

| Verificação | Resultado |
|---|---:|
| Aplicativo web / desktop / pacotes | 506 + 92 + 101 aprovados; 1 teste já ignorado |
| TypeScript de todas as fontes | aprovado |
| Políticas de áudio Windows em Rust | 8 aprovados |
| Contratos de release, envelope, servidor local e IPC | 48 aprovados |
| Núcleo C# transacional | 37 aprovados |
| Registro e atalhos reais em escopo próprio | 12 aprovados |
| Janela WPF real: movimento, hover, opções, tamanho compacto, progresso, conclusão e cancelamento | 11 aprovados |
| Limpeza do stub: remoção normal e preservação após substituição | 2 aprovados |
| Desinstalador instalado: modo padrão e fechamento sem remover | aprovado |
| Setup final: instalação, reinstalação, atualização real 0.5.8, app aberto, seis corrupções, remoção e preservação | 21 aprovados |
| Integridade do conteúdo extraído | 101 arquivos conferidos; integridade do manifesto conferida por SHA-256 |
| Executável instalado pelo Setup: primeiro uso, nome, sala salva e quatro temas | aprovado |

O teste final recusou bytes, comprimento, offset, hash, assinatura e truncamento alterados antes de substituir o app. A atualização recusou o app em execução sem encerrá-lo. O desinstalador silencioso aguardou a operação e propagou corretamente um arquivo bloqueado; após liberação removeu o aplicativo, mantendo arquivo pessoal e dados de perfil.

Foram corrigidas colisão com arquivo pessoal, limpeza de backup somente leitura, modo inicial e retorno do desinstalador, tratamento de falhas em atalhos após remoção, capitalização de flags e limpeza do próprio stub sem depender de módulos opcionais do PowerShell. A revisão independente terminou sem achados críticos ou importantes pendentes.

Os testes medem o fluxo local, não garantem ausência universal de bugs nem uma taxa de quadros em todo computador. Não foi usada uma VM Windows limpa. O teste entre este PC e o do amigo, em redes reais, continua preparado e pendente da disponibilidade do segundo PC. Instalador sem assinatura digital comercial; nenhum certificado foi comprado ou serviço pago contratado.
