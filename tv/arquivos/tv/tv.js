// Tela do karaokê na TV e no celular. O PC prepara o som em cada tom; o aparelho só toca e pinta a letra.
(function () {
  'use strict';
  var TOM_MAX = 7, POR_PAGINA = innerHeight > innerWidth || innerHeight <= 500 ? 40 : 10; // no celular a lista rola
  var id = function (x) { return document.getElementById(x); };
  var som = id('som'), letra = id('letra'), recado = id('recado'), campo = id('campo');
  // tocando: { m, titulo, tom, letra }; tom é o que se ouve, querido é o que foi pedido.
  var tocando = null, querido = 0, fila = [], naLista = true, preparo = 0, carregando = null;
  // A palavra acende antes do som: é o tempo que ficou melhor cantando em uma TV de verdade.
  var avanco = 0, tons = {};
  try {
    var a = parseFloat(localStorage.getItem('adianto'));
    if (a >= -1 && a <= 2) avanco = a;
    tons = JSON.parse(localStorage.getItem('tons')) || {};
  } catch (e) { /* TV que não guarda nada: usa o padrão */ }
  // Qualidade do som: 'alta' é o WAV; 'leve' é comprimido; 'auto' usa a alta em casa e a leve fora.
  var QUALIDADES = { auto: 'Automática', alta: 'Alta', leve: 'Leve' }, qualidade = 'auto', fora = false;
  var tocaLeve = !!som.canPlayType('audio/webm; codecs="opus"');
  try { var q = localStorage.getItem('qualidade'); if (QUALIDADES[q]) qualidade = q; } catch (e) { /* idem */ }
  function leve() { return tocaLeve && (qualidade === 'leve' || (qualidade === 'auto' && fora)) ? 1 : 0; }
  // Cada página aberta tem um nome, para o PC não misturar os pedidos de vários aparelhos.
  var quem = 'quem=' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  function endereco(o, m, tom, l) { return o + '?m=' + m + '&tom=' + tom + '&leve=' + l + '&' + quem; }
  function guardar(nome, valor) { try { localStorage.setItem(nome, valor); } catch (e) { /* idem */ } }

  /* ---------- conversa com o PC ---------- */
  function pedir(endereco, pronto, falhou, corpo, espera) {
    var x = new XMLHttpRequest();
    x.open(corpo === undefined ? 'GET' : 'POST', endereco);
    x.timeout = espera || 15000;
    x.onload = function () {
      var r;
      try { if (x.status !== 200) throw new Error('HTTP ' + x.status); r = JSON.parse(x.responseText); } catch (e) { falhou(e); return; }
      pronto(r);
    };
    x.onerror = x.ontimeout = function () { falhou(new Error('sem resposta')); };
    x.send(corpo);
  }
  var SEM_PC = 'O PC não respondeu. O Karaokasa na TV está aberto nele?';
  function relatar(o, dados) {
    var x = new XMLHttpRequest();
    x.open('POST', 'relato?' + quem);
    x.send(JSON.stringify({ o: o, dados: dados || {} }));
  }
  window.onerror = function (m, f, l) { relatar('erro', { mensagem: String(m), linha: l }); };
  relatar('abriu', { navegador: navigator.userAgent, tela: innerWidth + 'x' + innerHeight, wav: som.canPlayType('audio/wav') });

  var tempoRecado;
  function avisar(texto, ms) {
    clearTimeout(tempoRecado);
    recado.textContent = texto;
    if (ms) tempoRecado = setTimeout(function () { recado.textContent = ''; }, ms);
  }
  function nomeTom(n) { return n ? 'Tom ' + (n > 0 ? '+' : '−') + Math.abs(n) : 'Tom normal'; }

  /* ---------- tocar ---------- */
  function escolher(m) {
    if (tocando || carregando) {
      fila.push(m);
      avisar('Na fila: ' + m.titulo, 3000);
      desenhar();
      if (tocando && !carregando) adiantar();
      return;
    }
    abrir(m);
  }
  function abrir(m) {
    if (m.yt) { abrirVideo(m); return; }
    parar();
    querido = tons[m.titulo] || 0;
    naLista = false;
    letra.textContent = '';
    preparar(m, querido, true);
    desenhar();
    id('mais').focus();
  }
  // Pede o som ao PC e só troca quando estiver pronto; até lá, o que está tocando continua.
  function preparar(m, tom, nova) {
    var minha = ++preparo, inicio = Date.now(), falhas = 0, l = leve();
    carregando = { m: m, nova: nova, tom: tom, leve: l };
    (function perguntar() {
      pedir(endereco('preparar', m.m, tom, l), function (r) {
        if (minha !== preparo) return;
        falhas = 0;
        if (r.erro) { relatar('não preparou', { musica: m.titulo, erro: r.erro }); desistir('Não consegui preparar esta música'); return; }
        if (r.pronto) { trocar(minha, m, tom, l, nova, r.letra || [], inicio); return; }
        avisar((nova ? 'Preparando a música… ' : 'Preparando ' + nomeTom(tom) + '… ') + (r.feito ? r.feito + '%' : ''));
        setTimeout(perguntar, 400);
      }, function () {
        if (minha !== preparo) return;
        if (++falhas < 4) setTimeout(perguntar, 1000); else desistir(SEM_PC);
      });
    })();
    function desistir(texto) {
      preparo++;
      carregando = null;
      if (nova) { tocando = null; naLista = true; } else querido = tocando.tom;
      desenhar();
      avisar(texto, 6000);
      if (nova && fila.length && texto !== SEM_PC) abrir(fila.shift());
    }
  }
  function trocar(minha, m, tom, l, nova, blocos, inicio) {
    // Se outra troca ainda estava no meio, vale a posição guardada, não a do som que nem carregou.
    var noMeio = congelado !== null && !nova, corte = Date.now();
    var continuar = nova || (noMeio ? seguindo : !som.paused), onde = nova ? 0 : noMeio ? congelado : som.currentTime;
    seguindo = continuar;
    if (nova || !tocando) { mostrado = -1; }
    tocando = { m: m.m, titulo: m.titulo, tom: tom, leve: l, letra: blocos, por: m.por };
    congelado = onde;
    som.src = endereco('som', m.m, tom, l);
    som.onloadedmetadata = function () {
      if (minha !== preparo) return;
      if (onde) som.currentTime = onde;
      if (continuar) tocar(); else pronto();
    };
    som.onplaying = pronto;
    som.load();
    function pronto() {
      if (minha !== preparo || !carregando) return;
      carregando = null;
      congelado = null;
      avisar(nova && !blocos.length ? 'Esta música não tem letra no arquivo' : nova ? '' : nomeTom(tom), 3000);
      relatar('tocando', { musica: m.titulo, tom: tom, leve: l, fora: fora, preparoMs: corte - inicio, trocaMs: Date.now() - corte, em: onde });
      desenhar();
      adiantar();
    }
    desenhar();
  }
  // Com a música tocando, o PC já vai preparando os tons vizinhos e a próxima da fila.
  function adiantar() {
    if (!tocando) return;
    var nada = function () {}, vizinhos = function (n) { return tocando.yt ? [] : [[tocando.m, tocando.tom + n], [tocando.m, tocando.tom - n]]; };
    vizinhos(1).concat(fila.length && !fila[0].yt ? [[fila[0].m, tons[fila[0].titulo] || 0]] : [], vizinhos(2)).forEach(function (p) {
      if (Math.abs(p[1]) <= TOM_MAX) pedir(endereco('preparar', p[0], p[1], leve()) + '&adiantar=1', nada, nada);
    });
  }
  function tocar() {
    var p = som.play();
    if (p && p.catch) p.catch(function (e) {
      if (e.name === 'AbortError' || !tocando) return;
      carregando = null; congelado = null;
      avisar('Aperte Continuar para tocar');
      relatar('não tocou', { erro: String(e) });
      desenhar();
    });
  }
  function parar() {
    preparo++;
    carregando = null; tocando = null; congelado = null;
    som.pause();
    som.removeAttribute('src');
    som.load();
    fecharVideo();
    avisar('');
  }

  /* ---------- vídeo do YouTube ---------- */
  // Toca no player do próprio YouTube. O navegador não deixa mexer no som dele, por isso não há mudança de tom.
  var SITE = 'https://www.youtube.com', video = null; // video: { quadro, m, origem, estado, comecou, espera, avisoParado }
  // Muitos vídeos de música só tocam dentro de um site público, e esta página fica em um endereço de casa.
  // Quando o YouTube recusa um vídeo aqui, tentamos na página do Karaokasa na internet; se também não der, em outra versão.
  var PAGINA = window.KARAOKASA_PAGINA || 'https://johnretrata.github.io/karaoke-da-casa/video.html', temPagina = true, pelaPagina = false;
  var recusados = {}, seguidas = 0;
  function abrirVideo(m, naPagina) {
    if (naPagina === undefined) naPagina = pelaPagina && temPagina;
    parar();
    naLista = false;
    letra.textContent = '';
    querido = 0;
    tocando = { m: -1, yt: m.yt, titulo: m.titulo, tom: 0, leve: 0, letra: [], por: m.por };
    var v = video = { quadro: document.createElement('iframe'), m: m, origem: naPagina ? PAGINA.split('/').slice(0, 3).join('/') : SITE, naPagina: naPagina, estado: -1, comecou: false }, q = v.quadro;
    q.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
    q.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin'); // sem isso o YouTube recusa com o erro 153
    q.title = m.titulo;
    q.src = naPagina ? PAGINA + '?v=' + m.yt : SITE + '/embed/' + m.yt + '?autoplay=1&enablejsapi=1&playsinline=1&rel=0&fs=0&hl=pt-BR&origin=' + encodeURIComponent(location.origin);
    q.onload = function () { if (video === v) escutar(v); };
    id('video').appendChild(q);
    if (naPagina) v.semPagina = setTimeout(function () {
      if (video === v && !v.chegou) { temPagina = pelaPagina = false; relatar('página do vídeo não abriu'); videoFalhou(150); }
    }, 8000);
    v.avisoParado = setTimeout(function () {
      if (video !== v || v.comecou) return;
      relatar('youtube não começou', { id: m.yt, estado: v.estado });
      avisar('Se o vídeo estiver parado, clique nele', 8000);
    }, 12000);
    desenhar();
    id('pausa').focus();
  }
  // O player só conta o que acontece depois de receber este pedido, e pode ainda não estar pronto.
  function escutar(v) {
    var vezes = 0;
    v.espera = setInterval(function () {
      if (v.ouviu || ++vezes > 40) { clearInterval(v.espera); return; }
      v.quadro.contentWindow.postMessage('{"event":"listening","id":1,"channel":"widget"}', v.origem);
    }, 250);
  }
  function mandar(o, com) { if (video) video.quadro.contentWindow.postMessage(JSON.stringify({ event: 'command', func: o, args: com || [], id: 1, channel: 'widget' }), video.origem); }
  function fecharVideo() {
    if (!video) return;
    clearInterval(video.espera);
    clearTimeout(video.avisoParado);
    clearTimeout(video.semPagina);
    id('video').textContent = '';
    video = null;
  }
  function videoParado() { return video.estado === 2 || video.estado === 0; }
  window.addEventListener('message', function (e) {
    if (!video || e.origin !== video.origem || e.source !== video.quadro.contentWindow) return;
    var r, v = video;
    try { r = JSON.parse(e.data); } catch (x) { return; }
    v.chegou = true;
    if (r.event === 'karaokasa') return;
    v.ouviu = true;
    if (r.event === 'onError') { videoFalhou(typeof r.info === 'number' ? r.info : 0); return; }
    var estado = r.event === 'onStateChange' ? r.info : r.info && r.info.playerState;
    if (typeof estado !== 'number' || estado === v.estado) return;
    v.estado = estado;
    if (estado === 1 && !v.comecou) { v.comecou = true; seguidas = 0; pelaPagina = v.naPagina; avisar(''); relatar('tocando', { youtube: v.m.yt, pagina: v.naPagina, musica: v.m.titulo }); adiantar(); }
    if (estado === 0 && v.comecou) { relatar('terminou', { musica: v.m.titulo }); proximaDaFila(); return; }
    desenhar();
  });
  function videoFalhou(codigo) {
    var m = video.m, eraNaPagina = video.naPagina, estavaNaLista = naLista;
    relatar('erro no youtube', { id: m.yt, codigo: codigo, pagina: eraNaPagina });
    if (codigo !== 100 && temPagina && !eraNaPagina) { reabrir(m, true); return; }
    recusados[m.yt] = true;
    // Outra versão da mesma busca, a partir da que falhou.
    var lista = m.daBusca || [], i = lista.indexOf(m), outra = lista.slice(i + 1).concat(lista.slice(0, Math.max(0, i))).filter(function (x) { return !recusados[x.yt]; })[0];
    if (outra && ++seguidas <= 5) {
      reabrir(outra);
      avisar('Este vídeo não toca aqui. Abrindo outra versão…');
      return;
    }
    seguidas = 0;
    if (fila.length) abrir(fila.shift());
    else { parar(); naLista = true; desenhar(); }
    if (noYoutube && !topico) virarYoutube(pagina);
    avisar('O YouTube não deixou tocar este vídeo aqui. Clique nele de novo para abrir no site do YouTube.', 9000);
    function reabrir(x, naPagina) { abrirVideo(x, naPagina); if (estavaNaLista) { naLista = true; desenhar(); } }
  }
  function proximaDaFila() {
    if (fila.length) { abrir(fila.shift()); return; }
    parar();
    naLista = true;
    desenhar();
    campo.focus();
  }
  function mudarTom(n) {
    n = Math.max(-TOM_MAX, Math.min(TOM_MAX, n));
    if (tocando && tocando.yt) { avisar('Nos vídeos do YouTube, a TV não consegue mudar o tom. Em Músicas do PC, ele muda.', 5000); return; }
    if (n === querido || !tocando || (carregando && carregando.nova)) return;
    querido = n;
    if (n) tons[tocando.titulo] = n; else delete tons[tocando.titulo];
    guardar('tons', JSON.stringify(tons));
    desenhar();
    if (n === tocando.tom && leve() === tocando.leve && congelado === null) { preparo++; carregando = null; avisar(nomeTom(n), 2000); return; }
    preparar(tocando, n, false);
  }
  som.addEventListener('play', desenhar);
  som.addEventListener('pause', desenhar);
  som.addEventListener('ended', function () { relatar('terminou', { musica: tocando && tocando.titulo }); proximaDaFila(); });
  var tempoEspera;
  som.addEventListener('waiting', function () {
    if (!tocando || carregando) return;
    relatar('engasgou', { em: som.currentTime, leve: tocando.leve });
    clearTimeout(tempoEspera);
    tempoEspera = setTimeout(function () {
      if (tocando && !carregando && !som.paused && som.readyState < 3) avisar('Rede lenta. Esperando a música…' + (tocaLeve && !tocando.leve ? ' Em Ajustes, a qualidade Leve ajuda.' : ''), 6000);
    }, 1500);
  });
  som.addEventListener('error', function () {
    if (!tocando || !som.getAttribute('src')) return;
    relatar('erro no som', { codigo: som.error && som.error.code, detalhe: som.error && som.error.message, musica: tocando.titulo });
    parar();
    naLista = true;
    desenhar();
    avisar('A música parou. ' + SEM_PC, 8000);
  });

  /* ---------- letra ---------- */
  var mostrado = -1, silabas = [], espera = null, congelado = null, seguindo = true, quadros = 0;
  function comeco(b) { return b[0][0].t; }
  function fim(b) { var l = b[b.length - 1]; var s = l[l.length - 1]; return s.t + (s.d || 0); }
  function limpa(t) { return t.replace(/_/g, ' '); } // alguns arquivos usam _ para juntar vogais
  function tamanho(linha) { return linha.reduce(function (n, s) { return n + s.s.length; }, 0); }
  function desenharBloco(blocos, i) {
    var depois = (blocos[i + 1] || []).slice(0, 2), maior = 16;
    silabas = [];
    letra.textContent = '';
    espera = document.createElement('div');
    espera.className = 'espera';
    letra.appendChild(espera);
    blocos[i].forEach(function (linha) {
      var p = document.createElement('p');
      linha.forEach(function (s) {
        var e = document.createElement('span');
        e.textContent = limpa(s.s);
        silabas.push({ t: s.t, d: s.d || 0, e: e, cheia: 0 });
        p.appendChild(e);
      });
      maior = Math.max(maior, tamanho(linha));
      letra.appendChild(p);
    });
    // Os próximos versos ficam à vista, menores, para dar tempo de ler antes de cantar.
    if (depois.length) {
      var caixa = document.createElement('div');
      depois.forEach(function (linha) {
        var p = document.createElement('p');
        p.className = 'depois';
        p.textContent = linha.map(function (s) { return limpa(s.s); }).join('');
        maior = Math.max(maior, tamanho(linha) * 0.72);
        caixa.appendChild(p);
      });
      letra.appendChild(caixa);
    }
    letra.style.fontSize = Math.min(innerWidth * 0.058, innerWidth * 1.5 / maior, (innerHeight - innerWidth * 0.105) / 8.7) + 'px';
  }
  function quadro() {
    requestAnimationFrame(quadro);
    quadros++;
    if (!tocando || naLista || !tocando.letra.length) return;
    var blocos = tocando.letra, t = (congelado === null ? som.currentTime : congelado) + avanco, i = 0;
    // O bloco troca logo depois da última sílaba; se a pausa é curta, fica no meio dela.
    while (i + 1 < blocos.length && t >= Math.max(fim(blocos[i]) + 0.05, Math.min(fim(blocos[i]) + 1, (fim(blocos[i]) + comeco(blocos[i + 1])) / 2))) i++;
    if (i !== mostrado) { mostrado = i; desenharBloco(blocos, i); }
    silabas.forEach(function (s) {
      // A cor enche cada sílaba aos poucos, da esquerda para a direita.
      var cheia = t < s.t ? 0 : t >= s.t + s.d ? 1 : (t - s.t) / s.d;
      if (cheia === s.cheia) return;
      s.cheia = cheia;
      s.e.className = !cheia ? '' : cheia === 1 ? 'cantada' : 'cantando';
      s.e.style.setProperty('--cheia', cheia * 100 + '%');
    });
    var falta = comeco(blocos[i]) - t, antes = i ? fim(blocos[i - 1]) : -9;
    var pontos = falta > 0 && comeco(blocos[i]) - antes > 5 ? '●●●'.slice(0, Math.ceil(falta)) : '';
    if (espera.textContent !== pontos) espera.textContent = pontos;
  }
  requestAnimationFrame(quadro);
  window.addEventListener('resize', function () { mostrado = -1; });
  function mudarQualidade(q) {
    qualidade = q;
    guardar('qualidade', q);
    desenhar();
    // Troca o som na hora, no mesmo ponto da música.
    if (carregando) { if (carregando.leve !== leve()) preparar(carregando.m, carregando.tom, carregando.nova); }
    else if (tocando && !tocando.yt && tocando.leve !== leve()) preparar(tocando, querido, false);
  }
  function mudarAvanco(d) {
    avanco = Math.max(-1, Math.min(2, Math.round((avanco + d) * 10) / 10));
    guardar('adianto', avanco);
    desenhar();
  }

  var antes = { q: 0, t: 0, hora: Date.now() };
  setInterval(function () {
    var agora = { q: quadros, t: som.currentTime, hora: Date.now() }, s = (agora.hora - antes.hora) / 1000;
    if (tocando && !som.paused && !carregando) relatar('andamento', { quadrosPorSegundo: Math.round((agora.q - antes.q) / s), somAndou: +(agora.t - antes.t).toFixed(1), em: +s.toFixed(1), avanco: avanco });
    antes = agora;
  }, 60000);

  /* ---------- tela ---------- */
  function desenhar() {
    var ativo = !!(tocando || carregando);
    if (!ativo) naLista = true;
    id('inicio').className = !naLista ? 'oculto' : ativo ? 'comBarra' : '';
    id('tocador').className = !ativo ? 'oculto' : naLista ? 'comLista' : '';
    var nova = carregando && carregando.nova, atual = nova ? carregando.m : tocando;
    id('nome').textContent = (atual ? comNome(atual) : '') + (fila.length ? '   •   Depois: ' + comNome(fila[0]) : '');
    var doYoutube = !!(tocando && tocando.yt);
    id('tocador').classList.toggle('doYoutube', doYoutube);
    document.body.classList.toggle('comVideo', doYoutube && naLista);
    id('valor').textContent = nomeTom(querido);
    id('menos').disabled = querido <= -TOM_MAX;
    id('mais').disabled = querido >= TOM_MAX;
    id('pausa').textContent = (doYoutube ? videoParado() : som.paused && tocando && !nova && congelado === null) ? 'Continuar' : 'Pausar';
    id('trocarTela').textContent = naLista ? doYoutube ? 'Ver o vídeo' : 'Ver a letra' : 'Escolher música';
    id('quanto').textContent = !avanco ? 'junto com o som' : Math.abs(avanco).toFixed(1).replace('.', ',') + ' s ' + (avanco > 0 ? 'antes do som' : 'depois do som');
    [].forEach.call(id('qualidades').children, function (b) { b.className = b.getAttribute('data-q') === qualidade ? 'amarelo' : ''; });
    id('explica').textContent = qualidade === 'alta' ? 'Som original. Gasta uns 10 MB por minuto.'
      : qualidade === 'leve' ? 'Som comprimido, com boa qualidade. Gasta pouco mais de 1 MB por minuto.'
      : 'Alta em casa e Leve fora de casa. Agora: ' + (leve() ? 'Leve.' : 'Alta.');
    id('filaVazia').className = fila.length ? 'oculto' : '';
    var lista = id('filaLista');
    lista.textContent = '';
    var cabem = codigoQr && !doYoutube && innerWidth > innerHeight && innerHeight > 500 ? (ativo ? 5 : 1) : 7; // na TV, o QR code divide o painel com a fila
    fila.slice(0, cabem).forEach(function (m, i) {
      var l = document.createElement('div'), n = document.createElement('span'), b = document.createElement('button');
      l.className = 'linha';
      n.textContent = comNome(m);
      b.textContent = '×';
      b.setAttribute('aria-label', 'Tirar ' + m.titulo);
      b.onclick = function () { fila.splice(i, 1); desenhar(); };
      l.appendChild(n); l.appendChild(b); lista.appendChild(l);
    });
    if (fila.length > cabem) { var r = document.createElement('p'); r.textContent = 'e mais ' + (fila.length - cabem); lista.appendChild(r); }
    id('comecar').className = !ativo && fila.length ? 'amarelo' : 'amarelo oculto';
    guardarFila();
    if (sala) sala.contar({ agora: atual ? atual.titulo : '', por: atual && atual.por || '', mais: Math.max(0, fila.length - 30),
      fila: fila.slice(0, 30).map(function (m) { return { id: m.id || 0, titulo: m.titulo, por: m.por || '' }; }) });
  }
  function comNome(m) { return m.titulo + (m.por ? ' (' + m.por + ')' : ''); }

  /* ---------- convidados ---------- */
  // Os celulares leem o QR code, pedem músicas e reagem; o PC entrega aqui. A fila fica guardada, porque recarregar a página não pode perder os pedidos.
  var sala = null, codigoQr = '', HORAS = 6 * 3600000, pronta = false;
  function guardarFila() {
    if (!pronta) return;
    guardar('fila', JSON.stringify({ hora: Date.now(), fila: fila.map(function (m) { return { m: m.m, yt: m.yt, titulo: m.titulo, por: m.por, id: m.id, g: m.g, outras: m.outras }; }) }));
  }
  function comOutras(m) { if (m.outras) m.daBusca = [m].concat(m.outras.map(function (o) { o.por = m.por; return o; })); return m; }
  function receber(e) {
    if (e.o === 'emoji') { Palco.reagir(id('reacoes'), e.e, e.nome); return; }
    if (e.o === 'tirar') { fila = fila.filter(function (m) { return !(m.id === e.id && m.g === e.g); }); desenhar(); return; }
    if (e.o === 'reabriu') { fila.slice().forEach(function (m) { if (!m.yt) acharDeNovo(m); }); return; }
    if (e.o !== 'pedir') return;
    var parado = !tocando && !carregando && !fila.length;
    fila.push(comOutras({ m: e.m, yt: e.yt, titulo: e.titulo, por: e.nome, id: e.n, g: e.g, outras: e.outras }));
    if (parado) { abrir(fila.shift()); return; }
    desenhar();
    if (tocando && !carregando) adiantar();
    avisar((e.nome || 'Um convidado') + ' pediu: ' + e.titulo, 4000);
  }
  // A pasta pode ter mudado enquanto o programa do PC esteve fechado, e com ela o número de cada música.
  function acharDeNovo(m) {
    pedir('buscar?n=60&p=0&q=' + encodeURIComponent(m.titulo), function (r) {
      if (r.lendo) { setTimeout(acharDeNovo, 1500, m); return; }
      var a = r.musicas.filter(function (x) { return x.titulo === m.titulo; })[0];
      if (a) m.m = a.m; else fila = fila.filter(function (x) { return x !== m; });
      desenhar();
    }, function () { /* tenta tocar com o número antigo */ });
  }
  function abrirSala(r) {
    var guardada = {};
    try {
      guardada = JSON.parse(localStorage.getItem('sala')) || {};
      var f = JSON.parse(localStorage.getItem('fila'));
      if (f && Date.now() - f.hora < HORAS) fila = f.fila.map(comOutras).concat(fila);
    } catch (e) { /* começa vazia */ }
    pronta = true;
    var pedida = /[?&]sala=([A-Z0-9]{4,8})(&|$)/.exec(location.search); // o app do celular escolhe a sala
    if (pedida && pedida[1] !== guardada.codigo) guardada = { codigo: pedida[1] };
    if (!/^[A-Z0-9]{4,8}$/.test(guardada.codigo || '')) guardada = { codigo: Palco.novoCodigo() };
    var onde = 'http://' + (r.casa || location.hostname) + (location.port ? ':' + location.port : '') + '/c?' + guardada.codigo;
    var certo = true;
    [].forEach.call(document.querySelectorAll('#convite canvas, #qrGrande canvas'), function (c) { certo = Palco.desenharQr(c, onde) && certo; });
    if (!certo) return;
    codigoQr = onde;
    id('enderecoQr').textContent = onde.slice(7);
    sala = Palco.sala(guardada, function (metodo, caminho, corpo, espera, pronto, falhou) { pedir(caminho, pronto, falhou, corpo, espera); }, receber, function (g) {
      guardar('sala', JSON.stringify(g));
      id('convite').className = id('verQr').className = sala && !sala.noAr ? 'oculto' : '';
    });
    desenhar();
  }
  var voltarPara = null;
  function mostrarQr() { voltarPara = document.activeElement; id('qrGrande').className = ''; id('fecharQr').focus(); }
  id('verQr').onclick = id('convidar').onclick = mostrarQr;
  id('fecharQr').onclick = function () { id('qrGrande').className = 'oculto'; if (voltarPara) voltarPara.focus(); };
  id('comecar').onclick = proximaDaFila;
  function mostrarTela(lista) {
    naLista = lista;
    id('ajuste').className = 'oculto';
    desenhar();
    if (lista) campo.focus();
  }

  /* ---------- busca ---------- */
  var PRIMEIRO = Object.keys(SUGESTOES)[0], vez = 0, pagina = 0, texto = '', topico = null;
  function mostrar(musicas) {
    var caixa = id('musicas');
    caixa.textContent = '';
    musicas.slice(0, POR_PAGINA).forEach(function (m) {
      var b = document.createElement('button');
      b.title = m.titulo;
      if (m.yt) {
        var foto = document.createElement('img'), nome = document.createElement('span'), oQue = document.createElement('b'), quem = document.createElement('small');
        foto.src = 'https://i.ytimg.com/vi/' + m.yt + '/mqdefault.jpg';
        foto.alt = '';
        oQue.textContent = m.titulo;
        nome.appendChild(oQue);
        quem.textContent = recusados[m.yt] ? 'Não toca aqui. Clique para abrir no YouTube' : m.canal + (m.canal ? ', ' : '') + m.tempo;
        nome.appendChild(quem);
        b.appendChild(foto); b.appendChild(nome);
      } else b.textContent = m.titulo;
      b.onclick = function () { if (m.procurar) { campo.value = m.procurar; buscarAgora(); } else if (m.yt && recusados[m.yt]) window.open(SITE + '/watch?v=' + m.yt, '_blank'); else escolher(m); };
      caixa.appendChild(b);
    });
  }
  function marcar(grupo) { [].forEach.call(id('grupos').children, function (b) { b.className = b.textContent === grupo ? 'marcado' : ''; }); }
  function consultar(endereco, corpo, pronto, espera) {
    var minha = ++vez;
    id('aviso').textContent = 'Procurando…';
    (function tentar() {
      pedir(endereco, function (r) {
        if (minha !== vez) return;
        if (r.lendo) { id('aviso').textContent = 'O PC está lendo a pasta de músicas…'; setTimeout(tentar, 1000); return; }
        id('aviso').textContent = '';
        pronto(r);
      }, function () { if (minha === vez) id('aviso').textContent = SEM_PC; }, corpo, espera);
    })();
  }
  // Mostra uma página da busca ou do tópico aberto. "letra" pula para onde ela começa.
  function virar(p, letra) {
    if (noYoutube) { virarYoutube(p); return; }
    var pedido = 'n=' + POR_PAGINA + (letra ? '&letra=' + letra : '&p=' + p), temEstilo = topico && topico !== PRIMEIRO;
    consultar(topico ? 'sugestoes?' + pedido + (temEstilo ? '&estilo=' + encodeURIComponent(topico) : '') : 'buscar?q=' + encodeURIComponent(texto) + '&' + pedido,
      topico ? (SUGESTOES[topico] || []).join('\n') : undefined, function (r) {
        var paginas = Math.ceil(r.total / POR_PAGINA);
        pagina = r.p;
        mostrar(r.musicas);
        id('paginas').className = paginas > 1 ? 'linha' : 'linha oculto';
        id('letras').className = r.total > 60 ? '' : 'oculto';
        id('qual').textContent = 'Página ' + (pagina + 1) + ' de ' + paginas + (r.total > 60 ? ' (' + r.total + ' músicas)' : '');
        id('anterior').disabled = pagina <= 0;
        id('proxima').disabled = pagina + 1 >= paginas;
        id('meio').scrollTop = 0;
        if (!r.total) id('aviso').textContent = topico ? 'Nenhuma destas está na pasta. Use a busca.' : 'Nada encontrado na pasta. Tente só uma palavra ou procure no YouTube.';
      });
  }
  function buscar(p) {
    if (noYoutube) { buscarNoYoutube(); return; }
    topico = null; marcar(texto ? '' : 'Todas'); virar(p);
  }
  function grupo(nome) {
    topico = nome; marcar(nome);
    // No YouTube, o tópico mostra sugestões; escolher uma faz a busca dela.
    if (noYoutube) videos = (SUGESTOES[nome] || []).map(function (s) { var p = s.split('|'); return { titulo: p[1] ? p[1] + ' - ' + p[0] : p[0], procurar: p.join(' ') }; });
    virar(0);
  }

  /* ---------- busca no YouTube ---------- */
  var noYoutube = false, videos = [];
  function virarYoutube(p) {
    vez++; // uma resposta atrasada da pasta não entra mais
    var paginas = Math.ceil(videos.length / POR_PAGINA);
    pagina = p;
    id('aviso').textContent = '';
    mostrar(videos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA));
    id('letras').className = 'oculto';
    id('paginas').className = paginas > 1 ? 'linha' : 'linha oculto';
    id('qual').textContent = 'Página ' + (p + 1) + ' de ' + paginas;
    id('anterior').disabled = p <= 0;
    id('proxima').disabled = p + 1 >= paginas;
    id('meio').scrollTop = 0;
  }
  function buscarNoYoutube() {
    if (!texto) { grupo(PRIMEIRO); return; }
    topico = null; marcar('');
    videos = [];
    virarYoutube(0);
    consultar('youtube?q=' + encodeURIComponent(texto), undefined, function (r) {
      if (r.erro) { id('aviso').textContent = 'A busca no YouTube falhou. Confira a internet do PC e tente de novo.'; return; }
      videos = r.videos;
      videos.forEach(function (v) { v.daBusca = videos; });
      virarYoutube(0);
      if (!videos.length) id('aviso').textContent = 'Nada encontrado. Tente só o nome da música.';
    }, 25000);
  }
  function mudarFonte(y) {
    noYoutube = y;
    guardar('fonte', y ? 'youtube' : 'pasta');
    document.body.classList.toggle('youtube', y);
    id('daPasta').className = y ? '' : 'marcado';
    id('doYoutube').className = y ? 'marcado' : '';
    campo.placeholder = y ? 'Buscar no YouTube' : 'Digite a música ou o cantor';
    buscado = texto = campo.value.trim();
    if (texto) buscar(0); else grupo(topico && SUGESTOES[topico] ? topico : PRIMEIRO);
  }
  id('daPasta').onclick = function () { mudarFonte(false); };
  id('doYoutube').onclick = function () { mudarFonte(true); };
  var tempoBusca, buscado = '';
  function buscarAgora() {
    clearTimeout(tempoBusca);
    buscado = texto = campo.value.trim();
    buscar(0);
  }
  campo.addEventListener('input', function () {
    clearTimeout(tempoBusca);
    tempoBusca = setTimeout(function () { if (campo.value.trim() !== buscado) buscarAgora(); }, noYoutube ? 1800 : 700);
  });
  id('procurar').onclick = buscarAgora;
  id('anterior').onclick = function () { virar(pagina - 1); };
  id('proxima').onclick = function () { virar(pagina + 1); };
  function porGrupo(nome, antes) {
    var b = document.createElement('button');
    b.textContent = nome;
    if (!SUGESTOES[nome]) b.setAttribute('data-pasta', ''); // só existe na pasta
    b.onclick = function () { campo.value = texto = buscado = ''; if (nome === 'Todas') buscar(0); else grupo(nome); };
    id('grupos').insertBefore(b, antes || null);
    return b;
  }
  Object.keys(SUGESTOES).forEach(function (nome) { porGrupo(nome); });
  var todas = porGrupo('Todas');
  // Tópicos que só existem na pasta, como Gospel, aparecem quando há músicas deles.
  (function perguntarEstilos() {
    pedir('estilos', function (r) {
      if (r.lendo) { setTimeout(perguntarEstilos, 1500); return; }
      Object.keys(r.estilos).forEach(function (nome) { if (!SUGESTOES[nome]) porGrupo(nome, todas); });
    }, function () { /* ficam só os tópicos de sempre */ });
  })();
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function (l) {
    var b = document.createElement('button');
    b.textContent = l;
    b.setAttribute('aria-label', 'Ir para a letra ' + l);
    b.onclick = function () { virar(0, l); };
    id('letras').appendChild(b);
  });

  /* ---------- botões e controle remoto ---------- */
  id('menos').onclick = function () { mudarTom(querido - 1); };
  id('mais').onclick = function () { mudarTom(querido + 1); };
  id('pausa').onclick = function () { if (video) mandar(videoParado() ? 'playVideo' : 'pauseVideo'); else if (tocando && !carregando) { if (som.paused) { avisar(''); tocar(); } else som.pause(); } };
  id('recomecar').onclick = function () { if (video) { mandar('seekTo', [0, true]); mandar('playVideo'); } else if (tocando && !carregando) { som.currentTime = 0; tocar(); } };
  id('pular').onclick = proximaDaFila;
  id('trocarTela').onclick = function () { mostrarTela(!naLista); };
  id('ajustar').onclick = function () {
    if (naLista) mostrarTela(false);
    var abrirAjuste = id('ajuste').className !== '';
    id('ajuste').className = abrirAjuste ? '' : 'oculto';
    if (abrirAjuste) id('cedo').focus();
  };
  id('fecharAjuste').onclick = function () { id('ajuste').className = 'oculto'; id('ajustar').focus(); };
  id('cedo').onclick = function () { mudarAvanco(0.1); };
  id('tarde').onclick = function () { mudarAvanco(-0.1); };
  Object.keys(QUALIDADES).forEach(function (q) {
    var b = document.createElement('button');
    b.textContent = QUALIDADES[q];
    b.setAttribute('data-q', q);
    b.onclick = function () { mudarQualidade(q); };
    id('qualidades').appendChild(b);
  });
  if (!tocaLeve) id('som-qualidade').className = 'oculto';
  id('cheia').onclick = function () {
    var p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(function () { avisar('Esta TV não deixou usar a tela cheia', 4000); });
  };
  // Alguns controles mandam as setas para a página; outros movem um cursor. Os dois jeitos funcionam.
  document.addEventListener('keydown', function (e) {
    if (e.target === campo && (e.keyCode === 13 || e.keyCode === 37 || e.keyCode === 39)) {
      if (e.keyCode === 13) { buscarAgora(); campo.blur(); }
      return;
    }
    var dir = { 37: [-1, 0], 38: [0, -1], 39: [1, 0], 40: [0, 1] }[e.keyCode];
    if (!dir) return;
    e.preventDefault();
    var de = document.activeElement === document.body ? null : document.activeElement, melhor = null, menor = Infinity;
    var r = de ? de.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 };
    [].forEach.call((id('qrGrande').className ? document : id('qrGrande')).querySelectorAll('button, input'), function (b) {
      if (b === de || b.disabled || !b.offsetParent) return;
      var q = b.getBoundingClientRect();
      // Distância na direção da seta, com peso maior para o que está fora do alinhamento.
      var frente = dir[0] > 0 ? q.left - r.right : dir[0] < 0 ? r.left - q.right : dir[1] > 0 ? q.top - r.bottom : r.top - q.bottom;
      var lado = dir[0] ? Math.max(0, q.top - r.bottom, r.top - q.bottom) : Math.max(0, q.left - r.right, r.left - q.right);
      if (de && frente < -4) return;
      var d = Math.max(0, frente) + lado * 3 + (dir[0] ? Math.abs(q.top - r.top) : Math.abs(q.left - r.left)) * 0.1;
      if (d < menor) { menor = d; melhor = b; }
    });
    if (melhor) melhor.focus();
  });
  desenhar();
  pedir('ligacao', function (r) { fora = !!r.fora; desenhar(); abrirSala(r); }, function () { /* fica como se estivesse em casa e sem convidados */ });
  var fonte = '';
  try { fonte = localStorage.getItem('fonte'); } catch (e) { /* idem */ }
  // No app do celular o YouTube tem a sua própria aba, com mudança de tom.
  mudarFonte(fonte === 'youtube' && !document.querySelector('.abas'));
  campo.focus();
})();
