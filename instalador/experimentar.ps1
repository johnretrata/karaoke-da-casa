# Usado pelo GitHub em um Windows descartável. Não rode no seu PC: instala e remove o Karaokasa.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Só para o GitHub Actions' }
function Conferir($nome, $certo) { if ($certo) { "OK    $nome" } else { throw "FALHOU $nome" } }
function Instalar($opcoes) { (Start-Process "$PWD\Instalar-Karaokasa.exe" -ArgumentList "/S $opcoes" -Wait -PassThru).ExitCode }
function Fotografar($nome) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $t = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object Drawing.Bitmap $t.Width, $t.Height
  try { [Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size); $b.Save("$PWD\$nome.png") } catch { "sem foto: $_" }
}
$app = "$env:LOCALAPPDATA\Programs\Karaokasa"; $musicas = 'C:\Músicas do João'
$atalhos = "$([Environment]::GetFolderPath('Desktop'))\Karaokasa.lnk", "$([Environment]::GetFolderPath('Programs'))\Karaokasa\Karaokasa na TV.lnk"

foreach ($p in 'C:\', $env:USERPROFILE, "$env:USERPROFILE\Downloads", $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramData, "$env:WINDIR\Media", "$env:SystemDrive\PROGRA~1", "$env:PUBLIC\..", "$app\arquivos\musicas", "$app\versoes-antigas", "$env:LOCALAPPDATA\KaraokeDaCasa\m", "$env:LOCALAPPDATA\KaraokeNaTV") {
  Conferir "recusa $p" ((Instalar "/MUSICAS=`"$p`"") -eq 3 -and -not (Test-Path "$app\Karaoke.exe"))
}
# Pasta que já é da pessoa: recusa e não mexe em nada.
$dela = 'C:\Pasta dela'
New-Item -ItemType Directory "$dela\arquivos" | Out-Null
Set-Content "$dela\arquivos\carta.txt" 'minha'; Set-Content "$dela\README.md" 'meu'
Conferir 'recusa a pasta que já tem arquivos da pessoa' ((Instalar "/MUSICAS=`"$musicas`" /D=$dela") -eq 3)
Conferir 'e deixa tudo como estava' ((Get-ChildItem $dela -Recurse -File).Count -eq 2 -and (Get-Content "$dela\README.md") -eq 'meu')
New-Item -ItemType Directory -Force "$musicas\Internacionais" | Out-Null
Set-Content "$musicas\Internacionais\A-ha - Take On Me.kar" 'x'
Conferir 'instala' ((Instalar "/MUSICAS=`"$musicas`"") -eq 0)
Conferir 'atalhos' (-not ($atalhos | Where-Object { -not (Test-Path $_) }))
Conferir 'aparece em Aplicativos instalados' (Test-Path HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Karaokasa)
Conferir 'instalar de novo mantém a pasta' ((Instalar '') -eq 0 -and (Get-Content "$app\pasta-de-musicas.txt" -Encoding unicode) -eq $musicas)

$tv = Start-Process "$app\KaraokeNaTV.exe" -PassThru
$registro = "$env:LOCALAPPDATA\KaraokeNaTV\registro.txt"
foreach ($i in 1..30) { Start-Sleep 1; if ((Test-Path $registro) -and (Select-String 'estilos:' $registro -Quiet)) { break } }
Fotografar tv
if (Test-Path $registro) { Get-Content $registro -Encoding utf8 }
Conferir 'Karaokasa na TV lê a pasta escolhida' (Select-String 'Internacional 1' $registro -Quiet)

# Minimizada, a janela fica só no ícone perto do relógio; abrir o programa de novo traz a mesma janela de volta.
Add-Type -Namespace Win -Name Janela -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
$tv.Refresh(); $h = $tv.MainWindowHandle
[Win.Janela]::ShowWindow($h, 6) | Out-Null; Start-Sleep 3; Fotografar tv-minimizada
Conferir 'Karaokasa na TV minimiza e continua aberto' ([Win.Janela]::IsIconic($h) -and -not $tv.HasExited)
Conferir 'sem erro na barra de tarefas' (-not (Select-String 'barra de tarefas:' $registro -Quiet))
$outra = Start-Process "$app\KaraokeNaTV.exe" -PassThru
Conferir 'abrir de novo não abre outra cópia' ($outra.WaitForExit(10000))
Start-Sleep 2; Fotografar tv-reaberta
Conferir 'e traz a janela de volta' (-not [Win.Janela]::IsIconic($h) -and -not $tv.HasExited)

# Como administrador, o WebView2 só aceita esta opção pelo registro.
New-Item -Force HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments | New-ItemProperty -Name Karaoke.exe -Value '--remote-debugging-port=9333' | Out-Null
$pc = Start-Process "$app\Karaoke.exe" -PassThru
Start-Sleep 20
$pc.Refresh(); Fotografar pc
"janela: $($pc.MainWindowTitle)"
Conferir 'Karaokasa abre com o WebView2' (-not $pc.HasExited -and (Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object CommandLine -Match 'KaraokeDaCasa'))
# Pede a lista de músicas pelo mesmo caminho que a tela do karaokê usa.
$js = "new Promise(r => { addEventListener('karaoke-musicas', e => r(e.detail)); dispatchEvent(new CustomEvent('karaoke-pedir', { detail: 'musicas' })); setTimeout(() => r('sem resposta'), 15000); })"
$pagina = (Invoke-RestMethod http://127.0.0.1:9333/json) | Where-Object type -EQ page | Select-Object -First 1
"página: $($pagina.url)"
$ws = [Net.WebSockets.ClientWebSocket]::new(); $nada = [Threading.CancellationToken]::None
$ws.ConnectAsync($pagina.webSocketDebuggerUrl, $nada).Wait()
$pedido = @{ id = 1; method = 'Runtime.evaluate'; params = @{ expression = $js; awaitPromise = $true; returnByValue = $true } } | ConvertTo-Json -Compress
$ws.SendAsync([ArraySegment[byte]]::new([Text.Encoding]::UTF8.GetBytes($pedido)), [Net.WebSockets.WebSocketMessageType]::Text, $true, $nada).Wait()
$b = [byte[]]::new(65536); $n = $ws.ReceiveAsync([ArraySegment[byte]]::new($b), $nada).Result.Count
$resposta = [Text.Encoding]::UTF8.GetString($b, 0, $n); $resposta
Conferir 'Karaokasa lê a pasta escolhida' ($resposta -match 'Take On Me\.kar')
Conferir 'não instala com o programa aberto' ((Instalar '') -eq 2)
$tv, $pc | ForEach-Object { $_.CloseMainWindow() | Out-Null; if (-not $_.WaitForExit(10000)) { $_.Kill() } }
Start-Sleep 3

Conferir 'com o programa instalado, recusa músicas dentro de arquivos' ((Instalar "/MUSICAS=`"$app\arquivos\musicas`"") -eq 3)
Set-Content "$app\meu.txt" 'fica'
Start-Process "$app\Desinstalar.exe" -ArgumentList '/S' -Wait
foreach ($i in 1..15) { if (Test-Path "$app\arquivos") { Start-Sleep 1 } }
Start-Sleep 2
Conferir 'remove só o que é do programa' ((Get-ChildItem $app -Name) -eq 'meu.txt')
Conferir 'as músicas ficam' (Test-Path "$musicas\Internacionais\A-ha - Take On Me.kar")
Conferir 'atalhos saem' (-not ($atalhos | Where-Object { Test-Path $_ }))
# O que sobrou na pasta não atrapalha instalar de novo, e continua lá depois de remover outra vez.
Conferir 'instala de novo ao lado do que é da pessoa' ((Instalar "/MUSICAS=`"$musicas`"") -eq 0)
Start-Process "$app\Desinstalar.exe" -ArgumentList '/S' -Wait
foreach ($i in 1..15) { if (Test-Path "$app\arquivos") { Start-Sleep 1 } }
Start-Sleep 2
Conferir 'e o arquivo da pessoa continua lá' ((Get-ChildItem $app -Name) -eq 'meu.txt' -and (Get-Content "$app\meu.txt") -eq 'fica')
