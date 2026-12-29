using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;

// Fila de sons a preparar e guarda dos que já ficaram prontos, em uma pasta temporária.
// Vários aparelhos usam ao mesmo tempo: cada um só desiste dos próprios pedidos.
class Oficina
{
    public class Trabalho
    {
        public int Musica, Tom, Feito, Tentativas;
        public bool Leve, Fazendo;
        public string Pronto, Erro;
        public long Uso, Ordem, Tamanho;
        public readonly HashSet<string> Esperam = new HashSet<string>(), Adiantam = new HashSet<string>();
    }

    class Aparelho { public DateTime Visto; public Trabalho Tocando; }

    const long PorAparelho = 700L << 20; // um som em qualidade alta tem uns 50 MB; um leve, uns 6
    static readonly TimeSpan Sumiu = TimeSpan.FromSeconds(8), Saiu = TimeSpan.FromMinutes(15);
    readonly Dictionary<string, Trabalho> trabalhos = new Dictionary<string, Trabalho>();
    readonly Dictionary<string, Aparelho> aparelhos = new Dictionary<string, Aparelho>();
    readonly Dictionary<int, string> letras = new Dictionary<int, string>();
    readonly string pasta;
    long relogio;

    public Oficina(string pasta) { this.pasta = pasta; }

    static string Nome(int musica, int tom, bool leve) => musica + "_" + tom + (leve ? "_leve" : "");
    static string Nome(Trabalho t) => Nome(t.Musica, t.Tom, t.Leve);

    public void Vi(string quem) { lock (trabalhos) Achar(quem); }

    Aparelho Achar(string quem)
    {
        if (!aparelhos.TryGetValue(quem, out var a)) aparelhos[quem] = a = new Aparelho();
        a.Visto = DateTime.UtcNow;
        return a;
    }

    // Pede um som. "agora" é quando a pessoa está esperando; sem ele, o som só é adiantado.
    public Trabalho Pedir(int musica, int tom, bool leve, bool agora, string quem)
    {
        lock (trabalhos)
        {
            Achar(quem);
            string nome = Nome(musica, tom, leve);
            if (!trabalhos.TryGetValue(nome, out var t)) trabalhos[nome] = t = new Trabalho { Musica = musica, Tom = tom, Leve = leve, Ordem = ++relogio };
            if (!agora) t.Adiantam.Add(quem);
            else if (!t.Esperam.Contains(quem))
            {
                // Este aparelho mudou de ideia: o que ele tinha pedido antes já não importa, a não ser que outro também queira.
                foreach (var o in trabalhos.Values.Where(x => x != t).ToList())
                {
                    bool queria = o.Esperam.Remove(quem) | o.Adiantam.Remove(quem);
                    if (queria && !o.Fazendo && o.Pronto == null && o.Esperam.Count + o.Adiantam.Count == 0) trabalhos.Remove(Nome(o));
                }
                if (t.Esperam.Count == 0) t.Ordem = ++relogio;
                t.Esperam.Add(quem);
            }
            t.Uso = ++relogio;
            Monitor.PulseAll(trabalhos);
            return t;
        }
    }

    // O som que um aparelho está tocando não é apagado enquanto ele der sinal de vida.
    public string Tocar(int musica, int tom, bool leve, string quem)
    {
        lock (trabalhos)
        {
            if (!trabalhos.TryGetValue(Nome(musica, tom, leve), out var t) || t.Pronto == null) return null;
            t.Uso = ++relogio;
            Achar(quem).Tocando = t;
            return t.Pronto;
        }
    }

    // Quem espera pergunta várias vezes por segundo. Se parou de perguntar, saiu da página.
    bool Esperado(Trabalho t) => t.Esperam.Any(q => aparelhos.TryGetValue(q, out var a) && DateTime.UtcNow - a.Visto < Sumiu);

    // Espera até 20 s por um trabalho. "soUrgente" deixa um operário livre para quem está esperando.
    // Entre os urgentes, vale a ordem de chegada.
    public Trabalho Proximo(bool soUrgente)
    {
        var limite = DateTime.UtcNow.AddSeconds(20);
        lock (trabalhos)
        {
            while (true)
            {
                var t = trabalhos.Values.Where(x => !x.Fazendo && x.Pronto == null && x.Erro == null).Select(x => new { x, urgente = Esperado(x) })
                    .Where(p => p.urgente || !soUrgente).OrderByDescending(p => p.urgente).ThenBy(p => p.x.Ordem).Select(p => p.x).FirstOrDefault();
                if (t != null) { t.Fazendo = true; t.Feito = 0; return t; }
                var falta = limite - DateTime.UtcNow;
                if (falta <= TimeSpan.Zero) return null;
                Monitor.Wait(trabalhos, falta);
            }
        }
    }

    // O motor abriu de novo: o que ele tinha deixado no meio volta para a fila.
    public void Recomecar() { lock (trabalhos) { foreach (var t in trabalhos.Values) t.Fazendo = false; Monitor.PulseAll(trabalhos); } }

    // Depois de avisar do erro, a próxima vez que pedirem é uma tentativa nova.
    public void Esquecer(Trabalho t) { lock (trabalhos) trabalhos.Remove(Nome(t)); }

    public void Andou(int musica, int tom, bool leve, int feito) { lock (trabalhos) if (trabalhos.TryGetValue(Nome(musica, tom, leve), out var t)) t.Feito = feito; }
    public void Letra(int musica, string json) { lock (trabalhos) letras[musica] = json; }
    public string Letra(int musica) { lock (trabalhos) return letras.TryGetValue(musica, out string l) ? l : null; }
    public string ArquivoNovo(int musica, int tom, string tipo) => Path.Combine(pasta, musica + "_" + tom + "_" + Guid.NewGuid().ToString("N").Substring(0, 6) + tipo);

    public void Terminou(int musica, int tom, bool leve, string arquivo, string erro)
    {
        lock (trabalhos)
        {
            if (!trabalhos.TryGetValue(Nome(musica, tom, leve), out var t)) return;
            t.Fazendo = false;
            if (arquivo != null) { t.Pronto = arquivo; t.Tamanho = new FileInfo(arquivo).Length; }
            else if (++t.Tentativas >= 2) t.Erro = erro; // uma segunda chance antes de desistir
            Limpar(t);
            Monitor.PulseAll(trabalhos);
        }
    }

    // Apaga os sons usados há mais tempo quando passam do espaço combinado.
    void Limpar(Trabalho novo)
    {
        foreach (var a in aparelhos.Where(p => DateTime.UtcNow - p.Value.Visto > Saiu).ToList()) aparelhos.Remove(a.Key);
        var emUso = new HashSet<Trabalho>(aparelhos.Values.Select(a => a.Tocando)) { novo };
        long sobra = trabalhos.Values.Sum(t => t.Tamanho) - PorAparelho * Math.Max(1, Math.Min(6, aparelhos.Count));
        foreach (var velho in trabalhos.Values.Where(t => t.Pronto != null && !emUso.Contains(t)).OrderBy(t => t.Uso).ToList())
        {
            if (sobra <= 0) return;
            // Se alguém ainda está lendo o arquivo, ele fica para a próxima limpeza.
            try { File.Delete(velho.Pronto); trabalhos.Remove(Nome(velho)); sobra -= velho.Tamanho; }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
        }
    }
}
