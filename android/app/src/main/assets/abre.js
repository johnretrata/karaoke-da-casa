// Começo do roteiro que o app põe na página. Tudo roda dentro de uma função, para não se misturar com o YouTube.
(() => {
  if (window !== top || window.karaokeDaCasa) return;
  window.karaokeDaCasa = true;
  const comecar = () => {
