// O karaoke.js nasceu como extensão do Chrome. Aqui o app oferece as duas coisas que ele usa de lá.
const chrome = (() => {
  const GAVETA = 'karaokeDaCasa';
  const abrir = () => { try { return JSON.parse(localStorage.getItem(GAVETA)) || {}; } catch { return {}; } };
  // O YouTube só aceita carregar código de endereços marcados como confiáveis; este é atendido pelo próprio app.
  const som = 'https://www.youtube.com/karaoke-da-casa/stretch.js';
  let confiavel = som;
  try { confiavel = window.trustedTypes?.createPolicy('karaoke-da-casa', { createScriptURL: u => { if (u !== som) throw new TypeError(u); return u; } }).createScriptURL(som) ?? som; } catch { /* segue com o endereço simples */ }
  return {
    storage: { local: {
      get: async nomes => { const g = abrir(); return Object.fromEntries(nomes.filter(n => n in g).map(n => [n, g[n]])); },
      set: async valores => { localStorage.setItem(GAVETA, JSON.stringify({ ...abrir(), ...valores })); },
    } },
    runtime: { getURL: () => confiavel },
  };
})();
// No celular não há pasta de músicas nesta versão: responde na hora que ela está vazia.
window.addEventListener('karaoke-pedir', e => {
  if (e.detail === 'musicas') window.dispatchEvent(new CustomEvent('karaoke-musicas', { detail: '{"musicas":[],"outros":0}' }));
});
