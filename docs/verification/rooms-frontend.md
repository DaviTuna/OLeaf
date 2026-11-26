# Fluxo local de salas

Implementado em 23/11/2026 para completar a interface antes da integracao do backend.

## Comportamento

1. Primeira abertura sem salas artificiais: criar ou entrar com codigo.
2. Criar valida e salva nome, descricao, tipo e capacidade; gera ID/codigo estaveis e entra automaticamente.
3. Cards selecionam detalhes; barra lateral e Entrar na sala entram. O indicador de sala atual acompanha a sessao, independentemente do card consultado.
4. Convidar exibe XXXX-XXXX, permite copiar e oferece selecao manual se a permissao de clipboard falhar. Entrar aceita codigo com letras minusculas, espacos e hifen.
5. Editar preserva identidade e convite; somente o criador pode editar/excluir no servico local. Excluir exige confirmacao e lida com a ultima sala.
6. Sair preserva a sala salva. Trocar durante uma captura pede confirmacao; uma entrada recusada nao encerra a captura atual.
7. Estado de carregamento, erro com nova tentativa, busca vazia, salvamento e validacao possuem retorno visivel. Operacoes duplicadas sao bloqueadas.

Os metadados ficam em `vila.connections.rooms.v1`, no mesmo perfil/origem. Presenca e captura nao sao persistidas. O convite so encontra salas deste dispositivo nesta etapa. A capacidade e configuravel, mas sua aplicacao entre varios usuarios depende do backend.

## Estrutura para o backend

- `rooms.ts`: entidades, validacao e contrato assincrono `RoomService`.
- `local-room-service.ts`: persistencia local substituivel por um adaptador remoto.
- `room-controller.ts`: snapshot imutavel, operacoes atomicas e erros propagados aos formularios.
- `RoomDialogs.tsx`, `RoomsView.tsx`, `CallView.tsx`: telas e estados reutilizaveis com o servico remoto.

O backend devera fornecer identidade autenticada, autorizar as alteracoes, resolver convites em outros PCs, controlar capacidade/transicao de sala de forma atomica, publicar eventos de presenca e conectar os streams reais. O codigo local nao representa uma implementacao de seguranca ou de presenca remota.

## Verificacao sem controlar o computador

Os testes de servico/controller cobrem persistencia apos reabertura, criacao/entrada atomica, nomes duplicados, validacao, codigo, edicao, saida, exclusao da ultima sala, erro de armazenamento, dados corrompidos, captura preservada em falhas, operacoes concorrentes e autorizacao por proprietario.

Os testes de componentes renderizam HTML em memoria, sem navegador. Cobrem estado vazio, carregamento/erro, sala atual, acoes por proprietario, formulario e convite. Typecheck do workspace, suite automatizada e build web sao executados separadamente.

Resultados desta entrega: 309 testes do workspace aprovados (23 desktop, 7 protocolo, 69 RTC, 210 web), incluindo 13 testes de salas e 5 de componentes. Depois dos ajustes da revisao, os 27 testes focados de salas/componentes/captura e os 5 testes de permissoes de captura passaram novamente. Typecheck dos seis projetos e build web aprovados. O build mantem o aviso preexistente de chunk vazio `vendor-supabase`.

Nenhuma janela do usuario foi aberta, focada, reiniciada ou automatizada nesta etapa. As animacoes e o funcionamento visual integrado desta alteracao ainda exigem o teste manual do usuario.
