// Página do convidado: abre pelo QR code, coloca músicas na fila da tela e manda reações.
(function () {
  'use strict';
  var EMOJIS = ['👏', '❤️', '🔥', '😂', '😍', '🎤', '🎉', '🙈'], POR_PAGINA = 30; // a mesma lista de Sala.cs
  var id = function (x) { return document.getElementById(x); };
  var codigo = ((/^\?([a-z0-9]+)/i.exec(location.search) || [])[1] || '').toUpperCase(), eu = '', nome = '', meus = {};
  function ler(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function guardar(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* aba anônima: vale até fechar */ } }
  eu = ler('convidado');
  if (!/^[a-z0-9]{10,40}$/.test(eu)) { eu = Math.random().toString(36).slice(2) + Date.now().toString(36); guardar('convidado', eu); }
  nome = ler('nome');

  function pedir(caminho, corpo, pronto, falhou, espera) {
    var x = new XMLHttpRequest();
    x.open(corpo === undefined ? 'GET' : 'POST', caminho);
    x.timeout = espera || 12000;
    x.onload = function () { var r; try { if (x.status !== 200) throw 0; r = JSON.parse(x.responseText); } catch (e) { falhou(); return; } pronto(r); };
    x.onerror = x.ontimeout = falhou;
    x.send(corpo);
  }
  var tempoRecado;
  function avisar(t) { clearTimeout(tempoRecado); id('recado').textContent = t; tempoRecado = setTimeout(function () { id('recado').textContent = ''; }, 3500); }
  function mandar(o, dados, pronto) {
    dados.o = o; dados.g = eu; dados.nome = nome;
    pedir('/sala/pedir?s=' + codigo, JSON.stringify(dados), function (r) { if (r.ok) { if (pronto) pronto(r); } else avisar(r.motivo); }, function () { avisar('Não chegou. Você está no mesmo Wi-Fi?'); });
  }

  /* ---------- situação da tela ---------- */
  var situacao = null, falhas = 0;
  function mostrarParte(qual) { ['entrada', 'fechada', 'dentro'].forEach(function (p) { id(p).className = p === qual ? '' : 'oculto'; }); id('reacoes').className = qual === 'dentro' ? '' : 'oculto'; }
  function olhar() {
    pedir('/sala/ver?s=' + codigo + '&g=' + eu, undefined, function (r) {
      falhas = 0;
      if (!r.aberta) { mostrarParte('fechada'); id('porque').textContent = 'A tela do karaokê está fechada. Quando ela abrir, esta página volta sozinha. Se demorar, leia o QR code de novo.'; }
      else { mostrarParte('dentro'); desenhar(r.estado); }
      setTimeout(olhar, 2500);
    }, function () {
      if (++falhas > 2) { mostrarParte('fechada'); id('porque').textContent = 'Não encontrei o karaokê. Confira se este celular está no mesmo Wi-Fi da tela.'; }
      setTimeout(olhar, 3000);
    });
  }
  function desenhar(e) {
    var t = JSON.stringify(e);
    if (t === situacao) return;
    situacao = t;
    var caixa = id('tocando'), titulo = document.createElement('b'), quem = document.createElement('small');
    caixa.textContent = '';
    quem.textContent = e.agora ? 'Tocando agora' + (e.por ? ', pedida por ' + e.por : '') : 'Nada tocando';
    titulo.textContent = e.agora || 'Escolha a primeira música!';
    caixa.appendChild(quem); caixa.appendChild(titulo);
    // Uma tela que só toca YouTube não recebe músicas da pasta.
    var soYoutube = e.so === 'youtube';
    id('fonte').className = soYoutube ? 'oculto' : '';
    if (soYoutube && !noYoutube) mudarFonte(true);
    var fila = id('fila');
    fila.textContent = '';
    (e.fila || []).forEach(function (m, i) {
      var l = document.createElement('div'), n = document.createElement('span'), p = document.createElement('small');
      n.textContent = i + 1 + '. ' + m.titulo;
      p.textContent = m.id && meus[m.id] ? 'Pedida por você' : m.por ? 'Pedida por ' + m.por : '';
      n.appendChild(p); l.appendChild(n);
      if (m.id && meus[m.id]) {
        var b = document.createElement('button');
        b.textContent = 'Tirar';
        b.onclick = function () { b.disabled = true; mandar('tirar', { id: m.id }, function () { avisar('Tirada da fila'); }); };
        l.appendChild(b);
      }
      fila.appendChild(l);
    });
    if (!fila.children.length) { var v = document.createElement('p'); v.textContent = 'A fila está vazia.'; fila.appendChild(v); }
    if (e.mais) { var q = document.createElement('p'); q.textContent = 'e mais ' + e.mais; fila.appendChild(q); }
  }
  try { meus = JSON.parse(ler('meus-' + codigo)) || {}; } catch (e) { meus = {}; }

  /* ---------- busca ---------- */
  var noYoutube = ler('fonteConvidado') === 'youtube', PRIMEIRO = Object.keys(SUGESTOES)[0], topico = PRIMEIRO, texto = '', pagina = 0, vez = 0;
  function item(m, lista) {
    var b = document.createElement('button'), s = document.createElement('span');
    s.textContent = m.titulo;
    if (m.yt) {
      var foto = document.createElement('img'), p = document.createElement('small');
      foto.src = 'https://i.ytimg.com/vi/' + m.yt + '/mqdefault.jpg'; foto.alt = '';
      p.textContent = m.canal + (m.canal ? ', ' : '') + m.tempo;
      s.appendChild(p); b.appendChild(foto);
    }
    b.appendChild(s);
    b.onclick = function () {
      if (m.procurar) { id('campo').value = m.procurar; buscar(); scrollTo(0, 0); return; }
      b.disabled = true;
      setTimeout(function () { b.disabled = false; }, 2500); // um toque duplo não pede duas vezes
      var i = lista.indexOf(m);
      mandar('pedir', m.yt ? { yt: m.yt, titulo: m.titulo, outras: lista.slice(i + 1, i + 6).map(function (v) { return { yt: v.yt, titulo: v.titulo }; }) } : { m: m.m }, function (r) {
        meus[r.id] = 1;
        guardar('meus-' + codigo, JSON.stringify(meus));
        avisar('Pedido enviado: ' + m.titulo);
      });
    };
    id('musicas').appendChild(b);
  }
  function consultar(caminho, corpo, pronto) {
    var minha = ++vez;
    id('aviso').textContent = 'Procurando…';
    (function tentar() {
      pedir(caminho, corpo, function (r) {
        if (minha !== vez) return;
        if (r.lendo) { setTimeout(tentar, 1500); return; }
        id('aviso').textContent = '';
        pronto(r);
      }, function () { if (minha === vez) id('aviso').textContent = 'A busca não respondeu. Tente de novo.'; }, 25000);
    })();
  }
  function listar(p) {
    pagina = p;
    if (!p) id('musicas').textContent = '';
    id('mais').className = 'oculto';
    if (noYoutube && topico) {
      vez++;
      id('aviso').textContent = '';
      (SUGESTOES[topico] || []).forEach(function (s) { var x = s.split('|'); item({ titulo: x[1] ? x[1] + ' - ' + x[0] : x[0], procurar: x.join(' ') }); });
      return;
    }
    if (noYoutube) {
      consultar('/youtube?q=' + encodeURIComponent(texto), undefined, function (r) {
        if (r.erro || !r.videos.length) { id('aviso').textContent = r.erro ? 'A busca no YouTube falhou. Tente de novo.' : 'Nada encontrado. Tente só o nome da música.'; return; }
        r.videos.forEach(function (v) { item(v, r.videos); });
      });
      return;
    }
    var n = 'n=' + POR_PAGINA + '&p=' + p;
    consultar(topico ? '/sugestoes?' + n + (topico !== PRIMEIRO ? '&estilo=' + encodeURIComponent(topico) : '') : '/buscar?q=' + encodeURIComponent(texto) + '&' + n,
      topico ? (SUGESTOES[topico] || []).join('\n') : undefined, function (r) {
        r.musicas.forEach(function (m) { item(m, r.musicas); });
        if (!r.total) id('aviso').textContent = 'Nada encontrado. Tente só uma palavra ou procure no YouTube.';
        id('mais').className = (p + 1) * POR_PAGINA < r.total ? '' : 'oculto';
      });
  }
  function marcar() { [].forEach.call(id('grupos').children, function (b) { b.className = b.textContent === topico ? 'marcado' : ''; }); }
  function buscar() {
    texto = id('campo').value.trim();
    topico = texto ? null : PRIMEIRO;
    marcar();
    listar(0);
  }
  function mudarFonte(y) {
    noYoutube = y;
    guardar('fonteConvidado', y ? 'youtube' : 'pasta');
    id('daPasta').className = y ? '' : 'marcado';
    id('doYoutube').className = y ? 'marcado' : '';
    if (id('campo').value.trim()) buscar(); else { topico = topico || PRIMEIRO; marcar(); listar(0); }
  }
  Object.keys(SUGESTOES).forEach(function (g) {
    var b = document.createElement('button');
    b.textContent = g;
    b.onclick = function () { id('campo').value = texto = ''; topico = g; marcar(); listar(0); };
    id('grupos').appendChild(b);
  });
  id('daPasta').onclick = function () { mudarFonte(false); };
  id('doYoutube').onclick = function () { mudarFonte(true); };
  id('busca').onsubmit = function (e) { e.preventDefault(); id('campo').blur(); buscar(); };
  id('mais').onclick = function () { listar(pagina + 1); };

  /* ---------- reações ---------- */
  EMOJIS.forEach(function (e) {
    var b = document.createElement('button');
    b.textContent = e;
    b.setAttribute('aria-label', 'Reagir com ' + e);
    b.onclick = function () { mandar('emoji', { e: e }); };
    id('emojis').appendChild(b);
  });

  // Quem tem o app no Android pode entrar por ele. O navegador não conta se o app existe; sem ele, volta para esta página.
  if (/Android/.test(navigator.userAgent) && codigo) {
    var pagina = location.origin + '/c?' + codigo;
    id('noApp').className = '';
    id('noApp').href = 'intent://' + location.host + '/c?' + codigo + '#Intent;scheme=karaokasa;package=br.karaokedacasa;S.browser_fallback_url=' + encodeURIComponent(pagina + '&semApp') + ';end';
    if (/&semApp$/.test(location.search)) { id('noApp').className = 'oculto'; avisar('Este celular não tem o app atualizado. Continue por aqui.'); }
  }

  function entrar() { mudarFonte(noYoutube); olhar(); }
  id('entrada').onsubmit = function (e) {
    e.preventDefault();
    nome = id('nome').value.trim().slice(0, 14);
    if (!nome) { id('nome').focus(); return; }
    guardar('nome', nome);
    entrar();
  };
  if (!/^[A-Z0-9]{4,8}$/.test(codigo)) { mostrarParte('fechada'); id('porque').textContent = 'Leia o QR code que aparece na tela do karaokê.'; }
  else if (nome) entrar();
  else { mostrarParte('entrada'); id('nome').focus(); }
})();
