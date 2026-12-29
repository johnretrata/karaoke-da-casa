// Tira de um KAR/MIDI a letra com os tempos, em blocos de até 4 linhas, que aparecem um por vez na tela.
import { juntarSilabas } from './juntar.js';

const COMPRIDA = 56, BOA = 32, SEM_QUEBRA = 80, LINHAS = 4;

function texto(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

const tamanho = linha => linha.reduce((n, s) => n + s.s.length, 0);

// "\" começa uma estrofe, "/" ou quebra de linha começa uma linha.
function separar(eventos) {
  const linhas = [];
  let linha = null, nova = true, estrofe = true;
  for (const { t, s } of eventos) {
    for (const parte of s.split(/(\r\n|[\\/\r\n])/)) {
      if (!parte) continue;
      if (/^(\r\n|[\\/\r\n])$/.test(parte)) { if (parte === '\\' || nova && parte !== '/') estrofe = true; nova = true; continue; }
      if (nova && !parte.trim()) continue;
      if (nova) { linha = { estrofe, silabas: [] }; linhas.push(linha); nova = estrofe = false; }
      linha.silabas.push({ t, s: linha.silabas.length ? parte : parte.trimStart() });
    }
  }
  return linhas;
}

// O quanto a letra acompanha uma melodia: sílabas que caem junto com notas de um mesmo canal (menos a bateria).
function combina(eventos, canais) {
  let melhor = 0;
  for (const notas of canais) {
    let i = 0, juntas = 0;
    for (const { t } of eventos) {
      while (i < notas.length && notas[i] < t - 0.06) i++;
      if (i < notas.length && notas[i] <= t + 0.06) juntas++;
    }
    melhor = Math.max(melhor, 2 * juntas / (eventos.length + notas.length));
  }
  return melhor;
}

// A letra fica na trilha com mais textos: evento 1 nos KAR, 5 em alguns MIDI. Há arquivos com as duas, uma delas sem
// nenhuma quebra de linha: aí vale a que tem as quebras, desde que acompanhe a melodia tão bem quanto a outra.
function escolher(midi) {
  const letras = [];
  for (const trilha of midi.tracks) for (const tipo of [1, 5]) {
    const eventos = trilha.events.filter(e => e.statusByte === tipo).map(e => ({ t: midi.midiTicksToSeconds(e.ticks), s: texto(e.data) })).filter(e => !e.s.startsWith('@'));
    if (eventos.length >= 8) letras.push({ eventos, linhas: separar(eventos) });
  }
  if (!letras.length) return [];
  letras.sort((a, b) => b.eventos.length - a.eventos.length);
  const maior = l => Math.max(0, ...l.linhas.map(x => tamanho(x.silabas)));
  const primeira = letras[0];
  if (maior(primeira) <= SEM_QUEBRA) return primeira.linhas;
  const outras = letras.slice(1).filter(l => l.eventos.length >= primeira.eventos.length / 2 && maior(l) <= SEM_QUEBRA);
  if (!outras.length) return primeira.linhas;
  const canais = Array.from({ length: 16 }, () => []);
  for (const trilha of midi.tracks) for (const e of trilha.events)
    if (e.statusByte >> 4 === 9 && (e.statusByte & 15) !== 9 && e.data[1]) canais[e.statusByte & 15].push(midi.midiTicksToSeconds(e.ticks));
  const comNotas = canais.filter(c => c.length).map(c => c.sort((a, b) => a - b));
  const nota = combina(primeira.eventos, comNotas);
  const melhor = outras.map(l => ({ l, nota: combina(l.eventos, comNotas) })).sort((a, b) => b.nota - a.nota)[0];
  return melhor.nota >= nota - 0.2 ? melhor.l.linhas : primeira.linhas;
}

// Corta uma linha comprida demais entre palavras, de preferência em uma pausa, depois de um sinal ou antes de uma maiúscula.
function cortar(silabas) {
  if (tamanho(silabas) <= COMPRIDA) return [silabas];
  const n = silabas.length, ate = [0];
  for (const s of silabas) ate.push(ate.at(-1) + s.s.length);
  const preco = i => {
    if (i === n) return 0;
    const a = silabas[i - 1], b = silabas[i], pausa = Math.min(2, b.t - a.t);
    const entre = /[\s_]$/.test(a.s) || /^\s/.test(b.s);
    return (entre ? 0 : 60) - pausa * 6 - (/[.,;:!?)]\s*$/.test(a.s) ? 5 : 0) - (/^\s*\p{Lu}/u.test(b.s) ? 3 : 0);
  };
  const custo = [0], de = [0];
  for (let i = 1; i <= n; i++) {
    custo[i] = Infinity;
    const p = preco(i);
    for (let k = i - 1; k >= 0; k--) {
      const l = ate[i] - ate[k];
      if (l > COMPRIDA && k < i - 1) break;
      const c = custo[k] + p + 8 + ((l - BOA) / 8) ** 2;
      if (c < custo[i]) { custo[i] = c; de[i] = k; }
    }
  }
  const linhas = [];
  for (let i = n; i > 0; i = de[i]) linhas.unshift(silabas.slice(de[i], i));
  for (const l of linhas) l[0] = { t: l[0].t, s: l[0].s.trimStart() };
  return linhas;
}

// Quanto tempo a cor leva para encher cada sílaba (d): até a seguinte. No fim da linha ela enche antes, para dar tempo de ler a próxima.
function medir(blocos) {
  const linhas = blocos.flat();
  linhas.forEach((linha, i) => linha.forEach((s, k) => {
    const ultima = k === linha.length - 1, proxima = ultima ? linhas[i + 1]?.[0] : linha[k + 1];
    const falta = proxima ? Math.max(0, proxima.t - s.t) : 9;
    s.d = Math.round(1000 * (ultima ? Math.min(0.8, falta * 0.8) : Math.min(2, falta))) / 1000;
  }));
  return blocos;
}

export function lerLetra(midi, linguas) {
  // Cada estrofe vira um bloco para juntar as sílabas; só depois se sabe onde acabam as palavras.
  const estrofes = [];
  for (const l of escolher(midi)) if (l.estrofe || !estrofes.length) estrofes.push([l.silabas]); else estrofes.at(-1).push(l.silabas);
  const blocos = [];
  for (const estrofe of juntarSilabas(estrofes, linguas)) {
    let bloco = [];
    for (const comprida of estrofe) {
      const linhas = cortar(comprida);
      for (const l of linhas) {
        // Em uma letra sem quebras, uma pausa grande começa um bloco novo.
        const anterior = bloco.at(-1)?.at(-1);
        if (bloco.length === LINHAS || linhas.length > 2 && anterior && l[0].t - anterior.t > 3) { blocos.push(bloco); bloco = []; }
        bloco.push(l);
      }
    }
    if (bloco.length) blocos.push(bloco);
  }
  return medir(blocos);
}
