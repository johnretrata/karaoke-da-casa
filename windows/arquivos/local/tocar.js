// Toca arquivos KAR/MIDI: pede o som ao kar-som.js e mostra a letra, que muda de cor conforme a música.
function tocarKar() {
  const video = document.querySelector('video'), tela = document.querySelector('#karaoke-letra');
  if (!video || !tela || !tela.dataset.kar) return;
  const endereco = tela.dataset.kar;
  delete tela.dataset.kar; // uma vez só
  const falhou = e => { console.error('Karaokê: falha no arquivo KAR', e); video.src = 'data:,'; };
  const operario = new Worker('kar-som.js');
  operario.onerror = e => falhou(e.message);
  operario.onmessage = ({ data }) => {
    if (data.erro) falhou(data.erro);
    if (data.letra) mostrarLetra(data.letra, video, tela);
    if (data.feito) dispatchEvent(new CustomEvent('karaoke-preparo', { detail: String(data.feito) }));
    if (data.som) { video.src = URL.createObjectURL(data.som); operario.terminate(); }
  };
  operario.postMessage({ musica: endereco, instrumentos: ['instrumentos.1', 'instrumentos.2'] });
}
addEventListener('karaoke-kar', tocarKar);
tocarKar();

function mostrarLetra(blocos, video, tela) {
  if (!blocos.length) return;
  const inicio = b => b[0][0].t, fim = b => b.at(-1).at(-1).t;
  let mostrado = -1, silabas = [], espera;
  function desenhar(i) {
    mostrado = i;
    silabas = [];
    espera = document.createElement('div');
    espera.className = 'espera';
    const maior = Math.max(16, ...blocos[i].map(l => l.reduce((n, s) => n + s.s.length, 0)));
    tela.style.fontSize = Math.min(6.4, 150 / maior) + 'vw';
    tela.replaceChildren(espera, ...blocos[i].map(l => {
      const p = document.createElement('p');
      for (const s of l) {
        const e = document.createElement('span');
        e.textContent = s.s;
        silabas.push([s.t, e]);
        p.append(e);
      }
      return p;
    }));
  }
  (function quadro() {
    const t = video.currentTime;
    // O bloco seguinte entra logo depois da última sílaba, com tempo de ler antes de cantar.
    let i = 0;
    while (i + 1 < blocos.length && t >= Math.min(fim(blocos[i]) + 1, inicio(blocos[i + 1]) - 0.3)) i++;
    if (i !== mostrado) desenhar(i);
    for (const [quando, e] of silabas) e.classList.toggle('cantada', t >= quando);
    const falta = inicio(blocos[i]) - t, antes = i ? fim(blocos[i - 1]) : -9;
    espera.textContent = falta > 0 && inicio(blocos[i]) - antes > 5 ? '●'.repeat(Math.min(3, Math.ceil(falta))) : '';
    requestAnimationFrame(quadro);
  })();
}
