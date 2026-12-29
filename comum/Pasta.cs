using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows.Forms;

// Onde ficam as músicas: na REPO DE MUSICAS ao lado do programa ou na pasta escrita em pasta-de-musicas.txt, que o instalador grava.
static class Pasta
{
    // Pode devolver uma pasta que não existe agora (pendrive ou rede fora): o programa abre assim mesmo, só sem as músicas dela.
    public static string Musicas(Form dono)
    {
        string aqui = AppDomain.CurrentDomain.BaseDirectory, padrao = Path.Combine(aqui, "REPO DE MUSICAS"), escolha = Path.Combine(aqui, "pasta-de-musicas.txt");
        string pasta = null;
        try { if (File.Exists(escolha)) pasta = File.ReadAllText(escolha, Encoding.UTF8).Trim(); } // o UTF-16 do instalador é reconhecido pela marca no começo
        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { /* vale a pasta de sempre */ }
        if (string.IsNullOrEmpty(pasta)) { Directory.CreateDirectory(padrao); return padrao; }
        try { pasta = Path.GetFullPath(pasta).TrimEnd('\\'); }
        catch (Exception e) when (e is ArgumentException || e is NotSupportedException || e is IOException) { pasta += "?"; }
        string problema = pasta.EndsWith("?") ? "O endereço da pasta de músicas não é válido." : Ampla(pasta) ? "A pasta de músicas escolhida tem mais do que músicas. Escolha uma pasta só para elas." : null;
        if (problema != null) { Avisar(dono, problema, pasta); Directory.CreateDirectory(padrao); return padrao; }
        if (!Directory.Exists(pasta)) Avisar(dono, "Não encontrei a pasta das suas músicas. Se ela fica em um pendrive ou na rede, ligue-o e abra o programa de novo.", pasta);
        return pasta;
    }

    static void Avisar(Form dono, string frase, string pasta) =>
        MessageBox.Show(dono, frase + "\n\n" + pasta + "\n\nPara trocar a pasta, abra o instalador do Karaokasa outra vez.", dono.Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);

    // As páginas abertas no programa conseguem ler a pasta de músicas, então ela não pode ser um disco inteiro nem conter pastas pessoais ou do Windows.
    static bool Ampla(string pasta)
    {
        string com = pasta + "\\";
        if (com.Length <= 3 || pasta.EndsWith("$")) return true;
        string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        if (com.StartsWith(windows + "\\", StringComparison.OrdinalIgnoreCase)) return true;
        string perfil = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        return new[]
        {
            Environment.SpecialFolder.MyDocuments, Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86,
            Environment.SpecialFolder.CommonApplicationData, Environment.SpecialFolder.ApplicationData, Environment.SpecialFolder.LocalApplicationData,
        }.Select(Environment.GetFolderPath).Concat(new[] { perfil, Path.Combine(perfil, "Downloads"), AppDomain.CurrentDomain.BaseDirectory })
         .Any(p => p.Length > 0 && (p.TrimEnd('\\') + "\\").StartsWith(com, StringComparison.OrdinalIgnoreCase));
    }
}
