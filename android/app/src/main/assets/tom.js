// Muda o tom do áudio de um <video> sem mudar a velocidade.
// Só entra no caminho do som quando o tom sai do normal.
class MudaTom {
  constructor() { this.semitons = 0; }

  async aplicar(video, semitons) {
    this.semitons = semitons;
    if (!this.pronto) {
      if (!semitons) return;
      this.pronto = this.montar(video).catch(e => { this.pronto = null; throw e; });
    }
    await this.pronto;
    this.atualizar();
  }

  async montar(video) {
    // O contexto precisa estar rodando antes de receber o som, senão a música fica muda.
    this.ctx ??= new AudioContext({ latencyHint: 'playback' });
    if (this.ctx.state !== 'running') {
      await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
      if (this.ctx.state !== 'running') throw new Error('bloqueado');
    }
    if (!this.efeito) {
      SignalsmithStretch.moduleUrl = chrome.runtime.getURL('stretch.js');
      const efeito = await SignalsmithStretch(this.ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      await efeito.start();
      this.efeito = efeito;
    }
    let fonte;
    try { fonte = this.ctx.createMediaElementSource(video); } catch { throw new Error('ocupado'); }
    this.direto = this.ctx.createGain();
    this.mudado = this.ctx.createGain();
    this.mudado.gain.value = 0;
    fonte.connect(this.direto).connect(this.ctx.destination);
    fonte.connect(this.efeito).connect(this.mudado).connect(this.ctx.destination);
  }

  atualizar() {
    const s = this.semitons, agora = this.ctx.currentTime;
    if (s) this.efeito.schedule({ active: true, semitones: s });
    this.direto.gain.setTargetAtTime(s ? 0 : 1, agora, 0.03);
    this.mudado.gain.setTargetAtTime(s ? 1 : 0, agora, 0.03);
  }
}
