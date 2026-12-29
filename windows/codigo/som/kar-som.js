// Roda em segundo plano: transforma um arquivo KAR/MIDI em som (WAV) e tira dele a letra com os tempos.
import { BasicMIDI, SoundBankLoader, SpessaSynthProcessor, SpessaSynthSequencer } from 'spessasynth_core';
import { juntarSilabas, lerPalavras } from './juntar.js';

const TAXA = 44100, BLOCO = 128;

async function baixar(...enderecos) {
  const partes = await Promise.all(enderecos.map(async e => {
    const r = await fetch(e);
    if (!r.ok) throw new Error('HTTP ' + r.status + ' em ' + e);
    return new Uint8Array(await r.arrayBuffer());
  }));
  const tudo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { tudo.set(p, i); i += p.length; }
  return tudo.buffer;
}

function texto(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

// A letra fica na trilha com mais textos: evento 1 nos KAR, 5 em alguns MIDI.
function lerLetra(midi) {
  let melhor = [];
  for (const trilha of midi.tracks) for (const tipo of [1, 5]) {
    const eventos = trilha.events.filter(e => e.statusByte === tipo).map(e => ({ t: midi.midiTicksToSeconds(e.ticks), s: texto(e.data) })).filter(e => !e.s.startsWith('@'));
    if (eventos.length > melhor.length) melhor = eventos;
  }
  if (melhor.length < 8) return [];
  // "\" começa uma estrofe, "/" ou quebra de linha começa uma linha.
  const linhas = [];
  let linha = null, nova = true, estrofe = true;
  for (const { t, s } of melhor) {
    for (const parte of s.split(/(\r\n|[\\/\r\n])/)) {
      if (!parte) continue;
      if (/^(\r\n|[\\/\r\n])$/.test(parte)) { if (parte === '\\' || nova && parte !== '/') estrofe = true; nova = true; continue; }
      if (nova && !parte.trim()) continue;
      if (nova) { linha = { estrofe, silabas: [] }; linhas.push(linha); nova = estrofe = false; }
      linha.silabas.push({ t, s: linha.silabas.length ? parte : parte.trimStart() });
    }
  }
  // Blocos de até 4 linhas, um por vez na tela.
  const blocos = [];
  for (const l of linhas) {
    const atual = blocos[blocos.length - 1];
    if (!atual || l.estrofe || atual.length === 4) blocos.push([l.silabas]); else atual.push(l.silabas);
  }
  return blocos;
}

function wav(esq, dir, ganho) {
  const n = esq.length, b = new DataView(new ArrayBuffer(44 + n * 4));
  const escrever = (i, s) => { for (let k = 0; k < s.length; k++) b.setUint8(i + k, s.charCodeAt(k)); };
  escrever(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); escrever(8, 'WAVEfmt '); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, TAXA, true); b.setUint32(28, TAXA * 4, true);
  b.setUint16(32, 4, true); b.setUint16(34, 16, true); escrever(36, 'data'); b.setUint32(40, n * 4, true);
  const som = new Int16Array(b.buffer, 44);
  for (let i = 0; i < n; i++) { som[2 * i] = esq[i] * ganho; som[2 * i + 1] = dir[i] * ganho; }
  return new Blob([b.buffer], { type: 'audio/wav' });
}

// Sem a lista de palavras a música toca do mesmo jeito, só com as sílabas como vieram.
async function linguas(endereco) {
  try { return lerPalavras(new TextDecoder().decode(await baixar(endereco))); } catch { return []; }
}

onmessage = async ({ data: { musica, instrumentos, palavras } }) => {
  try {
    const [arquivo, banco] = await Promise.all([baixar(musica), baixar(...instrumentos)]);
    const midi = BasicMIDI.fromArrayBuffer(arquivo, 'musica.mid');
    postMessage({ letra: juntarSilabas(lerLetra(midi), await linguas(palavras)) });
    const synth = new SpessaSynthProcessor(TAXA);
    synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(banco), 'instrumentos');
    await synth.ready;
    const seq = new SpessaSynthSequencer(synth);
    seq.loadNewSongList([midi]);
    seq.play();
    const total = Math.ceil(TAXA * (midi.duration + 1.5) / BLOCO) * BLOCO;
    const esq = new Float32Array(total), dir = new Float32Array(total);
    let feito = 0;
    for (let i = 0; i < total; i += BLOCO) {
      seq.processTick();
      synth.process(esq, dir, i, BLOCO);
      const p = Math.floor(i / total * 20) * 5;
      if (p > feito) postMessage({ feito: feito = p });
    }
    let pico = 0.05;
    for (let i = 0; i < total; i++) pico = Math.max(pico, Math.abs(esq[i]), Math.abs(dir[i]));
    postMessage({ som: wav(esq, dir, 32000 / pico) });
  } catch (e) { postMessage({ erro: e.message }); }
};
