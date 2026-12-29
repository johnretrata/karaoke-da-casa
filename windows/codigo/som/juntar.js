// Alguns arquivos KAR trazem um espaço depois de cada sílaba ("co ra ção"). Aqui elas voltam a ser palavras,
// escolhendo, com uma lista de palavras e suas frequências, a divisão mais provável de cada linha.
const DESCONHECIDA = 750, POR_SILABA = 400, JUNTAR = 25, MAIOR = 8;

export function lerPalavras(texto) {
  const linguas = [];
  let atual;
  for (const linha of texto.split('\n')) {
    if (!linha || linha[0] === '#') continue;
    if (linha[0] === '=') { linguas.push(atual = new Map()); continue; }
    const [custo, ...palavras] = linha.split(' ');
    for (const p of palavras) if (!atual.has(p)) atual.set(p, +custo);
  }
  return linguas;
}

const nua = s => s.toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}]+|[^\p{L}']+$/gu, '');

// Onde uma palavra pode continuar no pedaço seguinte: não depois de pontuação nem antes dela.
const segue = (a, b) => !a.fim && /[\p{L}'’]$/u.test(a.s) && /^\p{L}/u.test(b.s);

function dividir(pedacos, palavras) {
  const n = pedacos.length, custo = [0], de = [0];
  for (let i = 1; i <= n; i++) {
    custo[i] = Infinity;
    let junto = '';
    for (let k = i - 1; k >= 0 && i - k <= MAIOR; k--) {
      if (k < i - 1 && !segue(pedacos[k], pedacos[k + 1])) break;
      junto = nua(pedacos[k].s) + junto;
      const sabida = palavras.get(junto);
      const c = !junto ? 0 : sabida === undefined ? DESCONHECIDA + POR_SILABA * (i - k) : sabida + JUNTAR * (i - k - 1);
      if (custo[k] + c < custo[i]) { custo[i] = custo[k] + c; de[i] = k; }
    }
  }
  const inicios = new Set();
  for (let i = n; i > 0; i = de[i]) inicios.add(de[i]);
  return { custo: custo[n], inicios };
}

export function juntarSilabas(blocos, linguas) {
  const linhas = blocos.flat();
  let emendas = 0, juntas = 0;
  for (const l of linhas) for (let i = 1; i < l.length; i++) { juntas++; if (!/[\s_]$/.test(l[i - 1].s) && !/^\s/.test(l[i].s)) emendas++; }
  // Em um arquivo normal, boa parte das sílabas já vem emendada.
  if (juntas < 20 || emendas / juntas > 0.08) return blocos;

  if (!linguas.length) return blocos;
  let melhor;
  for (const palavras of linguas) {
    let custo = 0;
    const feitas = linhas.map(l => {
      // "que_o" ou "de é" em um texto só são duas palavras cantadas juntas: ali sempre acaba uma palavra.
      const pedacos = [];
      l.forEach((s, dono) => {
        // Depois de "!", "?" ou ")" e antes de "(" também acaba uma palavra, mesmo sem espaço.
        const partes = s.s.split(/[_\s]+|(?<=[!?)])(?=[\p{L}(])|(?<=[^\s(])(?=\()/u).filter(Boolean);
        partes.forEach((p, j) => pedacos.push({ s: p, dono, fim: j < partes.length - 1 }));
      });
      const d = dividir(pedacos, palavras);
      custo += d.custo;
      return { pedacos, inicios: d.inicios };
    });
    if (!melhor || custo < melhor.custo) melhor = { custo, feitas };
  }
  let unidas = 0;
  const novas = linhas.map((l, n) => {
    const { pedacos, inicios } = melhor.feitas[n], textos = l.map(() => '');
    pedacos.forEach((p, i) => {
      const ultimo = i === pedacos.length - 1, emenda = !ultimo && !inicios.has(i + 1);
      if (emenda) unidas++;
      textos[p.dono] += p.s + (emenda || ultimo ? '' : ' ');
    });
    return l.map((s, i) => ({ t: s.t, s: textos[i] }));
  });
  // Se quase nada se juntou, o arquivo já trazia palavras inteiras: melhor não mexer.
  if (unidas / juntas < 0.2) return blocos;
  let i = 0;
  return blocos.map(b => b.map(() => novas[i++]));
}
