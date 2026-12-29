// Convidados na aba do YouTube: o QR code leva os outros celulares à página do PC, e os pedidos chegam aqui.
// A página do YouTube não pode falar com o PC; quem faz isso é o app, pela porta "karaokasaPc".
const CONVIDADOS = karaoke => {
  const porta = window.karaokasaPc;
  if (!porta) return;
  const { el, estado, raiz, avisar } = karaoke, GAVETA = 'karaokasaConvidados', HORAS = 12 * 3600000;
  const guardar = g => localStorage.setItem(GAVETA, JSON.stringify(g));
  let guardado = null, sala = null, endereco = '', numero = 0;
  try { guardado = JSON.parse(localStorage.getItem(GAVETA)); } catch { /* começa sem sala */ }

  const esperando = new Map();
  porta.onmessage = e => {
    const r = JSON.parse(e.data), pronto = esperando.get(r.id);
    esperando.delete(r.id);
    pronto?.(r.texto);
  };
  const noApp = pedido => new Promise(pronto => {
    const meu = ++numero;
    esperando.set(meu, pronto);
    porta.postMessage(JSON.stringify({ ...pedido, id: meu }));
    setTimeout(() => { if (esperando.delete(meu)) pronto(null); }, 45000);
  });
  const enviar = (metodo, caminho, corpo, espera, pronto, falhou) => noApp({ caminho, corpo: metodo === 'POST' ? corpo : null, espera }).then(texto => {
    let r;
    try { r = JSON.parse(texto); } catch { /* resposta estranha conta como falha */ }
    if (r) pronto(r); else falhou();
  });

  const estilo = el('style', { textContent: `
    .barra > .acao { padding: 0 9px; font-size: 14px; }
    @media (max-width: 700px) { .barra { gap: 6px; } .barra > .acao { flex: 1 1 auto; padding: 0 2px; font-size: 13px; } }
    .reacoes { position: absolute; inset: 0 0 72px; overflow: hidden; pointer-events: none; }
    .reacao { position: absolute; bottom: 0; font-size: 44px; line-height: 1; text-align: center; animation: subir 4s ease-out forwards; }
    .reacao small { display: block; margin-top: 3px; font-size: 13px; font-weight: 700; text-shadow: 0 0 4px #000, 0 0 4px #000; }
    @keyframes subir { 0% { transform: translateY(100%) scale(.5); opacity: 0; } 12%, 70% { opacity: 1; } 100% { transform: translateY(-70vh) scale(1.1); opacity: 0; } }
    .convidar { display: block; width: 100%; min-height: 46px; margin: 12px 0 0; border-radius: 12px; background: var(--claro); font-size: 16px; font-weight: 600; }
    .convite { position: absolute; inset: 0; padding: 14px; pointer-events: auto; background: var(--fundo); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; }
    .convite canvas { width: min(58vh, 80vw); border-radius: 10px; } .convite b { font-size: 21px; } .convite small { font-size: 15px; color: var(--texto2); }
    .convite .acao { height: 46px; background: var(--amarelo); color: #0b1440; font-weight: 700; }` });
  const reacoes = el('div', { className: 'reacoes', 'aria-hidden': 'true' }), folha = el('canvas'), onde = el('small');
  const convite = el('div', { className: 'convite', hidden: true }, el('b', { textContent: 'Peça músicas e reaja pelo celular' }), folha, onde,
    el('button', { className: 'acao', textContent: 'Pronto', title: 'Fechar o QR code', aoClicar: () => { convite.hidden = true; } }));
  const botao = classe => el('button', { className: classe, textContent: classe === 'acao' ? 'QR' : 'Convidar com QR code', aoClicar: convidar });
  raiz.append(estilo);
  raiz.querySelector('.tudo').append(reacoes, convite);
  raiz.querySelector('.barra').append(botao('acao'));
  raiz.querySelector('.grupos').before(botao('convidar'));

  let achando = false;
  async function convidar() {
    if (sala?.noAr) { convite.hidden = false; return; }
    if (achando) return;
    achando = true;
    avisar('Procurando o Karaokasa na TV no seu PC…', 30000);
    const certo = await ligar(true);
    achando = false;
    if (!certo) { avisar('Para convidar, abra o Karaokasa na TV no PC (versão 1.4.0 ou mais nova), no mesmo Wi-Fi.', 8000); return; }
    avisar('Pronto!', 800);
    convite.hidden = false;
  }
  async function ligar(varrer) {
    let r;
    try { r = JSON.parse(await noApp({ caminho: varrer ? 'procurar' : 'achar' })); } catch { return false; }
    if (!r?.pc) return false;
    let casa;
    try { casa = JSON.parse(r.ligacao).casa; } catch { /* programa antigo */ }
    if (casa === undefined) return false; // esta versão do PC ainda não recebe convidados
    const porto = new URL(r.pc).port;
    endereco = 'http://' + (casa || new URL(r.pc).hostname) + (porto ? ':' + porto : '') + '/c?' + r.sala;
    if (!Palco.desenharQr(folha, endereco)) return false;
    onde.textContent = 'Aponte a câmera, no mesmo Wi-Fi do PC, ou abra ' + endereco.slice(7);
    if (guardado?.codigo !== r.sala) guardado = { codigo: r.sala };
    guardado.hora = Date.now();
    guardar(guardado);
    if (!sala) {
      sala = Palco.sala(guardado, enviar, receber, guardar);
      contar();
    }
    return true;
  }
  function receber(e) {
    if (e.o === 'emoji') Palco.reagir(reacoes, e.e, e.nome);
    else if (e.o === 'tirar') karaoke.tirar(m => m.pedido === e.id && m.g === e.g);
    else if (e.o === 'pedir') {
      if (!e.yt) { avisar((e.nome || 'Um convidado') + ' pediu uma música do PC. Ela toca só na aba Músicas do PC.', 5000); return; }
      karaoke.pedir({ id: e.yt, titulo: e.titulo, por: e.nome, pedido: e.n, g: e.g });
      avisar((e.nome || 'Um convidado') + ' pediu: ' + e.titulo, 4000);
    }
  }
  function contar() {
    const { atual, fila } = estado;
    sala?.contar({ so: 'youtube', agora: karaoke.tocando ? atual?.titulo || '' : '', por: karaoke.tocando && atual?.por || '', mais: Math.max(0, fila.length - 30),
      fila: fila.slice(0, 30).map(m => ({ id: m.pedido || 0, titulo: m.titulo, por: m.por || '' })) });
  }
  // Quem já convidou nesta festa continua ligado quando a página troca de música.
  if (guardado && Date.now() - guardado.hora < HORAS) ligar(false);
  return contar;
};
