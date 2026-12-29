// Som leve: comprime em Opus com o codificador do próprio navegador e guarda em WebM, o formato que a TV e o celular tocam.
const POR_SEGUNDO = 160000;

// Pedaços de WebM (EBML): identificação, tamanho e conteúdo.
const bytes = n => { const b = []; do { b.unshift(n % 256); n = Math.floor(n / 256); } while (n > 0); return b; };
function peca(id, ...conteudo) {
  const partes = conteudo.map(c => typeof c === 'string' ? new TextEncoder().encode(c) : c instanceof Uint8Array ? c : Uint8Array.from(Array.isArray(c) ? c : bytes(c)));
  const total = partes.reduce((n, p) => n + p.length, 0), inicio = bytes(id), tudo = new Uint8Array(inicio.length + 8 + total);
  tudo.set(inicio);
  tudo[inicio.length] = 1; // tamanho sempre em 8 bytes
  new DataView(tudo.buffer).setUint32(inicio.length + 4, total);
  let i = inicio.length + 8;
  for (const p of partes) { tudo.set(p, i); i += p.length; }
  return tudo;
}
const real = n => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, n); return new Uint8Array(d.buffer); };

export function webm(quadros, cabeca, taxa, duracao) {
  const espera = new DataView(cabeca.buffer, cabeca.byteOffset).getUint16(10, true); // amostras que o decodificador joga fora no começo
  const info = peca(0x1549A966, peca(0x2AD7B1, 1000000), peca(0x4489, real(duracao * 1000)), peca(0x4D80, 'karaoke-da-casa'), peca(0x5741, 'karaoke-da-casa'));
  const trilha = peca(0x1654AE6B, peca(0xAE, peca(0xD7, 1), peca(0x73C5, 1), peca(0x9C, 0), peca(0x83, 2), peca(0x86, 'A_OPUS'),
    peca(0x56AA, Math.round(espera / 48000 * 1e9)), peca(0x56BB, 80000000), peca(0x63A2, cabeca), peca(0xE1, peca(0xB5, real(taxa)), peca(0x9F, 2))));
  // Um bloco por segundo, e um índice deles no começo do arquivo: pular para o meio da música pede só um pedaço.
  const grupos = [];
  for (const q of quadros) {
    const ms = Math.round(q.t / 1000);
    let g = grupos[grupos.length - 1];
    if (!g || ms - g.ms >= 1000) grupos.push(g = { ms, partes: [] });
    const dif = ms - g.ms;
    g.partes.push(peca(0xA3, [0x81, dif >> 8, dif & 255, 0x80], q.b));
  }
  const prontos = grupos.map(g => peca(0x1F43B675, peca(0xE7, g.ms), ...g.partes));
  const indice = desde => { let onde = desde; return peca(0x1C53BB6B, ...grupos.map((g, i) => {
    const p = peca(0xBB, peca(0xB3, g.ms), peca(0xB7, peca(0xF7, 1), peca(0xF1, [onde >>> 24, onde >>> 16 & 255, onde >>> 8 & 255, onde & 255])));
    onde += prontos[i].length;
    return p;
  })); };
  const antes = info.length + trilha.length;
  const cues = indice(antes + indice(0).length); // o tamanho do índice não depende dos números
  const inicio = peca(0x1A45DFA3, peca(0x4286, 1), peca(0x42F7, 1), peca(0x42F2, 4), peca(0x42F3, 8), peca(0x4282, 'webm'), peca(0x4287, 4), peca(0x4285, 2));
  return new Blob([inicio, peca(0x18538067, info, trilha, cues, ...prontos)], { type: 'audio/webm' });
}

export async function leve(esq, dir, ganho, taxa) {
  const quadros = [], jeito = { codec: 'opus', sampleRate: taxa, numberOfChannels: 2, bitrate: POR_SEGUNDO };
  let cabeca = null, falha = null;
  const cod = new AudioEncoder({
    output: (c, extra) => {
      const b = new Uint8Array(c.byteLength);
      c.copyTo(b);
      quadros.push({ t: c.timestamp, b });
      const d = extra?.decoderConfig?.description;
      if (d && !cabeca) cabeca = new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
    },
    error: e => { falha = e; },
  });
  cod.configure(jeito);
  for (let i = 0; i < esq.length && !falha; i += taxa) {
    const n = Math.min(taxa, esq.length - i), dados = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { dados[k] = esq[i + k] * ganho; dados[n + k] = dir[i + k] * ganho; }
    const a = new AudioData({ format: 'f32-planar', sampleRate: taxa, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / taxa * 1e6), data: dados });
    cod.encode(a);
    a.close();
    if (cod.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 5));
  }
  await cod.flush();
  cod.close();
  if (falha) throw falha;
  if (!cabeca) throw new Error('o codificador não deu o cabeçalho');
  return webm(quadros, cabeca, taxa, esq.length / taxa);
}
