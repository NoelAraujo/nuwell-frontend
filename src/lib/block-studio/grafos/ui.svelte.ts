import {
  validarDadosGrafos,
  renomearVerticeGrafo,
  type ArestaGrafo,
  type DadosGrafos,
  type Posicao3D,
  type TipoGeradorGrafo,
  type TipoLayoutGrafo,
  type VerticeGrafo,
  type VisualGrafo,
} from '../../blocos/grafos/modelo';
import { arestaDeTexto, nomeVertice } from '../../blocos/grafos/nomes';
import { distanciasBfs, quadrosGrafo } from '../../grafos/algoritmos';
import { gerarGrafo } from '../../grafos/geradores';
import { calcularLayout, separarComunidades } from '../../grafos/layouts';
import { formatarAvulsoV1, parsearAvulsoV1, parsearTextoGrafo } from '../../grafos/texto';
import { LIMITE_VERTICES, type AlgoritmoGrafo } from '../../grafos/tipos';
import type { FerramentaCena, MotorGrafo3D } from '../../blocos/grafos/motor3d';
import { sessaoEstudio } from '../sessao.svelte';

export type SubVistaConstruir = 'grafo' | 'matriz' | 'lista' | 'codigo' | 'gerar';

export interface MenuContextoGrafo {
  aberto: boolean;
  indice: number;
  x: number;
  y: number;
}

class UiGrafosEstudio {
  selecionados = $state<number[]>([]);
  arestaSelecionada = $state(-1);
  ferramenta = $state<FerramentaCena>('select');
  subVista = $state<SubVistaConstruir>('grafo');
  erro = $state('');
  aviso = $state('');
  hoverVisual = $state<VisualGrafo | null>(null);
  menu = $state<MenuContextoGrafo>({ aberto: false, indice: -1, x: 0, y: 0 });

  // Explorar
  separacao = $state(0);
  baseSeparacao = $state.raw<VerticeGrafo[] | null>(null);

  // Demonstrar (reprodução no estúdio)
  reproduzindo = $state(false);
  compararAberto = $state(false);
  algoritmoComparar = $state<AlgoritmoGrafo>('Dijkstra');
  private timer: ReturnType<typeof setTimeout> | null = null;

  // Histórico local de desfazer/refazer (até 60 estados lógicos)
  private passado = $state.raw<string[]>([]);
  private futuro = $state.raw<string[]>([]);
  private arrastando = false;

  motor: MotorGrafo3D | null = null;

  get dados(): DadosGrafos | null {
    const r = sessaoEstudio.rascunho;
    return r?.type === 'grafos' ? r.data : null;
  }

  get podeDesfazer(): boolean {
    return this.passado.length > 0;
  }

  get podeRefazer(): boolean {
    return this.futuro.length > 0;
  }

  reiniciar() {
    this.parar();
    this.selecionados = [];
    this.arestaSelecionada = -1;
    this.ferramenta = 'select';
    this.subVista = 'grafo';
    this.erro = '';
    this.aviso = '';
    this.hoverVisual = null;
    this.menu = { aberto: false, indice: -1, x: 0, y: 0 };
    this.separacao = 0;
    this.baseSeparacao = null;
    this.passado = [];
    this.futuro = [];
    this.arrastando = false;
  }

  private registrarHistorico() {
    const d = this.dados;
    if (!d) return;
    const snap = JSON.stringify(d);
    if (this.passado.at(-1) === snap) return;
    this.passado = [...this.passado.slice(-59), snap];
    this.futuro = [];
  }

  mutar(patch: Partial<DadosGrafos>, opcoes: { registrar?: boolean; resetPasso?: boolean } = {}) {
    const d = this.dados;
    if (!d) return false;
    const proximoPatch: Partial<DadosGrafos> = { ...patch };
    const mudaTopologia =
      'vertices' in proximoPatch ||
      'arestas' in proximoPatch ||
      'algoritmo' in proximoPatch ||
      'dirigido' in proximoPatch ||
      'origem' in proximoPatch ||
      'destino' in proximoPatch ||
      'saltos' in proximoPatch;
    if (opcoes.resetPasso !== false && proximoPatch.passo === undefined && mudaTopologia) {
      proximoPatch.passo = 0;
    }
    const candidato = { ...d, ...proximoPatch };
    const erro = validarDadosGrafos(candidato);
    if (erro) {
      this.erro = erro;
      return false;
    }
    if (opcoes.registrar !== false) this.registrarHistorico();
    this.erro = '';
    if ('vertices' in proximoPatch && !this.arrastando) {
      this.separacao = 0;
      this.baseSeparacao = null;
    }
    sessaoEstudio.atualizarDados(proximoPatch);
    return true;
  }

  desfazer() {
    const d = this.dados;
    if (!d || !this.passado.length) return;
    this.parar();
    const anterior = this.passado.at(-1)!;
    this.futuro = [...this.futuro, JSON.stringify(d)];
    this.passado = this.passado.slice(0, -1);
    this.selecionados = [];
    this.arestaSelecionada = -1;
    this.erro = '';
    sessaoEstudio.atualizarDados(JSON.parse(anterior) as Record<string, unknown>);
  }

  refazer() {
    const d = this.dados;
    if (!d || !this.futuro.length) return;
    this.parar();
    const proximo = this.futuro.at(-1)!;
    this.passado = [...this.passado, JSON.stringify(d)];
    this.futuro = this.futuro.slice(0, -1);
    this.selecionados = [];
    this.arestaSelecionada = -1;
    this.erro = '';
    sessaoEstudio.atualizarDados(JSON.parse(proximo) as Record<string, unknown>);
  }

  selecionar(indice: number, shift = false) {
    this.arestaSelecionada = -1;
    if (indice < 0) {
      this.selecionados = [];
      return;
    }
    if (!shift) {
      this.selecionados = [indice];
    } else if (this.selecionados.includes(indice)) {
      this.selecionados = this.selecionados.filter((i) => i !== indice);
    } else {
      this.selecionados = [...this.selecionados, indice];
    }
  }

  selecionarCaixa(indices: number[]) {
    this.arestaSelecionada = -1;
    this.selecionados = [...new Set(indices)];
  }

  selecionarAresta(indice: number) {
    this.selecionados = [];
    this.arestaSelecionada = indice;
  }

  limparSelecao() {
    this.selecionados = [];
    this.arestaSelecionada = -1;
    this.menu = { ...this.menu, aberto: false };
  }

  private idUnico(base: string, existentes: readonly VerticeGrafo[]): string {
    let candidato = base;
    let n = 1;
    while (existentes.some((v) => v.id === candidato)) {
      candidato = `${base}${n++}`;
    }
    return candidato;
  }

  adicionarVertice(pos?: Posicao3D) {
    const d = this.dados;
    if (!d) return;
    if (d.vertices.length >= LIMITE_VERTICES) {
      this.erro = `Limite de ${LIMITE_VERTICES} vértices atingido.`;
      return;
    }
    let i = 1;
    while (d.vertices.some((v) => v.id === 'v' + i)) i++;
    const id = 'v' + i;
    const ang = d.vertices.length * 2.4;
    const novo: VerticeGrafo = {
      id,
      x: pos ? pos.x : Number((6 * Math.cos(ang)).toFixed(2)),
      y: pos ? pos.y : Number((6 * Math.sin(ang)).toFixed(2)),
      z: pos ? (d.plano === '2d' ? 0 : pos.z) : 0,
    };
    const vertices = [...d.vertices, novo];
    // Grafo começado do zero nasce com nós sem texto.
    const nomes = d.vertices.length ? d.nomes : (d.nomes ?? 'nenhum');
    if (this.mutar({ vertices, ...(nomes && { nomes }), origem: d.origem || id, destino: d.vertices.length ? d.destino : id })) {
      this.selecionar(vertices.length - 1);
    }
  }

  moverVertice(indice: number, pos: Posicao3D, finalizado: boolean) {
    const d = this.dados;
    if (!d || !d.vertices[indice]) return;
    if (!this.arrastando) {
      this.registrarHistorico();
      this.arrastando = true;
    }
    const vertices = d.vertices.map((v, i) => (i === indice ? { ...v, x: pos.x, y: pos.y, z: pos.z } : v));
    this.mutar({ vertices }, { registrar: false, resetPasso: false });
    if (finalizado) this.arrastando = false;
  }

  editarVerticesSelecionados(patch: Partial<VerticeGrafo>) {
    const d = this.dados;
    if (!d || !this.selecionados.length) return;
    const alvo = new Set(this.selecionados);
    const vertices = d.vertices.map((v, i) => (alvo.has(i) ? { ...v, ...patch } : v));
    this.mutar({ vertices });
  }

  renomearVertice(indice: number, novoId: string) {
    const d = this.dados;
    const v = d?.vertices[indice];
    if (!d || !v) return;
    const limpo = novoId.trim();
    if (!limpo || limpo === v.id) return;
    if (d.vertices.some((o, i) => i !== indice && o.id === limpo)) {
      this.erro = 'Já existe um vértice com esse ID.';
      return;
    }
    const atualizado = renomearVerticeGrafo(d, v.id, limpo);
    this.mutar({
      vertices: atualizado.vertices,
      arestas: atualizado.arestas,
      origem: atualizado.origem,
      destino: atualizado.destino,
    });
  }

  conectar(deIdx: number, paraIdx: number) {
    const d = this.dados;
    if (!d || deIdx === paraIdx || !d.vertices[deIdx] || !d.vertices[paraIdx]) return;
    const de = d.vertices[deIdx].id;
    const para = d.vertices[paraIdx].id;
    const existente = d.arestas.findIndex(
      (a) => (a.de === de && a.para === para) || (!d.dirigido && a.de === para && a.para === de),
    );
    if (existente >= 0) {
      this.selecionarAresta(existente);
      this.aviso = 'Conexão já existente.';
      return;
    }
    const arestas = [...d.arestas, { de, para, peso: 1 }];
    if (this.mutar({ arestas })) {
      this.selecionarAresta(arestas.length - 1);
    }
  }

  /** Texto digitado sobre a ligação: número vira peso, palavra vira texto, vazio limpa. */
  escreverAresta(indice: number, texto: string) {
    const d = this.dados;
    const atual = d?.arestas[indice];
    if (!d || !atual) return;
    const { peso, rotulo } = arestaDeTexto(texto);
    const arestas = d.arestas.map((a, i) => {
      if (i !== indice) return a;
      const nova: ArestaGrafo = { ...a, peso };
      if (rotulo === undefined) delete nova.rotulo;
      else nova.rotulo = rotulo;
      return nova;
    });
    this.mutar({ arestas, ...(rotulo === undefined && { pesos: true }) });
  }

  editarAresta(indice: number, patch: Partial<ArestaGrafo>) {
    const d = this.dados;
    if (!d || !d.arestas[indice]) return;
    const arestas = d.arestas.map((a, i) => (i === indice ? { ...a, ...patch } : a));
    this.mutar({ arestas });
  }

  inverterAresta(indice: number) {
    const d = this.dados;
    const a = d?.arestas[indice];
    if (!d || !a || !d.dirigido) return;
    if (d.arestas.some((o) => o.de === a.para && o.para === a.de)) {
      this.erro = 'Já existe uma aresta no sentido inverso.';
      return;
    }
    this.editarAresta(indice, { de: a.para, para: a.de });
  }

  excluirSelecao() {
    const d = this.dados;
    if (!d) return;
    if (this.arestaSelecionada >= 0) {
      const arestas = d.arestas.filter((_, i) => i !== this.arestaSelecionada);
      if (this.mutar({ arestas })) this.arestaSelecionada = -1;
      return;
    }
    if (!this.selecionados.length) return;
    const removidos = new Set(this.selecionados.map((i) => d.vertices[i]?.id).filter(Boolean));
    const vertices = d.vertices.filter((v) => !removidos.has(v.id));
    const arestas = d.arestas.filter((a) => !removidos.has(a.de) && !removidos.has(a.para));
    const origem = removidos.has(d.origem) ? (vertices[0]?.id ?? '') : d.origem;
    const destino = removidos.has(d.destino) ? (vertices.at(-1)?.id ?? '') : d.destino;
    if (this.mutar({ vertices, arestas, origem, destino })) {
      this.selecionados = [];
      this.motor?.cancelarConexao();
    }
  }

  duplicarSelecao() {
    const d = this.dados;
    if (!d || !this.selecionados.length) return;
    if (d.vertices.length + this.selecionados.length > LIMITE_VERTICES) {
      this.erro = `Duplicar excederia o limite de ${LIMITE_VERTICES} vértices.`;
      return;
    }
    const vertices = [...d.vertices];
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- coleção local, descartada ao fim da função
    const mapa = new Map<string, string>();
    const novosIndices: number[] = [];
    for (const i of this.selecionados) {
      const orig = d.vertices[i];
      if (!orig) continue;
      const novoId = this.idUnico(`${orig.id}_c`, vertices);
      mapa.set(orig.id, novoId);
      novosIndices.push(vertices.length);
      vertices.push({
        ...orig,
        id: novoId,
        x: Number((orig.x + 1.1).toFixed(2)),
        y: Number((orig.y - 1.1).toFixed(2)),
      });
    }
    const novasArestas = d.arestas
      .filter((a) => mapa.has(a.de) && mapa.has(a.para))
      .map((a) => ({ ...a, de: mapa.get(a.de)!, para: mapa.get(a.para)! }));
    if (this.mutar({ vertices, arestas: [...d.arestas, ...novasArestas] })) {
      this.selecionados = novosIndices;
    }
  }

  aplicarLayout(tipo: TipoLayoutGrafo) {
    const d = this.dados;
    if (!d || !d.vertices.length) return;
    const novos = calcularLayout(d.vertices, d.arestas, tipo, {
      plano: d.plano,
      dirigido: d.dirigido,
      origem: d.origem,
      respeitarFixos: true,
    });
    if (this.motor) {
      this.motor.animarPosicoes(
        novos.map((v) => ({ x: v.x, y: v.y, z: v.z })),
        () => {
          this.mutar({ vertices: novos }, { resetPasso: false });
        },
      );
    } else {
      this.mutar({ vertices: novos }, { resetPasso: false });
    }
  }

  aplicarGerador(tipo: TipoGeradorGrafo, opcoes: Record<string, string | number>) {
    const d = this.dados;
    if (!d) return false;
    try {
      const res = gerarGrafo(tipo, opcoes, { plano: d.plano });
      const ok = this.mutar({
        titulo: res.titulo,
        vertices: res.vertices,
        arestas: res.arestas,
        dirigido: res.dirigido,
        origem: res.origem,
        destino: res.destino,
        passo: 0,
      });
      if (ok) {
        this.limparSelecao();
        this.aviso = `Modelo "${res.titulo}" gerado (${res.vertices.length} vértices).`;
      }
      return ok;
    } catch (e) {
      this.erro = (e as Error).message;
      return false;
    }
  }

  aplicarTexto(texto: string): boolean {
    const d = this.dados;
    if (!d) return false;
    try {
      const parsed = parsearTextoGrafo(texto, d.vertices, d.plano);
      const ids = new Set(parsed.vertices.map((v) => v.id));
      const origem = ids.has(d.origem) ? d.origem : (parsed.vertices[0]?.id ?? '');
      const destino = ids.has(d.destino) || d.destino === '' ? d.destino : (parsed.vertices.at(-1)?.id ?? '');
      return this.mutar({
        vertices: parsed.vertices,
        arestas: parsed.arestas,
        dirigido: parsed.dirigido ?? d.dirigido,
        origem,
        destino,
      });
    } catch (e) {
      this.erro = (e as Error).message;
      return false;
    }
  }

  aplicarJson(jsonTexto: string): boolean {
    const d = this.dados;
    if (!d) return false;
    try {
      const parsed = JSON.parse(jsonTexto) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.erro = 'Esperado um objeto JSON válido.';
        return false;
      }
      return this.mutar(parsed as Partial<DadosGrafos>);
    } catch (e) {
      this.erro = 'JSON inválido: ' + (e as Error).message;
      return false;
    }
  }

  importarAvulso(ndjson: string): boolean {
    try {
      const { dados, avisos } = parsearAvulsoV1(ndjson);
      const ok = this.mutar(dados);
      if (ok && avisos.length) this.aviso = avisos.join(' ');
      return ok;
    } catch (e) {
      this.erro = (e as Error).message;
      return false;
    }
  }

  exportarAvulso(): string {
    return this.dados ? formatarAvulsoV1(this.dados) : '';
  }

  editarCelulaMatriz(i: number, j: number, valorBruto: string): boolean {
    const d = this.dados;
    if (!d || i === j || !d.vertices[i] || !d.vertices[j]) return false;
    const de = d.vertices[i].id;
    const para = d.vertices[j].id;
    const limpo = valorBruto.trim();
    const idx = d.arestas.findIndex(
      (a) => (a.de === de && a.para === para) || (!d.dirigido && a.de === para && a.para === de),
    );
    if (limpo === '') {
      if (idx < 0) return true;
      return this.mutar({ arestas: d.arestas.filter((_, k) => k !== idx) });
    }
    const peso = Number(limpo);
    if (!Number.isFinite(peso)) {
      this.erro = 'Custo inválido. O valor anterior foi mantido.';
      return false;
    }
    const arestas =
      idx >= 0
        ? d.arestas.map((a, k) => (k === idx ? { ...a, peso } : a))
        : [...d.arestas, { de, para, peso }];
    return this.mutar({ arestas, pesos: true });
  }

  alternarPlano(plano: '2d' | '3d') {
    const d = this.dados;
    if (!d || d.plano === plano) return;
    const cam = this.motor?.definirPlano(plano);
    this.mutar({ plano, ...(cam ?? {}) }, { resetPasso: false });
  }

  enquadrar() {
    const cam = this.motor?.enquadrar();
    if (cam) this.mutar(cam, { resetPasso: false });
  }

  focarSelecao() {
    if (!this.selecionados.length) return;
    const cam = this.motor?.focar(this.selecionados);
    if (cam) this.mutar(cam, { resetPasso: false });
  }

  aplicarSeparacao(fator: number, finalizar = false) {
    const d = this.dados;
    if (!d) return;
    if (!this.baseSeparacao) {
      this.registrarHistorico();
      this.baseSeparacao = d.vertices.map((v) => ({ ...v }));
    }
    this.separacao = fator;
    const vertices = separarComunidades(this.baseSeparacao, fator, d.plano);
    this.mutar({ vertices }, { registrar: false, resetPasso: false });
    if (finalizar && fator === 0) this.baseSeparacao = null;
  }

  visualExplorar(d: DadosGrafos): VisualGrafo {
    const dists = distanciasBfs(d.vertices, d.arestas, d.dirigido, d.origem);
    const prof = d.profundidade ?? 100;
    const nodes: Record<number, string> = {};
    const dim: number[] = [];
    const hidden: number[] = [];
    const labels: Record<number, string> = {};
    const cores = ['#5845d9', '#0a998a', '#df832b'];

    dists.forEach((k, i) => {
      if (k > prof) {
        if (d.ocultarExterior) hidden.push(i);
        else dim.push(i);
      } else {
        nodes[i] = cores[Math.min(2, k)];
        if (d.mostrarDistancias) {
          const nome = nomeVertice(d, d.vertices[i], i);
          labels[i] = nome ? `${nome} · ${k}` : String(k);
        }
      }
    });
    return { nodes, dim, hidden, labels };
  }

  parar() {
    this.reproduzindo = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  iniciarReproducao() {
    const d = this.dados;
    if (!d) return;
    this.parar();
    const total = quadrosGrafo(d).length;
    if (!total) return;
    this.reproduzindo = true;
    const proximo = d.passo >= total ? 1 : d.passo + 1;
    this.mutar({ passo: proximo }, { registrar: false, resetPasso: false });
    this.agendar();
  }

  private agendar() {
    const d = this.dados;
    if (!this.reproduzindo || !d) return;
    const total = quadrosGrafo(d).length;
    if (d.passo >= total) {
      this.parar();
      return;
    }
    const espera = Math.max(150, 1950 - (d.velocidade ?? 800));
    this.timer = setTimeout(() => {
      const atual = this.dados;
      if (!this.reproduzindo || !atual) return;
      const tot = quadrosGrafo(atual).length;
      if (atual.passo < tot) {
        this.mutar({ passo: atual.passo + 1 }, { registrar: false, resetPasso: false });
        this.agendar();
      } else {
        this.parar();
      }
    }, espera);
  }
}

export const uiGrafos = new UiGrafosEstudio();
