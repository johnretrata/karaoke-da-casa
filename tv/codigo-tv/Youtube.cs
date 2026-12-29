using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// Busca no YouTube pelo PC, porque a página da TV não pode ler outro site. O vídeo toca no player do próprio YouTube.
static class Youtube
{
    public class Video { public string Id, Titulo, Canal, Tempo; }

    // Trocado só nos testes.
    static readonly string Site = Environment.GetEnvironmentVariable("KARAOKASA_YOUTUBE") ?? "https://www.youtube.com";

    public static List<Video> Buscar(string texto)
    {
        if (!Regex.IsMatch(texto, "karaok|videok|playback", RegexOptions.IgnoreCase)) texto += " karaokê";
        string pagina;
        using (var r = Abrir(Site + "/results?hl=pt-BR&search_query=" + Uri.EscapeDataString(texto), 12000))
        using (var l = new StreamReader(r.GetResponseStream(), Encoding.UTF8)) pagina = l.ReadToEnd();
        var achados = Ler(pagina).Take(24).ToList();
        // Alguns donos não deixam o vídeo tocar fora do site do YouTube. O YouTube responde 401 para eles.
        var pode = new bool[achados.Count];
        Parallel.For(0, achados.Count, new ParallelOptions { MaxDegreeOfParallelism = 12 }, i => pode[i] = TocaFora(achados[i].Id));
        // Versões karaokê primeiro; clipes normais ficam no fim.
        return achados.Where((v, i) => pode[i]).OrderBy(v => Regex.IsMatch(v.Titulo + " " + v.Canal, "karaok|videok|playback|instrumental", RegexOptions.IgnoreCase) ? 0 : 1).Take(20).ToList();
    }

    static HttpWebResponse Abrir(string endereco, int espera)
    {
        var p = (HttpWebRequest)WebRequest.Create(endereco);
        p.ServicePoint.ConnectionLimit = 24;
        p.Timeout = p.ReadWriteTimeout = espera;
        p.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
        p.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
        p.Headers["Accept-Language"] = "pt-BR,pt;q=0.9";
        return (HttpWebResponse)p.GetResponse();
    }

    static bool TocaFora(string id)
    {
        try { using (Abrir(Site + "/oembed?format=json&url=" + Uri.EscapeDataString("https://www.youtube.com/watch?v=" + id), 4000)) return true; }
        catch (WebException e) { return !(e.Response is HttpWebResponse r && r.StatusCode == HttpStatusCode.Unauthorized); } // na dúvida, o vídeo fica na lista
    }

    static List<Video> Ler(string pagina)
    {
        var m = Regex.Match(pagina, @"ytInitialData\s*=\s*(\{.*?\});\s*</script>", RegexOptions.Singleline);
        if (!m.Success) throw new InvalidDataException("a página de busca do YouTube mudou");
        var lista = new List<Video>();
        Andar(new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 400 }.DeserializeObject(m.Groups[1].Value), lista);
        return lista.GroupBy(v => v.Id).Select(g => g.First()).ToList();
    }

    static void Andar(object o, List<Video> lista)
    {
        if (o is Dictionary<string, object> d)
        {
            if (d.TryGetValue("videoRenderer", out object x) && x is Dictionary<string, object> v)
            {
                string id = v.TryGetValue("videoId", out object i) ? i as string : null, tempo = Escrito(v, "lengthText");
                // Sem duração é transmissão ao vivo.
                if (id != null && Regex.IsMatch(id, "^[A-Za-z0-9_-]{11}$") && tempo != "") lista.Add(new Video { Id = id, Titulo = Escrito(v, "title"), Canal = Escrito(v, "ownerText"), Tempo = tempo });
            }
            foreach (object f in d.Values) Andar(f, lista);
        }
        else if (o is object[] l) foreach (object f in l) Andar(f, lista);
    }

    static string Escrito(Dictionary<string, object> v, string nome)
    {
        if (!v.TryGetValue(nome, out object o) || !(o is Dictionary<string, object> d)) return "";
        if (d.TryGetValue("simpleText", out object s)) return s as string ?? "";
        return d.TryGetValue("runs", out object r) && r is object[] l ? string.Concat(l.OfType<Dictionary<string, object>>().Select(p => p.TryGetValue("text", out object t) ? t as string : "")) : "";
    }
}
