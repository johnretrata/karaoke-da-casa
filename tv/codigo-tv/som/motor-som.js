// Roda em segundo plano, no PC: transforma arquivos KAR/MIDI em som (WAV), no tom pedido, e tira deles a letra com os tempos.
// Mesma base do kar-som.js do programa do Windows; aqui os instrumentos ficam carregados entre uma música e outra.
import { BasicMIDI, SoundBankLoader, SpessaSynthProcessor, SpessaSynthSequencer } from 'spessasynth_core';
import { lerPalavras } from './juntar.js';
import { lerLetra } from './letra.js';
import { leve as comprimir } from './leve.js';

const BLOCO = 128;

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

function wav(esq, dir, ganho, taxa) {
  const n = esq.length, b = new DataView(new ArrayBuffer(44 + n * 4));
  const escrever = (i, s) => { for (let k = 0; k < s.length; k++) b.setUint8(i + k, s.charCodeAt(k)); };
  escrever(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); escrever(8, 'WAVEfmt '); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, taxa, true); b.setUint32(28, taxa * 4, true);
  b.setUint16(32, 4, true); b.setUint16(34, 16, true); escrever(36, 'data'); b.setUint32(40, n * 4, true);
  const som = new Int16Array(b.buffer, 44);
  for (let i = 0; i < n; i++) { som[2 * i] = esq[i] * ganho; som[2 * i + 1] = dir[i] * ganho; }
  return new Blob([b.buffer], { type: 'audio/wav' });
}

let banco, linguas;

// Sem a lista de palavras a música toca do mesmo jeito, só com as sílabas como vieram.
async function palavras(endereco) {
  try { return lerPalavras(new TextDecoder().decode(await baixar(endereco))); } catch (e) { return []; }
}

onmessage = async ({ data: { musica, instrumentos, palavras: lista, tom, leve } }) => {
  try {
    banco ??= baixar(...instrumentos).then(b => SoundBankLoader.fromArrayBuffer(b));
    const midi = BasicMIDI.fromArrayBuffer(await baixar(musica), 'musica.mid');
    linguas ??= palavras(lista);
    postMessage({ letra: lerLetra(midi, await linguas) });
    // O Opus trabalha em 48 kHz. Sem codificador no navegador, o som leve sai em WAV mesmo.
    const opus = leve && typeof AudioEncoder !== 'undefined', taxa = opus ? 48000 : 44100;
    const synth = new SpessaSynthProcessor(taxa);
    synth.soundBankManager.addSoundBank(await banco, 'instrumentos');
    await synth.ready;
    synth.setSystemParameter('keyShift', tom); // transpõe as notas, menos a bateria
    const seq = new SpessaSynthSequencer(synth);
    // Sem isto ele pula o silêncio do começo, e o som sai adiantado em relação à letra.
    seq.skipToFirstNoteOn = false;
    seq.loadNewSongList([midi]);
    seq.play();
    const total = Math.ceil(taxa * (midi.duration + 1.5) / BLOCO) * BLOCO;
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
    postMessage({ som: opus ? await comprimir(esq, dir, 0.92 / pico, taxa) : wav(esq, dir, 32000 / pico, taxa) });
  } catch (e) { postMessage({ erro: String(e && e.message || e) }); }
};
