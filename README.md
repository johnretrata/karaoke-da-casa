# Karaokasa

_Antes, Karaokê da Casa._

Karaokê para cantar em casa, com busca, fila e **mudança de tom** de -7 a +7.

## Baixar

### ➡️ [Baixar para Windows](https://github.com/johnretrata/karaoke-da-casa/raw/versoes/Instalar-Karaokasa.exe)

Windows 10 ou 11 de 64 bits. Abra o arquivo baixado e siga os passos. Se aparecer uma tela azul do Windows, clique em **Mais informações** e em **Executar assim mesmo**: ela aparece porque o instalador não tem assinatura digital.

### ➡️ [Baixar para Android](https://github.com/johnretrata/karaoke-da-casa/raw/versoes/Karaokasa.apk)

Android 8 ou mais novo. Abra o arquivo baixado e toque em **Instalar**. Se o celular pedir, permita instalar apps desta fonte.

Depois de instalado, o próprio programa avisa quando sai uma versão nova.

## O que há neste repositório

| Pasta | O que é |
|---|---|
| [`android`](android) | App para celular. Toca karaokês do YouTube e as músicas do seu PC |
| [`windows`](windows) | Programa para Windows. Toca karaokês do YouTube e as músicas da sua pasta |
| [`tv`](tv/LEIA-ME-TV.md) | Programa do PC que leva as suas músicas KAR e MIDI ao navegador da TV e ao celular |

## Fazer o instalador para Windows

Rode `instalador/montar_instalador.sh Instalar-Karaokasa.exe` no Linux, com o .NET SDK 8 e o [NSIS](https://nsis.sourceforge.io) 3.

## Bom saber

- Nenhuma música vem junto. O que não é seu toca do próprio YouTube, com os anúncios dele.
- Este projeto não tem ligação com o YouTube nem com o Google.

## Publicar uma versão do Android

1. Aumente `versionCode` e `versionName` em `android/app/build.gradle` e gere o arquivo assinado com a mesma chave de sempre. Sem ela, o Android recusa a atualização.
2. No ramo `versoes`, coloque o `.apk` e atualize `versoes.json` no mesmo envio, com o `codigo`, a `versao`, o endereço, o SHA-256 e as novidades. É esse arquivo que os aparelhos consultam.

## Publicar os programas do PC

`Karaoke.exe` e `KaraokeNaTV.exe` dividem a pasta `arquivos`, então saem sempre juntos. Ao abrir, eles leem `pc.txt` no ramo `versoes`, baixam só o que mudou e guardam o que foi trocado em `versoes-antigas`. A lista é assinada com a mesma chave do app.

1. Aumente `Pacote` em `comum/Atualizador.cs` e compile os dois programas.
2. Monte uma pasta como a do PC, com os dois programas e `arquivos`, sem músicas.
3. Rode `comum/publicar_pc.py` e envie o ramo `versoes`.

## Licença

Código próprio: [MIT](LICENSE). O material de terceiros mantém as licenças dele: veja [`windows`](windows/LICENCAS-DE-TERCEIROS.txt), [`android`](android/LICENCAS-DE-TERCEIROS.txt) e [`tv`](tv/LICENCAS-DE-TERCEIROS.txt).
