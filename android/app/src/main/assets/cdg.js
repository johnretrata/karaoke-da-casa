// Desenha a letra dos arquivos CDG (par do MP3) em um canvas, acompanhando o tempo da música.
class LetraCDG {
  static LARGURA = 300;
  static ALTURA = 216;

  constructor(dados, canvas) {
    this.dados = dados;
    canvas.width = LetraCDG.LARGURA;
    canvas.height = LetraCDG.ALTURA;
    this.tela = canvas.getContext('2d');
    this.imagem = this.tela.createImageData(LetraCDG.LARGURA, LetraCDG.ALTURA);
    this.zerar();
  }

  zerar() {
    this.pontos = new Uint8Array(LetraCDG.LARGURA * LetraCDG.ALTURA);
    this.cores = new Uint32Array(16).fill(0xff000000);
    this.lidos = 0;
    this.dx = this.dy = 0;
    this.mudou = true;
  }

  // São 300 pacotes de 24 bytes por segundo.
  mostrar(segundos) {
    const alvo = Math.min(Math.floor(segundos * 300), Math.floor(this.dados.length / 24));
    if (alvo < this.lidos) this.zerar(); // voltou a música
    while (this.lidos < alvo) this.pacote(this.lidos++ * 24);
    if (this.mudou) this.pintar();
  }

  pacote(p) {
    const d = this.dados;
    if ((d[p] & 0x3f) !== 9) return;
    const v = i => d[p + 4 + i] & 0x3f;
    switch (d[p + 1] & 0x3f) {
      case 1: if (!(v(1) & 15)) this.pontos.fill(v(0) & 15); break;
      case 2: this.borda(v(0) & 15); break;
      case 6: this.bloco(v, false); break;
      case 38: this.bloco(v, true); break;
      case 20: this.rolar(v, false); break;
      case 24: this.rolar(v, true); break;
      case 30: this.paleta(v, 0); break;
      case 31: this.paleta(v, 8); break;
      default: return;
    }
    this.mudou = true;
  }

  borda(cor) {
    const L = LetraCDG.LARGURA, A = LetraCDG.ALTURA;
    for (let y = 0; y < A; y++) for (let x = 0; x < L; x++)
      if (y < 12 || y >= A - 12 || x < 6 || x >= L - 6) this.pontos[y * L + x] = cor;
  }

  bloco(v, xor) {
    const cor0 = v(0) & 15, cor1 = v(1) & 15, linha = (v(2) & 31) * 12, coluna = v(3) * 6;
    if (linha > LetraCDG.ALTURA - 12 || coluna > LetraCDG.LARGURA - 6) return;
    for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) {
      const cor = v(4 + y) >> (5 - x) & 1 ? cor1 : cor0, i = (linha + y) * LetraCDG.LARGURA + coluna + x;
      this.pontos[i] = xor ? this.pontos[i] ^ cor : cor;
    }
  }

  rolar(v, copiar) {
    const L = LetraCDG.LARGURA, A = LetraCDG.ALTURA, cor = v(0) & 15;
    const passo = c => c === 1 ? 1 : c === 2 ? -1 : 0;
    const mx = passo(v(1) >> 4 & 3) * 6, my = passo(v(2) >> 4 & 3) * 12;
    this.dx = Math.min(v(1) & 7, 5);
    this.dy = Math.min(v(2) & 15, 11);
    if (!mx && !my) return;
    const antes = this.pontos.slice();
    for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
      const ox = x - mx, oy = y - my, dentro = ox >= 0 && ox < L && oy >= 0 && oy < A;
      this.pontos[y * L + x] = dentro ? antes[oy * L + ox] : copiar ? antes[(oy + A) % A * L + (ox + L) % L] : cor;
    }
  }

  paleta(v, inicio) {
    for (let i = 0; i < 8; i++) {
      const c = v(2 * i) << 6 | v(2 * i + 1); // rrrrgg ggbbbb
      const r = c >> 8 & 15, g = (c >> 6 & 3) << 2 | c >> 4 & 3, b = c & 15;
      this.cores[inicio + i] = (0xff000000 | b * 17 << 16 | g * 17 << 8 | r * 17) >>> 0;
    }
  }

  pintar() {
    const L = LetraCDG.LARGURA, A = LetraCDG.ALTURA, saida = new Uint32Array(this.imagem.data.buffer);
    for (let y = 0; y < A; y++) for (let x = 0; x < L; x++)
      saida[y * L + x] = this.cores[this.pontos[Math.min(y + this.dy, A - 1) * L + Math.min(x + this.dx, L - 1)]];
    this.tela.putImageData(this.imagem, 0, 0);
    this.mudou = false;
  }
}
