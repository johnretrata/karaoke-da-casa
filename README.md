# Karaokê da Casa

Karaokê para cantar em casa, com busca, fila e **mudança de tom** de -7 a +7.

| Pasta | O que é |
|---|---|
| [`android`](android) | App para celular. Toca karaokês do YouTube e as músicas do seu PC |
| [`windows`](windows) | Programa para Windows. Toca karaokês do YouTube e as músicas da sua pasta |
| [`tv`](tv/LEIA-ME-TV.md) | Programa do PC que leva as suas músicas KAR e MIDI ao navegador da TV e ao celular |

## Instalar no Android

Baixe o arquivo `.apk` mais novo no [ramo `versoes`](https://github.com/johnretrata/karaoke-da-casa/tree/versoes) e abra no celular (Android 8 ou mais novo). A partir da versão 0.4.0, o próprio app avisa quando sai uma versão nova e instala.

## Bom saber

- Nenhuma música vem junto. O que não é seu toca do próprio YouTube, com os anúncios dele.
- Este projeto não tem ligação com o YouTube nem com o Google.

## Publicar uma versão do Android

1. Aumente `versionCode` e `versionName` em `android/app/build.gradle` e gere o arquivo assinado com a mesma chave de sempre. Sem ela, o Android recusa a atualização.
2. No ramo `versoes`, coloque o `.apk` e atualize `versoes.json` no mesmo envio, com o `codigo`, a `versao`, o endereço, o SHA-256 e as novidades. É esse arquivo que os aparelhos consultam.

## Licença

Código próprio: [MIT](LICENSE). O material de terceiros mantém as licenças dele: veja [`windows`](windows/LICENCAS-DE-TERCEIROS.txt), [`android`](android/LICENCAS-DE-TERCEIROS.txt) e [`tv`](tv/LICENCAS-DE-TERCEIROS.txt).
