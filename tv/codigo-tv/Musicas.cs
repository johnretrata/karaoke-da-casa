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
}

// Lista das músicas KAR/MIDI da pasta. Só lê: nunca muda nem apaga nada nela.
class Musicas
{
    public const int PorPagina = 10;
    static readonly string[] Extensoes = { ".kar", ".mid", ".midi" };
    public readonly List<Musica> Todas = new List<Musica>();

    public Musicas(string pasta)
    {
        // As coleções repetem muita coisa: o mesmo nome, escrito igual tirando acentos e sinais, aparece uma vez só.
        var vistas = new HashSet<string>();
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
                if (!Extensoes.Contains(Path.GetExtension(a).ToLowerInvariant())) continue;
                string titulo = Arrumar(Path.GetFileNameWithoutExtension(a)), busca = Simples(titulo);
                if (busca.Length > 0 && vistas.Add(busca)) Todas.Add(new Musica { Arquivo = a, Titulo = titulo, Busca = " " + busca });
            }
        }
        Todas.Sort((x, y) => string.CompareOrdinal(x.Busca, y.Busca));
        for (int i = 0; i < Todas.Count; i++) Todas[i].Id = i;
    }

    static string Arrumar(string nome) => string.Join(" ", nome.Replace('_', ' ').Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries));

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
