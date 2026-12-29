// Ajustes da tela do karaokê para o toque e para a tela do celular.
(() => {
  const raiz = document.querySelector('#karaoke-da-casa')?.shadowRoot;
  if (!raiz) return;
  const achar = s => raiz.querySelector(s);
  const estilo = document.createElement('style');
  estilo.textContent = `
    button { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    .conta { display: none; }
    .semNoCelular { display: none !important; }
    .inicio { display: block; overflow-y: auto; }
    .inicio.comBarra { bottom: 72px; }
    .lista { overflow: visible; padding: 14px 16px; }
    .busca { height: 54px; font-size: 19px; padding: 0 18px; }
    .abas { display: flex; gap: 4px; padding: 4px; margin-bottom: 12px; border-radius: 14px; background: var(--azul); }
    .abas button { flex: 1; min-height: 42px; border-radius: 11px; background: none; font-size: 16px; font-weight: 600; }
    .abas [aria-current] { background: var(--claro); box-shadow: inset 0 -3px var(--amarelo); }
    .grupos { flex-wrap: nowrap; overflow-x: auto; margin: 12px -16px; padding: 0 16px; gap: 8px; scrollbar-width: none; }
    .grupos button { flex: none; padding: 9px 16px; font-size: 16px; min-height: 42px; }
    .aviso { padding: 12px 2px; font-size: 17px; }
    .cartoes { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
    .cartao span { padding: 12px 14px; }
    .cartao b { font-size: 17px; } .cartao img + span b { font-size: 15px; } .cartao small { font-size: 14px; }
    .versao { display: block; margin: 18px auto 6px; min-height: 42px; padding: 8px 18px; border-radius: 11px; background: none; font-size: 14px; opacity: .8; }
    .vidro { position: absolute; inset: 0; pointer-events: auto; } .vidro[hidden], .fila[hidden] { display: none; }
    .fila { padding: 12px 14px; margin-bottom: 12px; max-height: 40vh; overflow-y: auto; border-radius: 14px; }
    .fila h2 { font-size: 19px; margin-bottom: 8px; }
    .fila li { padding: 8px 0; } .fila li span { font-size: 16px; } .fila li button { width: 44px; height: 44px; }
    .barra { height: 72px; padding: 0 12px; gap: 8px; }
    .tom { padding: 5px; gap: 4px; border-radius: 13px; flex: none; }
    .tom button { width: 54px; height: 50px; font-size: 28px; }
    .tom .valor { width: 100px; height: 50px; font-size: 16px; padding: 0; }
    .acao { height: 50px; padding: 0 12px; font-size: 15px; flex: none; }
    .barra .nome { padding: 0 4px; font-size: 14px; } .barra .nome small { font-size: 12px; }
    .recado { top: 14px; font-size: 18px; padding: 9px 20px; max-width: 92vw; border-radius: 11px; }
    .inicio:not([hidden]) ~ .recado { bottom: 84px; }
    .cortina { padding: 20px; gap: 14px; } .cortina b { font-size: 26px; } .cortina small { font-size: 17px; }
    @media (max-width: 700px) {
      .inicio.comBarra { bottom: 126px; }
      .barra { height: 126px; flex-wrap: wrap; align-content: center; justify-content: center; }
      .barra .nome { display: none; }
      .tom { width: 100%; justify-content: center; } .tom button { width: 72px; } .tom .valor { flex: 1; }
      .barra > .acao { flex: 1; padding: 0 4px; font-size: 14px; }
      .cartoes { grid-template-columns: 1fr 1fr; }
      .inicio:not([hidden]) ~ .recado { bottom: 138px; }
    }`;
  raiz.append(estilo);

  // Escolher música sem tirar o vídeo da vista, que pode estar espelhado na TV: deitado, a lista fica à direita; em pé, embaixo.
  const dividir = document.createElement('style'), estiloDaPagina = document.createElement('style'), lista = achar('.inicio');
  dividir.textContent = `
    .inicio.dividido { left: 54vw; } .dividido .lista { padding: 10px 12px; } .dividido .abas, .dividido .convidar, .dividido .versao { display: none !important; }
    .dividido .grupos { margin: 10px -12px; padding: 0 12px; } .dividido .cartoes { grid-template-columns: 1fr; gap: 8px; }
    .dividido .cartao { flex-direction: row; align-items: center; } .dividido .cartao img { width: 104px; flex: none; } .dividido .cartao span { padding: 8px 12px; min-width: 0; }
    .inicio.dividido:not([hidden]) ~ .recado { left: 27vw; max-width: 50vw; }
    @media (orientation: portrait) { .inicio.dividido { left: 0; top: 56.25vw; } .inicio.dividido:not([hidden]) ~ .recado { left: 50%; max-width: 92vw; } }`;
  raiz.append(dividir);
  estiloDaPagina.textContent = `
    html.karaokeDividido #movie_player { width: 54vw !important; height: calc(100vh - 72px) !important; right: auto !important; bottom: auto !important; }
    html.karaokeDividido #movie_player video.html5-main-video { width: 100% !important; height: 100% !important; }
    @media (orientation: portrait) { html.karaokeDividido #movie_player { width: 100vw !important; height: 56.25vw !important; } }`;
  document.documentElement.append(estiloDaPagina);
  const verDivisao = () => {
    const sim = location.pathname === '/watch' && !lista.hidden;
    if (lista.classList.contains('dividido') !== sim) lista.classList.toggle('dividido', sim);
    document.documentElement.classList.toggle('karaokeDividido', sim);
  };
  new MutationObserver(verDivisao).observe(lista, { attributes: true, attributeFilter: ['hidden'] });
  verDivisao();

  const some = (seletor, texto) => { for (const b of raiz.querySelectorAll(seletor)) if (b.textContent === texto) b.classList.add('semNoCelular'); };
  some('.barra .acao', 'Tela cheia'); // o app já usa a tela toda
  some('.grupos button', 'Minhas músicas');

  // As músicas das pastas ficam no PC: o app abre a tela que o Karaokasa na TV oferece na rede de casa.
  const abas = document.createElement('div'), noYoutube = document.createElement('button'), irAoPc = document.createElement('button');
  abas.className = 'abas';
  noYoutube.textContent = 'YouTube';
  noYoutube.setAttribute('aria-current', 'page');
  irAoPc.textContent = 'Músicas do PC';
  irAoPc.addEventListener('click', () => { location.href = 'https://www.youtube.com/karaoke-da-casa/pc'; });
  abas.append(noYoutube, irAoPc);
  achar('.lista').prepend(abas);

  // No fim da lista: a versão instalada e o botão que procura uma mais nova no GitHub.
  const versao = document.createElement('button');
  versao.className = 'versao';
  versao.textContent = `Versão ${VERSAO_DO_APP} · Procurar atualização`;
  versao.addEventListener('click', () => { location.href = 'https://www.youtube.com/karaoke-da-casa/atualizar'; });
  achar('.lista').append(versao);

  // Na lista o teclado não pula sozinho na frente das músicas; ele abre quando se toca na busca.
  const campo = achar('.busca');
  const focar = campo.focus.bind(campo);
  campo.focus = () => {};
  campo.addEventListener('pointerup', () => focar());
  campo.enterKeyHint = 'search';
  campo.addEventListener('keydown', e => { if (e.key === 'Enter') campo.blur(); });
  // A lista rola inteira: ao trocar de grupo ou de busca, volta para o começo.
  new MutationObserver(() => { achar('.inicio').scrollTop = 0; }).observe(achar('.cartoes'), { childList: true });

  // A fila fica logo abaixo dos grupos, e só aparece quando tem música.
  const fila = achar('.fila'), filaLista = achar('.fila ol');
  achar('.grupos').after(fila);
  const verFila = () => { fila.hidden = !filaLista.children.length; };
  new MutationObserver(verFila).observe(filaLista, { childList: true });
  verFila();

  // Um vidro por cima do vídeo: o toque mostra a barra, em vez de pausar a música.
  // Sai da frente nos anúncios, para o botão "Pular" do YouTube funcionar.
  const barra = achar('.barra'), cortina = achar('.cortina'), vidro = document.createElement('div');
  vidro.className = 'vidro';
  achar('.tudo').prepend(vidro);
  vidro.addEventListener('click', () => window.dispatchEvent(new MouseEvent('mousemove')));

  // Durante a música os botões somem em 3 segundos. Com a música parada, ou na lista, eles ficam.
  // Depois de um toque, o celular continua achando que o dedo está em cima da barra, e isso a prendia na tela.
  barra.matches = s => s !== ':hover' && Element.prototype.matches.call(barra, s);
  const inicio = achar('.inicio');
  let mexeu = Date.now();
  barra.addEventListener('pointerdown', () => { mexeu = Date.now(); });
  new MutationObserver(() => { if (!barra.classList.contains('escondida')) mexeu = Date.now(); }).observe(barra, { attributes: true, attributeFilter: ['class'] });
  setInterval(() => {
    const player = document.querySelector('#movie_player'), video = player?.querySelector('video.html5-main-video');
    vidro.hidden = !player || player.classList.contains('ad-showing') || player.classList.contains('ytp-error');
    if (vidro.hidden || !video || video.paused || !inicio.hidden || !cortina.hidden) mexeu = Date.now();
    else if (Date.now() - mexeu >= 3000) barra.classList.add('escondida');
  }, 250);

  window.karaokeVoltar = () => {
    const player = location.pathname === '/watch';
    if (!player || !achar('.inicio').hidden) return false;
    cortina.hidden = true;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    return true;
  };
})();
