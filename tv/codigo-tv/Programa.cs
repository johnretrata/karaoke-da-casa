using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
#if !SEM_MOTOR
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
#endif

static class Programa
{
    public const string Nome = "Karaokasa na TV";

    [STAThread]
    static void Main()
    {
        using (var vez = new Mutex(true, "KaraokeDaCasaNaTV", out bool primeiro))
        {
            if (!primeiro && !Atualizador.EsperarAntigo(vez))
            {
                // Já está aberto, talvez só no ícone perto do relógio: pede para ele mostrar a janela.
                if (EventWaitHandle.TryOpenExisting(Janela.Chamado, out var chamado)) using (chamado) chamado.Set();
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try { Application.Run(new Janela()); }
            catch (Exception e) { MessageBox.Show("O karaokê na TV não conseguiu abrir.\n\n" + e.Message, Nome, MessageBoxButtons.OK, MessageBoxIcon.Error); }
        }
    }
}

// Janela que fica aberta enquanto se canta. Mostra o endereço da TV e, escondido, prepara o som das músicas.
class Janela : Form
{
    public const string Chamado = "KaraokeDaCasaNaTVMostrar";
    readonly EventWaitHandle chamado = new EventWaitHandle(false, EventResetMode.AutoReset, Chamado);
    readonly NotifyIcon perto = new NotifyIcon();
    bool avisou;
    static readonly Color Amarelo = Color.FromArgb(255, 217, 26), Claro = Color.FromArgb(185, 197, 255);
    readonly Servidor servidor;
    readonly string dados = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KaraokeNaTV");
    readonly string temporaria;
    readonly Label estado, musicas;

    public Janela()
    {
        string aqui = AppDomain.CurrentDomain.BaseDirectory;
        temporaria = Path.Combine(dados, "sons");
        LimparSons();
        Directory.CreateDirectory(temporaria);
        servidor = new Servidor(Path.Combine(aqui, "arquivos"), temporaria, Path.Combine(dados, "registro.txt"));
        string fim = servidor.Porta == 80 ? "" : ":" + servidor.Porta;
        var todos = Servidor.Enderecos();
        var enderecos = todos.Where(e => !e.ZeroTier).Select(e => "http://" + e.Ip + fim).ToList();
        string zeroTier = todos.Where(e => e.ZeroTier).Select(e => "\nFora de casa, pelo ZeroTier: http://" + e.Ip + fim).FirstOrDefault() ?? "";

        Text = Programa.Nome;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(7, 22, 102);
        ClientSize = new Size(900, 590);
        StartPosition = FormStartPosition.CenterScreen;

        estado = Linha("Esperando a TV ou o celular abrir o endereço…", 16f, 60, Color.White);
        musicas = Linha("Lendo a pasta de músicas…", 14f, 50, Claro);
        string outros = enderecos.Count > 1 ? "\nSe não abrir, tente: " + string.Join("  ou  ", enderecos.Skip(1).Take(2)) : "";
        var versao = Linha("Versão " + Application.ProductVersion.Split('+')[0] + " · Procurar atualização", 11f, 40, Claro);
        versao.Cursor = Cursors.Hand;
        versao.Click += async (s, e) => await Atualizador.Procurar(this, true);
        var linhas = new Control[]
        {
            Linha("No navegador da TV ou do celular, digite este endereço:", 18f, 80, Color.White),
            Linha(enderecos.FirstOrDefault() ?? "Sem rede: ligue o PC no Wi-Fi e abra de novo", enderecos.Count > 0 ? 40f : 20f, 100, Amarelo),
            estado,
            musicas,
            Linha("Em casa, a TV ou o celular precisa estar na mesma rede do PC.\nSe o Windows perguntar sobre o firewall, clique em Permitir." + outros + zeroTier, 13f, 140, Claro),
            Linha("Deixe o programa aberto enquanto canta. Se minimizar, ele fica perto do relógio.", 13f, 60, Claro),
            versao,
        };
        Controls.AddRange(linhas.Reverse().ToArray()); // no Dock.Top, o último adicionado fica em cima
        servidor.Visita += () => NaTela(() => { estado.Text = "Conectado! Agora é só escolher a música."; estado.ForeColor = Amarelo; });
        PertoDoRelogio();
        FormClosed += (s, e) => { perto.Visible = false; perto.Dispose(); LimparSons(); };
        Load += async (s, e) =>
        {
            try
            {
#if !SEM_MOTOR
                await LigarMotor(aqui);
#endif
                string pasta = Pasta.Musicas(this);
                var lista = await Task.Run(() => new Musicas(pasta, Path.Combine(aqui, "arquivos", "tv", "estilos.txt")));
                servidor.Musicas = lista;
                servidor.Anotar("estilos: " + string.Join(", ", lista.Contar().Select(x => x.Key + " " + x.Value)) + ", sem estilo " + lista.Todas.Count(m => m.Estilos.Count == 0) + ". Maiores sem estilo: " + lista.SemEstilo(150));
                musicas.Text = lista.Todas.Count == 0 ? "Nenhuma música KAR em " + pasta : lista.Todas.Count.ToString("N0", new System.Globalization.CultureInfo("pt-BR")) + " músicas prontas para cantar";
            }
            catch (Exception erro)
            {
                servidor.Anotar("não abriu: " + erro);
                musicas.Text = "Não consegui preparar as músicas: " + erro.Message;
                musicas.ForeColor = Amarelo;
            }
            await Atualizador.Procurar(this, false);
        };
    }

    // Ao minimizar, o programa fica só como um ícone perto do relógio.
    // A janela continua minimizada, sem o botão na barra de tarefas. Esconder de vez poderia parar o motor do som.
    void PertoDoRelogio()
    {
        var menu = new ContextMenuStrip();
        menu.Items.Add("Abrir", null, (s, e) => Mostrar()).Font = new Font(menu.Font, FontStyle.Bold);
        menu.Items.Add("Sair", null, (s, e) => Close());
        perto.Icon = Icon;
        perto.Text = Programa.Nome;
        perto.ContextMenuStrip = menu;
        perto.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Mostrar(); };
        perto.BalloonTipClicked += (s, e) => Mostrar();
        perto.Visible = true;
        bool minimizada = false;
        Resize += (s, e) =>
        {
            bool agora = WindowState == FormWindowState.Minimized;
            if (agora == minimizada) return;
            minimizada = agora;
            NaTela(() => { if ((WindowState == FormWindowState.Minimized) == agora) NaBarra(!agora); }); // depois de o Windows terminar de minimizar
            if (!agora || avisou) return;
            avisou = true;
            perto.ShowBalloonTip(5000, Programa.Nome, "Continuo funcionando aqui. Clique no ícone para abrir a janela.", ToolTipIcon.None);
        };
        ThreadPool.RegisterWaitForSingleObject(chamado, (o, passou) => NaTela(Mostrar), null, Timeout.Infinite, false);
    }

    void Mostrar()
    {
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    // Põe ou tira o botão da barra de tarefas. Se o Windows recusar, a janela só fica minimizada, como sempre.
    void NaBarra(bool sim)
    {
        try
        {
            var barra = (ITaskbarList)new BarraDeTarefas();
            barra.HrInit();
            if (sim) barra.AddTab(Handle); else barra.DeleteTab(Handle);
            Marshal.ReleaseComObject(barra);
        }
        catch (Exception e) { servidor.Anotar("barra de tarefas: " + e.Message); }
    }

    [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]
    class BarraDeTarefas { }

    [ComImport, Guid("56FDF342-FD6D-11d0-958A-006097C9A090"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ITaskbarList
    {
        void HrInit();
        void AddTab(IntPtr janela);
        void DeleteTab(IntPtr janela);
    }

    static Label Linha(string texto, float tamanho, int altura, Color cor) => new Label
    {
        Dock = DockStyle.Top, Height = altura, Text = texto, ForeColor = cor, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", tamanho), Padding = new Padding(30, 0, 30, 0)
    };

    void NaTela(Action o) { if (IsHandleCreated && !IsDisposed) BeginInvoke(o); }

    // Apaga só os sons que o próprio programa preparou.
    void LimparSons()
    {
        if (!Directory.Exists(temporaria)) return;
        foreach (string a in Directory.GetFiles(temporaria).Where(x => x.EndsWith(".wav") || x.EndsWith(".webm"))) try { File.Delete(a); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { /* fica para a próxima vez */ }
    }

#if !SEM_MOTOR
    WebView2 motor;

    async Task LigarMotor(string aqui)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(Path.Combine(aqui, "arquivos"));
        // Sem isto o Windows deixaria o motor lento com a janela minimizada.
        var opcoes = new CoreWebView2EnvironmentOptions("--disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows");
        motor = new WebView2 { Size = new Size(1, 1), Location = new Point(0, 0), TabStop = false };
        Controls.Add(motor);
        await motor.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(dados, "motor"), opcoes));
        string pagina = "http://127.0.0.1:" + servidor.Porta + "/motor/pagina?chave=" + servidor.Chave;
        motor.CoreWebView2.ProcessFailed += (s, e) => { servidor.Anotar("motor parou: " + e.ProcessFailedKind); if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) motor.CoreWebView2.Navigate(pagina); };
        motor.CoreWebView2.Navigate(pagina);
    }
#endif
}
