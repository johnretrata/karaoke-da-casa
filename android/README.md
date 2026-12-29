# Karaokasa para Android

App para celular com Android 8 ou mais novo. Abre o YouTube com a tela do karaokê por cima: busca, fila e mudança de tom de -7 a +7. Versão 0.8.0. Durante um vídeo, "Escolher música" divide a tela: o vídeo continua à vista ao lado da lista.

"Convidar com QR code", na aba YouTube, deixa outros celulares do mesmo Wi-Fi colocarem músicas na fila e mandarem emojis para a tela. Quem já tem o app pode entrar por ele, pelo botão "Abrir no app Karaokasa" da página do convite. O próprio app recebe os convidados (`Festa.java`), sem o PC, e só depois de alguém tocar no botão; nas 12 horas seguintes, volta a receber sozinho ao abrir.

O botão "Músicas do PC" abre, pela rede de casa, as músicas que o programa Karaokasa na TV (Windows) oferece. O app procura o PC sozinho, na rede local, e guarda o endereço do ZeroTier para usar fora de casa. Aceita também o endereço digitado.

O app não baixa vídeos, não bloqueia anúncios e não guarda senhas. A fila e os tons ficam só no aparelho.

Ao abrir, o app procura uma versão nova neste repositório (`versoes.json`, no ramo `versoes`) e oferece para instalar. Dá para procurar também pelo botão no fim da lista. O Android só aceita a atualização se ela tiver a mesma assinatura do app instalado.

## Como gerar

Com o Java 17 ou mais novo e as ferramentas do Android (plataforma 35): `gradle assembleDebug`. Para assinar a versão final, defina `KARAOKE_CHAVE` (arquivo .jks) e `KARAOKE_SENHA`, e rode `gradle assembleRelease`. A chave não faz parte do código.

## Licenças

Código próprio: MIT. Terceiros: Signalsmith Stretch (MIT, `assets/stretch.js`) e AndroidX WebKit (Apache 2.0).

Os arquivos `tom.js`, `cdg.js`, `sugestoes.js` e `stretch.js` são os mesmos do programa para Windows, sem alteração; `karaoke.js` só tem a mais o gancho `CONVIDADOS`. `palco.js`, `convidado.html` e `convidado.js` são cópias idênticas dos de `tv/arquivos/tv`. O que é só do Android está em `chrome.js`, `android.js`, `convidados.js`, `pc.js`, `abre.js` e `fecha.js`.
