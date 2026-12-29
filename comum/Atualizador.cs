using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Procura no GitHub uma versão nova dos programas do PC, baixa só o que mudou e troca os arquivos.
// Karaoke.exe e KaraokeNaTV.exe dividem a pasta "arquivos", então os dois são sempre atualizados juntos.
// A lista de arquivos vem assinada: sem a nossa chave, ninguém consegue mandar um programa falso, nem de dentro do GitHub.
static class Atualizador
{
    // Aumente a cada publicação. É o que diz se a lista do GitHub é mais nova que os programas deste PC.
    public const int Pacote = 12;
    const string Modulo = "owCL38LxxcsWMz0XKSyanFocDOzydjUoAefvOv3IKB1hrlTBW715eUezwBVWasSgAB/BVFjE8NVOtjabDAqwPBdwhGpF7MPLDjW9EvUSf+c+M6+TYrLrSolsPc1vF8Z566qEKkYRY6CAwiOH6KAbwmxCVmuJAD/F1mL0nCcSGtrWp0QjLmV5OSPV6Ll8XiQKFnet+FxwrEc2vEQoHMGcNji9w9LwG4v2y4F1PZgdPKmdEl4Zie0rApac5/lv3lYD/jx7xXnOVFR5X7iMAIDsgoCXRSgkdXzMncfJ5Qlc0KVCfYeBQQ5EWrjk4G4p44/0tKxPYoVZW2MyxmgsVZ80+6zbeymPIA3RkYMOz4eEU0pKh4h8X0pk9kwj4bvBrs4qF4I3oOz1kLUWNWozjj6s5E+xm1gF0J+fup7gG2wgO4zBHuYVJwYL10qa19yw/m7oO2Th74/swNWT1NRh7FFFs+fIdR5m3Kh8wXXdWhMs+EGQUwp3vzge+v6lvfoH5/Ij";
    const string Origem = "https://raw.githubusercontent.com/johnretrata/karaoke-da-casa/versoes/";
    const string Reaberto = "--atualizado";
    const string Antigos = "versoes-antigas";

    class Lista { public int pacote { get; set; } public string versao { get; set; } public string novidades { get; set; } public List<Item> arquivos { get; set; } }
    class Item { public string nome { get; set; } public string sha256 { get; set; } public long tamanho { get; set; } }
    public class Erro : Exception { public Erro(string frase) : base(frase) { } }

    // Reaberto depois de uma atualização, o programa novo espera o antigo terminar de fechar.
    public static bool EsperarAntigo(Mutex vez)
    {
        if (!Environment.GetCommandLineArgs().Contains(Reaberto)) return false;
        try { return vez.WaitOne(20000); } catch (AbandonedMutexException) { return true; }
    }

    // Com "pedida", a pessoa clicou no botão e recebe resposta mesmo quando não há nada novo.
    public static async Task Procurar(Form dono, bool pedida)
    {
        string pasta = AppDomain.CurrentDomain.BaseDirectory;
        try
        {
            Lista lista;
            try { lista = await Task.Run(() => Ler(Baixar(Origem + "pc.txt?t=" + DateTime.UtcNow.Ticks / 600000000, null))); }
            catch (Exception e) when (!pedida && (e is WebException || e is IOException || e is Erro)) { return; } // sem internet: fica para a próxima vez
            if (dono.IsDisposed) return;
            if (lista.pacote <= Pacote) { if (pedida) MessageBox.Show(dono, "Você já tem a versão mais nova.", dono.Text, MessageBoxButtons.OK, MessageBoxIcon.Information); return; }
            string frase = "Saiu uma versão nova do karaokê (" + lista.versao + ").\n\n" + lista.novidades + "\n\nAtualizar agora? O programa fecha e abre de novo sozinho. Suas músicas não são mexidas.";
            if (MessageBox.Show(dono, frase, dono.Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            using (var andamento = new Andamento(lista.versao))
            {
                andamento.Show(dono);
                dono.Enabled = false;
                try { await Task.Run(() => Instalar(pasta, lista, i => Baixar(Origem + "pc/" + i.sha256, i), andamento.Mostrar)); }
                finally { dono.Enabled = true; }
            }
            Process.Start(new ProcessStartInfo(Application.ExecutablePath, Reaberto) { UseShellExecute = false, WorkingDirectory = pasta });
            dono.Close();
        }
        catch (Exception e) when (e is WebException || e is IOException || e is UnauthorizedAccessException || e is Erro)
        {
            if (!dono.IsDisposed) MessageBox.Show(dono, "A atualização não terminou, e a versão atual continua valendo.\n\n" + e.Message, dono.Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    // Primeira linha: assinatura. O resto: a lista, em JSON.
    static Lista Ler(byte[] recebido)
    {
        int fim = Array.IndexOf(recebido, (byte)'\n');
        if (fim < 0) throw new Erro("A lista de versões chegou incompleta.");
        byte[] texto = recebido.Skip(fim + 1).ToArray();
        using (var rsa = RSA.Create())
        {
            rsa.ImportParameters(new RSAParameters { Modulus = Convert.FromBase64String(Modulo), Exponent = new byte[] { 1, 0, 1 } });
            bool nossa;
            try { nossa = rsa.VerifyData(texto, Convert.FromBase64String(Encoding.ASCII.GetString(recebido, 0, fim).Trim()), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1); }
            catch (FormatException) { nossa = false; }
            if (!nossa) throw new Erro("A lista de versões não tem a nossa assinatura.");
        }
        var lista = new JavaScriptSerializer().Deserialize<Lista>(Encoding.UTF8.GetString(texto));
        if (lista.arquivos.Any(i => !NomeCerto(i.nome))) throw new Erro("A lista de versões tem um arquivo fora do lugar.");
        return lista;
    }

    // Só os programas e a pasta "arquivos" podem mudar. As músicas nunca.
    static bool NomeCerto(string n) =>
        n.IndexOfAny(new[] { '\\', ':' }) < 0 && !n.Split('/').Any(p => p == "" || p == "." || p == "..") &&
        (n.StartsWith("arquivos/") || new[] { "Karaoke.exe", "Karaoke.exe.config", "KaraokeNaTV.exe", "KaraokeNaTV.exe.config", "README.md", "LEIA-ME-TV.md", "LICENSE", "LICENCAS-DE-TERCEIROS.txt" }.Contains(n));

    // Baixa tudo antes de trocar qualquer coisa. Se uma troca falhar, desfaz as anteriores.
    static void Instalar(string pasta, Lista lista, Func<Item, byte[]> baixar, Action<int> mostrar)
    {
        var mudaram = lista.arquivos.Where(i => Conta(Path.Combine(pasta, i.nome)) != i.sha256).ToList();
        string guarda = Path.Combine(pasta, Antigos, "antes-do-pacote-" + lista.pacote + "-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"));
        string novos = Path.Combine(guarda, "novos");
        Directory.CreateDirectory(novos);
        var feitas = new Stack<Action>();
        try
        {
            long total = Math.Max(1, mudaram.Sum(i => i.tamanho)), veio = 0;
            foreach (var i in mudaram)
            {
                byte[] b = baixar(i);
                if (Conta(b) != i.sha256) throw new Erro("Um arquivo chegou incompleto. Tente de novo em alguns minutos.");
                File.WriteAllBytes(Path.Combine(novos, i.sha256), b);
                mostrar((int)((veio += i.tamanho) * 100 / total));
            }
            foreach (var i in mudaram)
            {
                string alvo = Path.Combine(pasta, i.nome), antigo = Path.Combine(guarda, i.nome);
                Directory.CreateDirectory(Path.GetDirectoryName(alvo));
                if (File.Exists(alvo))
                {
                    // O Windows não deixa apagar um programa aberto, mas deixa mudá-lo de lugar.
                    Directory.CreateDirectory(Path.GetDirectoryName(antigo));
                    File.Move(alvo, antigo);
                    feitas.Push(() => File.Move(antigo, alvo));
                }
                feitas.Push(() => File.Delete(alvo)); // antes da cópia, para desfazer também uma que pare no meio
                File.Copy(Path.Combine(novos, i.sha256), alvo);
            }
        }
        catch
        {
            while (feitas.Count > 0) feitas.Pop()();
            throw;
        }
        finally
        {
            try { Directory.Delete(novos, true); } catch (IOException) { /* sobra só uma cópia */ }
        }
    }

    static string Conta(string arquivo) => File.Exists(arquivo) ? Conta(File.ReadAllBytes(arquivo)) : null;
    static string Conta(byte[] b) { using (var s = SHA256.Create()) return string.Concat(s.ComputeHash(b).Select(x => x.ToString("x2"))); }

    static byte[] Baixar(string endereco, Item item)
    {
        var p = (HttpWebRequest)WebRequest.Create(endereco);
        p.Timeout = 20000;
        p.ReadWriteTimeout = 30000;
        long limite = item == null ? 1 << 20 : item.tamanho;
        using (var r = p.GetResponse())
        using (var e = r.GetResponseStream())
        using (var s = new MemoryStream())
        {
            var b = new byte[65536];
            for (int n; (n = e.Read(b, 0, b.Length)) > 0;)
            {
                s.Write(b, 0, n);
                if (s.Length > limite) throw new Erro("Chegou um arquivo maior que o esperado.");
            }
            return s.ToArray();
        }
    }

    class Andamento : Form
    {
        readonly ProgressBar barra = new ProgressBar { Dock = DockStyle.Bottom, Height = 28 };

        public Andamento(string versao)
        {
            Text = "Atualizando o karaokê";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            ControlBox = false;
            StartPosition = FormStartPosition.CenterParent;
            ClientSize = new Size(440, 120);
            Controls.Add(new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 12f), Text = "Baixando a versão " + versao + "…" });
            Controls.Add(barra);
        }

        public void Mostrar(int parte) { if (IsHandleCreated) BeginInvoke(new Action(() => barra.Value = Math.Min(100, parte))); }
    }
}
