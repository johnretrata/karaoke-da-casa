#!/bin/bash
# Compila os dois programas e monta em $1 a pasta que vai para o PC, sem músicas.
set -e
raiz=$(cd "$(dirname "$0")/.." && pwd); saida=$1
[ -n "$saida" ] && [ ! -e "$saida" ] || { echo "Dê o nome de uma pasta que ainda não existe"; exit 1; }
for d in windows/codigo tv/codigo-tv; do (cd "$raiz/$d" && dotnet build -c Release -v q --nologo); done
mkdir -p "$saida"
cp -r "$raiz/windows/arquivos" "$raiz/tv/arquivos" "$saida/"
cp "$raiz"/windows/codigo/bin/Release/net48/Karaoke.exe{,.config} "$raiz"/tv/codigo-tv/bin/Release/net48/KaraokeNaTV.exe{,.config} "$saida/"
cp "$raiz"/windows/{README.md,LICENSE,LICENCAS-DE-TERCEIROS.txt} "$raiz/tv/LEIA-ME-TV.md" "$saida/"
sdk=$(find ~/.nuget/packages/microsoft.web.webview2/1.0.4443.33 -maxdepth 0)
cp "$sdk"/lib/net462/Microsoft.Web.WebView2.{Core,WinForms}.dll "$sdk/runtimes/win-x64/native/WebView2Loader.dll" "$saida/arquivos/"
