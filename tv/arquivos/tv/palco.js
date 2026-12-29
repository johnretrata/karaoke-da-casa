// O que a tela que toca precisa para receber convidados: o QR code, a conversa com a sala no PC e as reações.
// Não depende do resto da página, para servir também ao app do celular.
var Palco = (function () {
  'use strict';

  /* ---------- QR code, versão 3, correção M (até 42 letras) ---------- */
  function qr(texto) {
    var T = 29, DADOS = 44, CORRECAO = 26, i, j, bits = [], m = [], fixo = [];
    if (texto.length > 42) return null;
    function por(valor, n) { while (n--) bits.push(valor >> n & 1); }
    por(4, 4); por(texto.length, 8);
    for (i = 0; i < texto.length; i++) por(texto.charCodeAt(i) & 255, 8);
    por(0, Math.min(4, DADOS * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    var bytes = [];
    for (i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (i = 0; bytes.length < DADOS; i++) bytes.push(i % 2 ? 17 : 236);
    // Correção de erros Reed-Solomon no corpo GF(256) do padrão.
    var exp = [], log = [], x = 1;
    for (i = 0; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 285; }
    function vezes(a, b) { return a && b ? exp[(log[a] + log[b]) % 255] : 0; }
    var gerador = [1];
    for (i = 0; i < CORRECAO; i++) {
      var novo = gerador.concat(0);
      for (j = 0; j < gerador.length; j++) novo[j + 1] ^= vezes(gerador[j], exp[i]);
      gerador = novo;
    }
    var resto = bytes.slice();
    for (i = 0; i < CORRECAO; i++) resto.push(0);
    for (i = 0; i < DADOS; i++) { var f = resto[i]; for (j = 0; j < gerador.length; j++) resto[i + j] ^= vezes(gerador[j], f); }
    var tudo = [];
    bytes.concat(resto.slice(DADOS)).forEach(function (b) { for (var k = 7; k >= 0; k--) tudo.push(b >> k & 1); });
    // Desenho: cantos, alinhamento, linhas de ritmo e formato.
    for (i = 0; i < T; i++) { m.push([]); fixo.push([]); for (j = 0; j < T; j++) { m[i][j] = 0; fixo[i][j] = false; } }
    function marcar(l, c, v) { if (l >= 0 && c >= 0 && l < T && c < T) { m[l][c] = v ? 1 : 0; fixo[l][c] = true; } }
    for (i = 0; i < T; i++) { marcar(6, i, i % 2 === 0); marcar(i, 6, i % 2 === 0); }
    [[3, 3], [3, T - 4], [T - 4, 3]].forEach(function (p) {
      for (var a = -4; a <= 4; a++) for (var b = -4; b <= 4; b++) { var d = Math.max(Math.abs(a), Math.abs(b)); marcar(p[0] + a, p[1] + b, d !== 2 && d !== 4); }
    });
    for (i = -2; i <= 2; i++) for (j = -2; j <= 2; j++) marcar(22 + i, 22 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    var formato = '101010000010010'; // correção M, máscara 0
    for (i = 0; i < 15; i++) {
      var v = formato.charAt(i) === '1';
      if (i < 6) marcar(8, i, v); else if (i < 8) marcar(8, i + 1, v); else if (i === 8) marcar(7, 8, v); else marcar(14 - i, 8, v);
      if (i < 7) marcar(T - 1 - i, 8, v); else marcar(8, T - 15 + i, v);
    }
    marcar(T - 8, 8, true);
    var n = 0, sobe = true;
    for (var c = T - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (i = 0; i < T; i++) for (j = 0; j < 2; j++) {
        var l = sobe ? T - 1 - i : i, k = c - j;
        if (!fixo[l][k]) m[l][k] = (tudo[n++] || 0) ^ ((l + k) % 2 === 0 ? 1 : 0);
      }
      sobe = !sobe;
    }
    return m;
  }
  function desenharQr(tela, texto) {
    var m = qr(texto), P = 10, borda = 4;
    if (!m) return false;
    tela.width = tela.height = (m.length + borda * 2) * P;
    var p = tela.getContext('2d');
    p.fillStyle = '#fff'; p.fillRect(0, 0, tela.width, tela.height);
    p.fillStyle = '#000';
    m.forEach(function (linha, i) { linha.forEach(function (v, j) { if (v) p.fillRect((j + borda) * P, (i + borda) * P, P, P); }); });
    return true;
  }

  /* ---------- reações ---------- */
  // Sobem pelos lados da tela, para não tampar a letra nem o vídeo.
  var lado = 0;
  function reagir(caixa, emoji, nome) {
    if (caixa.children.length > 24) caixa.removeChild(caixa.firstChild);
    var e = document.createElement('div'), n = document.createElement('small');
    e.className = 'reacao';
    e.textContent = emoji;
    n.textContent = nome || '';
    e.appendChild(n);
    var onde = 1 + Math.random() * 6;
    e.style[lado++ % 2 ? 'left' : 'right'] = onde + '%';
    e.style.animationDuration = 3.6 + Math.random() * 1.2 + 's';
    e.addEventListener('animationend', function () { if (e.parentNode) e.parentNode.removeChild(e); });
    caixa.appendChild(e);
  }

  /* ---------- sala ---------- */
  function novoCodigo() {
    var letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', c = '';
    while (c.length < 4) c += letras.charAt(Math.floor(Math.random() * letras.length));
    return c;
  }
  // enviar(metodo, caminho, corpo, espera, pronto(resposta), falhou()) fala com o PC.
  // guardado: { codigo, vida, n }; aoMudar é chamado para guardar de novo.
  function sala(guardado, enviar, aoReceber, aoMudar) {
    var ultimo = null, falhas = 0, convidados = 0, eu = { codigo: guardado.codigo, noAr: false, contar: contar };
    (function escutar() {
      enviar('GET', 'sala/palco?s=' + eu.codigo + '&desde=' + (guardado.n || 0) + '&vida=' + (guardado.vida || '') + (eu.noAr ? '' : '&ja=1'), undefined, 35000, function (r) {
        var voltou = !eu.noAr || r.vida !== guardado.vida;
        falhas = 0;
        eu.noAr = true;
        convidados = r.convidados;
        if (guardado.vida && r.vida !== guardado.vida) aoReceber({ o: 'reabriu' }); // o programa do PC fechou e abriu
        guardado.n = r.n; guardado.vida = r.vida;
        r.eventos.forEach(aoReceber);
        if (voltou && ultimo) { var u = ultimo; ultimo = null; contar(u); }
        aoMudar(guardado, convidados);
        setTimeout(escutar, 60);
      }, function () {
        if (eu.noAr) { eu.noAr = false; aoMudar(guardado, 0); }
        setTimeout(escutar, Math.min(15000, 2000 * ++falhas));
      });
    })();
    // Conta aos convidados o que toca e o que vem depois.
    function contar(estado) {
      var t = typeof estado === 'string' ? estado : JSON.stringify(estado);
      if (t === ultimo) return;
      ultimo = t;
      if (eu.noAr) enviar('POST', 'sala/estado?s=' + eu.codigo, t, 10000, function () {}, function () { if (ultimo === t) ultimo = null; });
    }
    return eu;
  }
  return { qr: qr, desenharQr: desenharQr, reagir: reagir, novoCodigo: novoCodigo, sala: sala };
})();
