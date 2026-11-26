# Ocultar miniaturas próprias

Pedido: ocultar a pequena prévia própria no canto enquanto assiste ao amigo e poder recuperá-la sem parar sua transmissão.

- [x] Causa: CallView sempre renderiza todas as outras transmissões na strip, incluindo as locais.
- [x] Preferência showSelfPreview, padrão true, gravada pelo mecanismo existente de preferências; sem alterar streams/captura/visão em grade.
- [x] Botão de ocultar sobre a miniatura própria. Controles de botão e foco separados, sem botão aninhado.
- [x] Restaurar pelo menu do vídeo e por Configurações. Ocultar apenas miniaturas locais da strip, preservando as de outras pessoas.
- [x] Testes vermelho/verde de persistência e integração com uma transmissão remota real de fixture: foco, ocultar, restaurar e captura original viva.
- [x] Typecheck, build, revisão focada e pacote0.3.11, atualização com backup sem reiniciar usuário/serviço, ZIP conferido.
