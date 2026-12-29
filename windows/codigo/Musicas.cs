using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;

class Musica
{
    public int Id;
    public string Arquivo, Titulo, Busca;
    public bool PastaInternacional, PastaGospel;
    public readonly HashSet<string> Estilos = new HashSet<string>();
}

// Lista das músicas KAR/MIDI da pasta. Só lê: nunca muda nem apaga nada nela.
class Musicas
{
    public const string Internacional = "Internacional";
    static readonly string[] Extensoes = { ".kar", ".mid", ".midi" };
    public readonly List<Musica> Todas = new List<Musica>();

    public Musicas(string pasta, string estilos = null, string[] extensoes = null)
    {
        extensoes = extensoes ?? Extensoes;
        // As coleções repetem muita coisa: o mesmo nome, escrito igual tirando acentos e sinais, aparece uma vez só.
        var vistas = new Dictionary<string, Musica>();
        var pendentes = new Stack<string>();
        pendentes.Push(pasta);
        while (pendentes.Count > 0)
        {
            string atual = pendentes.Pop();
            string[] arquivos;
            try
            {
                foreach (string sub in Directory.GetDirectories(atual)) pendentes.Push(sub);
                arquivos = Directory.GetFiles(atual);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { continue; }
            foreach (string a in arquivos)
            {
                if (!extensoes.Contains(Path.GetExtension(a).ToLowerInvariant())) continue;
                string titulo = Arrumar(Path.GetFileNameWithoutExtension(a)), busca = Simples(titulo);
                if (busca.Length == 0) continue;
                if (!vistas.TryGetValue(busca, out var m)) { vistas[busca] = m = new Musica { Arquivo = a, Titulo = titulo, Busca = " " + busca }; Todas.Add(m); }
                string onde = " " + Simples(atual.Substring(pasta.Length));
                m.PastaInternacional |= onde.Contains(" internaciona");
                m.PastaGospel |= onde.Contains(" gospel") || onde.Contains(" evangelic");
            }
        }
        Todas.Sort((x, y) => string.CompareOrdinal(x.Busca, y.Busca));
        for (int i = 0; i < Todas.Count; i++) Todas[i].Id = i;
        if (estilos != null && File.Exists(estilos)) Classificar(File.ReadAllLines(estilos, Encoding.UTF8));
    }

    // Partes do nome do arquivo: "Artista - Música" vira { "artista", "musica" }.
    static string[] Partes(Musica m)
    {
        string t = m.Titulo.Replace('–', '-');
        return t.Split(t.Contains(" - ") ? new[] { " - " } : new[] { "-" }, StringSplitOptions.RemoveEmptyEntries).Select(p => Simples(p).Replace(" e ", " ")).Where(p => p.Length > 0).ToArray();
    }

    // O estilo vem do artista, pela lista de estilos.txt, e a pasta diz quais são internacionais.
    void Classificar(string[] linhas)
    {
        var inteiros = new Dictionary<string, List<string>>();
        var primeiras = new Dictionary<string, List<KeyValuePair<string, string>>>(); // nomes de várias palavras, pela primeira
        foreach (string l in linhas)
        {
            int i = l.IndexOf(':');
            if (i < 1 || l[0] == '#') continue;
            string estilo = l.Substring(0, i).Trim();
            foreach (string a in l.Substring(i + 1).Split(';').Select(x => Simples(x).Replace(" e ", " ")).Where(x => x.Length > 0).Distinct())
            {
                if (!inteiros.TryGetValue(a, out var e)) inteiros[a] = e = new List<string>();
                e.Add(estilo);
                if (!a.Contains(' ')) continue;
                string p = a.Substring(0, a.IndexOf(' '));
                if (!primeiras.TryGetValue(p, out var n)) primeiras[p] = n = new List<KeyValuePair<string, string>>();
                n.Add(new KeyValuePair<string, string>(" " + a + " ", estilo));
            }
        }
        const string latinas = "Latinas e italianas", gospel = "Gospel";
        Func<Musica, bool> brasileira = m => m.Estilos.Any(x => x != latinas && x != Internacional);
        var deFora = new HashSet<string>(); // artistas vistos na pasta das internacionais
        foreach (var m in Todas)
        {
            string[] partes = Partes(m);
            if (partes.Length == 0) continue;
            if (inteiros.TryGetValue(partes[0], out var e)) m.Estilos.UnionWith(e);
            string nome = " " + string.Join(" ", partes) + " ";
            foreach (string palavra in nome.Split(' ').Distinct())
                if (primeiras.TryGetValue(palavra, out var n)) foreach (var a in n) if (nome.Contains(a.Key)) m.Estilos.Add(a.Value);
            if (m.PastaGospel) m.Estilos.Add(gospel);
            if (m.PastaInternacional && partes.Length > 1 && !brasileira(m)) deFora.Add(partes[0]);
        }
        foreach (var m in Todas)
        {
            string[] partes = Partes(m);
            bool fora = m.PastaInternacional || partes.Length > 0 && deFora.Contains(partes[0]);
            // "Música - Artista": só quando o começo não diz nada, para "Paul Anka - Diana" não virar música da Diana.
            if (!fora && m.Estilos.Count == 0) foreach (string p in partes.Skip(1)) if (inteiros.TryGetValue(p, out var e)) m.Estilos.UnionWith(e);
            if (m.Estilos.Contains(latinas) || fora && !brasileira(m)) m.Estilos.Add(Internacional);
        }
    }

    public Dictionary<string, int> Contar() => Todas.SelectMany(m => m.Estilos).GroupBy(e => e).ToDictionary(g => g.Key, g => g.Count());

    // Artistas que ainda não têm estilo, para melhorar a lista: os com mais músicas primeiro.
    public string SemEstilo(int quantos) => string.Join("; ", Todas.Where(m => m.Estilos.Count == 0).Select(m => Partes(m)).Where(p => p.Length > 1).GroupBy(p => p[0]).OrderByDescending(g => g.Count()).Take(quantos).Select(g => g.Key + " " + g.Count()));

    public static string Arrumar(string nome) => string.Join(" ", nome.Replace('_', ' ').Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries));

    // Minúsculas, sem acentos e sem sinais: "Garçom - Reginaldo" vira "garcom reginaldo".
    public static string Simples(string texto)
    {
        var s = new StringBuilder();
        foreach (char c in texto.ToLowerInvariant().Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark || c == '\'' || c == '’') continue;
            if (char.IsLetterOrDigit(c)) s.Append(c); else if (s.Length > 0 && s[s.Length - 1] != ' ') s.Append(' ');
        }
        return s.ToString().Trim();
    }

    // Todas as palavras precisam aparecer, cada uma no começo de uma palavra do nome.
    public List<Musica> Buscar(string texto)
    {
        string[] palavras = Simples(texto).Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
        return palavras.Length == 0 ? Todas : Todas.Where(m => palavras.All(p => m.Busca.Contains(" " + p))).ToList();
    }

    // Sugestão "música|artista" para a música correspondente da pasta, se houver.
    public Musica Sugestao(string sugestao)
    {
        string[] p = sugestao.Split('|');
        var achadas = Buscar(p[0]);
        if (p.Length < 2) return null;
        // Basta uma palavra do artista bater: os nomes dos arquivos variam muito.
        var artista = Simples(p[1]).Split(' ').Where(x => x.Length > 2).ToList();
        return achadas.OrderByDescending(m => artista.Count(x => m.Busca.Contains(" " + x))).ThenBy(m => m.Busca.Length)
            .FirstOrDefault(m => artista.Any(x => m.Busca.Contains(" " + x)));
    }
}
