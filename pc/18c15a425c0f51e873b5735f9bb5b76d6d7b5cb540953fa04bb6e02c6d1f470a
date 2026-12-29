// Busca no YouTube quando a tela está tocando uma música da pasta (outro endereço não pode ler o YouTube).
chrome.runtime.onMessage.addListener((msg, quem, responder) => {
  if (msg.tipo !== 'buscar') return;
  fetch('https://www.youtube.com/results?hl=pt-BR&search_query=' + encodeURIComponent(msg.pedido), { credentials: 'include' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(html => responder({ html }), e => responder({ erro: e.message }));
  return true;
});
