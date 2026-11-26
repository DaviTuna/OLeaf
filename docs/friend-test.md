# Testar Vila Conexoes com um amigo

Pacote portatil para Windows 64 bits, sem instalador, Node ou Rust no computador do amigo.

Versao 0.1.1: corrige a recusa de permissao de tela no runtime Electron 43.4. Feche a versao anterior antes de abrir este pacote; abrir outro EXE enquanto ela esta ativa apenas retorna a janela antiga.

1. Envie o ZIP completo para seu amigo. Cada um extrai tudo em uma pasta propria; nao execute o EXE dentro do ZIP.
2. Abra **VilaConexoes.exe**. O arquivo `vila-pilot.json` precisa ficar ao lado dele.
3. Em **Configuracoes**, salve seu nome e confira **Conectado**.
4. Um de voces cria uma sala e envia o codigo mostrado em **Convidar**. O outro usa **Entrar com codigo**.
5. Confiram os dois participantes. Quem vai transmitir escolhe **Compartilhar tela**, janela/monitor e audio. Nao ha microfone.
6. A outra pessoa acompanha a tela recebida. Clique **Ouvir audio** para liberar a reproducao; ela comeca silenciada. Se os dois compartilharem, use **Acompanhar** para escolher a tela.
7. Testem parar, trocar fonte/audio, sair/entrar e uma breve perda de internet. Em caso de falha, usem **Reconectar transmissao** e abram **Diagnostico da conexao**. Enviem o texto do erro e digam em qual passo ocorreu.

## Durante este primeiro teste

- O servidor de sinalizacao fica neste PC. Ele precisa permanecer ligado e conectado. O aplicativo de quem transmite tambem precisa permanecer aberto.
- O endereco temporario deixa de funcionar quando o tunel for encerrado. Reiniciar o tunel gera outro endereco; nesse caso, distribua novamente o `vila-pilot.json` atualizado para ambos.
- Salas e presenca ficam na memoria do servidor. Reiniciar o servidor apaga as salas. O nome e a identidade de retomada ficam no perfil local do aplicativo.
- Tela/audio seguem por WebRTC P2P quando a rede permite e usam o TURN Metered como alternativa quando a rota direta falha. O relay foi validado com dois peers, video gerado e dados, exigindo candidatos relay nos dois lados. O painel ofereceu um trial gratuito de 500 MB, sem cartao. A cota e compartilhada pelo teste e pode se esgotar; nao ha plano pago contratado.
- O pacote inclui uma chave de acesso deste teste. Compartilhe somente com os participantes convidados; nao publique o ZIP ou o arquivo de configuracao.
- Esta primeira entrega nao tem assinatura de codigo ou atualizacao automatica.

## Atualizacao da conexao em 24/11/2026

O tunel temporario anterior foi encerrado junto dos processos da sessao anterior. O pacote completo e o arquivo vila-pilot.json desta entrega ja apontam para o novo tunel com TURN ativo. Quem tem uma copia anterior do aplicativo pode substituir apenas vila-pilot.json ao lado de VilaConexoes.exe, com o aplicativo fechado, e abrir novamente. Os dois participantes precisam usar a mesma configuracao atualizada. Nenhuma credencial administrativa do Metered precisa ser enviada ao amigo.

## Para quem hospeda a sinalizacao

No codigo-fonte, `pilot/Start-Pilot.ps1` inicia/reutiliza somente os processos verificados deste teste. `pilot/Start-Pilot.ps1 -Stop` encerra esses processos. O tunel expoe apenas health e WebSocket autenticado; nao expoe pastas, captura ou a interface de desenvolvimento.

Para gerar novamente o pacote: instalar as dependencias fixadas, compilar o helper Rust em release, executar `pnpm build:web`, iniciar a sinalizacao e executar `pilot/Build-Portable.ps1`. A pasta e portatil e deve ser compactada inteira. O codigo correspondente e incluido em `Codigo-fonte.zip`, com as licencas dos projetos utilizados.
