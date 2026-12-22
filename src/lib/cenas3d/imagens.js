// Imagens de fundo das camadas. São decodificadas antes de a cena ser montada, porque as peças se constroem sem espera.
const prontas = new Map();
const pedidos = new Map();

const imagemPronta = (url) => prontas.get(url);

function prepararImagem(url) {
  if (prontas.has(url)) return Promise.resolve();
  if (!pedidos.has(url)) {
    const imagem = new Image();
    imagem.src = url;
    const pedido = imagem
      .decode()
      .then(() => void prontas.set(url, imagem))
      .catch(() => console.warn(`cena 3D: a imagem ${url.slice(0, 80)} não abriu`))
      .finally(() => pedidos.delete(url));
    pedidos.set(url, pedido);
  }
  return pedidos.get(url);
}

export { imagemPronta, prepararImagem };
