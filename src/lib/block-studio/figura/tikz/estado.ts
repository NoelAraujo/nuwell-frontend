import {
  validarFiguraModelo,
  type Camera,
  type Elemento,
  type Figura,
  type Vetor3,
} from '../../../tikz/proprio/modelo.ts';

const MAX_HISTORICO = 40;
const clonar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;
const congelar = <T>(valor: T): T => {
  if (valor && typeof valor === 'object' && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const filho of Object.values(valor as Record<string, unknown>)) congelar(filho);
  }
  return valor;
};
const estiloParecido = (a: Elemento, b: Elemento) => {
  if (a.tipo !== b.tipo || a.papel !== b.papel || a.cor !== b.cor) return false;
  if (a.tipo === 'traco' && b.tipo === 'traco')
    return (
      a.peso === b.peso &&
      a.tracejado === b.tracejado &&
      a.traco === b.traco &&
      a.setaInicio === b.setaInicio &&
      a.setaFim === b.setaFim &&
      JSON.stringify(a.preenchimento) === JSON.stringify(b.preenchimento)
    );
  return true;
};

export type EstadoFigura = {
  readonly figura: Figura;
  readonly selecionados: Set<string>;
  readonly erro: string | null;
  readonly podeDesfazer: boolean;
  readonly podeRefazer: boolean;
  selecionar(id: string | null, aditivo?: boolean): void;
  parecidos(): void;
  iniciarGesto(): void;
  finalizarGesto(): void;
  mover(delta: Vetor3): boolean;
  alterar(patch: Record<string, unknown>): boolean;
  excluir(): boolean;
  camera(camera: Camera): boolean;
  desfazer(): boolean;
  refazer(): boolean;
};

/** Estado transacional puro. Leituras devolvem cópias profundas congeladas. */
export function criarEstadoFigura(entrada: Figura): EstadoFigura {
  const erroInicial = validarFiguraModelo(entrada);
  const inicial = clonar(entrada);
  let atual = inicial;
  let selecao = new Set<string>();
  let erro: string | null = erroInicial;
  const anteriores: Figura[] = [];
  let posteriores: Figura[] = [];
  let gesto: Figura | null = null;

  const salvar = (proxima: Figura, coalescer = false): boolean => {
    const validacao = validarFiguraModelo(proxima);
    if (validacao) {
      erro = validacao;
      return false;
    }
    erro = null;
    if (JSON.stringify(atual) === JSON.stringify(proxima)) return true;
    if (gesto && coalescer) {
      atual = proxima;
      return true;
    }
    anteriores.push(clonar(atual));
    if (anteriores.length > MAX_HISTORICO) anteriores.shift();
    posteriores = [];
    atual = proxima;
    return true;
  };
  const exigeValida = () => erro === null;
  const selecionados = () => atual.elementos.filter((e) => selecao.has(e.id));

  return {
    get figura() {
      return congelar(clonar(atual));
    },
    get selecionados() {
      return new Set(selecao);
    },
    get erro() {
      return erro;
    },
    get podeDesfazer() {
      return anteriores.length > 0;
    },
    get podeRefazer() {
      return posteriores.length > 0;
    },
    selecionar(id, aditivo = false) {
      if (id !== null && !atual.elementos.some((e) => e.id === id)) {
        erro = `Elemento não encontrado: ${id}`;
        return;
      }
      erro = null;
      if (!aditivo) selecao = new Set();
      if (id !== null) {
        if (aditivo && selecao.has(id)) selecao.delete(id);
        else selecao.add(id);
      }
    },
    parecidos() {
      if (!exigeValida()) return;
      const escolhidos = selecionados();
      if (!escolhidos.length) return;
      selecao = new Set(
        atual.elementos.filter((e) => escolhidos.some((base) => estiloParecido(base, e))).map((e) => e.id),
      );
      erro = null;
    },
    iniciarGesto() {
      if (gesto === null && exigeValida()) gesto = clonar(atual);
    },
    finalizarGesto() {
      if (!gesto) return;
      if (JSON.stringify(gesto) !== JSON.stringify(atual)) {
        anteriores.push(gesto);
        if (anteriores.length > MAX_HISTORICO) anteriores.shift();
        posteriores = [];
      }
      gesto = null;
    },
    mover(delta) {
      if (
        !exigeValida() ||
        !Array.isArray(delta) ||
        delta.length !== 3 ||
        delta.some((n) => typeof n !== 'number' || !Number.isFinite(n))
      ) {
        erro ??= 'Deslocamento inválido.';
        return false;
      }
      const ids = selecao;
      const proxima = clonar(atual);
      for (const e of proxima.elementos)
        if (ids.has(e.id)) {
          if (e.tipo === 'traco')
            e.trechos = e.trechos.map((t) => ({
              ...t,
              pontos: t.pontos.map((p) => p.map((n, i) => n + delta[i]) as Vetor3),
            }));
          else if (e.tipo === 'esfera') e.centro = e.centro.map((n, i) => n + delta[i]) as Vetor3;
          else e.pos = e.pos.map((n, i) => n + delta[i]) as Vetor3;
        }
      return salvar(proxima, Boolean(gesto));
    },
    alterar(patch) {
      if (!exigeValida() || !patch || typeof patch !== 'object' || Array.isArray(patch)) {
        erro ??= 'Propriedades inválidas.';
        return false;
      }
      const permitidas = new Set([
        'papel',
        'cor',
        'peso',
        'tracejado',
        'setaInicio',
        'setaFim',
        'preenchimento',
        'opacidade',
        'tex',
        'escala',
        'raio',
        'tamanho',
        'desloc',
        'traco',
        'oculto',
      ]);
      if (Object.keys(patch).some((k) => !permitidas.has(k))) {
        erro = 'Propriedade não editável.';
        return false;
      }
      const proxima = clonar(atual);
      for (const e of proxima.elementos) if (selecao.has(e.id)) Object.assign(e, clonar(patch));
      return salvar(proxima, Boolean(gesto));
    },
    excluir() {
      if (!exigeValida()) return false;
      const proxima = clonar(atual);
      proxima.elementos = proxima.elementos.filter((e) => !selecao.has(e.id));
      if (!salvar(proxima)) return false;
      selecao = new Set();
      return true;
    },
    camera(valor) {
      if (!exigeValida()) return false;
      const proxima = clonar(atual);
      proxima.camera = clonar(valor);
      return salvar(proxima, Boolean(gesto));
    },
    desfazer() {
      this.finalizarGesto();
      const anterior = anteriores.pop();
      if (!anterior) return false;
      posteriores.push(clonar(atual));
      atual = anterior;
      erro = null;
      selecao = new Set([...selecao].filter((id) => atual.elementos.some((e) => e.id === id)));
      return true;
    },
    refazer() {
      this.finalizarGesto();
      const proxima = posteriores.pop();
      if (!proxima) return false;
      anteriores.push(clonar(atual));
      atual = proxima;
      erro = null;
      selecao = new Set([...selecao].filter((id) => atual.elementos.some((e) => e.id === id)));
      return true;
    },
  };
}
