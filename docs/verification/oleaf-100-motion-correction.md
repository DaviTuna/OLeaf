# Correção da abertura e da captura — 27/11/2026

O vídeo entregue estava em CFR 30 FPS, mas o capturador síncrono no dispatcher WPF gerou 65 amostras em cerca de sete segundos: 9,2 capturas/s, pausas de até 591 ms e somente três imagens diferentes no segundo central da expansão. Exportar quadros repetidos ocultou a baixa cadência.

A medição adicional também encontrou altura presa em 275 px enquanto a largura crescia. O erro máximo entre as dimensões interpoladas foi de 358 px. Os testes anteriores olhavam principalmente largura e conclusão, deixando escapar esse defeito.

A revisão usa uma atualização nativa atômica dos quatro limites, agendada entre renderizações. Modificar o HWND dentro do evento Rendering impedia a apresentação da superfície ampliada; usar somente DispatcherTimer também não sustentou a cadência desejada. O agendamento sincronizado com renderização, executado depois do callback, passou a medir mais de 50 mudanças reais de tamanho/s no protótipo.

O capturador agora trabalha em outra thread, inclui superfícies em camadas, usa um fundo neutro próprio e mascara a janela antes de codificar. A validação passa a exigir captura real, mudança de tamanho, pintura da área ampliada e quadros diferentes no MP4, além do alinhamento de largura/altura. Relatórios do EXE final devem identificar seu hash; os números de protótipo não substituem esse ensaio.

O controlador encerra a interpolação antiga quando monitor/DPI mudam, conclui no monitor atual e possui fallback estático em falha da operação nativa. Fechamento e minimização são exercitados pelo teste visual. Não foram alteradas a transação de instalação nem a limpeza de dados.
