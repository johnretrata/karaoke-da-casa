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
  operario.postMessage({ musica: endereco, instrumentos: ['instrumentos.1', 'instrumentos.2'], palavras: 'https://listas-do-karaoke.example/palavras.txt' });
}
addEventListener('karaoke-kar', tocarKar);
tocarKar();

function mostrarLetra(blocos, video, tela) {
  if (!blocos.length) return;
  const inicio = b => b[0][0].t, fim = b => { const s = b.at(-1).at(-1); return s.t + s.d; };
  const limpa = t => t.replace(/_/g, ' '); // alguns arquivos usam _ para juntar vogais
  const tamanho = l => l.reduce((n, s) => n + s.s.length, 0);
  let mostrado = -1, silabas = [], espera;
  function desenhar(i) {
    mostrado = i;
    silabas = [];
    espera = document.createElement('div');
    espera.className = 'espera';
    const linhas = blocos[i].map(l => {
      const p = document.createElement('p');
      for (const s of l) {
        const e = document.createElement('span');
        e.textContent = limpa(s.s);
        silabas.push({ t: s.t, d: s.d, e, cheia: 0 });
        p.append(e);
      }
      return p;
    });
    // Os próximos versos ficam à vista, menores, para dar tempo de ler antes de cantar.
    const seguintes = (blocos[i + 1] || []).slice(0, 2), depois = seguintes.map(l => {
      const p = document.createElement('p');
      p.className = 'depois';
      p.textContent = l.map(s => limpa(s.s)).join('');
      return p;
    });
    const maior = Math.max(16, ...blocos[i].map(tamanho), ...seguintes.map(l => tamanho(l) * 0.7));
    tela.style.fontSize = `min(5.8vw, ${150 / maior}vw, calc((100vh - 104px - 8vw) / 8.6))`;
    tela.replaceChildren(espera, ...linhas, ...depois);
  }
  (function quadro() {
    // A palavra acende um pouco antes do som, para dar tempo de cantar. O quanto se escolhe em "Ajustar letra".
    const t = video.currentTime + (+tela.dataset.avanco || 0);
    // O bloco troca logo depois da última sílaba; se a pausa é curta, no meio dela.
    let i = 0;
    while (i + 1 < blocos.length) {
      const f = fim(blocos[i]);
      if (t < Math.max(f + 0.05, Math.min(f + 1, (f + inicio(blocos[i + 1])) / 2))) break;
      i++;
    }
    if (i !== mostrado) desenhar(i);
    // A cor enche cada sílaba aos poucos, da esquerda para a direita.
    for (const s of silabas) {
      const cheia = t < s.t ? 0 : t >= s.t + s.d ? 1 : (t - s.t) / s.d;
      if (cheia === s.cheia) continue;
      s.cheia = cheia;
      s.e.className = !cheia ? '' : cheia === 1 ? 'cantada' : 'cantando';
      s.e.style.setProperty('--cheia', cheia * 100 + '%');
    }
    const falta = inicio(blocos[i]) - t, antes = i ? fim(blocos[i - 1]) : -9;
    espera.textContent = falta > 0 && inicio(blocos[i]) - antes > 5 ? '●'.repeat(Math.min(3, Math.ceil(falta))) : '';
    requestAnimationFrame(quadro);
  })();
}
