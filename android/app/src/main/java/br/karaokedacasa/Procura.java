package br.karaokedacasa;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Proxy;
import java.net.Socket;
import java.net.SocketException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Acha o PC que está com o Karaokasa na TV aberto. */
final class Procura {
    private static final int[] PORTAS = {80, 8080, 8081, 8888}; // as mesmas que o programa do PC tenta usar
    private static final Pattern ENDERECO = Pattern.compile("(?:http://)?(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})(?::(\\d{1,5}))?/?");

    private Procura() { }

    /** Deixa o endereço no formato http://192.168.0.10:8080, ou devolve null se não for de rede particular. */
    static String limpar(String digitado) {
        Matcher m = ENDERECO.matcher(digitado.trim());
        if (!m.matches()) return null;
        int[] n = new int[4];
        for (int i = 0; i < 4; i++) if ((n[i] = Integer.parseInt(m.group(i + 1))) > 255) return null;
        if (!(n[0] == 10 || n[0] == 192 && n[1] == 168 || n[0] == 172 && n[1] >= 16 && n[1] < 32)) return null;
        int porta = m.group(5) == null ? 80 : Integer.parseInt(m.group(5));
        if (porta < 1 || porta > 65535) return null;
        return "http://" + n[0] + "." + n[1] + "." + n[2] + "." + n[3] + (porta == 80 ? "" : ":" + porta);
    }

    /** Demora alguns segundos: chamar fora da tela. */
    static String procurar(List<String> conhecidos) {
        // Cada endereço vale em todas as portas: o programa do PC muda de porta se a de costume estiver ocupada.
        List<String> todos = new ArrayList<>();
        for (String e : conhecidos) for (int porta : PORTAS) {
            String outro = limpar(e.substring("http://".length()).replaceFirst(":.*", "") + ":" + porta);
            if (!todos.contains(outro)) todos.add(outro);
        }
        for (String e : conhecidos) if (!todos.contains(e)) todos.add(e);
        String achado = primeiro(todos);
        return achado != null ? achado : varrer(redes());
    }

    /** Testa todos os conhecidos ao mesmo tempo, mas vale a ordem da lista: em casa, o Wi-Fi ganha do ZeroTier. */
    private static String primeiro(List<String> conhecidos) {
        if (conhecidos.isEmpty()) return null;
        ExecutorService turma = Executors.newFixedThreadPool(conhecidos.size());
        try {
            List<Future<Boolean>> testes = new ArrayList<>();
            for (String e : conhecidos) testes.add(turma.submit(() -> eNosso(e, 4000))); // pela internet a resposta demora mais
            for (int i = 0; i < testes.size(); i++) if (testes.get(i).get()) return conhecidos.get(i);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException e) { /* esse endereço não serve */ } finally {
            turma.shutdownNow();
        }
        return null;
    }

    /** Pergunta ao PC em que endereços ele atende. Versões antigas do programa não sabem responder. */
    static List<String> perguntar(String endereco) {
        List<String> r = new ArrayList<>();
        String resposta = baixar(endereco + "/ligacao", 5000);
        if (resposta == null) return r;
        String porta = endereco.substring("http://".length()).replaceFirst("^[^:]*", "");
        Matcher m = Pattern.compile("\"([\\d.]+)\"").matcher(resposta);
        while (m.find()) {
            String limpo = limpar(m.group(1) + porta);
            if (limpo != null && !r.contains(limpo)) r.add(limpo);
        }
        return r;
    }

    static String varrer(List<String> redes) {
        AtomicReference<String> achado = new AtomicReference<>();
        ExecutorService turma = Executors.newFixedThreadPool(64);
        for (int porta : PORTAS) for (String rede : redes) for (int i = 1; i < 255; i++) {
            String ip = rede + i;
            turma.execute(() -> {
                if (achado.get() != null || !aberta(ip, porta)) return;
                String endereco = limpar(ip + ":" + porta);
                if (endereco != null && eNosso(endereco, 3000) && achado.compareAndSet(null, endereco)) turma.shutdownNow();
            });
        }
        turma.shutdown();
        try {
            turma.awaitTermination(25, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        turma.shutdownNow();
        return achado.get();
    }

    private static boolean aberta(String ip, int porta) {
        try (Socket s = new Socket(Proxy.NO_PROXY)) {
            s.connect(new InetSocketAddress(ip, porta), 600);
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /** Outros aparelhos da casa, como o roteador, também respondem na porta 80: confere se a página é a do karaokê. */
    private static boolean eNosso(String endereco, int espera) {
        String pagina = baixar(endereco + "/", espera);
        // O programa do PC se chamava Karaokê da Casa até a versão 1.2.1.
        return pagina != null && (pagina.contains("<title>Karaokasa</title>") || pagina.contains("<title>Karaokê da Casa</title>")) && pagina.contains("tv/tv.js");
    }

    /** O convite vem de fora do app: só vale se for de rede particular e se a página for mesmo a do convidado. */
    static boolean eConvite(String endereco) {
        String pagina = baixar(endereco, 6000);
        return pagina != null && pagina.contains("<title>Karaokasa: peça sua música</title>");
    }

    private static String baixar(String url, int espera) { return enviar(url, null, espera); }

    /** Com corpo, é um POST. Devolve null se o PC não respondeu direito. */
    static String enviar(String url, String corpo, int espera) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
            c.setConnectTimeout(Math.min(espera, 5000));
            c.setReadTimeout(espera);
            c.setInstanceFollowRedirects(false);
            if (corpo != null) {
                byte[] dados = corpo.getBytes(StandardCharsets.UTF_8);
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(dados.length);
                try (OutputStream s = c.getOutputStream()) { s.write(dados); }
            }
            if (c.getResponseCode() != 200) return null;
            byte[] b = new byte[40000];
            int total = 0;
            try (InputStream e = c.getInputStream()) {
                for (int n; total < b.length && (n = e.read(b, total, b.length - total)) > 0; ) total += n;
            }
            return new String(b, 0, total, StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** O endereço deste celular no Wi-Fi, ou no roteador de internet que ele mesmo abriu. Null se não estiver em nenhum. */
    static String meuEndereco() {
        List<String> r = enderecos();
        return r.isEmpty() ? null : r.get(0);
    }

    /** Começo dos endereços da rede de casa, como "192.168.0.". */
    private static List<String> redes() {
        List<String> r = new ArrayList<>();
        for (String ip : enderecos()) {
            String rede = ip.substring(0, ip.lastIndexOf('.') + 1);
            if (!r.contains(rede)) r.add(rede);
        }
        return r;
    }

    /** Endereços deste celular nas redes de casa, o do Wi-Fi primeiro. A internet da operadora não entra. */
    private static List<String> enderecos() {
        List<String> r = new ArrayList<>();
        try {
            for (NetworkInterface i : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!i.getName().matches("(wlan|swlan|ap|eth).*") || !i.isUp()) continue;
                for (InetAddress a : Collections.list(i.getInetAddresses())) {
                    String ip = a.getHostAddress();
                    if (!(a instanceof Inet4Address) || limpar(ip) == null) continue;
                    if (i.getName().startsWith("wlan")) r.add(0, ip); else r.add(ip);
                }
            }
        } catch (SocketException e) { /* sem rede: não há onde procurar */ }
        return r;
    }
}
