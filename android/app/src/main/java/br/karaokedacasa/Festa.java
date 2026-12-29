package br.karaokedacasa;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Recebe os convidados no próprio celular, sem o PC: entrega a página do QR code, guarda os pedidos e as reações e
 * busca no YouTube. Fala a mesma língua que o Karaokasa na TV (Sala.cs), para a página do convidado ser a mesma.
 * Não usa nada do Android, para poder ser testado em um computador.
 */
final class Festa {
    interface Arquivos { InputStream abrir(String nome) throws IOException; }

    private static final int[] PORTAS = {8080, 8081, 8888, 0}; // o Android não deixa usar a 80
    private static final Set<String> EMOJIS = new HashSet<>(Arrays.asList("👏", "❤️", "🔥", "😂", "😍", "🎤", "🎉", "🙈"));
    private static final Pattern PESSOA = Pattern.compile("[a-z0-9]{6,40}"), VIDEO = Pattern.compile("[A-Za-z0-9_-]{11}"),
        KARAOKE = Pattern.compile("karaok|videok|playback|instrumental", Pattern.CASE_INSENSITIVE), PEDIU = Pattern.compile("karaok|videok|playback", Pattern.CASE_INSENSITIVE),
        SERVE = Pattern.compile("(\\d{1,3}(\\.\\d{1,3}){3}|localhost)(:\\d{1,5})?");
    private static final int MAXIMO_DE_EVENTOS = 80;

    private static final class Evento {
        final int n;
        final JSONObject dados;
        final boolean emoji;
        final long hora = agora();
        Evento(int n, JSONObject dados, boolean emoji) { this.n = n; this.dados = dados; this.emoji = emoji; }
    }

    private final String codigo, youtube;
    private final Arquivos arquivos;
    private final ServerSocket escuta;
    private final ExecutorService turma = new ThreadPoolExecutor(0, 60, 30, TimeUnit.SECONDS, new SynchronousQueue<>());
    /** Muda quando o app reabre, para a tela saber que a contagem recomeçou. */
    private final String vida = UUID.randomUUID().toString().substring(0, 8);

    // Tudo daqui para baixo só muda com a trava deste objeto.
    private final List<Evento> eventos = new ArrayList<>();
    private final Map<String, Long> convidados = new HashMap<>(), reagiu = new HashMap<>();
    private int ultimo;
    private String estado = "{}";
    private long vista = Long.MIN_VALUE / 2;

    Festa(String codigo, Arquivos arquivos, String youtube) throws IOException {
        this.codigo = codigo;
        this.arquivos = arquivos;
        this.youtube = youtube;
        ServerSocket aberta = null;
        for (int porta : PORTAS) {
            ServerSocket s = new ServerSocket();
            try {
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(porta));
                aberta = s;
                break;
            } catch (IOException e) {
                s.close(); // outra coisa já usa esta porta
            }
        }
        if (aberta == null) throw new IOException("nenhuma porta livre");
        escuta = aberta;
        Thread t = new Thread(this::aceitar, "convidados");
        t.setDaemon(true);
        t.start();
    }

    int porta() { return escuta.getLocalPort(); }

    String endereco() { return "http://127.0.0.1:" + escuta.getLocalPort(); }

    void fechar() {
        try { escuta.close(); } catch (IOException e) { /* já estava fechada */ }
        turma.shutdownNow();
    }

    private static long agora() { return System.nanoTime() / 1000000; }

    /* ---------- servidor ---------- */

    private void aceitar() {
        while (!escuta.isClosed()) {
            Socket s;
            try {
                s = escuta.accept();
            } catch (IOException e) {
                if (escuta.isClosed()) return;
                try { Thread.sleep(200); } catch (InterruptedException x) { return; } // sem conexões livres por um instante
                continue;
            }
            try {
                turma.execute(() -> {
                    try (Socket c = s) { atender(c); } catch (IOException | RuntimeException e) { /* o celular desistiu ou mandou algo estranho */ }
                });
            } catch (RejectedExecutionException e) {
                try { s.close(); } catch (IOException x) { /* gente demais ao mesmo tempo */ }
            }
        }
    }

    private void atender(Socket c) throws IOException {
        InetAddress quem = c.getInetAddress();
        boolean daqui = quem.isLoopbackAddress();
        if (!daqui && !(quem instanceof Inet4Address && quem.isSiteLocalAddress())) return; // só a rede de casa
        c.setSoTimeout(15000);
        InputStream e = c.getInputStream();
        OutputStream s = c.getOutputStream();
        String cabeca = cabeca(e);
        if (cabeca == null) return;
        String[] linhas = cabeca.split("\r\n"), inicio = linhas[0].split(" ");
        if (inicio.length < 2) return;
        int tamanho = 0;
        String serve = "";
        for (String l : linhas) {
            String m = l.toLowerCase(java.util.Locale.ROOT);
            if (m.startsWith("content-length:")) try { tamanho = Integer.parseInt(m.substring(15).trim()); } catch (NumberFormatException x) { return; }
            if (m.startsWith("host:")) serve = m.substring(5).trim();
        }
        // Só pelo número do endereço: um site da internet não consegue usar o navegador de alguém para chegar aqui.
        if (!SERVE.matcher(serve).matches() || tamanho < 0) { responder(s, "403 Forbidden", null, new byte[0]); return; }
        String[] url = inicio[1].split("\\?", 2);
        String dados = url.length > 1 ? url[1] : "";
        boolean post = inicio[0].equals("POST");
        if (!post && !inicio[0].equals("GET")) { responder(s, "405 Method Not Allowed", null, new byte[0]); return; }
        if (tamanho > 20000) { responder(s, "413 Payload Too Large", null, new byte[0]); return; }
        String corpo = post ? new String(ler(e, tamanho), StandardCharsets.UTF_8) : "";
        boolean desta = campo(dados, "s").equals(codigo);

        switch (url[0]) {
            case "/c": pagina(s, "convidado.html", "text/html"); return;
            case "/tv/convidado.js": pagina(s, "convidado.js", "application/javascript"); return;
            case "/tv/sugestoes.js": pagina(s, "sugestoes.js", "application/javascript"); return;
            case "/youtube": if (!post) { json(s, buscar(campo(dados, "q"))); return; } break;
            case "/sala/ver": if (!post) { json(s, desta ? ver(campo(dados, "g")) : "{\"aberta\":false}"); return; } break;
            case "/sala/pedir": if (post) { json(s, desta ? receber(corpo) : nao("A tela do karaokê está fechada.")); return; } break;
            // Estes dois são da tela que toca, que fica neste mesmo celular.
            case "/sala/palco": if (daqui && desta && !post) { json(s, esperar(numero(campo(dados, "desde")), campo(dados, "vida"), campo(dados, "ja").equals("1") ? 0 : 20000)); return; } break;
            case "/sala/estado": if (daqui && desta && post) { json(s, "{\"ok\":" + mostrar(corpo) + "}"); return; } break;
            default: break;
        }
        responder(s, "404 Not Found", null, new byte[0]);
    }

    private static String cabeca(InputStream e) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int fim = 0;
        while (b.size() < 16000) {
            int x = e.read();
            if (x < 0) return null;
            b.write(x);
            fim = x == (fim % 2 == 0 ? '\r' : '\n') ? fim + 1 : x == '\r' ? 1 : 0;
            if (fim == 4) return new String(b.toByteArray(), StandardCharsets.ISO_8859_1).trim();
        }
        return null;
    }

    private static byte[] ler(InputStream e, int tamanho) throws IOException {
        byte[] b = new byte[tamanho];
        for (int n, total = 0; total < tamanho; total += n) if ((n = e.read(b, total, tamanho - total)) < 0) throw new IOException("a conexão acabou antes da hora");
        return b;
    }

    private static String campo(String dados, String nome) {
        for (String par : dados.split("&")) if (par.startsWith(nome + "=")) {
            try { return URLDecoder.decode(par.substring(nome.length() + 1), "UTF-8"); } catch (IOException | IllegalArgumentException e) { return ""; }
        }
        return "";
    }

    private static int numero(String t) { try { return Integer.parseInt(t); } catch (NumberFormatException e) { return 0; } }

    private void pagina(OutputStream s, String nome, String tipo) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        try (InputStream a = arquivos.abrir(nome)) { copiar(a, b); }
        responder(s, "200 OK", tipo + "; charset=utf-8", b.toByteArray());
    }

    private static void copiar(InputStream de, OutputStream para) throws IOException {
        byte[] b = new byte[16384];
        for (int n; (n = de.read(b)) > 0; ) para.write(b, 0, n);
    }

    private static void json(OutputStream s, String texto) throws IOException { responder(s, "200 OK", "application/json; charset=utf-8", texto.getBytes(StandardCharsets.UTF_8)); }

    private static void responder(OutputStream s, String situacao, String tipo, byte[] corpo) throws IOException {
        String cabeca = "HTTP/1.1 " + situacao + "\r\n" + (tipo == null ? "" : "Content-Type: " + tipo + "\r\n") +
            "Content-Length: " + corpo.length + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
        s.write(cabeca.getBytes(StandardCharsets.US_ASCII));
        s.write(corpo);
        s.flush();
    }

    /* ---------- sala ---------- */

    private boolean aberta() { return agora() - vista < 40000; }

    /** A tela pergunta o que chegou depois do último que ela viu e espera um pouco se não houver nada. */
    private synchronized String esperar(int desde, String daVida, long espera) {
        vista = agora();
        if (!daVida.equals(vida) || desde > ultimo || desde < 0) desde = 0;
        int visto = desde;
        eventos.removeIf(e -> e.n <= visto);
        long limite = agora() + espera;
        while (true) {
            eventos.removeIf(e -> e.emoji && agora() - e.hora > 8000); // reação velha não interessa mais
            long falta = limite - agora();
            if (!eventos.isEmpty() || falta <= 0) break;
            try { wait(falta); } catch (InterruptedException e) { Thread.currentThread().interrupt(); break; }
            vista = agora();
        }
        JSONArray lista = new JSONArray();
        for (Evento e : eventos) lista.put(e.dados);
        int gente = 0;
        for (long h : convidados.values()) if (agora() - h < 60000) gente++;
        return montar("vida", vida, "n", ultimo, "convidados", gente, "eventos", lista).toString();
    }

    private synchronized boolean mostrar(String json) {
        try { estado = new JSONObject(json).toString(); return true; } catch (JSONException e) { return false; }
    }

    private synchronized String ver(String pessoa) {
        if (!aberta()) return "{\"aberta\":false}";
        if (PESSOA.matcher(pessoa).matches() && (convidados.size() < 200 || convidados.containsKey(pessoa))) convidados.put(pessoa, agora());
        return "{\"aberta\":true,\"estado\":" + estado + "}";
    }

    /** Um convidado pede uma música, tira a que pediu ou reage. */
    private String receber(String json) {
        JSONObject d;
        try { d = new JSONObject(json); } catch (JSONException e) { return nao("pedido inválido"); }
        String pessoa = escrito(d, "g"), o = escrito(d, "o");
        if (!PESSOA.matcher(pessoa).matches()) return nao("pedido inválido");
        JSONObject evento = montar("o", o, "g", pessoa, "nome", curto(escrito(d, "nome"), 14));
        if (o.equals("pedir")) {
            if (!VIDEO.matcher(escrito(d, "yt")).matches()) return nao("Aqui só dá para pedir vídeos do YouTube.");
            somar(evento, "yt", escrito(d, "yt"), "titulo", curto(escrito(d, "titulo"), 150));
        } else if (o.equals("tirar")) somar(evento, "id", d.optInt("id", -1));
        else if (o.equals("emoji") && EMOJIS.contains(escrito(d, "e"))) somar(evento, "e", escrito(d, "e"));
        else return nao("pedido inválido");
        synchronized (this) {
            if (!aberta()) return nao("A tela do karaokê está fechada.");
            if (o.equals("emoji")) {
                Long antes = reagiu.get(pessoa);
                if (antes != null && agora() - antes < 250) return "{\"ok\":true}";
                if (reagiu.size() > 200) reagiu.clear();
                reagiu.put(pessoa, agora());
            }
            if (eventos.size() >= MAXIMO_DE_EVENTOS) return nao("Muitos pedidos de uma vez. Tente daqui a pouco.");
            somar(evento, "n", ++ultimo);
            eventos.add(new Evento(ultimo, evento, o.equals("emoji")));
            notifyAll();
            return "{\"ok\":true,\"id\":" + ultimo + "}";
        }
    }

    private static String nao(String motivo) { return montar("ok", false, "motivo", motivo).toString(); }

    private static String escrito(JSONObject d, String nome) { Object v = d.opt(nome); return v instanceof String ? (String) v : ""; }

    private static String curto(String t, int maximo) {
        String s = t.replaceAll("[\\p{Cntrl}\\s]+", " ").trim();
        if (s.length() <= maximo) return s;
        return s.substring(0, Character.isHighSurrogate(s.charAt(maximo - 1)) ? maximo - 1 : maximo);
    }

    private static JSONObject montar(Object... pares) { return somar(new JSONObject(), pares); }

    private static JSONObject somar(JSONObject d, Object... pares) {
        try {
            for (int i = 0; i < pares.length; i += 2) d.put((String) pares[i], pares[i + 1]);
        } catch (JSONException e) { throw new IllegalArgumentException(e); }
        return d;
    }

    /* ---------- busca no YouTube ---------- */

    private String buscar(String texto) {
        texto = texto.trim();
        if (texto.isEmpty() || texto.length() > 200) return "{\"videos\":[]}";
        if (!PEDIU.matcher(texto).find()) texto += " karaokê";
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(youtube + "/results?hl=pt-BR&search_query=" + URLEncoder.encode(texto, "UTF-8")).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(12000);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36");
            c.setRequestProperty("Accept-Language", "pt-BR,pt;q=0.9");
            if (c.getResponseCode() != 200) return "{\"erro\":true}";
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream e = c.getInputStream()) { copiar(e, b); }
            String pagina = new String(b.toByteArray(), StandardCharsets.UTF_8);
            int i = pagina.indexOf("ytInitialData = ");
            if (i < 0) return "{\"erro\":true}";
            Map<String, JSONObject> achados = new java.util.LinkedHashMap<>();
            // O leitor de JSON para sozinho no fim do objeto.
            andar(new org.json.JSONTokener(pagina.substring(i + 16)).nextValue(), achados);
            List<JSONObject> primeiro = new ArrayList<>(), depois = new ArrayList<>();
            for (JSONObject v : achados.values()) (KARAOKE.matcher(escrito(v, "titulo") + " " + escrito(v, "canal")).find() ? primeiro : depois).add(v);
            primeiro.addAll(depois); // versões karaokê primeiro; clipes normais no fim
            JSONArray lista = new JSONArray();
            for (JSONObject v : primeiro.subList(0, Math.min(20, primeiro.size()))) lista.put(v);
            return montar("videos", lista).toString();
        } catch (IOException | JSONException | StackOverflowError e) {
            return "{\"erro\":true}";
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static void andar(Object o, Map<String, JSONObject> achados) {
        if (o instanceof JSONArray) {
            JSONArray l = (JSONArray) o;
            for (int i = 0; i < l.length(); i++) andar(l.opt(i), achados);
        } else if (o instanceof JSONObject) {
            JSONObject d = (JSONObject) o, v = d.optJSONObject("videoRenderer");
            if (v != null) {
                String id = escrito(v, "videoId"), tempo = frase(v, "lengthText");
                // Sem duração é transmissão ao vivo.
                if (VIDEO.matcher(id).matches() && !tempo.isEmpty() && !achados.containsKey(id))
                    achados.put(id, montar("yt", id, "titulo", frase(v, "title"), "canal", frase(v, "ownerText"), "tempo", tempo));
            }
            for (java.util.Iterator<String> k = d.keys(); k.hasNext(); ) andar(d.opt(k.next()), achados);
        }
    }

    private static String frase(JSONObject v, String nome) {
        JSONObject d = v.optJSONObject(nome);
        if (d == null) return "";
        JSONArray partes = d.optJSONArray("runs");
        if (partes == null) return escrito(d, "simpleText");
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < partes.length(); i++) if (partes.optJSONObject(i) != null) s.append(escrito(partes.optJSONObject(i), "text"));
        return s.toString();
    }
}
