#!/bin/bash
# Faz em $1 o instalador do Karaokasa. Precisa do .NET SDK 8 e do NSIS 3 (apt install nsis).
set -e
aqui=$(cd "$(dirname "$0")" && pwd); raiz=$(dirname "$aqui")
[ -n "$1" ] || { echo "Dê o nome do arquivo de saída"; exit 1; }
saida=$(realpath "$1"); tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
bash "$raiz/comum/montar_pc.sh" "$tmp/pacote"
versao=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' "$raiz/windows/codigo/Karaoke.csproj")
# Só os programas e "arquivos" são do instalador; o que mais houver na pasta não é apagado na remoção.
(cd "$tmp/pacote" && for f in *; do [ -d "$f" ] && echo "RMDir /r \"\$INSTDIR\\$f\"" || echo "Delete \"\$INSTDIR\\$f\""; done) > "$tmp/lista.nsh"
(cd "$tmp/pacote" && for f in *; do echo "!insertmacro Ocupa \"$f\""; done) > "$tmp/nomes.nsh"
makensis -V2 -INPUTCHARSET UTF8 "-DPACOTE=$tmp/pacote" "-DPACOTE_FONTE=$raiz" "-DLISTA=$tmp/lista.nsh" "-DNOMES=$tmp/nomes.nsh" "-DVERSAO=$versao" "-DSAIDA=$saida" "$aqui/karaokasa.nsi"
