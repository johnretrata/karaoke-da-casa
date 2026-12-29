# Karaokasa na TV

Toca no navegador da TV e no celular as músicas KAR e MIDI da `REPO DE MUSICAS`, com letra e mudança de tom.

Abra `KaraokeNaTV.exe` no PC e digite na TV o endereço que aparece. Em casa, a TV ou o celular precisa estar na mesma rede do PC. Fora de casa, funciona por uma rede particular como o ZeroTier, no endereço que a janela mostra. Deixe o programa aberto enquanto canta. Ao minimizar, ele sai da barra de tarefas e fica como um ícone perto do relógio: clique nele para reabrir, ou com o botão direito para sair.

- Convidados: a tela mostra um QR code. Quem estiver no mesmo Wi-Fi aponta a câmera, escolhe músicas para a fila e manda reações, que sobem pelos lados da tela. Cada tela tem a sua sala (`codigo-tv/Sala.cs`, `arquivos/tv/palco.js`, `convidado.html` e `convidado.js`). A fila fica guardada no aparelho por 6 horas, mesmo que a página recarregue.
- O PC prepara o som em cada tom, transpondo as notas; a TV só toca. Os tons vizinhos e a próxima da fila são preparados durante a música.
- **Ajustes** adianta ou atrasa a letra (o normal é junto com o som) e escolhe a qualidade do som: Alta (WAV, uns 10 MB por minuto), Leve (Opus a 160 kbps, pouco mais de 1 MB por minuto) ou Automática (Alta em casa, Leve fora). Quem comprime é o codificador do próprio WebView2; nenhum outro foi incluído.
- Cada tópico traz as sugestões e, em seguida, todas as músicas da pasta daquele estilo. O estilo vem do artista, pela lista de `arquivos/tv/estilos.txt`, que pode ser editada. As pastas com "internacional" ou "gospel" no nome também contam.
- O botão **YouTube** busca e toca vídeos do YouTube no player do próprio site, com os anúncios dele e sem mudança de tom: o navegador não deixa mexer no som. Muitos vídeos de música só tocam dentro de um site público; por isso, quando o YouTube recusa um vídeo na página da TV, ela tenta pela página `docs/video.html`, publicada no GitHub Pages, e depois em outra versão da mesma busca. Os da pasta e os do YouTube usam a mesma fila.
- Vários aparelhos podem usar ao mesmo tempo, cada um com a sua música, tom e fila.
- `KaraokeNaTV.exe` fica ao lado de `Karaoke.exe` e usa a mesma pasta `arquivos`. Só lê a `REPO DE MUSICAS` ou a pasta escolhida no instalador.
- Só endereços de rede particular são atendidos. Os sons preparados ficam em `%LocalAppData%\KaraokeNaTV` e são apagados ao fechar. O registro de erros e do desempenho da TV fica no mesmo lugar, em `registro.txt`.

Compilar: `dotnet build -c Release` em `codigo-tv`; o som, `npm install` e `npm run build` em `codigo-tv/som`.

Alguns arquivos KAR trazem as sílabas soltas ("co ra ção"). O programa junta de novo com a ajuda de `arquivos/tv/palavras.txt`, lista de frequência de palavras tirada do [wordfreq](https://github.com/rspeer/wordfreq) 3.1.1, de Robyn Speer, com cortes nossos, sob a licença [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Só esse arquivo tem essa licença.
