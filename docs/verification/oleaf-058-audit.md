# OLeaf 0.5.8 — auditoria e música de abertura

Atualização 0.5.8 aplicada somente neste PC em 27/11/2026, após fechamento do OLeaf. Backup completo da aplicação 0.5.7 e do perfil, salas e dados preservados, atalhos mantidos. Sem instalador ou publicação. O perfil real não foi reiniciado.

## Mudanças

- Vinheta instrumental original de 7,4 s, estéreo 44,1 kHz, arquivoMP3 de 149465 bytes. Quatro notas em 0,28/0,46/0,64/0,82 s, convergência 1,62 s, melodia 2,4 s e resolução na floresta 6,42 s. Sem narração e sem amostras de músicas de terceiros. Receita reproduzível em scripts/render-oleaf-welcome.py.
- Reprodução segue o relógio da animação, sem atrasar a interface. Pular, ir ao tutorial, desmontar, desligar Sons ou ocultar/minimizar encerra e libera a mídia. Repetir começa sem sobreposição; movimento reduzido/desligado pula a abertura.
- WebRTC: conexão inesperadamente fechada não era elegível à recuperação. Agora o estado closed, inclusive notificado pelo SCTP, provoca a recriação somente daquele par. Saída intencional cancela timers e não ressuscita uma sessão antiga.
- DirectClient: verificações após awaits impedem reabrir a sessão ou criar consulta de salas 15 s depois de close(). Rejeições originais continuam propagadas.
- O ensaio de permissão de captura foi atualizado para a regra já existente: escolher uma janela força áudio específico daquela fonte mesmo com preferências antigas de filtro. Nenhuma mudança da política de captura.
- Interface 0.5.7 aprovada preservada: menus, temas, fundo, tutorial, enquadramento, overlays e layout.

## Verificações

| Parte | Resultado |
| --- | --- |
| Web | 506 passaram; 1 ignorado preexistente |
| Desktop | 92 passaram |
| Pacotes de protocolo/RTC | 101 passaram |
| Servidor, persistência, admissão e túneis nativos |48 passaram |
| Políticas do áudio nativo Windows |8 passaram |
| Contratos de versão/pacote |20 passaram |
| Tipos/build |Código web, desktop e pacotes conferidos; build local concluído |
| Interface real |34 verificações; nenhum erro do renderer |
| Vinheta real no Electron |11 verificações, incluindo reprodução sem gesto inicial e minimização nativa |
| React development StrictMode |6 verificações: inicialização dupla, mudança de Sons, desmonte e replay sem vazamento |
| Dois renderers/runtimes com perfis distintos |12 etapas aprovadas, exigindo recuperação automática sem fallback manual |
| Áudio Windows real por janela |Tom escolhido isolado do segundo processo; fechar fonte encerra captura |
| Permissão/captura Electron |Frame gerado recebido com 1 trilha de vídeo; áudio gerado com 1 trilha adicional |

O ensaio do candidato passou em convite curto de 8 caracteres, publicação/lookup no serviço público, presença com dois IDs, vídeo+áudio nos dois sentidos, parar/retomar, retorno com identidade e criação invertida. Após fechar uma RTCPeerConnection recebendo vídeo, a recuperação automática devolveu frames em 341 ms nesta execução; antes exigia intervenção manual após 12 s de espera. É uma medida local, não um prazo garantido na internet. O vídeo era um canvas animado e o áudio desse ensaio percorreu PCM IPC, AudioWorklet, Opus e o grafo receptor. Teste WASAPI separado usou somente dois processos próprios emitindo tons distintos.

## Desempenho e recursos

Na amostra isolada em repouso, com animações e sons desligados e sem captura, o candidato usou aproximadamente 344 MiB de memória privada somada dos processos próprios. CPU em uma janela curta de 3 s:0% de um núcleo. A base mediu 333 MiB e 0.9%. São amostras curtas com composição de processos variável; não demonstram ganho geral nem limite para uso real. A música é pré-renderizada: não mantém síntese de áudio, polling ou download depois da abertura. A correção de close elimina o polling órfão reproduzido nesta rodada.

## Pendências e limites

- Teste entre os dois PCs, em provedores/redes distintas, permanece preparado e pendente porque o amigo está indisponível. A queda de rede física, NAT dos provedores e reconexão após essa queda não foram comprovados pelos ensaios locais.
- Captura visual Windows de uma janela real/jogo, câmera/microfone físicos e percepção de áudio no PC remoto devem ser conferidos na sessão combinada. O teste de permissão capturou um frame gerado da própria janela de teste; não capturou a área de trabalho do usuário.
- Revisão independente concluída sem Critical/Important ou Minor pendente. Os dois apontamentos de evidência foram reforçados e passaram. Os testes não são garantia de ausência de qualquer bug em todo hardware/rede.
- Cópia local atualizada com o app fechado. Arquivos comparados ao candidato e smoke do executável instalado em perfil isolado aprovado. A sessão real permanece fechada, sem reinício automático.

## Artefatos

Evidências em outputs/oleaf-audit-058-validation no diretório deste chat. Vinheta: OLeaf-Welcome-original.mp3. Relatórios: audit-summary.json, connection-local.json, welcome-report.json, strict-welcome-report.json, ui-report.json, runtime-performance.json, window-audio.json e review-058.md.

O autoplay foi conferido em Electron 43.4.0; a API documenta no-user-gesture-required como padrão: https://www.electronjs.org/docs/latest/api/structures/web-preferences . O ensaio real, sem gesto inicial, confirma o comportamento usado no aplicativo.

A vinheta final usa um AudioBufferSourceNode, com decodificação única do arquivo local e latência de saída estimada pelo AudioContext. Na amostra nativa, a diferença estimada foi de -8.7 ms em relação à CSS. É uma leitura do relógio da saída, não uma medição por microfone do atraso total do dispositivo. Referência técnica: [Web Audio API](https://www.w3.org/TR/webaudio/#dom-audiocontext-outputlatency).

Instalação final conferida: 67 arquivos essenciais iguais ao candidato; 11 arquivos superiores de perfil preservados durante a cópia. Backup: C:\Users\DaviTuna\Documents\Codex\2026-11-23\https-github-com-ygorbetine-briks-releases\work\comunicador-vila\.risk\oleaf-local-before-058.

Conferência adicional após o smoke instalado: todos os 241 arquivos do perfil real permaneceram idênticos ao backup. O smoke usou somente seu perfil temporário e foi encerrado.
