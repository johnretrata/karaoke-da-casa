package br.karaokedacasa;

import android.app.AlertDialog;
import android.app.PendingIntent;
import android.app.ProgressDialog;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * Procura no GitHub uma versão mais nova do app, baixa e entrega ao instalador do Android.
 * Quem garante a origem é o próprio Android: ele só instala por cima um arquivo assinado com a mesma chave.
 */
@SuppressWarnings("deprecation") // ProgressDialog ainda é o jeito mais simples de mostrar o andamento
final class Atualizacao {
    private static final String INSTALOU = "br.karaokedacasa.INSTALACAO";
    private static final int MAIOR = 100 << 20;

    private final Tela tela;
    private boolean ocupado, fechado, registrado;
    /** Versão que espera a pessoa liberar a instalação nos ajustes do Android. */
    private JSONObject esperando;
    private ProgressDialog andamento;

    private final BroadcastReceiver resultado = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            int estado = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (estado == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirmar = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirmar != null) tela.startActivity(confirmar);
                return;
            }
            ocupado = false;
            if (estado == PackageInstaller.STATUS_SUCCESS || estado == PackageInstaller.STATUS_FAILURE_ABORTED) return;
            // A frase do Android vai no fim, em inglês e com o código: é ela que ajuda a achar a causa.
            String detalhe = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            erro(porque(estado) + (detalhe == null ? "" : "\n\nDetalhe: " + detalhe));
        }
    };

    private static String porque(int estado) {
        switch (estado) {
            case PackageInstaller.STATUS_FAILURE_STORAGE:
                return "Falta espaço no celular. Apague algo que não usa e tente de novo.";
            case PackageInstaller.STATUS_FAILURE_BLOCKED:
                return "A proteção do celular bloqueou a instalação. Se aparecer um aviso do Play Protect, toque em \"Mais detalhes\" para ver a opção de instalar.";
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
                return "O app que está no celular não combina com a versão nova. Desinstale o Karaokasa e instale de novo pela página de baixar. A fila e os tons salvos se perdem.";
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                return "Este celular não aceita a versão nova.";
            case PackageInstaller.STATUS_FAILURE_INVALID:
                return "O arquivo chegou com defeito. Tente atualizar de novo.";
            default:
                return "O Android não terminou a instalação. Reinicie o celular e tente de novo.";
        }
    }

    Atualizacao(Tela tela) { this.tela = tela; }

    /** Com {@code pedida}, a pessoa tocou no botão e recebe resposta mesmo quando não há nada novo. */
    void procurar(boolean pedida) {
        if (ocupado) return;
        ocupado = true;
        if (pedida) Toast.makeText(tela, "Procurando atualização…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            JSONObject nova = null;
            boolean falhou = false;
            try {
                ByteArrayOutputStream s = new ByteArrayOutputStream();
                // O número no fim evita receber uma resposta antiga guardada no caminho.
                baixar(BuildConfig.VERSOES + "?t=" + System.currentTimeMillis() / 60000, s, 1 << 20, null);
                JSONObject v = new JSONObject(new String(s.toByteArray(), StandardCharsets.UTF_8)).getJSONObject("android");
                if (v.getInt("codigo") > BuildConfig.VERSION_CODE && v.getString("arquivo").startsWith(BuildConfig.ARQUIVOS)) nova = v;
            } catch (IOException | JSONException e) {
                falhou = true;
            }
            JSONObject achada = nova;
            boolean semResposta = falhou;
            naTela(() -> {
                ocupado = false;
                if (achada != null) oferecer(achada);
                else if (pedida) Toast.makeText(tela, semResposta ? "Não consegui procurar. Confira a internet." : "Você já tem a versão mais nova (" + BuildConfig.VERSION_NAME + ").", Toast.LENGTH_LONG).show();
            });
        }).start();
    }

    private void oferecer(JSONObject v) {
        String novidades = v.optString("novidades");
        new AlertDialog.Builder(tela)
            .setTitle("Versão nova: " + v.optString("versao"))
            .setMessage((novidades.isEmpty() ? "" : novidades + "\n\n") + "Sua fila e seus tons continuam salvos. Depois de instalar, abra o app de novo.")
            .setPositiveButton("Atualizar", (d, w) -> preparar(v))
            .setNegativeButton("Depois", null)
            .show();
    }

    private void preparar(JSONObject v) {
        if (tela.getPackageManager().canRequestPackageInstalls()) { buscar(v); return; }
        new AlertDialog.Builder(tela)
            .setTitle("Falta uma permissão")
            .setMessage("Na próxima tela, ligue \"Permitir desta fonte\" para o Karaokasa e volte. É só na primeira vez.")
            .setPositiveButton("Abrir ajustes", (d, w) -> {
                esperando = v;
                try {
                    tela.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + tela.getPackageName())));
                } catch (ActivityNotFoundException e) {
                    esperando = null;
                    erro("Este aparelho não deixa instalar por aqui.");
                }
            })
            .setNegativeButton("Depois", null)
            .show();
    }

    /** Chamado quando a pessoa volta para o app: se ela liberou a instalação, continua de onde parou. */
    void voltou() {
        if (esperando == null) return;
        JSONObject v = esperando;
        esperando = null;
        if (tela.getPackageManager().canRequestPackageInstalls()) buscar(v);
    }

    private void buscar(JSONObject v) {
        if (ocupado) return;
        ocupado = true;
        andamento = new ProgressDialog(tela);
        andamento.setMessage("Baixando a versão " + v.optString("versao") + "…");
        andamento.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        andamento.setProgressNumberFormat(null);
        andamento.setCancelable(false);
        andamento.show();
        File arquivo = new File(tela.getCacheDir(), "atualizacao.apk");
        new Thread(() -> {
            String problema = null;
            try {
                MessageDigest conta = MessageDigest.getInstance("SHA-256");
                try (OutputStream s = new FileOutputStream(arquivo)) {
                    baixar(v.getString("arquivo"), s, MAIOR, conta);
                }
                StringBuilder h = new StringBuilder();
                for (byte b : conta.digest()) h.append(String.format("%02x", b));
                if (!h.toString().equalsIgnoreCase(v.getString("sha256"))) problema = "O arquivo chegou incompleto. Tente de novo.";
                else instalar(arquivo);
            } catch (IOException | JSONException e) {
                problema = "Não consegui baixar a versão nova. Confira a internet e tente de novo.";
            } catch (NoSuchAlgorithmException e) {
                throw new IllegalStateException(e);
            } finally {
                arquivo.delete();
            }
            String frase = problema;
            naTela(() -> {
                fecharAndamento();
                if (frase != null) { ocupado = false; erro(frase); }
            });
        }).start();
    }

    private void instalar(File arquivo) throws IOException {
        PackageInstaller instalador = tela.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(tela.getPackageName());
        p.setSize(arquivo.length());
        registrar();
        int numero = instalador.createSession(p);
        try (PackageInstaller.Session s = instalador.openSession(numero)) {
            try (InputStream e = new FileInputStream(arquivo); OutputStream d = s.openWrite("app", 0, arquivo.length())) {
                byte[] b = new byte[65536];
                for (int n; (n = e.read(b)) > 0; ) d.write(b, 0, n);
                s.fsync(d);
            }
            Intent aviso = new Intent(INSTALOU).setPackage(tela.getPackageName());
            // O instalador precisa poder completar este aviso com a tela de confirmação.
            int tipo = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            s.commit(PendingIntent.getBroadcast(tela, numero, aviso, tipo).getIntentSender());
        }
    }

    private synchronized void registrar() {
        if (registrado || fechado) return;
        IntentFilter f = new IntentFilter(INSTALOU);
        if (Build.VERSION.SDK_INT >= 33) tela.registerReceiver(resultado, f, Context.RECEIVER_NOT_EXPORTED);
        else tela.registerReceiver(resultado, f, BuildConfig.APPLICATION_ID + ".SO_NOSSO", null);
        registrado = true;
    }

    synchronized void fechar() {
        fechado = true;
        fecharAndamento();
        if (registrado) tela.unregisterReceiver(resultado);
        registrado = false;
    }

    private void fecharAndamento() {
        if (andamento != null) andamento.dismiss();
        andamento = null;
    }

    private void baixar(String url, OutputStream destino, int limite, MessageDigest conta) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) throw new IOException("resposta " + c.getResponseCode());
            int total = c.getContentLength(), lido = 0;
            try (InputStream e = c.getInputStream()) {
                byte[] b = new byte[65536];
                for (int n; (n = e.read(b)) > 0; ) {
                    if ((lido += n) > limite) throw new IOException("arquivo grande demais");
                    destino.write(b, 0, n);
                    if (conta == null) continue;
                    conta.update(b, 0, n);
                    int parte = total > 0 ? (int) (lido * 100L / total) : 0;
                    naTela(() -> { if (andamento != null) andamento.setProgress(parte); });
                }
            }
        } finally {
            c.disconnect();
        }
    }

    private void erro(String frase) {
        if (fechado || tela.isFinishing()) return;
        new AlertDialog.Builder(tela).setTitle("A atualização não terminou").setMessage(frase).setPositiveButton("OK", null).show();
    }

    private void naTela(Runnable r) {
        tela.runOnUiThread(() -> { if (!fechado && !tela.isFinishing()) r.run(); });
    }
}
