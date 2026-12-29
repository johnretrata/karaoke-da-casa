package br.karaokedacasa;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.UserAgentMetadata;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Mostra o YouTube com a nossa tela por cima, como o programa do Windows. */
public class Tela extends Activity {
    private static final String INICIO = "https://www.youtube.com/?app=desktop&hl=pt-BR#karaoke-da-casa";
    /** Endereço que o botão "Músicas do PC" abre; o app o reconhece e não sai para a internet. */
    private static final String IR_AO_PC = "https://www.youtube.com/karaoke-da-casa/pc";
    /** Endereço do botão que procura uma versão nova do app. */
    private static final String ATUALIZAR = "https://www.youtube.com/karaoke-da-casa/atualizar";
    /** Endereço inventado, atendido pelo próprio app: o processador de som precisa vir do mesmo site da página. */
    private static final String SOM = "/karaoke-da-casa/stretch.js";
    private static final String SEM_FESTA = "Não encontrei a festa.\nConfira se este celular está no mesmo Wi-Fi e leia o QR code de novo.";
    private static final String[] ROTEIROS = {"chrome.js", "stretch.js", "tom.js", "cdg.js", "sugestoes.js", "palco.js", "convidados.js", "karaoke.js", "android.js"};

    private FrameLayout caixa;
    private LinearLayout aviso;
    private TextView texto;
    private Button tentar, irAoPc;
    private WebView web;
    private String roteiro, roteiroPc;
    /** Endereço do Karaokasa na TV no PC que está em uso, como http://192.168.0.10:8080. */
    private volatile String pc;
    /** Todos os endereços conhecidos do PC: os de casa primeiro, depois o do ZeroTier. */
    private List<String> conhecidos = new ArrayList<>();
    private boolean falhou, noPc;
    private int busca;
    private int quedas;
    private Atualizacao atualizacao;
    /** Página da festa de outra pessoa, quando este celular entrou como convidado. */
    private String visita;
    /** Onde os convidados chegam. Só existe depois de alguém tocar em "Convidar com QR code". */
    private volatile Festa festa;
    private final ExecutorService recados = Executors.newCachedThreadPool();

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        caixa = new FrameLayout(this);
        caixa.setBackgroundColor(Color.rgb(7, 22, 102));
        montarAviso();
        setContentView(caixa);
        try {
            roteiro = juntar();
            roteiroPc = ler("pc.js");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        atualizacao = new Atualizacao(this);
        atualizacao.procurar(false);
        // Celular com o WebView desativado: sem este aviso o app fechava sozinho ao abrir.
        if (WebViewCompat.getCurrentWebViewPackage(this) == null) { desistir(); return; }
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest pedido) {
                return som(pedido.getUrl());
            }
        });
        for (String e : getPreferences(MODE_PRIVATE).getString("pc", "").split(" ")) {
            String limpo = Procura.limpar(e);
            if (limpo != null) conhecidos.add(limpo);
        }
        criar();
        if (estado == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) receberConvite(getIntent());
    }

    @Override
    protected void onNewIntent(Intent convite) {
        super.onNewIntent(convite);
        receberConvite(convite);
    }

    /** Convite do botão "Abrir no app Karaokasa", como karaokasa://192.168.0.10:8080/c?ABCD. */
    private void receberConvite(Intent convite) {
        Uri u = convite.getData();
        if (web == null || u == null || !"karaokasa".equals(u.getScheme())) return;
        String festaDeOutro = u.getEncodedAuthority() == null ? null : Procura.limpar(u.getEncodedAuthority()), codigo = u.getEncodedQuery();
        if (festaDeOutro == null || codigo == null || !codigo.matches("[A-Z0-9]{4,8}")) return;
        entrarNaFesta(festaDeOutro + "/c?" + codigo);
    }

    private void entrarNaFesta(String pagina) {
        int minha = ++busca;
        visita = pagina;
        web.stopLoading();
        avisar("Entrando na festa…", false);
        new Thread(() -> {
            boolean certo = Procura.eConvite(pagina);
            runOnUiThread(() -> {
                if (minha != busca || web == null || isFinishing()) return;
                if (!certo) { avisar(SEM_FESTA, true); return; }
                noPc = false;
                web.loadUrl(pagina);
                Toast.makeText(this, "Para sair da festa, use o botão Voltar", Toast.LENGTH_LONG).show();
            });
        }).start();
    }

    private void montarAviso() {
        aviso = new LinearLayout(this);
        aviso.setOrientation(LinearLayout.VERTICAL);
        aviso.setGravity(Gravity.CENTER);
        aviso.setPadding(60, 60, 60, 60);
        aviso.setBackgroundColor(Color.rgb(7, 22, 102));
        aviso.setClickable(true); // o toque não passa para a página que está por baixo
        texto = new TextView(this);
        texto.setTextColor(Color.WHITE);
        texto.setTextSize(20);
        texto.setGravity(Gravity.CENTER);
        texto.setPadding(0, 0, 0, 40);
        tentar = new Button(this);
        tentar.setText("Tentar de novo");
        tentar.setOnClickListener(v -> {
            if (web == null) recreate(); else if (visita != null) entrarNaFesta(visita); else abrir();
        });
        irAoPc = new Button(this);
        irAoPc.setText("Músicas do PC");
        irAoPc.setOnClickListener(v -> abrirPc());
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        aviso.addView(texto);
        aviso.addView(tentar, p);
        aviso.addView(irAoPc, p);
    }

    private void avisar(String frase, boolean erro) {
        falhou = erro;
        texto.setText(frase);
        tentar.setVisibility(erro ? View.VISIBLE : View.GONE);
        irAoPc.setVisibility(erro && web != null ? View.VISIBLE : View.GONE);
        aviso.setVisibility(View.VISIBLE);
    }

    /** Os roteiros rodam juntos, dentro de uma função, para não se misturarem com os da página. */
    private String juntar() throws IOException {
        StringBuilder s = new StringBuilder(ler("abre.js")).append('\n');
        s.append("const VERSAO_DO_APP = '").append(BuildConfig.VERSION_NAME).append("';\n");
        for (String nome : ROTEIROS) s.append(ler(nome)).append('\n');
        return s.append(ler("fecha.js")).toString();
    }

    private String ler(String nome) throws IOException {
        try (InputStream e = getAssets().open(nome)) {
            ByteArrayOutputStream s = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = e.read(b)) > 0; ) s.write(b, 0, n);
            return new String(s.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    @SuppressLint("SetJavaScriptEnabled") // o YouTube não funciona sem JavaScript
    private void criar() {
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(7, 22, 102));
        WebSettings c = web.getSettings();
        c.setJavaScriptEnabled(true);
        c.setDomStorageEnabled(true);
        c.setMediaPlaybackRequiresUserGesture(false); // a próxima da fila começa sozinha
        c.setAllowFileAccess(false);
        c.setAllowContentAccess(false);
        c.setTextZoom(100);
        // Pede a versão para computador do YouTube, a mesma que o karaokê do Windows usa.
        String versao = c.getUserAgentString().replaceAll("(?s).*Chrome/(\\d+).*", "$1");
        c.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + versao + ".0.0.0 Safari/537.36");

        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            WebSettingsCompat.setUserAgentMetadata(c, new UserAgentMetadata.Builder(WebSettingsCompat.getUserAgentMetadata(c)).setMobile(false).setPlatform("Linux").setModel("").build());
        }

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest pedido) {
                return som(pedido.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest pedido) {
                if (!pedido.isForMainFrame()) return false;
                if (IR_AO_PC.equals(pedido.getUrl().toString())) { abrirPc(); return true; }
                if (ATUALIZAR.equals(pedido.getUrl().toString())) { atualizacao.procurar(true); return true; }
                if (doYouTube(pedido.getUrl())) { noPc = false; return false; }
                if (doPc(pedido.getUrl()) || pedido.getUrl().toString().equals(visita)) return false;
                // Links de anúncios e outros sites abrem no navegador normal, e só quando alguém toca neles.
                if (pedido.hasGesture() && "https".equals(pedido.getUrl().getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, pedido.getUrl()).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException e) { /* celular sem navegador */ }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) && doYouTube(Uri.parse(url))) v.evaluateJavascript(roteiro, null);
                if (doPc(Uri.parse(url))) v.evaluateJavascript(roteiroPc, null);
                if (!falhou) aviso.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest pedido, WebResourceError erro) {
                if (!pedido.isForMainFrame()) return;
                if (visita != null) avisar(SEM_FESTA, true);
                else if (noPc) perguntarPc("O PC parou de responder. O programa Karaokasa na TV está aberto nele?");
                else avisar("O YouTube não abriu.\nConfira a internet e tente de novo.", true);
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detalhe) {
                caixa.removeAllViews();
                v.destroy();
                if (++quedas <= 2) criar(); else desistir();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                // Versão de teste: um defeito nosso aparece na tela, para sabermos o que houve em cada celular.
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR && m.message().startsWith("Karaokê:")) {
                    Toast.makeText(Tela.this, m.message(), Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, roteiro, Collections.singleton("https://www.youtube.com"));
        }
        // Os convidados chegam ao app, e a página do YouTube não alcança outro endereço: o app leva os recados.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "karaokasaFesta", Collections.singleton("https://www.youtube.com"), (v, recado, origem, principal, resposta) -> {
                if (principal && recado.getData() != null) falarComAFesta(recado.getData(), resposta);
            });
        }
        ViewGroup.LayoutParams tudo = new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        caixa.addView(web, tudo);
        caixa.addView(aviso, tudo);
        if (visita != null) entrarNaFesta(visita); else abrir(); // o navegador interno pode ter caído no meio da festa
    }

    /** Começa a receber os convidados neste celular e conta à página o endereço que vai no QR code. */
    private synchronized String abrirFesta() {
        try {
            if (festa == null) festa = new Festa(sala(), getAssets()::open, "https://www.youtube.com");
            String ip = Procura.meuEndereco();
            return new JSONObject().put("ip", ip == null ? "" : ip).put("porta", festa.porta()).put("sala", sala()).toString();
        } catch (IOException | JSONException e) {
            return null;
        }
    }

    private void falarComAFesta(String recado, JavaScriptReplyProxy resposta) {
        int id, espera;
        String caminho, corpo;
        try {
            JSONObject p = new JSONObject(recado);
            id = p.getInt("id");
            caminho = p.getString("caminho");
            corpo = p.isNull("corpo") ? null : p.getString("corpo");
            espera = Math.max(1000, Math.min(40000, p.optInt("espera", 10000)));
        } catch (JSONException e) {
            return;
        }
        recados.execute(() -> {
            String texto = null;
            if (caminho.equals("abrir")) texto = abrirFesta();
            else if (festa != null && caminho.matches("sala/(palco|estado)\\?[\\w=&]*")) texto = Procura.enviar(festa.endereco() + "/" + caminho, corpo, espera);
            String r = texto;
            runOnUiThread(() -> {
                if (web == null || isFinishing()) return;
                try {
                    resposta.postMessage(new JSONObject().put("id", id).put("texto", r == null ? JSONObject.NULL : r).toString());
                } catch (JSONException | IllegalStateException e) { /* a página já trocou */ }
            });
        });
    }

    /** O código fica guardado, para os convidados não lerem o QR code de novo a cada vez que o app abre. */
    private String sala() {
        String s = getPreferences(MODE_PRIVATE).getString("sala", "");
        if (!s.isEmpty()) return s;
        String letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        SecureRandom acaso = new SecureRandom();
        StringBuilder novo = new StringBuilder();
        while (novo.length() < 5) novo.append(letras.charAt(acaso.nextInt(letras.length())));
        getPreferences(MODE_PRIVATE).edit().putString("sala", novo.toString()).apply();
        return novo.toString();
    }

    private void abrir() {
        visita = null;
        noPc = false;
        busca++;
        avisar("Abrindo o karaokê…", false);
        web.loadUrl(INICIO);
    }

    /** Procura o PC com o Karaokasa na TV aberto: primeiro nos endereços conhecidos, depois na rede de casa. */
    private void abrirPc() {
        visita = null;
        int minha = ++busca;
        avisar("Procurando o seu PC…", false);
        List<String> antigos = new ArrayList<>(conhecidos);
        new Thread(() -> {
            String achado = Procura.procurar(antigos);
            runOnUiThread(() -> {
                if (minha != busca || web == null || isFinishing()) return;
                if (achado != null) entrarNoPc(achado); else perguntarPc("Não encontrei o PC.");
            });
        }).start();
    }

    private void entrarNoPc(String endereco) {
        pc = endereco;
        noPc = true;
        guardar(endereco, new ArrayList<>());
        // O PC conta em que outros endereços atende. Assim, fora de casa, o app já sabe o do ZeroTier.
        new Thread(() -> {
            List<String> outros = Procura.perguntar(endereco);
            runOnUiThread(() -> { if (!outros.isEmpty()) guardar(endereco, outros); });
        }).start();
        avisar("Abrindo as músicas do PC…", false);
        web.loadUrl(endereco + "/?sala=" + sala());
    }

    private void guardar(String endereco, List<String> doPc) {
        List<String> novos = new ArrayList<>(doPc);
        if (doPc.isEmpty()) novos.addAll(conhecidos);
        if (!novos.contains(endereco)) novos.add(endereco);
        conhecidos = novos;
        getPreferences(MODE_PRIVATE).edit().putString("pc", TextUtils.join(" ", novos)).apply();
    }

    private void perguntarPc(String motivo) {
        if (isFinishing()) return;
        avisar(motivo, true);
        EditText campo = new EditText(this);
        campo.setHint("192.168.0.10");
        campo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        campo.setSingleLine(true);
        if (!conhecidos.isEmpty()) campo.setText(conhecidos.get(conhecidos.size() - 1).substring("http://".length()));
        FrameLayout moldura = new FrameLayout(this);
        moldura.setPadding(60, 0, 60, 0);
        moldura.addView(campo);
        new AlertDialog.Builder(this)
            .setTitle(motivo)
            .setMessage("1. Abra o KaraokeNaTV no PC.\n2. Em casa, deixe o celular no mesmo Wi-Fi do PC.\n3. Fora de casa, ligue o ZeroTier no celular e no PC.\n\nSe ainda não achar, digite o endereço que aparece na janela do programa:")
            .setView(moldura)
            .setPositiveButton("Entrar", (d, w) -> {
                String endereco = Procura.limpar(campo.getText().toString());
                if (endereco != null) entrarNoPc(endereco); else perguntarPc("Esse endereço não parece ser do seu PC.");
            })
            .setNeutralButton("Procurar de novo", (d, w) -> abrirPc())
            .setNegativeButton("YouTube", (d, w) -> abrir())
            .setCancelable(false)
            .show();
    }

    private boolean doPc(Uri u) {
        return pc != null && pc.equals(u.getScheme() + "://" + u.getEncodedAuthority());
    }

    /** O navegador do Android fechou sozinho várias vezes seguidas: para de insistir e explica. */
    private void desistir() {
        web = null;
        avisar("O navegador interno do Android está falhando ou desativado.\nAtive ou atualize o \"Android System WebView\" e o Chrome na Play Store e tente de novo.", true);
        caixa.addView(aviso);
    }

    private static boolean doYouTube(Uri u) {
        String site = u.getHost();
        return "https".equals(u.getScheme()) && site != null && (site.equals("youtube.com") || site.endsWith(".youtube.com"));
    }

    private WebResourceResponse som(Uri u) {
        if (!"www.youtube.com".equals(u.getHost()) || !SOM.equals(u.getPath())) return null;
        try {
            Map<String, String> campos = new HashMap<>();
            campos.put("Cache-Control", "no-store");
            return new WebResourceResponse("application/javascript", "utf-8", 200, "OK", campos, getAssets().open("stretch.js"));
        } catch (IOException e) {
            return null;
        }
    }

    /** Voltar, na letra, mostra a lista de músicas; na lista, sai do app. */
    @Override
    public void onBackPressed() {
        if (web == null) { finish(); return; }
        if (visita != null) { abrir(); return; }
        web.evaluateJavascript("!!(window.karaokeVoltar && window.karaokeVoltar())", r -> { if (!"true".equals(r)) finish(); });
    }

    @Override
    protected void onPause() {
        if (web != null) {
            // Sai do app, para a música.
            web.evaluateJavascript("document.querySelectorAll('video, audio').forEach(m => m.pause())", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        atualizacao.voltou();
    }

    @Override
    protected void onDestroy() {
        atualizacao.fechar();
        recados.shutdownNow();
        if (festa != null) festa.fechar();
        caixa.removeAllViews();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean temFoco) {
        super.onWindowFocusChanged(temFoco);
        if (!temFoco) return;
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.hide(WindowInsets.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            // Sem as barras do sistema, o espaço do teclado e do recorte da câmera fica por nossa conta.
            caixa.setOnApplyWindowInsetsListener((v, i) -> {
                android.graphics.Insets e = i.getInsets(WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(e.left, e.top, e.right, e.bottom);
                return i;
            });
            caixa.requestApplyInsets();
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
        }
    }
}
