using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

// Liga os celulares dos convidados à tela que está tocando. Cada tela tem uma sala com um código, que vai no QR code.
// A fila de verdade fica na tela; aqui passam os pedidos dos convidados e um retrato da fila para eles verem.
class Salas
{
    public static readonly string[] Emojis = { "👏", "❤️", "🔥", "😂", "😍", "🎤", "🎉", "🙈" };
    const int MaximoDeSalas = 30, MaximoDeEventos = 80;

    class Evento { public int N; public string Texto; public bool Emoji; public DateTime Hora; }

    class Sala
    {
        public readonly List<Evento> Eventos = new List<Evento>();
        public readonly Dictionary<string, DateTime> Convidados = new Dictionary<string, DateTime>(), Reagiu = new Dictionary<string, DateTime>();
        public int N;
        public string Estado = "{}";
        public DateTime Vista;
        public bool Aberta => (DateTime.UtcNow - Vista).TotalSeconds < 40;
    }

    readonly Dictionary<string, Sala> salas = new Dictionary<string, Sala>();
    // Muda quando o programa reabre, para a tela saber que a contagem recomeçou.
    readonly string vida = Guid.NewGuid().ToString("N").Substring(0, 8);

    static bool Codigo(string c) => Regex.IsMatch(c, "^[A-Z0-9]{4,8}$");
    static bool Pessoa(string g) => Regex.IsMatch(g, "^[a-z0-9]{6,40}$");
    static string Curto(object t, int maximo)
    {
        string s = Regex.Replace(t as string ?? "", @"[\p{Cc}\s]+", " ").Trim();
        if (s.Length <= maximo) return s;
        if (char.IsHighSurrogate(s[maximo - 1])) maximo--;
        return s.Substring(0, maximo);
    }

    // A tela pergunta o que chegou depois do último que ela viu e espera um pouco se não houver nada. Isso também mantém a sala aberta.
    public string Esperar(string codigo, int desde, string daVida, int segundos)
    {
        if (!Codigo(codigo)) return null;
        lock (salas)
        {
            if (!salas.TryGetValue(codigo, out var sala))
            {
                if (salas.Count >= MaximoDeSalas) salas.Remove(salas.OrderBy(x => x.Value.Vista).First().Key);
                salas[codigo] = sala = new Sala();
            }
            sala.Vista = DateTime.UtcNow;
            if (daVida != vida || desde > sala.N) desde = 0;
            sala.Eventos.RemoveAll(e => e.N <= desde);
            var limite = DateTime.UtcNow.AddSeconds(segundos);
            while (true)
            {
                sala.Eventos.RemoveAll(e => e.Emoji && (DateTime.UtcNow - e.Hora).TotalSeconds > 8); // reação velha não interessa mais
                var falta = limite - DateTime.UtcNow;
                if (sala.Eventos.Count > 0 || falta <= TimeSpan.Zero) break;
                Monitor.Wait(salas, falta);
                sala.Vista = DateTime.UtcNow;
            }
            return "{\"vida\":\"" + vida + "\",\"n\":" + sala.N + ",\"convidados\":" + sala.Convidados.Count(c => (DateTime.UtcNow - c.Value).TotalSeconds < 60) +
                ",\"eventos\":[" + string.Join(",", sala.Eventos.Select(e => e.Texto)) + "]}";
        }
    }

    // O retrato que a tela manda: o que toca e o que vem depois.
    public bool Mostrar(string codigo, string json)
    {
        var d = Ler(json);
        if (d == null) return false;
        lock (salas)
        {
            if (!salas.TryGetValue(codigo, out var sala)) return false;
            sala.Estado = new JavaScriptSerializer().Serialize(d);
            return true;
        }
    }

    public string Ver(string codigo, string pessoa)
    {
        lock (salas)
        {
            if (!salas.TryGetValue(codigo, out var sala) || !sala.Aberta) return "{\"aberta\":false}";
            if (Pessoa(pessoa) && (sala.Convidados.Count < 200 || sala.Convidados.ContainsKey(pessoa))) sala.Convidados[pessoa] = DateTime.UtcNow;
            return "{\"aberta\":true,\"estado\":" + sala.Estado + "}";
        }
    }

    // Um convidado pede uma música, tira a que pediu ou reage. Devolve o número do pedido, ou o motivo de não aceitar.
    public string Receber(string codigo, string json, Musicas musicas)
    {
        var d = Ler(json);
        string pessoa = d == null ? "" : Curto(Campo(d, "g"), 40), nome = d == null ? "" : Curto(Campo(d, "nome"), 14), o = d == null ? "" : Campo(d, "o") as string;
        if (!Pessoa(pessoa)) return Nao("pedido inválido");
        var evento = new Dictionary<string, object> { ["o"] = o, ["g"] = pessoa, ["nome"] = nome };
        if (o == "pedir")
        {
            if (Campo(d, "yt") is string yt)
            {
                if (!Video(yt)) return Nao("pedido inválido");
                evento["yt"] = yt;
                evento["titulo"] = Curto(Campo(d, "titulo"), 150);
                // Outras versões da mesma busca, para quando o YouTube não deixa tocar a escolhida.
                evento["outras"] = (Campo(d, "outras") as object[])?.OfType<Dictionary<string, object>>().Where(v => Video(Campo(v, "yt") as string)).Take(5)
                    .Select(v => new Dictionary<string, object> { ["yt"] = Campo(v, "yt"), ["titulo"] = Curto(Campo(v, "titulo"), 150) }).ToArray();
            }
            else
            {
                if (musicas == null || !(Campo(d, "m") is int m) || m < 0 || m >= musicas.Todas.Count) return Nao("Esta música não está mais na pasta.");
                evento["m"] = m;
                evento["titulo"] = musicas.Todas[m].Titulo;
            }
        }
        else if (o == "tirar") { if (!(Campo(d, "id") is int id)) return Nao("pedido inválido"); evento["id"] = id; }
        else if (o == "emoji") { if (!Emojis.Contains(Campo(d, "e") as string)) return Nao("pedido inválido"); evento["e"] = Campo(d, "e"); }
        else return Nao("pedido inválido");

        lock (salas)
        {
            if (!salas.TryGetValue(codigo, out var sala) || !sala.Aberta) return Nao("A tela do karaokê está fechada.");
            if (o == "emoji")
            {
                if (sala.Reagiu.TryGetValue(pessoa, out var antes) && (DateTime.UtcNow - antes).TotalMilliseconds < 250) return "{\"ok\":true}";
                if (sala.Reagiu.Count > 200) sala.Reagiu.Clear();
                sala.Reagiu[pessoa] = DateTime.UtcNow;
            }
            if (sala.Eventos.Count >= MaximoDeEventos) return Nao("Muitos pedidos de uma vez. Tente daqui a pouco.");
            evento["n"] = ++sala.N;
            sala.Eventos.Add(new Evento { N = sala.N, Texto = new JavaScriptSerializer().Serialize(evento), Emoji = o == "emoji", Hora = DateTime.UtcNow });
            Monitor.PulseAll(salas);
            return "{\"ok\":true,\"id\":" + sala.N + "}";
        }
    }

    static bool Video(string id) => id != null && Regex.IsMatch(id, @"^[\w-]{11}$", RegexOptions.ECMAScript);
    static object Campo(Dictionary<string, object> d, string nome) => d.TryGetValue(nome, out object v) ? v : null;
    static string Nao(string motivo) => "{\"ok\":false,\"motivo\":" + new JavaScriptSerializer().Serialize(motivo) + "}";
    static Dictionary<string, object> Ler(string json)
    {
        try { return new JavaScriptSerializer { RecursionLimit = 8 }.DeserializeObject(json) as Dictionary<string, object>; }
        catch (Exception e) when (e is ArgumentException || e is InvalidOperationException) { return null; }
    }
}
