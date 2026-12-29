// Tela do karaokê, desenhada por cima do YouTube (ou da página que toca as músicas da pasta).
(() => {
  const MARCA = '#karaoke-da-casa';
  const LOCAL = 'https://karaoke-da-casa.example/tocar.html', PASTA = 'https://musicas-do-karaoke.example/';
  const naPaginaLocal = location.origin === new URL(LOCAL).origin;
  if (location.hash === MARCA || naPaginaLocal) sessionStorage.setItem('karaokeDaCasa', '1');
  if (sessionStorage.getItem('karaokeDaCasa') !== '1') return;

  const TOM_MAX = 7;
  // Músicas da pasta têm id "pasta:caminho"; as do YouTube, o código do vídeo.
  const lerId = () => naPaginaLocal || location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
  const idDaPagina = lerId();
  const daPasta = musica => musica.id.startsWith('pasta:');
  const enderecoDe = musica => daPasta(musica)
    ? LOCAL + '?v=' + encodeURIComponent(musica.id)
    : 'https://www.youtube.com/watch?v=' + encodeURIComponent(musica.id) + '&t=0s' + MARCA;
  const naPasta = caminho => PASTA + caminho.split('/').map(encodeURIComponent).join('/');
  const estado = { fila: [], atual: null, tons: {}, adianto: 0 };
  const tom = new MudaTom();
  let semitons = 0, naTelaInicial = !idDaPagina, video = null, emAnuncio = false, acabou = false, saindo = false;

  /* ---------- ajuda para criar elementos ---------- */
  const el = (tag, props = {}, ...filhos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'aoClicar') e.addEventListener('click', v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    e.append(...filhos.filter(f => f != null));
    return e;
  };

  /* ---------- página do YouTube: deixa só o vídeo, na janela toda ---------- */
  const cssPagina = `
    html { overflow: hidden !important; background: #000 !important; }
    #masthead-container, #secondary, #below, #guide, tp-yt-app-drawer, ytd-miniplayer, ytd-mini-guide-renderer,
    #chat, .ytp-ce-element, .ytp-pause-overlay, .ytp-chrome-top { display: none !important; }
    #movie_player { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
      z-index: 2147483000 !important; border-radius: 0 !important; background: #000; }
    #movie_player:not(.ad-showing) .ytp-chrome-bottom, #movie_player:not(.ad-showing) .ytp-gradient-bottom { display: none !important; }
    #movie_player .html5-video-container { width: 100% !important; height: 100% !important; }
    #movie_player video.html5-main-video { left: 0 !important; top: 0 !important; width: 100vw !important;
      height: 100vh !important; object-fit: contain !important; }`;

  const cssTela = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; }
    .tudo { position: fixed; inset: 0; pointer-events: none; color: #fff; font: 500 18px/1.35 "Segoe UI", system-ui, sans-serif;
      --azul: #0a1f8f; --fundo: #071666; --claro: #1a34b8; --amarelo: #ffd91a; --texto2: #b9c5ff; }
    button, input { font: inherit; color: inherit; border: 0; }
    button { cursor: pointer; }
    button:focus-visible, input:focus-visible { outline: 3px solid var(--amarelo); outline-offset: 2px; }
    [hidden] { display: none !important; }

    .inicio { position: absolute; inset: 0; pointer-events: auto; background: var(--fundo); display: grid;
      grid-template-columns: minmax(0, 1fr) 340px; }
    .inicio.comBarra { bottom: 104px; }
    .lista { overflow-y: auto; padding: 32px 40px; scrollbar-color: var(--claro) transparent; }
    .busca { width: 100%; height: 72px; padding: 0 26px; border-radius: 14px; background: #fff; color: #0b1440; font-size: 26px; }
    .busca::placeholder { color: #5b659a; }
    .grupos { display: flex; flex-wrap: wrap; gap: 10px; margin: 24px 0 20px; }
    .grupos button { padding: 10px 18px; border-radius: 99px; background: var(--azul); }
    .grupos button:hover { background: var(--claro); }
    .grupos button[aria-pressed=true] { background: var(--amarelo); color: #0b1440; font-weight: 700; }
    .aviso { padding: 28px 4px; color: var(--texto2); font-size: 20px; }
    .estilos { margin: 0 0 20px; }
    .estilos button { font-size: 16px; padding: 8px 14px; }
    .cartoes { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
    .cartao { padding: 0; text-align: left; border-radius: 12px; background: var(--azul); overflow: hidden; display: flex; flex-direction: column; }
    .cartao:hover { background: var(--claro); }
    .cartao img { width: 100%; aspect-ratio: 16/9; object-fit: cover; display: block; background: #000; }
    .cartao span { padding: 16px 18px; display: block; }
    .cartao b { display: block; font-size: 20px; font-weight: 700; overflow-wrap: anywhere; }
    .cartao img + span b { font-size: 17px; font-weight: 600; }
    .cartao small { display: block; margin-top: 4px; font-size: 16px; color: var(--texto2); }

    .fila { background: var(--azul); padding: 32px 24px; overflow-y: auto; scrollbar-color: var(--claro) transparent; }
    .fila h2 { font-size: 24px; margin-bottom: 14px; }
    .fila p { color: var(--texto2); }
    .fila ol { list-style: none; padding: 0; }
    .fila li { display: flex; gap: 10px; align-items: center; padding: 12px 0; border-top: 1px solid var(--claro); }
    .fila li span { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 17px; }
    .fila li button { flex: none; width: 40px; height: 40px; border-radius: 50%; background: var(--claro); font-size: 18px; }
    .fila li button:hover { background: var(--amarelo); color: #0b1440; }

    .conta { margin-top: 28px; }
    .abas { display: flex; gap: 6px; max-width: 560px; margin-bottom: 18px; padding: 6px; border-radius: 16px; background: var(--azul); }
    .busca:has(+ .grupos[hidden]) { margin-bottom: 20px; } /* sem os tópicos, a lista não cola na busca */
    .abas button { flex: 1; height: 56px; border-radius: 12px; background: none; color: #fff; font-size: 22px; font-weight: 700; }
    .abas button:not([aria-pressed="true"]):hover { background: var(--claro); }
    .abas [aria-pressed="true"] { background: var(--amarelo); color: #0b1440; }
    .conta .acao { width: 100%; white-space: normal; font-size: 17px; }

    .barra { position: absolute; left: 0; right: 0; bottom: 0; height: 104px; padding: 0 28px; pointer-events: auto;
      background: var(--azul); display: flex; align-items: center; gap: 14px; transition: transform .25s; }
    .barra.escondida { transform: translateY(100%); }
    .tom { display: flex; align-items: center; gap: 6px; padding: 8px; border-radius: 16px; background: var(--fundo); }
    .tom button { width: 64px; height: 60px; border-radius: 12px; background: var(--amarelo); color: #0b1440; font-size: 34px; font-weight: 700; line-height: 1; }
    .tom button:disabled { opacity: .35; cursor: default; }
    .tom .valor { width: 150px; background: none; color: #fff; height: 60px; font-size: 22px; font-weight: 700; border-radius: 12px; }
    .barra .nome { flex: 1; min-width: 0; padding: 0 10px; }
    .barra .nome b { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .barra .nome small { font-size: 15px; color: var(--texto2); display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .acao { height: 60px; padding: 0 20px; border-radius: 12px; background: var(--claro); white-space: nowrap; }
    .acao:hover { background: #2a48dc; }

    .ajuste { position: absolute; right: 28px; bottom: 120px; pointer-events: auto; display: flex; align-items: center; gap: 12px; padding: 16px;
      border-radius: 16px; background: var(--azul); box-shadow: 0 6px 30px #0008; }
    .ajuste b { min-width: 11em; text-align: center; }

    .recado { position: absolute; top: 36px; left: 50%; transform: translateX(-50%); max-width: 80vw; padding: 14px 28px; border-radius: 14px;
      background: var(--amarelo); color: #0b1440; font-size: 28px; font-weight: 700; text-align: center; }
    .inicio:not([hidden]) ~ .recado { top: auto; bottom: 128px; }
    .cortina { position: absolute; inset: 0; pointer-events: auto; background: var(--fundo); display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 20px; text-align: center; padding: 40px; }
    .cortina small { font-size: 24px; color: var(--texto2); }
    .cortina b { font-size: 46px; line-height: 1.15; max-width: 22em; text-wrap: balance; }
    .cortina div { display: flex; gap: 14px; flex-wrap: wrap; justify-content: center; }
    .cortina .sim { background: var(--amarelo); color: #0b1440; font-weight: 700; }
    @media (max-width: 1100px) {
      .inicio { grid-template-columns: minmax(0, 1fr) 270px; } .lista { padding: 24px; }
      .barra { gap: 8px; padding: 0 14px; } .acao { padding: 0 12px; font-size: 16px; } .tom .valor { width: 118px; font-size: 19px; }
    }
    @media (prefers-reduced-motion: reduce) { .barra { transition: none; } }`;

  /* ---------- tela ---------- */
  const campo = el('input', { className: 'busca', type: 'text', placeholder: 'Digite a música ou o cantor', 'aria-label': 'Buscar música', spellcheck: false, autocomplete: 'off' });
  // De onde vêm as músicas da lista e da busca, como no app do celular.
  const abaYoutube = el('button', { textContent: 'YouTube', aoClicar: () => trocarFonte('youtube') });
  const abaPasta = el('button', { textContent: 'Músicas do PC', aoClicar: () => trocarFonte('pasta') });
  const abas = el('div', { className: 'abas' }, abaYoutube, abaPasta);
  const grupos = el('div', { className: 'grupos' });
  const aviso = el('p', { className: 'aviso', role: 'status', hidden: true });
  const cartoes = el('div', { className: 'cartoes' });
  const estilos = el('div', { className: 'grupos estilos', hidden: true });
  const filaLista = el('ol');
  const filaVazia = el('p', { textContent: 'Escolha uma música. As próximas que você escolher entram aqui.' });
  // A senha é digitada só na página do Google; o karaokê nunca a vê.
  const ENTRAR = 'https://accounts.google.com/ServiceLogin?service=youtube&hl=pt-BR&continue=' +
    encodeURIComponent('https://www.youtube.com/signin?action_handle_signin=true&app=desktop&hl=pt-BR&next=%2F');
  const btConta = el('button', { className: 'acao', hidden: true });
  const conta = el('div', { className: 'conta' }, btConta);
  const inicio = el('div', { className: 'inicio' },
    el('div', { className: 'lista' }, abas, campo, grupos, aviso, estilos, cartoes),
    el('div', { className: 'fila' }, el('h2', { textContent: 'Próximas músicas' }), filaVazia, filaLista, conta));

  const btMenos = el('button', { textContent: '−', title: 'Mais grave (seta para baixo)', 'aria-label': 'Tom mais grave', aoClicar: () => mudarTom(semitons - 1) });
  const btMais = el('button', { textContent: '+', title: 'Mais agudo (seta para cima)', 'aria-label': 'Tom mais agudo', aoClicar: () => mudarTom(semitons + 1) });
  const btValor = el('button', { className: 'valor', title: 'Voltar ao tom normal', aoClicar: () => mudarTom(0) });
  const nome = el('b'), seguinte = el('small');
  const btPausa = el('button', { className: 'acao', textContent: 'Pausar', aoClicar: pausar });
  const btTela = el('button', { className: 'acao', aoClicar: () => mostrarInicio(!naTelaInicial) });
  const btLetra = el('button', { className: 'acao', textContent: 'Ajustar letra', hidden: true, aoClicar: () => { ajuste.hidden = !ajuste.hidden; } });
  const quanto = el('b');
  const ajuste = el('div', { className: 'ajuste', hidden: true },
    el('button', { className: 'acao', textContent: 'Mais tarde', aoClicar: () => mudarAvanco(-0.1) }), quanto,
    el('button', { className: 'acao', textContent: 'Mais cedo', aoClicar: () => mudarAvanco(0.1) }),
    el('button', { className: 'acao', textContent: 'Fechar', aoClicar: () => { ajuste.hidden = true; } }));
  const barra = el('div', { className: 'barra' },
    el('div', { className: 'tom' }, btMenos, btValor, btMais),
    el('div', { className: 'nome' }, nome, seguinte),
    btLetra,
    btPausa,
    el('button', { className: 'acao', textContent: 'Recomeçar', aoClicar: recomecar }),
    el('button', { className: 'acao', textContent: 'Pular', aoClicar: proxima }),
    btTela,
    el('button', { className: 'acao', textContent: 'Tela cheia', aoClicar: () => pedir('telaCheia') }));
  const recado = el('div', { className: 'recado', role: 'status', hidden: true });
  const cortina = el('div', { className: 'cortina', hidden: true });
  const hospedeiro = el('div', { id: 'karaoke-da-casa' });
  hospedeiro.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const raiz = hospedeiro.attachShadow({ mode: 'open' });
  raiz.append(el('style', { textContent: cssTela }), el('div', { className: 'tudo' }, inicio, barra, ajuste, recado, cortina));
  document.querySelector('#karaoke-da-casa')?.remove();
  document.documentElement.append(el('style', { textContent: cssPagina }), hospedeiro);

  let tempoRecado;
  function avisar(texto, ms = 2500) {
    recado.textContent = texto; recado.hidden = false;
    clearTimeout(tempoRecado);
    tempoRecado = setTimeout(() => { recado.hidden = true; }, ms);
  }
  const fecharCortina = () => { cortina.hidden = true; };
  function abrirCortina(pequeno, grande, ...botoes) {
    cortina.replaceChildren(el('small', { textContent: pequeno }), el('b', { textContent: grande }), el('div', {}, ...botoes));
    cortina.hidden = false;
  }

  /* ---------- pasta de músicas: quem lê é o programa do Windows ---------- */
  const pedir = o => window.dispatchEvent(new CustomEvent('karaoke-pedir', { detail: o }));
  let pasta = { musicas: [], outros: 0 }, lida = false, esperando = [];
  window.addEventListener('karaoke-musicas', e => {
    const p = JSON.parse(e.detail);
    pasta = { outros: p.outros, musicas: p.musicas.map(m => {
      const partes = m.arquivo.split('/'), titulo = partes.pop().replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();
      return { id: 'pasta:' + m.arquivo, titulo, letra: m.letra, tipo: m.tipo, estilos: m.estilos || [], onde: partes.join(' / '), chave: limpar(m.arquivo), nome: limpar(titulo) };
    }) };
    // Um formato fechado não precisa aparecer quando a mesma música toca direto da pasta.
    const tocam = new Set(pasta.musicas.filter(m => m.tipo !== 'fechado').map(m => m.nome));
    pasta.musicas = pasta.musicas.filter(m => m.tipo !== 'fechado' || !tocam.has(m.nome));
    lida = true;
    esperando.splice(0).forEach(pronto => pronto());
  });
  const limpar = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function lerPasta() {
    // Uma pasta com milhares de músicas pode demorar na primeira leitura.
    return new Promise(pronto => { esperando.push(pronto); pedir('musicas'); setTimeout(pronto, lida ? 1500 : 20000); });
  }
  function buscarNaPasta(texto) {
    const palavras = limpar(texto).split(' ').filter(p => !/^(karaoke|videoke|playback)$/.test(p));
    if (!palavras.length) return [];
    const achadas = pasta.musicas.filter(m => m.tipo !== 'fechado' && palavras.every(p => m.chave.includes(p)));
    // Primeiro as que combinam pelo nome; depois as que só combinam pela subpasta.
    const peloNome = m => palavras.every(p => m.nome.includes(p));
    return [...achadas.filter(peloNome), ...achadas.filter(m => !peloNome(m))];
  }
  const TIPOS = { video: 'Vídeo da sua pasta', letra: 'Da sua pasta, com letra', som: 'Da sua pasta, sem letra', kar: 'Da sua pasta, com letra', fechado: 'Procurar no YouTube' };
  // Os formatos fechados de outros programas não tocam aqui: o nome serve para achar a música no YouTube.
  const cartaoDaPasta = m => el('button', { className: 'cartao', aoClicar: () => {
    if (m.tipo === 'fechado') { campo.value = m.titulo.replace(/ - /, ' '); trocarFonte('youtube'); } else escolher({ id: m.id, titulo: m.titulo, letra: m.letra, tipo: m.tipo });
  } },
    el('span', {}, el('b', { textContent: m.titulo }), el('small', { textContent: [TIPOS[m.tipo], m.onde].filter(Boolean).join(', ') })));

  // Monta o player da página local com a mesma estrutura do YouTube, para o resto funcionar igual.
  function montarPlayer(musica) {
    const v = el('video', { className: 'html5-main-video', crossOrigin: 'anonymous', autoplay: true });
    if (musica.tipo !== 'kar') v.src = naPasta(musica.id.slice(6));
    const caixa = el('div', { id: 'movie_player' }, el('div', { className: 'html5-video-container' }, v));
    if (musica.letra) {
      const canvas = el('canvas', { id: 'letra' });
      caixa.append(canvas);
      fetch(naPasta(musica.letra)).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(b => {
        const letra = new LetraCDG(new Uint8Array(b), canvas);
        (function quadro() { letra.mostrar(v.currentTime); requestAnimationFrame(quadro); })();
      }).catch(e => { console.error('Karaokê: falha ao ler a letra', e); avisar('Não consegui ler a letra desta música', 5000); });
    } else if (musica.tipo === 'som') caixa.append(el('div', { id: 'semLetra', textContent: musica.titulo }));
    else if (musica.tipo === 'kar') {
      // O endereço fica na página: tocar.js pode carregar antes ou depois daqui.
      const letra = el('div', { id: 'karaoke-letra', textContent: musica.titulo });
      letra.dataset.kar = naPasta(musica.id.slice(6));
      caixa.append(letra);
    }
    (document.body || document.documentElement).append(caixa);
    if (musica.tipo === 'kar') window.dispatchEvent(new CustomEvent('karaoke-kar'));
  }

  // Um KAR leva alguns segundos para virar som.
  let preparado = 0;
  window.addEventListener('karaoke-preparo', e => {
    preparado = Date.now();
    if (!cortina.hidden) cortina.firstChild.textContent = 'Preparando o som: ' + e.detail + '%';
  });

  /* ---------- fila ---------- */
  // Logo depois de uma atualização, a extensão pode ser trocada com a página já aberta e perder o acesso ao que foi guardado.
  // Aí a página abre de novo; no máximo duas vezes, para não ficar nisso.
  function abrirDeNovo() {
    const vezes = +sessionStorage.karaokeDeNovo || 0;
    if (vezes >= 2) return false;
    sessionStorage.karaokeDeNovo = vezes + 1;
    setTimeout(() => location.reload(), 1500); // tempo para a extensão nova ficar pronta
    return true;
  }
  const comPrazo = p => Promise.race([p, new Promise((_, falhar) => setTimeout(() => falhar(new Error('sem resposta')), 4000))]);
  let lido = false;
  // Se o que estava guardado ainda não foi lido, junta antes de gravar: senão a fila e os tons antigos se perderiam.
  async function juntarGuardado() {
    if (lido) return;
    const g = await comPrazo(chrome.storage.local.get(['fila', 'tons', 'adianto']));
    if (lido) return;
    estado.fila = [...(g.fila || []), ...estado.fila];
    estado.tons = { ...g.tons, ...estado.tons };
    if (!estado.adianto) estado.adianto = g.adianto ?? 0;
    lido = true;
  }
  async function guardar() {
    try { await juntarGuardado(); await comPrazo(chrome.storage.local.set({ fila: estado.fila, atual: estado.atual, tons: estado.tons, adianto: estado.adianto })); }
    catch (e) {
      console.error('Karaokê: não consegui guardar a fila', e);
      if (abrirDeNovo()) await new Promise(() => {});
    }
  }
  async function lembrar() {
    try {
      const g = await comPrazo(chrome.storage.local.get(['fila', 'atual', 'tons', 'adianto']));
      sessionStorage.removeItem('karaokeDeNovo');
      if (lido) { delete g.fila; delete g.tons; } // já foram juntados por quem gravou antes
      lido = true;
      return g;
    } catch (e) {
      console.error('Karaokê: não consegui ler a fila guardada', e);
      if (abrirDeNovo()) await new Promise(() => {});
      return {};
    }
  }

  function escolher(musica) {
    if (!idDaPagina || acabou) return tocar(musica);
    estado.fila.push(musica);
    guardar(); desenhar();
    avisar('Na fila: ' + musica.titulo);
  }
  function tocar(musica) {
    if (saindo) return;
    saindo = true;
    estado.atual = musica;
    abrirCortina('Preparando', musica.titulo);
    guardar().then(() => { location.href = enderecoDe(musica); });
  }
  function proxima() {
    if (estado.fila.length) return tocar(estado.fila.shift());
    if (saindo) return;
    saindo = true;
    video?.pause();
    estado.atual = null;
    guardar().then(() => { location.href = 'https://www.youtube.com/' + MARCA; });
  }

  /* ---------- tom ---------- */
  const nomeTom = n => n ? 'Tom ' + (n > 0 ? '+' : '−') + Math.abs(n) : 'Tom normal';
  async function mudarTom(n) {
    n = Math.max(-TOM_MAX, Math.min(TOM_MAX, n));
    if (!idDaPagina || n === semitons) return;
    semitons = n;
    if (n) estado.tons[idDaPagina] = n; else delete estado.tons[idDaPagina];
    guardar(); desenhar(); acordarBarra();
    avisar(nomeTom(n));
    await aplicarTom();
  }
  async function aplicarTom() {
    if (!video) return;
    try { await tom.aplicar(video, emAnuncio ? 0 : semitons); }
    catch (e) {
      if (e.message === 'ocupado') avisar('Desligue a extensão Transpose nesta janela e recarregue (F5)', 8000);
      else if (e.message === 'bloqueado') avisar('Clique na tela para ligar o tom', 6000);
      else { console.error('Karaokê: falha ao mudar o tom', e); avisar('Não consegui mudar o tom desta música', 5000); }
    }
  }

  /* ---------- tempo da letra (KAR) ---------- */
  function mudarAvanco(d) {
    estado.adianto = Math.max(-1, Math.min(2, Math.round((estado.adianto + d) * 10) / 10));
    guardar(); desenhar(); acordarBarra();
  }

  /* ---------- controles ---------- */
  function pausar() { if (video && !acabou) { if (video.paused) video.play(); else video.pause(); } }
  function recomecar() { if (video && !emAnuncio) { acabou = false; pararContagem(); fecharCortina(); video.currentTime = 0; video.play(); } }
  function mostrarInicio(sim) {
    naTelaInicial = sim || !idDaPagina;
    desenhar(); acordarBarra();
    if (naTelaInicial) { campo.focus(); campo.select(); } else raiz.activeElement?.blur();
  }
  let tempoBarra;
  function acordarBarra() {
    clearTimeout(tempoBarra);
    barra.classList.remove('escondida');
    document.documentElement.style.cursor = '';
    if (!naTelaInicial) tempoBarra = setTimeout(() => {
      if (video?.paused || barra.matches(':hover') || !ajuste.hidden) return acordarBarra();
      barra.classList.add('escondida');
      document.documentElement.style.cursor = 'none';
    }, 4000);
  }

  function desenhar() {
    inicio.hidden = !naTelaInicial;
    inicio.classList.toggle('comBarra', !!idDaPagina);
    // O botão "Pular" dos anúncios fica embaixo: a barra sai da frente dele.
    barra.hidden = !idDaPagina || (emAnuncio && !naTelaInicial);
    btValor.textContent = nomeTom(semitons);
    btMenos.disabled = semitons <= -TOM_MAX;
    btMais.disabled = semitons >= TOM_MAX;
    btLetra.hidden = estado.atual?.tipo !== 'kar' || !naPaginaLocal;
    if (btLetra.hidden || naTelaInicial) ajuste.hidden = true;
    const s = estado.adianto, letra = document.querySelector('#karaoke-letra');
    quanto.textContent = !s ? 'Letra junto com o som' : 'Letra ' + Math.abs(s).toFixed(1).replace('.', ',') + ' s ' + (s > 0 ? 'antes' : 'depois') + ' do som';
    if (letra) letra.dataset.avanco = s;
    btPausa.textContent = video?.paused ? 'Continuar' : 'Pausar';
    btTela.textContent = naTelaInicial ? 'Ver a letra' : 'Escolher música';
    nome.textContent = estado.atual?.titulo || '';
    seguinte.textContent = estado.fila[0] ? 'Depois: ' + estado.fila[0].titulo : 'Fila vazia';
    filaVazia.hidden = estado.fila.length > 0;
    filaLista.replaceChildren(...estado.fila.map((m, i) => el('li', {},
      el('span', { textContent: m.titulo }),
      i ? el('button', { textContent: '↑', title: 'Cantar antes', 'aria-label': 'Subir ' + m.titulo, aoClicar: () => {
        estado.fila.splice(i - 1, 0, ...estado.fila.splice(i, 1)); guardar(); desenhar();
      } }) : null,
      el('button', { textContent: '×', title: 'Tirar da fila', 'aria-label': 'Tirar ' + m.titulo, aoClicar: () => {
        estado.fila.splice(i, 1); guardar(); desenhar();
      } }))));
  }

  /* ---------- busca ---------- */
  let fonte = 'youtube';
  function marcarFonte(f) {
    fonte = f;
    abaYoutube.setAttribute('aria-pressed', String(f === 'youtube'));
    abaPasta.setAttribute('aria-pressed', String(f === 'pasta'));
    grupos.hidden = f === 'pasta';
  }
  // Com algo escrito, trocar de aba repete a busca do outro lado.
  function trocarFonte(f) {
    vez++; // uma leitura da pasta ainda em andamento não pode aparecer na outra aba
    marcarFonte(f);
    if (campo.value.trim()) buscar(); else mostrarFonte();
  }
  const mostrarFonte = () => fonte === 'pasta' ? mostrarMinhas() : mostrarGrupo(PRIMEIRO);
  const PRIMEIRO = Object.keys(SUGESTOES)[0];
  const marcarGrupo = g => { estilos.hidden = true; for (const b of grupos.children) b.setAttribute('aria-pressed', String(b.textContent === g)); };
  const TODAS = 'Todas', OUTRAS = 'Outras';
  // Quantas músicas da pasta há em cada estilo, na ordem dos tópicos.
  function contarEstilos(musicas) {
    const n = new Map(Object.keys(SUGESTOES).map(g => [g, 0]));
    for (const m of musicas) for (const e of m.estilos.length ? m.estilos : [OUTRAS]) if (e !== OUTRAS) n.set(e, (n.get(e) || 0) + 1);
    n.set(OUTRAS, musicas.filter(m => !m.estilos.length).length);
    return [...n].filter(([, q]) => q);
  }
  async function mostrarMinhas(estilo = TODAS) {
    const minha = ++vez;
    marcarFonte('pasta');
    marcarGrupo(null);
    cartoes.replaceChildren();
    aviso.textContent = 'Lendo a pasta…'; aviso.hidden = false;
    await lerPasta();
    if (minha !== vez) return;
    const tocam = pasta.musicas.filter(m => m.tipo !== 'fechado'), fechadas = pasta.musicas.filter(m => m.tipo === 'fechado');
    const contados = contarEstilos(tocam), temEstilos = contados.some(([e]) => e !== OUTRAS);
    estilos.hidden = !temEstilos;
    estilos.replaceChildren(...[[TODAS, tocam.length], ...contados].map(([e, q]) =>
      el('button', { textContent: e + ' (' + q + ')', 'aria-pressed': String(e === estilo), aoClicar: () => mostrarMinhas(e) })));
    if (estilo !== TODAS) {
      aviso.hidden = true;
      return listar(tocam.filter(m => estilo === OUTRAS ? !m.estilos.length : m.estilos.includes(estilo)));
    }
    aviso.hidden = pasta.musicas.length > 0;
    aviso.textContent = (pasta.outros ? 'Nenhum arquivo da pasta toca aqui.' : 'A pasta está vazia.') +
      ' Coloque nela vídeos MP4, arquivos KAR, ou o MP3 e o CDG da música com o mesmo nome.';
    listar(tocam.concat(fechadas));
  }
  const botao = (titulo, nota, aoClicar) => el('button', { className: 'cartao', aoClicar }, el('span', {}, el('b', { textContent: titulo }), el('small', { textContent: nota })));
  // Com milhares de músicas, a lista cresce aos poucos.
  function listar(resto) {
    const abrir = botao('Abrir a pasta', 'Onde ficam as suas músicas', () => pedir('abrirPasta'));
    const mudar = botao('Mudar pasta de músicas', 'Usar outra pasta do computador', () => pedir('mudarPasta'));
    const mais = botao('Mostrar mais', '', () => {
      mais.before(...resto.splice(0, 300).map(cartaoDaPasta));
      mais.hidden = !resto.length;
      mais.querySelector('small').textContent = 'Faltam ' + resto.length + '. Para achar logo, digite o nome acima';
    });
    cartoes.replaceChildren(abrir, mudar, mais);
    mais.click();
  }
  function mostrarGrupo(g) {
    marcarFonte('youtube');
    marcarGrupo(g);
    aviso.hidden = true;
    const minha = vez, sugestoes = SUGESTOES[g].map(s => {
      const [titulo, artista] = s.split('|');
      return el('button', { className: 'cartao', aoClicar: () => { campo.value = titulo + ' ' + artista; buscar(); } },
        el('span', {}, el('b', { textContent: titulo }), el('small', { textContent: artista })));
    });
    cartoes.replaceChildren(...sugestoes);
    // Antes das sugestões, o caminho para todas as da pasta no mesmo estilo.
    const juntar = () => {
      const n = pasta.musicas.filter(m => m.tipo !== 'fechado' && m.estilos.includes(g)).length;
      if (minha === vez && n) cartoes.prepend(botao('Ver as da sua pasta', n + (n === 1 ? ' música: ' : ' músicas: ') + g, () => { campo.value = ''; mostrarMinhas(g); }));
    };
    if (lida) juntar(); else lerPasta().then(juntar);
  }
  function lerResultados(html) {
    const m = html.match(/ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s);
    if (!m) throw new Error('formato');
    const achados = new Map();
    (function andar(o) {
      if (!o || typeof o !== 'object') return;
      const v = o.videoRenderer;
      if (v?.videoId && v.lengthText && !achados.has(v.videoId)) achados.set(v.videoId, {
        id: v.videoId,
        titulo: (v.title?.runs || []).map(r => r.text).join('') || v.title?.simpleText || '',
        canal: v.ownerText?.runs?.[0]?.text || '',
        tempo: v.lengthText.simpleText || '',
      });
      for (const k in o) andar(o[k]);
    })(JSON.parse(m[1]));
    return [...achados.values()];
  }
  async function paginaDeBusca(pedido) {
    if (naPaginaLocal) {
      const { html, erro } = await chrome.runtime.sendMessage({ tipo: 'buscar', pedido });
      if (!html) throw new Error(erro);
      return html;
    }
    const r = await fetch('/results?hl=pt-BR&search_query=' + encodeURIComponent(pedido));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.text();
  }
  let vez = 0, tempoBusca;
  async function buscar() {
    clearTimeout(tempoBusca);
    const texto = campo.value.trim(), minha = ++vez;
    if (!texto) return mostrarFonte();
    marcarGrupo(null);
    cartoes.replaceChildren();
    aviso.textContent = 'Procurando…'; aviso.hidden = false;
    const contar = n => n + (n === 1 ? ' música' : ' músicas');
    if (fonte === 'pasta') {
      await lerPasta();
      if (minha !== vez) return;
      const achadas = buscarNaPasta(texto);
      aviso.hidden = achadas.length > 0;
      aviso.textContent = 'Nada encontrado na sua pasta. Tente só o nome da música.';
      cartoes.replaceChildren(...achadas.slice(0, 120).map(cartaoDaPasta), botao('Procurar no YouTube', texto, () => trocarFonte('youtube')));
      return;
    }
    // Se a música também está na pasta, o caminho para ela vem antes dos resultados do YouTube.
    let naPastaTambem = 0, doYoutube = null, falhou = false;
    const mostrar = () => {
      cartoes.replaceChildren(...(naPastaTambem ? [botao('Ver as da sua pasta', contar(naPastaTambem) + ' com esse nome', () => trocarFonte('pasta'))] : []), ...(doYoutube || []));
      if (falhou) aviso.textContent = 'A busca no YouTube falhou. Confira a internet e aperte Enter para tentar de novo.';
      if (!doYoutube) return;
      aviso.hidden = doYoutube.length > 0;
      if (!aviso.hidden) aviso.textContent = 'Nada encontrado. Tente só o nome da música.';
    };
    lerPasta().then(() => {
      if (minha !== vez) return;
      naPastaTambem = buscarNaPasta(texto).length;
      mostrar();
    });
    try {
      const pedido = /karaok|videok|playback/i.test(texto) ? texto : texto + ' karaokê';
      const todos = lerResultados(await paginaDeBusca(pedido));
      if (minha !== vez) return;
      // Versões karaokê primeiro; clipes normais ficam no fim.
      const ehKaraoke = v => /karaok|videok|playback|instrumental/i.test(v.titulo + ' ' + v.canal);
      const lista = [...todos.filter(ehKaraoke), ...todos.filter(v => !ehKaraoke(v))].slice(0, 18);
      doYoutube = lista.map(v => el('button', { className: 'cartao', aoClicar: () => escolher({ id: v.id, titulo: v.titulo }) },
        el('img', { src: 'https://i.ytimg.com/vi/' + v.id + '/mqdefault.jpg', alt: '' }),
        el('span', {}, el('b', { textContent: v.titulo }), el('small', { textContent: [v.canal, v.tempo].filter(Boolean).join(', ') }))));
      mostrar();
    } catch (e) {
      if (minha !== vez) return;
      console.error('Karaokê: falha na busca', e);
      falhou = true;
      mostrar();
    }
  }
  campo.addEventListener('input', () => { clearTimeout(tempoBusca); tempoBusca = setTimeout(buscar, 700); });

  /* ---------- teclado: nada chega aos atalhos do YouTube ---------- */
  // O espaço é escrito aqui mesmo: os atalhos da página usam essa tecla para pausar e podem cancelá-la antes de chegar à busca.
  function escreverEspaco(e) {
    e.preventDefault();
    if (document.execCommand('insertText', false, ' ')) return;
    campo.setRangeText(' ', campo.selectionStart, campo.selectionEnd, 'end');
    campo.dispatchEvent(new Event('input'));
  }
  for (const tipo of ['keydown', 'keyup', 'keypress']) window.addEventListener(tipo, e => {
    if (!hospedeiro.isConnected) return; // outra cópia desta tela tomou o lugar desta
    if (e.ctrlKey || e.altKey || e.metaKey || /^F\d/.test(e.key)) return;
    e.stopImmediatePropagation();
    if (tipo !== 'keydown') return;
    const alvo = e.composedPath()[0], escrevendo = alvo === campo;
    if (e.key === 'ArrowUp') { e.preventDefault(); mudarTom(semitons + 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); mudarTom(semitons - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); mostrarInicio(!naTelaInicial); }
    else if (e.key === 'Enter' && escrevendo) { e.preventDefault(); buscar(); }
    else if (e.key === ' ' && escrevendo) { if (!e.isComposing) escreverEspaco(e); }
    else if (e.key === ' ' && alvo.tagName !== 'BUTTON') { e.preventDefault(); pausar(); }
  }, true);
  window.addEventListener('mousemove', () => { if (barra.classList.contains('escondida')) acordarBarra(); }, true);
  window.addEventListener('pointerdown', () => { if (semitons && !tom.pronto) aplicarTom(); }, true);

  /* ---------- acompanhar o vídeo ---------- */
  let contagem;
  const pararContagem = () => clearInterval(contagem);
  function fim() {
    if (acabou || emAnuncio || saindo) return;
    acabou = true;
    if (!estado.fila.length) return proxima();
    let s = 5;
    const btJa = el('button', { className: 'acao sim', textContent: 'Começar já', aoClicar: () => { pararContagem(); proxima(); } });
    const passo = () => {
      if (s === 0 || !estado.fila.length) { pararContagem(); return proxima(); }
      abrirCortina('A próxima começa em ' + s--, estado.fila[0].titulo, btJa);
    };
    passo();
    contagem = setInterval(passo, 1000);
  }
  const outraVersao = () => { fecharCortina(); mostrarInicio(true); acabou = true; campo.value = estado.atual?.titulo || ''; trocarFonte('youtube'); };

  const naoAbriu = () => abrirCortina('Este vídeo não abriu', estado.atual.titulo,
    el('button', { className: 'acao sim', textContent: 'Tentar de novo', aoClicar: () => location.reload() }),
    el('button', { className: 'acao', textContent: 'Procurar outra versão', aoClicar: outraVersao }),
    el('button', { className: 'acao', textContent: 'Pular', aoClicar: proxima }));

  function acompanhar() {
    const desde = Date.now();
    let tocou = false, avisou = false, parado = 0;
    abrirCortina('Preparando', estado.atual.titulo);
    setInterval(() => {
      if (saindo) return;
      // Se o YouTube trocar de vídeo sozinho, volta para a nossa fila.
      if (lerId() !== idDaPagina) return proxima();
      const player = document.querySelector('#movie_player');
      const v = player?.querySelector('video.html5-main-video');
      if (!v) {
        if (Date.now() - desde > 20000 && !avisou) { avisou = true; naoAbriu(); }
        return;
      }
      if (v !== video) {
        video = v;
        for (const t of ['play', 'pause']) v.addEventListener(t, () => { desenhar(); acordarBarra(); });
        v.addEventListener('ended', () => { if (!player.classList.contains('ad-showing')) fim(); });
      }
      const anuncio = player.classList.contains('ad-showing');
      if (anuncio !== emAnuncio) {
        emAnuncio = anuncio;
        if (anuncio) avisar('Anúncio do YouTube. Clique em Pular quando aparecer.', 6000);
        if (tom.pronto) aplicarTom();
        desenhar(); acordarBarra();
      }
      if (!tocou && !v.paused && v.readyState >= 3) {
        tocou = true; fecharCortina(); desenhar(); acordarBarra();
      }
      if (tocou && !anuncio && semitons && !tom.pronto && !avisou) { avisou = true; aplicarTom(); }
      // Internet lenta: sem aviso, o vídeo parado parece uma tela preta com defeito.
      // Entre um anúncio e outro o YouTube deixa o vídeo pausado e vazio (readyState 0).
      if (!naPaginaLocal && tocou && !acabou && !v.ended && (v.readyState === 0 || !v.paused && v.readyState < 3)) {
        parado ||= Date.now();
        if (Date.now() - parado > 3000) avisar(navigator.onLine ? (v.readyState ? 'Internet lenta. Esperando o vídeo…' : 'Esperando o YouTube…') : 'Sem internet. Esperando voltar…', 1500);
      } else parado = 0;
      if (naPaginaLocal && v.error && !avisou) { avisou = true; return naoAbriu(); }
      if (tocou || avisou) return;
      const espera = Date.now() - Math.max(desde, preparado);
      if (espera > 5000 && player.classList.contains('ytp-error') || document.querySelector('.ytp-error')?.offsetParent || espera > 20000 && v.readyState === 0) {
        avisou = true;
        naoAbriu();
      } else if (espera > 4000 && v.paused && v.readyState >= 2) {
        avisou = true;
        v.play().catch(() => abrirCortina('Tudo pronto', estado.atual.titulo,
          el('button', { className: 'acao sim', textContent: 'Começar a cantar', aoClicar: () => { fecharCortina(); v.play(); } })));
        setTimeout(() => { avisou = false; }, 1500);
      }
    }, 250);
  }

  /* ---------- conta do YouTube ---------- */
  function verConta() {
    if (naPaginaLocal) {
      btConta.textContent = 'Tentar o YouTube de novo';
      btConta.onclick = () => { location.href = 'https://www.youtube.com/' + MARCA; };
      btConta.hidden = !!idDaPagina;
      return;
    }
    const m = document.documentElement.innerHTML.match(/"LOGGED_IN":(true|false)/);
    if (!m) return;
    const dentro = m[1] === 'true';
    btConta.textContent = dentro ? 'Sair da conta' : 'Entrar na conta do YouTube';
    btConta.onclick = () => { location.href = dentro ? 'https://www.youtube.com/logout' : ENTRAR; };
    btConta.hidden = false;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', verConta); else verConta();

  /* ---------- começar ---------- */
  for (const g of Object.keys(SUGESTOES)) grupos.append(el('button', { textContent: g, aoClicar: () => { campo.value = ''; vez++; mostrarGrupo(g); } }));
  if (naPaginaLocal) mostrarMinhas(); else mostrarGrupo(PRIMEIRO);
  // Sem música escolhida, o programa só abre a página local quando o YouTube não carrega.
  if (naPaginaLocal && !idDaPagina) avisar('Sem internet: só as músicas da sua pasta', 6000);
  desenhar();
  lembrar().then(g => {
    Object.assign(estado, g);
    if (idDaPagina) {
      if (estado.atual?.id !== idDaPagina) estado.atual = { id: idDaPagina, titulo: 'Música' };
      semitons = estado.tons[idDaPagina] || 0;
      if (naPaginaLocal) montarPlayer(estado.atual);
      acompanhar();
    }
    desenhar(); acordarBarra();
    if (naTelaInicial) campo.focus();
  });
  new MutationObserver(() => { const t = 'Karaokasa'; if (document.title !== t) document.title = t; })
    .observe(document.documentElement, { childList: true, subtree: true });
})();
