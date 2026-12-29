// Encaixa no app a tela que o Karaokasa na TV, no PC, oferece. O visual de celular já vem do PC.
(() => {
  if (window.karaokeVoltar) return;
  const id = x => document.getElementById(x);
  if (!id('campo') || !id('trocarTela')) return;
  const estilo = document.createElement('style');
  estilo.textContent = `
    button { -webkit-tap-highlight-color: transparent; }
    #cheia { display: none; }
    #barra, #nome { transition: transform .25s, opacity .25s; }
    .semBarra #barra { transform: translateY(100%); pointer-events: none; }
    .semBarra #nome { opacity: 0; }
    .abas { display: flex; flex: none; gap: 4px; padding: 4px; margin-bottom: 12px; border-radius: 14px; background: #0a1f8f; }
    .abas button { flex: 1; margin: 0; min-height: 42px; padding: 0; border: 0; border-radius: 11px; background: none; font-size: 16px; font-weight: 600; }
    .abas [aria-current] { background: #1a34b8; box-shadow: inset 0 -3px #ffd91a; }`;
  document.head.append(estilo);

  const abas = document.createElement('div'), youtube = document.createElement('button'), aqui = document.createElement('button');
  abas.className = 'abas';
  youtube.textContent = 'YouTube';
  youtube.addEventListener('click', () => { location.href = 'https://www.youtube.com/?app=desktop&hl=pt-BR#karaoke-da-casa'; });
  aqui.textContent = 'Músicas do PC';
  aqui.setAttribute('aria-current', 'page');
  abas.append(youtube, aqui);
  id('inicio').prepend(abas);

  // O teclado só abre quando se toca na busca.
  const campo = id('campo');
  campo.blur();
  campo.focus = () => {};
  campo.enterKeyHint = 'search';

  // Durante a música os botões somem em 3 segundos e voltam com um toque na tela.
  // Com a música parada, na lista ou nos Ajustes, eles ficam.
  const som = id('som'), tocador = id('tocador'), corpo = document.body.classList;
  let mexeu = Date.now();
  document.addEventListener('pointerdown', () => { mexeu = Date.now(); }, true);
  document.addEventListener('click', e => {
    if (!corpo.contains('semBarra')) return;
    // O toque que traz os botões de volta não aperta nenhum deles.
    e.stopPropagation();
    e.preventDefault();
    corpo.remove('semBarra');
  }, true);
  setInterval(() => {
    const cantando = !som.paused && !tocador.className && id('ajuste').classList.contains('oculto');
    if (!cantando) mexeu = Date.now();
    corpo.toggle('semBarra', cantando && (corpo.contains('semBarra') || Date.now() - mexeu >= 3000));
  }, 250);

  // Voltar: da letra para a lista, e da lista para o YouTube.
  window.karaokeVoltar = () => {
    const naLetra = !id('tocador').classList.contains('oculto') && !id('tocador').classList.contains('comLista');
    if (naLetra) id('trocarTela').click(); else youtube.click();
    return true;
  };
  dispatchEvent(new Event('resize')); // refaz o tamanho da letra
})();
