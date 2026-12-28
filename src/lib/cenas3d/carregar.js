import { registrar } from './catalog/registro.js';

// Cada disciplina é um arquivo próprio no build e só é baixada quando uma cena ou o estúdio precisa dela.
const modulos = {
  fisica: () => import('./catalog/fisica.js'),
  campos: () => import('./catalog/campos.js'),
  quimica: () => import('./catalog/quimica.js'),
  processos: () => import('./catalog/processos.js'),
  mecanica: () => import('./catalog/mecanica.js'),
  eletrica: () => import('./catalog/eletrica.js'),
  optica: () => import('./catalog/optica.js'),
  eletronica: () => import('./catalog/eletronica.js'),
  computacao: () => import('./catalog/computacao.js'),
  matematica: () => import('./catalog/matematica.js'),
  formas: () => import('./catalog/formas.js'),
};
const pedidos = new Map();

/** Baixa e registra uma disciplina uma única vez. Uma falha de rede não fica guardada: a próxima chamada tenta de novo. */
function carregarDisciplina(id) {
  if (!pedidos.has(id)) {
    const pedido = modulos[id]().then((m) => registrar(m.default));
    pedido.catch(() => pedidos.delete(id));
    pedidos.set(id, pedido);
  }
  return pedidos.get(id);
}
const carregarDisciplinas = (ids) => Promise.all([...new Set(ids)].map(carregarDisciplina));

export { carregarDisciplina, carregarDisciplinas };
