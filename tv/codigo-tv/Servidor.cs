using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;

// Entrega o karaokê para a TV. Só responde a endereços de rede particular (a de casa ou uma VPN como o ZeroTier), e nunca entrega um arquivo fora dos que ele conhece.
class Servidor
{
    readonly Dictionary<string, string> paginas = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    readonly string registro;
    readonly Oficina oficina;
    readonly Salas salas = new Salas();
    readonly TcpListener escuta;
    public readonly string Chave = Guid.NewGuid().ToString("N"); // só o motor, dentro do programa, sabe
    public readonly int Porta;
    public volatile Musicas Musicas; // nulo enquanto a pasta está sendo lida
    public event Action Visita;

    public Servidor(string arquivos, string temporaria, string registro)
    {
        this.registro = registro;
        oficina = new Oficina(temporaria);
        foreach (string a in Directory.GetFiles(Path.Combine(arquivos, "tv"))) paginas["/tv/" + Path.GetFileName(a)] = a;
        foreach (string n in new[] { "instrumentos.1", "instrumentos.2" }) paginas["/local/" + n] = Path.Combine(arquivos, "local", n);
        paginas["/tv/sugestoes.js"] = Path.Combine(arquivos, "extensao", "sugestoes.js");
        foreach (int porta in new[] { 80, 8080, 8081, 8888, 0 }) // a 80 deixa o endereço mais curto
        {
            var l = new TcpListener(IPAddress.Any, porta) { ExclusiveAddressUse = true };
            try { l.Start(); } catch (SocketException) { if (porta == 0) throw; continue; }
            escuta = l;
            Porta = ((IPEndPoint)l.LocalEndpoint).Port;
            break;
        }
        new Thread(Aceitar) { IsBackground = true }.Start();
    }

    public class Endereco { public string Ip; public bool Fora, ZeroTier; }

    // Placas de VPN e de máquinas virtuais: quem chega por elas não está no Wi-Fi de casa.
    static readonly string[] Virtuais = { "virtual", "vpn", "tap", "tun", "wireguard", "surfshark", "hyper-v", "vethernet", "docker", "zerotier", "tailscale" };

    // Endereços do PC, o mais provável em casa primeiro. Os de VPN e máquinas virtuais ficam no fim.
    public static List<Endereco> Enderecos() =>
        (from i in NetworkInterface.GetAllNetworkInterfaces()
         where i.OperationalStatus == OperationalStatus.Up && i.NetworkInterfaceType != NetworkInterfaceType.Loopback
         let p = i.GetIPProperties()
         let nome = (i.Name + " " + i.Description).ToLowerInvariant()
         let placa = i.NetworkInterfaceType == NetworkInterfaceType.Ethernet || i.NetworkInterfaceType == NetworkInterfaceType.Wireless80211
         let falsa = Virtuais.Any(nome.Contains)
         let saida = p.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any))
         from a in p.UnicastAddresses
         where a.Address.AddressFamily == AddressFamily.InterNetwork && DeCasa(a.Address) && !IPAddress.IsLoopback(a.Address)
         orderby falsa || !placa, !saida, !a.Address.ToString().StartsWith("192.168.")
         select new Endereco { Ip = a.Address.ToString(), Fora = falsa, ZeroTier = nome.Contains("zerotier") }).GroupBy(e => e.Ip).Select(g => g.First()).ToList();

    static bool DeCasa(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip)) return true;
        byte[] b = ip.GetAddressBytes();
        return b.Length == 4 && (b[0] == 10 || b[0] == 192 && b[1] == 168 || b[0] == 172 && b[1] >= 16 && b[1] < 32);
    }

    void Aceitar()
    {
        while (true)
        {
            TcpClient c;
            try { c = escuta.AcceptTcpClient(); } catch (SocketException) { continue; } catch (ObjectDisposedException) { return; }
            new Thread(() =>
            {
                using (c)
                    try { Atender(c); }
                    catch (IOException) { /* a TV fechou a conexão, normal ao trocar de música ou de tom */ }
                    catch (Exception e) { Anotar("erro no servidor: " + e.Message); }
            }) { IsBackground = true }.Start();
        }
    }

    class Pedido
    {
        public string Metodo, Caminho;
        public Dictionary<string, string> Campos = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase), Dados = new Dictionary<string, string>();
        public string this[string nome] => Dados.TryGetValue(nome, out string v) ? v : "";
        public int Numero(string nome) => int.TryParse(this[nome], out int n) ? n : -999;
        public bool Leve => this["leve"] == "1";
        public string Quem => this["quem"].Length <= 40 ? this["quem"] : "";
    }

    static Pedido Ler(Stream s)
    {
        string cabeca = LerCabeca(s);
        if (cabeca == null) return null;
        string[] linhas = cabeca.Split(new[] { "\r\n" }, StringSplitOptions.None), inicio = linhas[0].Split(' ');
        if (inicio.Length < 2) return null;
        string[] url = inicio[1].Split(new[] { '?' }, 2);
        var p = new Pedido { Metodo = inicio[0], Caminho = url[0] };
        foreach (string l in linhas.Skip(1)) { int i = l.IndexOf(':'); if (i > 0) p.Campos[l.Substring(0, i)] = l.Substring(i + 1).Trim(); }
        if (url.Length > 1) foreach (string par in url[1].Split('&')) { string[] v = par.Split(new[] { '=' }, 2); if (v.Length == 2) p.Dados[v[0]] = Uri.UnescapeDataString(v[1].Replace('+', ' ')); }
        return p;
    }

    void Atender(TcpClient c)
    {
        var quem = ((IPEndPoint)c.Client.RemoteEndPoint).Address;
        if (!DeCasa(quem)) return;
        c.ReceiveTimeout = 15000;
        c.SendTimeout = 600000; // o som é enviado aos poucos, conforme a TV toca; em pausa ela para de ler
        using (var s = c.GetStream())
        {
            var p = Ler(s);
            if (p == null) return;
            if (p.Caminho.StartsWith("/motor/")) { if (IPAddress.IsLoopback(quem) && p["chave"] == Chave) Motor(s, p); else Responder(s, "403 Forbidden"); return; }
            if (p.Metodo == "POST" && p.Caminho == "/relato") { oficina.Vi(p.Quem); Anotar(quem + " " + LerTexto(s, p, 4000)); Responder(s, "204 No Content", null); return; }
            if (p.Metodo == "POST" && p.Caminho == "/sugestoes") { Sugestoes(s, p, LerTexto(s, p, 40000)); return; }
            if (p.Metodo == "POST" && p.Caminho == "/sala/pedir") { Json(s, salas.Receber(p["s"], LerTexto(s, p, 6000), Musicas)); return; }
            if (p.Metodo == "POST" && p.Caminho == "/sala/estado") { Json(s, salas.Mostrar(p["s"], LerTexto(s, p, 20000)) ? "{\"ok\":true}" : "{\"ok\":false}"); return; }
            if (p.Metodo != "GET" && p.Metodo != "HEAD") { Responder(s, "405 Method Not Allowed"); return; }

            oficina.Vi(p.Quem);
            var musicas = Musicas;
            switch (p.Caminho)
            {
                case "/": Visita?.Invoke(); Arquivo(s, p, paginas["/tv/index.html"]); return;
                case "/c": Arquivo(s, p, paginas["/tv/convidado.html"]); return; // o endereço curto do QR code
                case "/sala/ver": Json(s, salas.Ver(p["s"], p["g"])); return;
                case "/sala/palco":
                    string novidades = salas.Esperar(p["s"], p.Numero("desde"), p["vida"], p["ja"] == "1" ? 0 : 20);
                    if (novidades == null) Responder(s, "404 Not Found"); else Json(s, novidades);
                    return;
                case "/ligacao": Ligacao(s, ((IPEndPoint)c.Client.LocalEndPoint).Address.ToString()); return;
                case "/estilos": Json(s, musicas == null ? "{\"lendo\":true}" : "{\"estilos\":{" + string.Join(",", musicas.Contar().Select(e => Texto(e.Key) + ":" + e.Value)) + "}}"); return;
                case "/buscar": Buscar(s, p, musicas); return;
                case "/youtube": BuscarNoYoutube(s, p["q"]); return;
                case "/preparar": Preparar(s, p, musicas); return;
                case "/som":
                    string som = Existe(musicas, p) ? oficina.Tocar(p.Numero("m"), p.Numero("tom"), p.Leve, p.Quem) : null;
                    if (som == null) Responder(s, "404 Not Found"); else Arquivo(s, p, som);
                    return;
            }
            if (paginas.TryGetValue(p.Caminho, out string pagina) && File.Exists(pagina)) Arquivo(s, p, pagina); else Responder(s, "404 Not Found");
        }
    }

    static bool Existe(Musicas musicas, Pedido p) => musicas != null && p.Numero("m") >= 0 && p.Numero("m") < musicas.Todas.Count && Math.Abs(p.Numero("tom")) <= 7;

    // Conta ao aparelho se ele veio de fora de casa e em que endereços o PC atende, para o app guardar todos.
    static void Ligacao(Stream s, string porOnde)
    {
        var enderecos = Enderecos();
        bool fora = enderecos.Any(e => e.Ip == porOnde && e.Fora);
        Json(s, "{\"fora\":" + (fora ? "true" : "false") + ",\"casa\":" + Texto(enderecos.Where(e => !e.Fora).Select(e => e.Ip).FirstOrDefault() ?? "") + ",\"enderecos\":[" + string.Join(",", enderecos.Where(e => !e.Fora || e.ZeroTier).Select(e => Texto(e.Ip))) + "]}");
    }

    void Buscar(Stream s, Pedido p, Musicas musicas)
    {
        if (musicas == null) { Json(s, "{\"lendo\":true}"); return; }
        var achadas = musicas.Buscar(p["q"]);
        Pagina(s, p, achadas, 0);
    }

    void BuscarNoYoutube(Stream s, string texto)
    {
        List<Youtube.Video> achados;
        try { achados = texto.Trim() == "" || texto.Length > 200 ? new List<Youtube.Video>() : Youtube.Buscar(texto.Trim()); }
        catch (Exception e) when (e is System.Net.WebException || e is IOException || e is ArgumentException || e is InvalidOperationException)
        {
            Anotar("busca no YouTube: " + e.Message);
            Json(s, "{\"erro\":true}");
            return;
        }
        Json(s, "{\"videos\":[" + string.Join(",", achados.Select(v => "{\"yt\":" + Texto(v.Id) + ",\"titulo\":" + Texto(v.Titulo) + ",\"canal\":" + Texto(v.Canal) + ",\"tempo\":" + Texto(v.Tempo) + "}")) + "]}");
    }

    // Uma página da lista. Com "letra", é a página em que essa letra começa; "desde" é onde a ordem alfabética começa.
    static void Pagina(Stream s, Pedido p, List<Musica> lista, int desde)
    {
        int porPagina = p.Numero("n") < 1 ? 10 : Math.Min(60, p.Numero("n")), pagina = Math.Max(0, p.Numero("p"));
        string letra = Musicas.Simples(p["letra"]);
        if (letra.Length == 1)
        {
            int i = lista.FindIndex(desde, m => string.CompareOrdinal(m.Busca, " " + letra) >= 0);
            pagina = (i < 0 ? lista.Count - 1 : i) / porPagina;
        }
        Json(s, "{\"total\":" + lista.Count + ",\"p\":" + pagina + ",\"musicas\":" + Lista(lista.Skip(pagina * porPagina).Take(porPagina)) + "}");
    }

    // As sugestões que existem na pasta e, depois delas, todas as outras do mesmo estilo.
    void Sugestoes(Stream s, Pedido p, string texto)
    {
        var musicas = Musicas;
        if (musicas == null) { Json(s, "{\"lendo\":true}"); return; }
        var achadas = texto.Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries).Take(200).Select(musicas.Sugestao).Where(m => m != null).Distinct().ToList();
        int sugeridas = achadas.Count;
        if (p["estilo"] != "") achadas = achadas.Union(musicas.Todas.Where(m => m.Estilos.Contains(p["estilo"]))).ToList();
        Pagina(s, p, achadas, Math.Min(sugeridas, achadas.Count));
    }

    void Preparar(Stream s, Pedido p, Musicas musicas)
    {
        if (!Existe(musicas, p)) { Responder(s, "404 Not Found"); return; }
        int m = p.Numero("m");
        var t = oficina.Pedir(m, p.Numero("tom"), p.Leve, p["adiantar"] != "1", p.Quem);
        if (t.Erro != null) oficina.Esquecer(t);
        string letra = oficina.Letra(m);
        Json(s, "{\"pronto\":" + (t.Pronto != null ? "true" : "false") + ",\"feito\":" + t.Feito + ",\"erro\":" + (t.Erro == null ? "null" : Texto(t.Erro)) + ",\"letra\":" + (t.Pronto != null && letra != null ? letra : "null") + "}");
    }

    void Motor(Stream s, Pedido p)
    {
        int m = p.Numero("m"), tom = p.Numero("tom");
        switch (p.Caminho)
        {
            case "/motor/pagina": oficina.Recomecar(); Arquivo(s, p, paginas["/tv/motor.html"]); return;
            case "/motor/proximo":
                var t = oficina.Proximo(p["urgente"] == "1");
                if (t == null) Responder(s, "204 No Content", null); else Json(s, "{\"m\":" + t.Musica + ",\"tom\":" + t.Tom + ",\"leve\":" + (t.Leve ? 1 : 0) + "}");
                return;
            case "/motor/arquivo":
                var musicas = Musicas;
                if (musicas == null || m < 0 || m >= musicas.Todas.Count) Responder(s, "404 Not Found"); else Arquivo(s, p, musicas.Todas[m].Arquivo);
                return;
            case "/motor/letra": oficina.Letra(m, LerTexto(s, p, 4000000)); break;
            case "/motor/feito": int.TryParse(LerTexto(s, p, 10), out int feito); oficina.Andou(m, tom, p.Leve, feito); break;
            case "/motor/erro": string erro = LerTexto(s, p, 2000); Anotar("motor: " + m + " tom " + tom + ": " + erro); oficina.Terminou(m, tom, p.Leve, null, erro); break;
            case "/motor/som":
                string arquivo = oficina.ArquivoNovo(m, tom, p["tipo"] == "webm" ? ".webm" : ".wav");
                try { using (var f = File.Create(arquivo)) Copiar(s, f, Tamanho(p)); }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
                {
                    try { File.Delete(arquivo); } catch (IOException) { }
                    Anotar("não gravou o som: " + e.Message);
                    Responder(s, "500 Internal Server Error"); // o motor avisa do erro em seguida
                    return;
                }
                oficina.Terminou(m, tom, p.Leve, arquivo, null);
                break;
            default: Responder(s, "404 Not Found"); return;
        }
        Responder(s, "204 No Content", null);
    }

    static void Arquivo(Stream s, Pedido p, string arquivo)
    {
        using (var f = new FileStream(arquivo, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            long de = 0, ate = f.Length - 1;
            bool parte = p.Campos.TryGetValue("Range", out string faixa) && faixa.StartsWith("bytes=") && !faixa.Contains(",");
            if (parte)
            {
                string[] r = faixa.Substring(6).Split('-');
                bool temDe = long.TryParse(r[0], out long a), temAte = long.TryParse(r.Length > 1 ? r[1] : "", out long b);
                if (temDe) { de = a; if (temAte) ate = Math.Min(b, ate); }
                else if (temAte) de = Math.Max(0, f.Length - b);
                if (de > ate) { Responder(s, "416 Range Not Satisfiable", "Content-Range: bytes */" + f.Length + "\r\nContent-Length: 0\r\n"); return; }
            }
            Responder(s, parte ? "206 Partial Content" : "200 OK",
                "Content-Type: " + Tipo(arquivo) + "\r\nContent-Length: " + (ate - de + 1) + "\r\nAccept-Ranges: bytes\r\nCache-Control: no-cache\r\n" +
                (parte ? "Content-Range: bytes " + de + "-" + ate + "/" + f.Length + "\r\n" : ""));
            if (p.Metodo == "HEAD") return;
            f.Position = de;
            Copiar(f, s, ate - de + 1);
        }
    }

    static void Copiar(Stream de, Stream para, long falta)
    {
        var bloco = new byte[65536];
        while (falta > 0)
        {
            int n = de.Read(bloco, 0, (int)Math.Min(bloco.Length, falta));
            if (n == 0) throw new IOException("a conexão acabou antes da hora");
            para.Write(bloco, 0, n);
            falta -= n;
        }
    }

    static string LerCabeca(Stream s)
    {
        var b = new List<byte>();
        while (b.Count < 16000)
        {
            int x = s.ReadByte();
            if (x < 0) return null;
            b.Add((byte)x);
            int n = b.Count;
            if (n >= 4 && b[n - 4] == 13 && b[n - 3] == 10 && b[n - 2] == 13 && b[n - 1] == 10) return Encoding.ASCII.GetString(b.ToArray(), 0, n - 4);
        }
        return null;
    }

    static long Tamanho(Pedido p) => p.Campos.TryGetValue("Content-Length", out string t) && long.TryParse(t, out long n) && n >= 0 ? n : 0;

    static string LerTexto(Stream s, Pedido p, int maximo)
    {
        long n = Tamanho(p);
        if (n > maximo) throw new InvalidDataException("texto grande demais");
        var m = new MemoryStream();
        Copiar(s, m, n);
        return Encoding.UTF8.GetString(m.ToArray());
    }

    static void Responder(Stream s, string estado, string campos = "Content-Length: 0\r\n")
    {
        byte[] b = Encoding.ASCII.GetBytes("HTTP/1.1 " + estado + "\r\n" + campos + "Connection: close\r\n\r\n");
        s.Write(b, 0, b.Length);
    }

    static void Json(Stream s, string json)
    {
        byte[] b = Encoding.UTF8.GetBytes(json);
        Responder(s, "200 OK", "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: " + b.Length + "\r\n");
        s.Write(b, 0, b.Length);
    }

    static string Lista(IEnumerable<Musica> musicas) => "[" + string.Join(",", musicas.Select(m => "{\"m\":" + m.Id + ",\"titulo\":" + Texto(m.Titulo) + "}")) + "]";

    static string Texto(string t)
    {
        var s = new StringBuilder("\"");
        foreach (char c in t) if (c == '"' || c == '\\') s.Append('\\').Append(c); else if (c < 32) s.Append(' '); else s.Append(c);
        return s.Append('"').ToString();
    }

    public void Anotar(string texto)
    {
        lock (paginas)
            try
            {
                if (File.Exists(registro) && new FileInfo(registro).Length > 1000000) File.Delete(registro);
                File.AppendAllText(registro, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.f") + " " + texto.Replace("\r", " ").Replace("\n", " ") + Environment.NewLine, Encoding.UTF8);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { /* o registro nunca atrapalha a música */ }
    }

    static string Tipo(string arquivo)
    {
        switch (Path.GetExtension(arquivo).ToLowerInvariant())
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "application/javascript; charset=utf-8";
            case ".wav": return "audio/wav";
            case ".webm": return "audio/webm";
            default: return "application/octet-stream";
        }
    }
}
