using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Programa
{
    [STAThread]
    static void Main()
    {
        using (var vez = new Mutex(true, "KaraokeDaCasa", out bool primeiro))
        {
            if (!primeiro && !Atualizador.EsperarAntigo(vez)) return; // já está aberto
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Janela());
        }
    }
}

// Janela com o Edge WebView2 (já vem no Windows) mostrando o YouTube com a nossa tela por cima.
class Janela : Form
{
    const string Nome = "Karaokasa";
    const string PaginaLocal = "https://karaoke-da-casa.example/tocar.html";
    const string Inicio = "https://www.youtube.com/#karaoke-da-casa";
    readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
    FormWindowState antes = FormWindowState.Maximized;
    bool telaCheia;
    // Aparece só fora do YouTube (página de entrada do Google), com o endereço à vista.
    readonly Panel faixa = new Panel { Dock = DockStyle.Top, Height = 52, Visible = false, BackColor = Color.FromArgb(10, 31, 143) };
    readonly Label endereco = new Label { Dock = DockStyle.Fill, ForeColor = Color.White, TextAlign = ContentAlignment.MiddleLeft, Padding = new Padding(16, 0, 0, 0), AutoEllipsis = true };
    readonly Label abrindo = new Label { Dock = DockStyle.Fill, ForeColor = Color.White, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 22f), Text = "Abrindo o karaokê…" };
    readonly Button voltar = new Button { Dock = DockStyle.Left, Width = 220, Text = "Voltar ao karaokê", FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(255, 217, 26), ForeColor = Color.FromArgb(11, 20, 64) };

    public Janela()
    {
        Text = Nome;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(7, 22, 102);
        web.DefaultBackgroundColor = BackColor;
        ClientSize = new Size(1280, 760);
        MinimumSize = new Size(900, 560);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Maximized;
        Font = new Font("Segoe UI", 11f);
        voltar.FlatAppearance.BorderSize = 0;
        voltar.Click += (s, e) => web.CoreWebView2?.Navigate(Inicio);
        faixa.Controls.Add(endereco);
        faixa.Controls.Add(voltar);
        Controls.Add(web);
        Controls.Add(faixa);
        Controls.Add(abrindo);
        abrindo.BringToFront();
        Load += async (s, e) =>
        {
            try { await Iniciar(); await Atualizador.Procurar(this, false); }
            catch (WebView2RuntimeNotFoundException)
            {
                MessageBox.Show(this, "Falta o Microsoft Edge WebView2 neste computador.\n\nInstale pelo site da Microsoft (procure por \"WebView2 Runtime\") e abra o karaokê de novo.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Close();
            }
            catch (Exception erro)
            {
                MessageBox.Show(this, "O karaokê não conseguiu abrir.\n\n" + erro.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        };
    }

    async System.Threading.Tasks.Task Iniciar()
    {
        string arquivos = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "arquivos");
        string dados = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KaraokeDaCasa");
        CoreWebView2Environment.SetLoaderDllFolderPath(arquivos);
        // Logo depois de uma atualização, o navegador da janela anterior pode ainda estar fechando e segurar a pasta.
        for (int vez = 0; vez < 10 && !PorDeLadoSeQuebrado(dados); vez++) await System.Threading.Tasks.Task.Delay(300);
        // Sem isto a próxima música da fila poderia esperar um clique para começar.
        var opcoes = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required", "pt-BR") { AreBrowserExtensionsEnabled = true };
        await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, dados, opcoes));

        var nucleo = web.CoreWebView2;
        nucleo.Settings.AreDevToolsEnabled = false;
        nucleo.Settings.AreDefaultContextMenusEnabled = false;
        nucleo.Settings.IsStatusBarEnabled = false;
        nucleo.Settings.IsZoomControlEnabled = false;
        nucleo.Settings.IsPasswordAutosaveEnabled = false;
        nucleo.Settings.IsGeneralAutofillEnabled = false;

        string pasta = Pasta.Musicas(this);
        nucleo.SetVirtualHostNameToFolderMapping("karaoke-da-casa.example", Path.Combine(arquivos, "local"), CoreWebView2HostResourceAccessKind.DenyCors);
        // Listas de palavras e de estilos, as mesmas do Karaokasa na TV. Sem elas o programa funciona, só sem esses recursos.
        string listas = Path.Combine(arquivos, "tv"), estilos = Path.Combine(listas, "estilos.txt");
        if (Directory.Exists(listas)) nucleo.SetVirtualHostNameToFolderMapping("listas-do-karaoke.example", listas, CoreWebView2HostResourceAccessKind.Allow);
        if (Directory.Exists(pasta)) nucleo.SetVirtualHostNameToFolderMapping("musicas-do-karaoke.example", pasta, CoreWebView2HostResourceAccessKind.Allow);

        // Links de anúncios e outros sites abrem no navegador normal.
        nucleo.NewWindowRequested += (s, e) => { e.Handled = true; if (e.IsUserInitiated) AbrirFora(e.Uri); };
        nucleo.NavigationStarting += (s, e) => { if (!Permitido(e.Uri)) { e.Cancel = true; if (e.IsUserInitiated) AbrirFora(e.Uri); } };
        nucleo.SourceChanged += (s, e) =>
        {
            bool fora = Uri.TryCreate(nucleo.Source, UriKind.Absolute, out var u) && u.Scheme == "https" && u.Host != "www.youtube.com" && u.Host != "karaoke-da-casa.example";
            endereco.Text = fora ? "Você está em https://" + u.Host : "";
            faixa.Visible = fora;
        };
        // Com internet lenta, a janela diz que está carregando em vez de ficar vazia.
        ulong ultima = 0;
        nucleo.NavigationStarting += (s, e) => { Text = Nome + " (carregando…)"; ultima = e.NavigationId; };
        bool tentouDeNovo = false;
        nucleo.NavigationCompleted += async (s, e) =>
        {
            Text = Nome;
            MostrarWeb();
            if (e.IsSuccess) { tentouDeNovo = false; return; }
            // Uma página trocada por outra no meio do caminho não é falta de internet: na primeira visita o YouTube faz isso.
            if (e.NavigationId != ultima) return;
            string onde = nucleo.Source;
            if (!SemInternet(e.WebErrorStatus) || onde.StartsWith(PaginaLocal)) return;
            // Uma falha passageira merece outra tentativa. Sem internet, continua dando para cantar as músicas da pasta.
            if (tentouDeNovo) { nucleo.Navigate(PaginaLocal); return; }
            tentouDeNovo = true;
            await System.Threading.Tasks.Task.Delay(1500);
            if (e.NavigationId == ultima && nucleo.Source == onde) nucleo.Reload();
        };
        nucleo.DOMContentLoaded += (s, e) => MostrarWeb();
        nucleo.ProcessFailed += (s, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) nucleo.Navigate(Inicio); };
        nucleo.WebMessageReceived += async (s, e) =>
        {
            if (!Permitido(e.Source)) return;
            switch (e.WebMessageAsJson)
            {
                case "\"telaCheia\"": AlternarTelaCheia(); break;
                case "\"abrirPasta\"": if (Directory.Exists(pasta)) Process.Start("explorer.exe", "\"" + pasta + "\""); break;
                case "\"mudarPasta\"":
                    // Fora do evento do navegador: uma janela aberta dentro dele pode travar a página.
                    BeginInvoke((Action)(() =>
                    {
                        string nova = Pasta.Escolher(this, pasta);
                        if (nova == null) return;
                        pasta = nova;
                        nucleo.SetVirtualHostNameToFolderMapping("musicas-do-karaoke.example", pasta, CoreWebView2HostResourceAccessKind.Allow);
                        nucleo.Navigate(Inicio);
                    }));
                    break;
                case "\"musicas\"":
                    string lista = await System.Threading.Tasks.Task.Run(() => ListarMusicas(pasta, estilos));
                    nucleo.PostWebMessageAsJson(lista);
                    break;
            }
        };
        await nucleo.AddScriptToExecuteOnDocumentCreatedAsync(@"if (window === top) {
            addEventListener('karaoke-pedir', e => chrome.webview.postMessage(String(e.detail)));
            chrome.webview.addEventListener('message', e => dispatchEvent(new CustomEvent('karaoke-musicas', { detail: JSON.stringify(e.data) })));
            addEventListener('keydown', e => { if (e.key === 'F11') { e.preventDefault(); chrome.webview.postMessage('telaCheia'); } }, true);
        }");

        await nucleo.Profile.AddBrowserExtensionAsync(Path.Combine(arquivos, "extensao"));
        nucleo.Navigate(Inicio);
    }

    // A fila, os tons e o ajuste da letra ficam em um banco do navegador. Se ele perde o arquivo de controle, nada mais é lido
    // nem gravado, e as músicas não abrem. O navegador não conserta isso; sem a pasta, ele cria outra. A quebrada fica guardada.
    static bool PorDeLadoSeQuebrado(string dados)
    {
        try
        {
            string bancos = Path.Combine(dados, "EBWebView", "Default", "Local Extension Settings");
            if (!Directory.Exists(bancos)) return true;
            foreach (string banco in Directory.GetDirectories(bancos))
            {
                string atual = Path.Combine(banco, "CURRENT");
                if (!File.Exists(atual)) continue;
                string controle = File.ReadAllText(atual).Trim();
                if (controle.StartsWith("MANIFEST-") && File.Exists(Path.Combine(banco, controle))) continue;
                Directory.Move(banco, Path.Combine(dados, "fila-com-defeito-" + DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")));
            }
            return true;
        }
        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException || e is ArgumentException) { return false; } // em uso: fica como está
    }

    void MostrarWeb()
    {
        if (!abrindo.Visible) return;
        abrindo.Visible = false;
        web.Focus();
    }

    static bool SemInternet(CoreWebView2WebErrorStatus erro) =>
        erro == CoreWebView2WebErrorStatus.Disconnected || erro == CoreWebView2WebErrorStatus.HostNameNotResolved ||
        erro == CoreWebView2WebErrorStatus.CannotConnect || erro == CoreWebView2WebErrorStatus.Timeout ||
        erro == CoreWebView2WebErrorStatus.ServerUnreachable || erro == CoreWebView2WebErrorStatus.ConnectionAborted ||
        erro == CoreWebView2WebErrorStatus.ConnectionReset;

    static readonly string[] Videos = { ".mp4", ".m4v", ".webm", ".mkv", ".mov" };
    static readonly string[] Sons = { ".mp3", ".m4a", ".ogg", ".opus", ".wav", ".flac" };
    static readonly string[] Midis = { ".kar", ".mid", ".midi" };
    static readonly string[] Fechados = { ".st3", ".mk1" }; // só tocam no programa que os criou
    static readonly string[] NaoTocam = { ".avi", ".wmv", ".mpg", ".mpeg", ".vob", ".flv", ".rmvb", ".wma", ".zip", ".rar", ".7z" };

    // Só lê a pasta: nunca muda nem apaga nada nela.
    static string ListarMusicas(string pasta, string listaDeEstilos)
    {
        // Cada música com seus estilos, pelo nome do arquivo.
        var estilos = new Musicas(pasta, listaDeEstilos, Midis.Concat(Videos).Concat(Sons).ToArray()).Todas.ToDictionary(m => m.Busca.Trim(), m => m.Estilos);
        Func<string, IEnumerable<string>> estilosDe = a => estilos.TryGetValue(Musicas.Simples(Musicas.Arrumar(Path.GetFileNameWithoutExtension(a))), out var e) ? e : Enumerable.Empty<string>();
        var musicas = new SortedDictionary<string, object>(StringComparer.CurrentCultureIgnoreCase);
        // Coleções diferentes costumam trazer o mesmo arquivo: nome e tamanho iguais aparecem uma vez só.
        var vistos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        int outros = 0;
        var pendentes = new Stack<string>();
        pendentes.Push(pasta);
        while (pendentes.Count > 0)
        {
            string atual = pendentes.Pop();
            string[] arquivos;
            Dictionary<string, long> tamanhos;
            try
            {
                foreach (string sub in Directory.GetDirectories(atual)) pendentes.Push(sub);
                tamanhos = new DirectoryInfo(atual).GetFiles().ToDictionary(f => f.FullName, f => f.Length);
                arquivos = tamanhos.Keys.ToArray();
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { continue; }
            var letras = arquivos.Where(a => Extensao(a) == ".cdg").GroupBy(Path.GetFileNameWithoutExtension, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);
            foreach (string a in arquivos)
            {
                bool video = Videos.Contains(Extensao(a));
                if (video || Sons.Contains(Extensao(a)))
                {
                    letras.TryGetValue(Path.GetFileNameWithoutExtension(a), out string letra);
                    if (video) letra = null;
                    musicas[Relativo(pasta, a)] = new { arquivo = Relativo(pasta, a), letra = letra == null ? null : Relativo(pasta, letra), tipo = video ? "video" : letra != null ? "letra" : "som", estilos = estilosDe(a) };
                }
                else if (Midis.Contains(Extensao(a)) || Fechados.Contains(Extensao(a)))
                {
                    if (vistos.Add(Path.GetFileName(a) + "|" + tamanhos[a])) musicas[Relativo(pasta, a)] = new { arquivo = Relativo(pasta, a), letra = (string)null, tipo = Midis.Contains(Extensao(a)) ? "kar" : "fechado", estilos = estilosDe(a) };
                }
                else if (NaoTocam.Contains(Extensao(a))) outros++;
            }
        }
        return new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Serialize(new { musicas = musicas.Values, outros });
    }

    static string Extensao(string arquivo) => Path.GetExtension(arquivo).ToLowerInvariant();
    static string Relativo(string pasta, string arquivo) => arquivo.Substring(pasta.Length + 1).Replace('\\', '/');

    static bool Permitido(string endereco) =>
        Uri.TryCreate(endereco, UriKind.Absolute, out var u) && u.Scheme == "https" &&
        (u.Host.EndsWith(".youtube.com") || u.Host == "youtube.com" || u.Host.EndsWith(".google.com") || u.Host == "accounts.google.com.br" || u.Host == "karaoke-da-casa.example");

    static void AbrirFora(string endereco)
    {
        if (Uri.TryCreate(endereco, UriKind.Absolute, out var u) && (u.Scheme == "https" || u.Scheme == "http"))
            try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception) { /* sem navegador padrão */ }
    }

    void AlternarTelaCheia()
    {
        telaCheia = !telaCheia;
        if (telaCheia)
        {
            antes = WindowState;
            WindowState = FormWindowState.Normal; // sem isto a barra de tarefas continua aparecendo
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = antes;
        }
    }
}
