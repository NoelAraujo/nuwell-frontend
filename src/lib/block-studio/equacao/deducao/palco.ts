import { htmlDasPecas, htmlDoTexto } from './katex.ts';
import { casar, fatiar, semAlvo, type Peca } from './pecas.ts';
import { linhasDaConta, mesmaFormula, quadrosDeducao, type QuadroDeducao } from './quadros.ts';
import type { DadosDeducao } from './tipos.ts';

interface Caixa {
  x: number;
  y: number;
  w: number;
  h: number;
}
const meio = (c: Caixa) => c.x + c.w / 2;
const centro = (c: Caixa) => c.y + c.h / 2;
function unir(caixas: Caixa[]): Caixa {
  const x = Math.min(...caixas.map((c) => c.x));
  const y = Math.min(...caixas.map((c) => c.y));
  return { x, y, w: Math.max(...caixas.map((c) => c.x + c.w)) - x, h: Math.max(...caixas.map((c) => c.y + c.h)) - y };
}

// O palco é desenhado neste tamanho mínimo e ampliado para o bloco: a composição é a mesma em qualquer tela.
const LARGURA = 1000;
const ALTURA = 480;
/** Bloco baixo e largo, como embaixo de uma figura: só a fórmula e a nota dela, sem a trilha, com a letra no tamanho normal. */
const ALTURA_DA_FAIXA = 215;
const PROPORCAO_DA_FAIXA = 0.36;
const LETRA = 46;
const CURVA = 'cubic-bezier(.3,.05,.2,1)';

class Formula {
  pecas: Peca[] = [];
  no: HTMLElement;
  private palco: PalcoDeducao;
  private y: number;
  private teto?: number;
  /** Onde as peças vão parar: durante a entrada, medir na tela daria o ponto de partida. */
  private repouso?: (Caixa | undefined)[];
  constructor(palco: PalcoDeducao, x: number, y: number, letra: number, teto?: number) {
    this.palco = palco;
    this.y = y;
    this.teto = teto;
    this.no = palco.por('ded-formula', '', { left: `${x}px`, top: `${y}px`, fontSize: `${letra}px` });
  }
  nos(): (HTMLElement | undefined)[] {
    const nos: (HTMLElement | undefined)[] = [];
    for (const no of this.no.querySelectorAll<HTMLElement>('[data-peca]')) nos[Number(no.dataset.peca)] = no;
    return nos;
  }
  caixas() {
    return this.nos().map((no) => (no ? this.palco.caixa(no) : undefined));
  }
  /**
   * Troca a linha. O que existe em `fonte` desliza até o lugar novo; o que mudou se dissolve no caminho.
   * `origens` diz de onde vêm peças que não estavam na linha (um cartão, a conta à parte).
   */
  por(pecas: Peca[], anima: boolean, { fonte = this as Formula, origens = new Map<string, Caixa[]>() } = {}) {
    const p = this.palco;
    const antes = fonte.pecas;
    const caixasAntes = anima ? fonte.caixas() : [];
    const htmlAntes = anima ? fonte.nos().map((no) => no?.outerHTML) : [];
    this.pecas = pecas;
    this.no.innerHTML = htmlDasPecas(pecas);
    // Fórmula de várias linhas: desce o bastante para não cobrir o que está acima dela.
    if (this.teto !== undefined) this.no.style.top = `${Math.max(this.y, this.teto + this.no.offsetHeight / 2)}px`;
    this.focar(-1);
    this.repouso = undefined;
    if (!anima || !antes.length) return;
    const nos = this.nos();
    const caixas = this.caixas();
    this.repouso = caixas;
    const { de, trocas } = casar(antes, pecas);
    const mover = (i: number, origem: Caixa, opaca: boolean) => {
      const [no, c] = [nos[i], caixas[i]];
      if (!no || !c) return;
      const delta = `translate(${meio(origem) - meio(c)}px,${centro(origem) - centro(c)}px)`;
      p.animar(
        no,
        [
          { transform: delta, opacity: opaca ? 1 : 0 },
          { transform: 'none', opacity: 1 },
        ],
        900,
        CURVA,
      );
    };
    de.forEach((i, j) => {
      if (i !== undefined && caixasAntes[i]) mover(j, caixasAntes[i], true);
    });
    for (const { sai, entra } of trocas) {
      const lugarAntigo = sai.flatMap((i) => caixasAntes[i] ?? []);
      const lugarNovo = entra.flatMap((i) => caixas[i] ?? []);
      for (const i of entra) {
        const origem = origens.get(pecas[i]!.sinal)?.shift();
        if (origem) mover(i, origem, true);
        else if (nos[i])
          p.animar(
            nos[i],
            [
              { opacity: 0, transform: 'translateY(12px)' },
              { opacity: 1, transform: 'none' },
            ],
            500,
            'ease-out',
            lugarAntigo.length ? 330 : 450,
          );
      }
      if (fonte !== this) continue;
      const destino = lugarNovo.length ? unir(lugarNovo) : null;
      const origem = lugarAntigo.length ? unir(lugarAntigo) : null;
      for (const i of sai) {
        const c = caixasAntes[i];
        if (!c || !htmlAntes[i]) continue;
        const f = p.por('ded-formula ded-fantasma', `<span class="katex">${htmlAntes[i]}</span>`, {
          left: `${c.x}px`,
          top: `${c.y}px`,
          fontSize: this.no.style.fontSize,
        });
        const real = p.caixa(f.querySelector<HTMLElement>('[data-peca]') ?? f);
        f.style.left = `${2 * c.x - real.x}px`;
        f.style.top = `${2 * c.y - real.y}px`;
        const vai = destino && origem ? `translateX(${(meio(destino) - meio(origem)) * 0.6}px)` : 'translateY(-22px)';
        p.sumir(f, 480, vai);
      }
    }
  }
  /** Apaga o que não é alvo; -1 mostra tudo, sem alvo marcado mostra tudo. */
  focar(grupo: number | 'todos') {
    const temAlvo = this.pecas.some((p) => p.alvo >= 0);
    this.no.classList.toggle('ded-apagada', grupo !== -1 && temAlvo);
    this.nos().forEach((no, i) => no?.classList.toggle('ded-alvo', this.pecas[i]!.alvo >= 0));
  }
  /** Uma caixa por `\alvo{…}`; sem nenhum, a linha inteira. */
  alvos(): Caixa[] {
    const grupos = new Map<number, Caixa[]>();
    (this.repouso ?? this.caixas()).forEach((c, i) => {
      const { alvo } = this.pecas[i]!;
      if (c && alvo >= 0) grupos.set(alvo, [...(grupos.get(alvo) ?? []), c]);
    });
    const caixas = [...grupos.values()].map(unir);
    return caixas.length ? caixas : [this.palco.caixa(this.no)];
  }
  origens(): Map<string, Caixa[]> {
    const mapa = new Map<string, Caixa[]>();
    this.caixas().forEach((c, i) => {
      const { sinal } = this.pecas[i]!;
      if (c) mapa.set(sinal, [...(mapa.get(sinal) ?? []), c]);
    });
    return mapa;
  }
}

/** Desenha um quadro da dedução em `raiz`. Avançar um quadro anima; qualquer outro salto é instantâneo. */
export class PalcoDeducao {
  readonly quadros: QuadroDeducao[];
  private raiz: HTMLElement;
  private dados: DadosDeducao;
  private formato: { escala: number; cor?: string };
  private cena: HTMLElement;
  private riscos!: SVGSVGElement;
  private W = LARGURA;
  private H = ALTURA;
  private faixa = false;
  private topo = 0;
  private atual = -1;
  private ritmo = 1;
  /** Quando a fórmula chega no mesmo clique da nota, a chave e a nota esperam os termos pararem. */
  private chegada = 0;
  private formula: Formula | null = null;
  private passoNaTela = -1;
  private linhas: Formula[] = [];
  private conta: Formula | null = null;
  private painel: HTMLElement | null = null;
  private origens = new Map<string, Caixa[]>();

  constructor(raiz: HTMLElement, dados: DadosDeducao, formato: { escala: number; cor?: string }) {
    this.raiz = raiz;
    this.dados = dados;
    this.formato = formato;
    this.quadros = quadrosDeducao(dados);
    this.cena = document.createElement('div');
    this.cena.className = 'ded-cena';
    raiz.replaceChildren(this.cena);
  }

  por(classe: string, html = '', estilo: Partial<CSSStyleDeclaration> = {}): HTMLElement {
    const no = document.createElement('div');
    no.className = classe;
    no.innerHTML = html;
    Object.assign(no.style, estilo);
    this.cena.append(no);
    return no;
  }
  caixa(no: Element): Caixa {
    const p = this.cena.getBoundingClientRect();
    const r = no.getBoundingClientRect();
    const s = p.width / this.W || 1;
    return { x: (r.left - p.left) / s, y: (r.top - p.top) / s, w: r.width / s, h: r.height / s };
  }
  animar(no: Element, quadros: Keyframe[], ms: number, easing = 'ease-out', espera = 0) {
    return no.animate(quadros, {
      duration: ms * this.ritmo,
      delay: espera * this.ritmo,
      easing,
      fill: 'backwards',
    });
  }
  sumir(no: Element, ms = 260, transform = 'none') {
    const a = no.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform },
      ],
      {
        duration: ms * this.ritmo,
        easing: 'ease-in',
        fill: 'forwards',
      },
    );
    const tirar = () => no.remove();
    a.finished.then(tirar, tirar);
  }
  private surgir(no: Element, espera = 0) {
    this.animar(
      no,
      [
        { opacity: 0, translate: '0 12px' },
        { opacity: 1, translate: '0 0' },
      ],
      420,
      'ease-out',
      espera + this.chegada,
    );
  }

  ir(indice: number, anima: boolean, velocidade = 1) {
    const alvo = Math.max(0, Math.min(this.quadros.length - 1, indice));
    const { clientWidth: w, clientHeight: h } = this.raiz;
    if (!w || !h) return;
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const seguinte = anima && !parado && alvo === this.atual + 1;
    this.ritmo = 1 / (velocidade || 1);
    if (seguinte) {
      for (const a of this.cena.getAnimations({ subtree: true })) a.finish();
      for (const no of this.cena.querySelectorAll('.ded-passageira')) {
        no.classList.replace('ded-passageira', 'ded-saindo');
        this.sumir(no);
      }
    } else this.limpar(w, h);
    this.riscos.replaceChildren();
    this.chegada = 0;
    this.atual = alvo;
    this.desenhar(this.quadros[alvo]!, seguinte);
  }

  private limpar(w: number, h: number) {
    const { modo, dados, objetivo } = this.dados;
    this.faixa = modo === 'anota' && !dados?.trim() && !objetivo?.trim() && h / w < PROPORCAO_DA_FAIXA;
    const s = Math.min(w / LARGURA, h / (this.faixa ? ALTURA_DA_FAIXA : ALTURA));
    this.W = w / s;
    this.H = h / s;
    this.cena.replaceChildren();
    this.cena.style.setProperty('--ded-escala', String(this.formato.escala));
    Object.assign(this.cena.style, {
      width: `${this.W}px`,
      height: `${this.H}px`,
      transform: `scale(${s})`,
      color: this.formato.cor ?? '',
    });
    this.riscos = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.riscos.classList.add('ded-riscos');
    this.cena.append(this.riscos);
    this.formula = this.conta = this.painel = null;
    this.linhas = [];
    this.passoNaTela = -1;
    this.origens = new Map();
    this.topo = 0;
    if (dados?.trim() || objetivo?.trim()) {
      const topo = this.por(
        'ded-topo',
        [
          dados && `<span>Sabemos: ${htmlDoTexto(dados)}</span>`,
          objetivo && `<span>Queremos: ${htmlDoTexto(objetivo)}</span>`,
        ]
          .filter(Boolean)
          .join(''),
      );
      if (topo.scrollWidth > this.W) {
        const atual = parseFloat(getComputedStyle(topo).fontSize) || 22;
        topo.style.fontSize = `${Math.max(11, atual * (this.W / topo.scrollWidth))}px`;
      }
      this.topo = Math.ceil(this.caixa(topo).h) + 10;
    }
  }

  /** A maior letra em que todas as linhas cabem: o tamanho não muda durante a dedução. */
  private letra(largura: number, textos: string[], alturaMax?: number) {
    const letra = LETRA * this.formato.escala;
    const prova = new Formula(this, 0, 0, letra);
    prova.no.style.visibility = 'hidden';
    let maior = 1;
    let maiorH = 1;
    for (const t of textos) {
      prova.no.innerHTML = htmlDasPecas(fatiar(t));
      const c = this.caixa(prova.no);
      maior = Math.max(maior, c.w);
      maiorH = Math.max(maiorH, c.h);
    }
    prova.no.remove();
    return letra * Math.min(1, largura / maior, alturaMax ? alturaMax / maiorH : 1);
  }
  private alturaRodape() {
    const trilha = this.cena.querySelector<HTMLElement>('.ded-trilha');
    if (trilha) return Math.ceil(this.caixa(trilha).h) + 8;
    return this.faixa || this.dados.modo === 'pilha' || this.dados.modo === 'mapa' || this.dados.modo === 'conta'
      ? 0
      : Math.round(48 * Math.min(1.6, Math.max(0.5, this.formato.escala)));
  }
  private caberNota(no: HTMLElement, disponivel: number) {
    if (disponivel <= 16) return;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const c = this.caixa(no);
      if (c.h <= disponivel) return;
      const atual = parseFloat(getComputedStyle(no).fontSize) || 22;
      const proximo = Math.max(11, atual * Math.sqrt(disponivel / c.h));
      if (proximo >= atual - 0.5) return;
      no.style.fontSize = `${proximo}px`;
    }
  }
  private textos() {
    return this.dados.passos.map((p) => p.latex);
  }
  private nome(i: number) {
    return this.dados.passos[i]?.nome?.trim() || `Passo ${i + 1}`;
  }

  private riscar(d: string, anima: boolean) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    this.riscos.append(p);
    if (!anima) return;
    const l = p.getTotalLength();
    this.animar(
      p,
      [
        { strokeDasharray: l, strokeDashoffset: l, opacity: 0 },
        { opacity: 1, offset: 0.05 },
        { strokeDasharray: l, strokeDashoffset: 0, opacity: 1 },
      ],
      450,
      'ease-out',
      this.chegada,
    );
  }
  /** Chave sob o termo; devolve a ponta, de onde saem os riscos. */
  private chave({ x, y, w, h }: Caixa, anima: boolean) {
    const b = y + h + 6;
    const m = x + w / 2;
    const r = Math.min(9, w / 4);
    this.riscar(
      `M${x} ${b}q0 ${r} ${r} ${r}H${m - r}q${r} 0 ${r} ${r}q0 ${-r} ${r} ${-r}H${x + w - r}q${r} 0 ${r} ${-r}`,
      anima,
    );
    return { x: m, y: b + 2 * r };
  }
  private anotar(f: Formula, passo: number, anima: boolean, esquerda = 0) {
    const { nota, nome } = {
      nota: this.dados.passos[passo]!.nota?.trim(),
      nome: this.dados.passos[this.dados.independentes ? passo : passo + 1]?.nome?.trim(),
    };
    f.focar('todos');
    const alvos = f.alvos();
    const pontas = alvos.map((c) => this.chave(c, anima));
    const html = `${nome ? `<b>${htmlDoTexto(nome)}</b>` : ''}${nota ? `<span>${htmlDoTexto(nota)}</span>` : ''}`;
    if (!html) return;
    const lugar = this.dados.nota ?? 'termo';
    const area = unir(alvos);
    const base = Math.max(...pontas.map((p) => p.y));
    const rodape = this.alturaRodape();
    let no: HTMLElement;
    if (lugar === 'faixa')
      no = this.por('ded-nota ded-faixa ded-passageira', html, { left: `${esquerda}px`, bottom: `${rodape + 4}px` });
    else if (lugar === 'margem') {
      const larguraMargem = Math.min(Math.round(290 * Math.max(1, Math.min(1.4, this.formato.escala))), this.W * 0.45);
      no = this.por('ded-nota ded-caixa ded-passageira', html, {
        width: `${larguraMargem}px`,
        left: `${this.W - larguraMargem}px`,
        top: `${base + 40}px`,
      });
      const c = this.caixa(no);
      const x = Math.min(pontas.at(-1)!.x, c.x - 24);
      this.riscar(
        `M${pontas.at(-1)!.x} ${base + 4}V${centro(c)}H${x < pontas.at(-1)!.x ? pontas.at(-1)!.x : c.x - 5}`,
        anima,
      );
      if (pontas.at(-1)!.x > c.x) no.style.top = `${base + 14}px`;
      if (pontas.at(-1)!.x > c.x) this.riscos.lastElementChild?.remove();
    } else {
      const largura = Math.min(
        this.faixa ? 860 : Math.round(520 * Math.max(1, Math.min(1.6, this.formato.escala))),
        this.W - esquerda,
      );
      no = this.por('ded-nota ded-passageira', html, {
        width: `${largura}px`,
        textAlign: 'center',
        top: `${base + 8}px`,
      });
      no.style.left = `${Math.max(esquerda, Math.min(this.W - largura, meio(area) - largura / 2))}px`;
    }
    this.caberNota(no, lugar === 'faixa' ? this.H - base - rodape - 12 : this.H - rodape - this.caixa(no).y - 6);
    if (anima) this.surgir(no, 200);
  }
  private trilha(i: number) {
    this.cena.querySelector('.ded-trilha')?.remove();
    this.por(
      'ded-trilha',
      this.dados.passos
        .map((_, j) => `<span class="${j < i ? 'feito' : j === i ? 'atual' : ''}">${htmlDoTexto(this.nome(j))}</span>`)
        .join(''),
    );
  }
  /** A fórmula única dos modos que não empilham. */
  private linha(q: QuadroDeducao, anima: boolean, x: number, y: number, largura: number, alturaMax?: number) {
    this.formula ??= new Formula(
      this,
      x,
      y,
      this.letra(largura, this.textos(), alturaMax),
      this.topo + (this.faixa ? 4 : 14),
    );
    if (this.passoNaTela !== q.passo) {
      const { passos } = this.dados;
      const antes = passos[this.passoNaTela]?.latex;
      if (anima && antes !== undefined && !mesmaFormula(antes, passos[q.passo]!.latex)) this.chegada = 800;
      this.formula.por(fatiar(passos[q.passo]!.latex), anima, { origens: this.origens });
      this.passoNaTela = q.passo;
    } else this.formula.focar(-1);
    this.origens = new Map();
    return this.formula;
  }

  private desenhar(q: QuadroDeducao, anima: boolean) {
    if (this.dados.modo === 'pilha') return this.pilha(q, anima);
    if (this.dados.modo === 'mapa') return this.mapa(q, anima);
    if (this.dados.modo === 'conta') return this.contaAParte(q, anima);
    const rodape = this.alturaRodape();
    const livre = this.H - this.topo - rodape;
    const encaixa = this.dados.modo === 'encaixa';
    const f = this.linha(
      q,
      anima,
      this.W / 2,
      this.topo + livre * (encaixa || this.faixa ? 0.25 : 0.33),
      this.W - 40,
      livre * (this.faixa ? 0.55 : encaixa ? 0.4 : 0.48),
    );
    if (!this.faixa) this.trilha(q.passo);
    if (q.fase !== 'nota') return;
    if (encaixa && this.regras(q.passo, f, anima)) return;
    this.anotar(f, q.passo, anima);
  }

  private regras(passo: number, f: Formula, anima: boolean): boolean {
    const regras = (this.dados.passos[passo]!.regras ?? []).filter((r) => r.latex.trim());
    if (!regras.length) return false;
    f.focar('todos');
    const alvos = f.alvos();
    const rodape = this.alturaRodape();
    const topo = this.topo + (this.H - this.topo - rodape) * 0.6;
    const fileira = this.por('ded-regras ded-passageira', '', { top: `${topo}px` });
    const cartoes = regras.map((r) => {
      const no = document.createElement('div');
      no.className = 'ded-caixa ded-regra';
      const pecas = fatiar(r.latex);
      no.innerHTML = `${r.nome?.trim() ? `<small>${htmlDoTexto(r.nome)}</small>` : ''}${htmlDasPecas(pecas)}`;
      fileira.append(no);
      return { no, pecas };
    });
    const sobra = this.caixa(fileira);
    const total = cartoes.reduce((soma, { no }) => soma + this.caixa(no).w, 24 * (cartoes.length - 1));
    const maiorAltura = Math.max(...cartoes.map(({ no }) => this.caixa(no).h), 1);
    const disponivelH = Math.max(40, this.H - rodape - topo - 8);
    const escalaFileira = Math.min(1, sobra.w / total, disponivelH / maiorAltura);
    if (escalaFileira < 1) fileira.style.scale = String(escalaFileira);
    cartoes.forEach(({ no, pecas }, j) => {
      const c = this.caixa(no);
      const ponta = alvos.length === 1 && j > 0 ? null : this.chave(alvos[Math.min(j, alvos.length - 1)]!, anima);
      const de = ponta ?? { x: meio(alvos[0]!), y: alvos[0]!.y + alvos[0]!.h + 24 };
      const curva = Math.max(20, (c.y - de.y) / 2);
      this.riscar(
        `M${de.x} ${de.y + 2}C${de.x} ${de.y + curva} ${meio(c)} ${c.y - curva} ${meio(c)} ${c.y - 4}`,
        anima,
      );
      // A parte útil é o lado direito da regra; termos repetidos saem na ordem dos cartões.
      const igual = pecas.map((p) => p.sinal).lastIndexOf('=');
      for (const p of no.querySelectorAll<HTMLElement>('[data-peca]')) {
        const i = Number(p.dataset.peca);
        const { sinal } = pecas[i]!;
        if (i > igual) this.origens.set(sinal, [...(this.origens.get(sinal) ?? []), this.caixa(p)]);
      }
      if (anima) this.surgir(no, j * 160);
    });
    return true;
  }

  private pilha(q: QuadroDeducao, anima: boolean) {
    const total = this.dados.passos.length;
    const livre = this.H - this.topo;
    const altura = Math.min(64 * this.formato.escala, (livre * 0.5) / Math.max(1, total - 1));
    const y = this.topo + altura * (total - 1) + (livre - altura * (total - 1)) * 0.27;
    const letra = this.linhas[0]
      ? parseFloat(this.linhas[0].no.style.fontSize)
      : this.letra(this.W - 40, this.textos(), (livre - altura * (total - 1)) * 0.45);
    const mini = Math.min(0.54, altura / (letra * 2.5), (this.W - 260) / this.W);
    while (this.linhas.length <= q.passo) {
      const nova = new Formula(this, this.W / 2, y, letra);
      const antiga = this.linhas.at(-1);
      if (anima && antiga && q.fase === 'nota') this.chegada = 800;
      nova.por(fatiar(this.dados.passos[this.linhas.length]!.latex), anima && !!antiga, antiga && { fonte: antiga });
      this.linhas.push(nova);
    }
    for (const no of this.cena.querySelectorAll('.ded-operacao')) no.remove();
    this.linhas.forEach((l, j) => {
      l.focar(-1);
      const s = l.no.style;
      if (j === q.passo) return;
      s.transition = anima
        ? ['top', 'left', 'transform', 'scale', 'opacity'].map((n) => `${n} ${800 * this.ritmo}ms ${CURVA}`).join(',')
        : 'none';
      const topo = this.topo + altura * (j + 0.5);
      Object.assign(s, {
        top: `${topo}px`,
        left: '0',
        transform: 'translate(0,-50%)',
        scale: String(mini),
        opacity: '0.82',
      });
    });
    const larguras = this.linhas.slice(0, -1).map((l) => l.no.offsetWidth * mini);
    const x = Math.max(...larguras, 0) + 40;
    larguras.forEach((_, j) => {
      const o = this.por(
        'ded-operacao',
        this.dados.independentes ? htmlDoTexto(this.nome(j)) : `↓ ${htmlDoTexto(this.nome(j + 1))}`,
        {
          left: `${x}px`,
          top: `${this.topo + altura * (j + 0.5)}px`,
        },
      );
      const disponivel = this.W - x - 12;
      const larguraOp = this.caixa(o).w;
      if (disponivel > 40 && larguraOp > disponivel) {
        const atual = parseFloat(getComputedStyle(o).fontSize) || 19;
        o.style.fontSize = `${Math.max(10, atual * (disponivel / larguraOp))}px`;
      }
      if (anima && q.fase === 'limpa' && j === q.passo - 1)
        this.animar(o, [{ opacity: 0 }, { opacity: 1 }], 400, 'ease-out', 500);
    });
    if (q.fase === 'nota') this.anotar(this.linhas[q.passo]!, q.passo, anima);
  }

  private mapa(q: QuadroDeducao, anima: boolean) {
    const [largura, n] = [290, this.dados.passos.length];
    let mapa = this.cena.querySelector<HTMLElement>('.ded-mapa');
    if (!mapa) {
      mapa = this.por(
        'ded-mapa',
        this.dados.passos
          .map(
            (p, i) =>
              `<div><b>${i + 1}. ${htmlDoTexto(this.nome(i))}</b><span class="ded-mini">${htmlDasPecas(fatiar(p.latex))}</span></div>`,
          )
          .join(''),
        { top: `${this.topo}px`, width: `${largura}px` },
      );
      const spans = [...mapa.querySelectorAll<HTMLElement>('.ded-mini')];
      const baseMini = 19 * this.formato.escala;
      for (const s of spans) s.style.fontSize = `${baseMini}px`;
      const maior = Math.max(...spans.map((s) => this.caixa(s.firstElementChild ?? s).w), 1);
      const altura = (this.H - this.topo) / n;
      const escalaMapa = Math.min(1.6, Math.max(0.5, this.formato.escala));
      const letra = baseMini * Math.min(1, (largura - 34) / maior, altura / (74 * escalaMapa));
      for (const s of spans) s.style.fontSize = `${Math.max(9, letra)}px`;
    }
    [...mapa.children].forEach((no, i) => (no.className = i === q.passo ? 'atual' : i > q.passo ? 'falta' : ''));
    const resto = this.W - largura - 30;
    const f = this.linha(
      q,
      anima,
      largura + 30 + resto / 2,
      this.topo + (this.H - this.topo) * 0.36,
      resto,
      (this.H - this.topo) * 0.48,
    );
    if (q.fase === 'nota') this.anotar(f, q.passo, anima, largura + 30);
  }

  private contaAParte(q: QuadroDeducao, anima: boolean) {
    const livre = this.H - this.topo;
    const passo = this.dados.passos[q.passo]!;
    if (q.fase !== 'conta' && this.conta) {
      this.origens = this.conta.origens();
      this.conta.no.remove();
      if (anima) this.sumir(this.painel!);
      else this.painel?.remove();
      this.conta = this.painel = null;
    }
    const f = this.linha(q, anima, this.W / 2, this.topo + livre * 0.2, this.W - 40, livre * 0.34);
    if (q.fase === 'nota') return this.anotar(f, q.passo, anima);
    if (q.fase !== 'conta') return;
    f.focar('todos');
    const alvos = f.alvos();
    const topo = this.topo + livre * 0.44;
    const nova = !this.conta;
    const contas = linhasDaConta(passo);
    const doAlvo = f.pecas.filter((p) => p.alvo >= 0);
    const linhas = [doAlvo.length ? doAlvo : f.pecas, ...contas.map((l) => fatiar(l.latex))];
    if (nova) {
      this.painel = this.por('ded-painel', `<small>Conta à parte</small>`, {
        top: `${topo}px`,
        height: `${livre * 0.36}px`,
      });
      if (anima)
        this.animar(
          this.painel,
          [
            { transform: 'scaleY(0)', opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
          450,
        );
      const letra = this.letra(
        this.W - 120,
        linhas.map((l) => l.map((p) => p.tex).join(' ')),
        livre * 0.24,
      );
      this.conta = new Formula(this, this.W / 2, topo + livre * 0.2, Math.min(letra, parseFloat(f.no.style.fontSize)));
    }
    const pecas = linhas[q.linha ?? 0]!.map((p) => ({ ...p, alvo: -1 }));
    this.conta!.por(pecas, anima, nova ? { fonte: f } : {});
    for (const c of alvos) {
      const ponta = this.chave(c, anima && nova);
      this.riscar(`M${ponta.x} ${ponta.y + 2}V${topo - 2}`, anima && nova);
    }
    const nota = (q.linha ? contas[q.linha - 1]!.nota : passo.nota)?.trim();
    if (nota) {
      const no = this.por('ded-nota ded-passageira', `<span>${htmlDoTexto(nota)}</span>`, {
        left: '0',
        right: '0',
        textAlign: 'center',
        top: `${topo + livre * 0.36 + 12}px`,
      });
      this.caberNota(no, this.H - (topo + livre * 0.36 + 12) - 6);
      if (anima) this.surgir(no, 250);
    }
  }
}

/** A dedução como LaTeX comum, para numeração, busca e para quem desligar o modo. */
export function latexAlinhado(dados: DadosDeducao): string {
  const linhas = dados.passos.map(({ latex }) => {
    const t = semAlvo(latex);
    const i = t.search(/=/);
    return i < 0 ? `& ${t}` : `${t.slice(0, i)}&${t.slice(i)}`;
  });
  return linhas.length > 1
    ? `\\begin{aligned}\n${linhas.join(' \\\\\n')}\n\\end{aligned}`
    : semAlvo(dados.passos[0]?.latex ?? '');
}
