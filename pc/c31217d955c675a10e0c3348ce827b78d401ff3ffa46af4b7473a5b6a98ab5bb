# Karaokasa

Karaokê para Windows com músicas do YouTube e da sua própria pasta: busca, fila e **mudança de tom** na mesma tela.

## Abrir

Use o atalho criado pelo instalador ou dê dois cliques em `Karaoke.exe`. Não precisa mexer no Chrome.

Deixe `Karaoke.exe`, `Karaoke.exe.config` e a pasta `arquivos` sempre juntos. O programa usa o Microsoft Edge WebView2, que já costuma vir no Windows 10 e 11.

O programa não tem assinatura digital, então o Windows pode mostrar um aviso na primeira vez.

## Usar

Digite a música e clique na versão que quiser. O que você escolher durante uma música entra na fila.

| Tecla | O que faz |
|---|---|
| ↑ / ↓ | Tom mais agudo / mais grave, meio tom por vez (até 7) |
| Espaço | Pausar e continuar |
| Esc | Alternar entre a letra e a escolha de músicas |
| F11 | Tela cheia |

O tom escolhido fica guardado para cada música.

Nas músicas KAR, **Ajustar letra** faz a palavra acender mais cedo ou mais tarde. O normal é junto com o som, e a sua escolha fica guardada.

## Suas músicas

Para usar outra pasta, abra **Músicas do PC** e clique em **Mudar pasta de músicas**; a escolha vale também para o Karaokasa na TV, quando ele for aberto de novo. Se nenhuma foi escolhida, coloque os arquivos na pasta `REPO DE MUSICAS`, ao lado de `Karaoke.exe`. Pode usar subpastas. Elas aparecem na aba **Músicas do PC**, que tem a sua própria busca.

| Arquivo | O que acontece |
|---|---|
| MP4, M4V, WebM, MKV, MOV | Toca o vídeo (o MKV e o MOV dependem de como foram gravados) |
| MP3 + CDG com o mesmo nome | Toca a música e mostra a letra |
| KAR, MID, MIDI | Toca com instrumentos eletrônicos e mostra a letra, se o arquivo tiver. Leva alguns segundos para começar |
| MP3, M4A, OGG, OPUS, WAV, FLAC | Toca sem letra |
| ST3 e MK1 | Não toca: são formatos fechados de outros programas. O nome aparece em **Músicas do PC** e abre a busca no YouTube |
| ZIP, AVI, WMV e outros | Não toca. ZIP de MP3+CDG precisa ser extraído antes |

Em **Músicas do PC**, os botões separam as músicas por estilo, com as internacionais em uma lista própria. O estilo vem do artista no nome do arquivo e das pastas com "internacional" ou "gospel" no nome. A lista de artistas é `arquivos\tv\estilos.txt` e pode ser editada.

Alguns arquivos KAR trazem as palavras separadas por sílabas. O programa junta as sílabas com a lista `arquivos\tv\palavras.txt`.

O nome do arquivo é o nome que aparece na busca, por exemplo `Reginaldo Rossi - Garçom.mp4`. O programa só lê essa pasta: nunca muda nem apaga nada nela. Sem internet, ele abre só com essas músicas.

A escolha da pasta fica em `pasta-de-musicas.txt`, ao lado do programa. Por segurança, ela não pode ser um disco inteiro nem conter pastas pessoais ou do Windows: as páginas abertas no programa conseguem ler o que está nela.

## Conta do YouTube (opcional)

Quem tem YouTube Premium pode clicar em **Entrar na conta do YouTube**, na coluna da direita. A senha é digitada na página do Google e o programa não a vê nem guarda. A entrada fica salva neste computador até você clicar em **Sair da conta**. O Google pode recusar a entrada em programas como este.

## Bom saber

- Nenhuma música ou vídeo vem junto. O que não está na sua pasta toca do próprio YouTube, com os anúncios dele. A pasta de músicas fica fora do repositório.
- Fila e tons ficam só no seu computador, em `%LocalAppData%\KaraokeDaCasa`.
- Este projeto não tem ligação com o YouTube nem com o Google. Se o YouTube mudar o site, a busca ou a tela podem precisar de ajuste.
- As sugestões da tela inicial ficam em `arquivos\extensao\sugestoes.js`.

## Compilar

Com o .NET SDK 8 ou mais novo, rode `dotnet build -c Release` na pasta `codigo`. Coloque `Karaoke.exe` e `Karaoke.exe.config` ao lado de `arquivos`, e as DLLs do WebView2 dentro dela.

O som dos arquivos KAR sai de `arquivos\local\kar-som.js`; para refazê-lo, rode `npm install` e `npm run build` em `codigo\som`.

Licença MIT. Material de terceiros: Signalsmith Stretch (MIT), SpessaSynth (Apache 2.0), stb-vorbis (Apache 2.0), fflate (MIT), instrumentos GeneralUser GS (licença própria, uso e redistribuição livres) e Microsoft WebView2 (licença própria da Microsoft, que permite redistribuir); veja `LICENCAS-DE-TERCEIROS.txt`.
