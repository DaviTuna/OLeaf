# OLeaf 0.5.8 — música de abertura e confiabilidade

> Execução local autorizada pelo usuário. Aplicar planejamento, depuração por causa, testes de regressão e verificação antes de concluir. Preservar a interface 0.5.7 aprovada e trabalhar no worktree já existente. Sem commit, push, instalador ou distribuição.

**Objetivo:** integrar uma vinheta instrumental original de 7,4 segundos à abertura e auditar o caminho de salas, código curto, captura, áudio e recuperação. Não declarar validação entre redes distintas sem o PC do amigo.

**Arquitetura:** áudio pré-renderizado local, sem serviço pago, voz, rede ou síntese contínua em execução. Controlador pequeno gerencia a reprodução e o encerramento junto ao componente FirstUse. Corrigir problemas de conexão somente após reprodução e teste que falha antes da alteração.

## Restrições

- Quatro notas em 0,28/0,46/0,64/0,82 s, subida na convergência, melodia na formação/deslocamento da logo e resolução na floresta em 6,42–7,4 s.
- Respeitar sons desligados; pular, desmontar, ocultar a janela ou chegar ao tutorial encerra o áudio. Abertura reduzida/desligada não dispara áudio órfão. Replay reinicia sem sobreposição.
- Não reutilizar gravações ou melodias das músicas citadas como referência. Sem voz de Welcome ou do tutorial.
- Não reinstalar dependências, alterar firewall, encerrar app do usuário nem mexer no perfil real durante os testes. Manter recursos temporários identificados e removê-los ao concluir.
- Atualização apenas local, com app fechado, backup e conferência de hashes. Se estiver aberto, deixar candidato preparado até o encerramento; não finalizar o app automaticamente.

## Música

- [x] Criar teste do ciclo de reprodução: mute, sincronização, falha de autoplay, skip, desmonte e limite de duração.
- [x] Gerar vinheta original por síntese offline e rever forma de onda, pico, começo/final, duração e codificação. Renderizar arquivo estéreo pequeno para o pacote e entregar prévia audível.
- [x] Integrar controlador em `FirstUse.tsx`, repassar `preferences.sounds` de `PreviewApp.tsx`; desligar de imediato ao sair da abertura. Não colocar player visível na interface aprovada.
- [x] Verificar em Electron real que a reprodução ocorre na abertura sem gesto inicial, não invade o tutorial, não continua em segundo plano, e respeita configuração de sons.

## Auditoria e correções

- [x] Conferir baseline de testes usando um harness que autoriza apenas os diretórios reais das dependências já compartilhadas pelo worktree; registrar falhas preexistentes sem ocultá-las.
- [x] Rastrear e corrigir a falha de recuperação automática observada no ensaio 0.5.6; teste antes/depois, sem ampliar timeouts para mascarar o problema.
- [x] Auditar criação/edição/exclusão, persistência, convite curto inválido/offline, identidade, saída e reentrada, fontes/áudio e encerramento de recursos.
- [x] Executar testes unitários web/desktop/RTC/backend e typecheck/build em lotes compatíveis com a RAM. Registrar avisos ou pendências reais.
- [x] Repetir o ensaio com dois renderers e dois runtimes locais: publicação/lookup pelo serviço público, vídeo/áudio nos dois sentidos, assistir/parar, interrupção de mídia, recuperação e reabertura com identidade.
- [x] Conferir desempenho em repouso e durante menus/transmissão, e que a vinheta não mantém player/timer/trabalho após a abertura.

## Entrega local e continuidade

- [x] Preparar candidato 0.5.8 sem instalador e testar executável em perfil temporário separado.
- [x] Aplicar somente após o fechamento do app, verificar arquivos instalados e executar smoke isolado da cópia instalada.
- [x] Sincronizar somente arquivos alterados desde o baseline; recusar divergências do usuário e preservar fonte e perfil anteriores.
- [x] Atualizar escopo, evidências, limitações e roteiro dos dois PCs. O teste físico de captura/áudio Windows e WAN com amigo continua pendente se o segundo PC permanecer indisponível.

## Baseline

O comando pnpm tentou instalar devido às junctions de node_modules e foi recusado pelo próprio pnpm. Nenhuma dependência foi removida. Execução direta do Vitest revelou duas suites com erro `Denied ID ...rnnoise... ?url`, causado por diretório real fora da raiz do worktree; 474 testes passaram e 16 ficaram sem execução/ignorados nessa tentativa. Será corrigido o harness, sem mudar o produto para contornar o ensaio.

## Evidência da rodada

699 testes unitários aprovados (506 web, 92 desktop, 101 pacotes), um ignorado preexistente; 48 testes de backend, 8 de políticas do áudio Windows e 20 contratos de versão/pacote aprovados. Tipos de todo o código conferidos. Há 34 verificações de UI, 11 da vinheta real, 6 em React development StrictMode e 12 etapas de duas instâncias, com recuperação automática em 341 ms na execução final. Teste WASAPI isolou dois processos e encerrou captura ao fechar a fonte. Revisão independente sem apontamentos pendentes. Detalhes e limitações em docs/verification/oleaf-058-audit.md.

Atualização instalada e conferida com OLeaf fechado, backup completo e fonte sincronizada com proteção contra divergências. Nenhum processo do usuário foi encerrado, nenhum instalador foi executado e o perfil real não foi alterado pelos ensaios. O teste com o amigo em outra rede permanece pendente.
