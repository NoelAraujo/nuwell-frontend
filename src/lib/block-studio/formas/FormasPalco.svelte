<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import {
    cena,
    caminho,
    foto,
    fotos,
    mundo,
    trajeto,
    type FotoForma,
    type FotoLigacao,
  } from '../../blocos/formas/desenho';
  import { ALCAS, BASES, POR_ALCA, type Ponto } from '../../blocos/formas/geometria';
  import {
    ALTURA,
    CORES,
    LARGURA,
    LIMITES_FORMAS,
    estado,
    formaDoTraco,
    gravar,
    todos,
    type DadosFormas,
    type EstadoForma,
  } from '../../blocos/formas/modelo';
  import { sessaoEstudio } from '../sessao.svelte';
  import { uiFormas } from './ui.svelte';
  import { IC } from './icones';

  let { onferramenta }: { onferramenta: (id: string) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const dados = $derived(uiFormas.dados!);
  const passo = $derived(uiFormas.atual);
  const quadro = $derived(uiFormas.quadroAnimado ?? fotos(dados, passo));

  let svg = $state<SVGSVGElement>();
  let raiz = $state<HTMLDivElement>();
  let traco = $state.raw<Ponto[] | null>(null);
  let imas = $state.raw<['x' | 'y', number][]>([]);
  let laco = $state.raw<{ x: number; y: number; x2: number; y2: number } | null>(null);
  let arrastando = $state(false);

  // Cada abertura do estúdio começa sem seleção nem histórico.
  $effect(() => {
    void sessaoEstudio.endereco;
    untrack(() => uiFormas.reiniciar());
  });
  onDestroy(() => uiFormas.parar());

  function guiasDaSelecao(d: DadosFormas): string {
    let h = '';
    const formas = uiFormas.formas;
    for (const f of formas) {
      const s = foto(f, passo) as FotoForma;
      const w = mundo(s);
      if (passo > f.nasce)
        h += `<path d="${caminho(foto(f, passo - 1) as FotoForma)}" fill="none" stroke="#888" stroke-width="1.5" stroke-dasharray="3 5" pointer-events="none"/>`;
      h += `<path d="${caminho(s)}" fill="none" stroke="#356fd1" stroke-width="2" pointer-events="none"/>`;
      if (uiFormas.selecao.size !== 1) continue;
      if (uiFormas.editandoPontos && s.forma !== 'texto') {
        for (let i = 0; i < ALCAS; i++) {
          const [x, y] = w(...s.pts[i * POR_ALCA]!);
          h += `<circle data-ponto="${i}" cx="${x}" cy="${y}" r="7" fill="#fff" stroke="#356fd1" stroke-width="2.5" style="cursor:crosshair"/>`;
        }
        continue;
      }
      const cantos = [w(-1, -1), w(1, -1), w(1, 1), w(-1, 1)];
      const topo = w(0, -1);
      const giro = w(0, -1 - 32 / s.ry);
      h += `<path d="M${cantos.join('L')}Z" fill="none" stroke="#356fd1" stroke-dasharray="5 4" pointer-events="none"/><path d="M${topo}L${giro}" stroke="#356fd1"/>`;
      h += cantos
        .map(
          ([x, y]) =>
            `<rect data-alca="tamanho" x="${x - 6}" y="${y - 6}" width="12" height="12" fill="#fff" stroke="#356fd1" stroke-width="2" style="cursor:nwse-resize"/>`,
        )
        .join('');
      h += `<circle data-alca="giro" cx="${giro[0]}" cy="${giro[1]}" r="7" fill="#356fd1" style="cursor:grab"/>`;
    }
    const l = uiFormas.selecao.size === 1 ? uiFormas.ligacoes[0] : undefined;
    if (l) {
      const q = fotos(d, passo);
      const m = trajeto(q[l.id] as FotoLigacao, q[l.de] as FotoForma, q[l.para] as FotoForma).em(0.5);
      h += `<circle data-alca="curva" cx="${m[0]}" cy="${m[1]}" r="8" fill="#fff" stroke="#356fd1" stroke-width="2.5" style="cursor:grab"/>`;
    }
    return h;
  }

  const desenho = $derived.by(() => {
    const editor = !uiFormas.quadroAnimado;
    let h = cena(dados, quadro, { uid: 'estudio-formas', editor, passo, selecionados: uiFormas.selecao });
    if (!editor) return h;
    h += guiasDaSelecao(dados);
    if (traco) h += `<polyline points="${traco.join(' ')}" fill="none" stroke="#356fd1" stroke-width="3"/>`;
    h += imas
      .map(
        ([e, v]) =>
          `<path d="${e === 'x' ? `M${v} 0V${ALTURA}` : `M0 ${v}H${LARGURA}`}" stroke="#e0529c" pointer-events="none"/>`,
      )
      .join('');
    if (laco)
      h += `<rect x="${Math.min(laco.x, laco.x2)}" y="${Math.min(laco.y, laco.y2)}" width="${Math.abs(laco.x2 - laco.x)}" height="${Math.abs(laco.y2 - laco.y)}" fill="#356fd1" fill-opacity=".08" stroke="#356fd1" stroke-dasharray="4 4" pointer-events="none"/>`;
    return h;
  });
  const vazio = $derived(!dados.formas.some((f) => f.nasce <= passo));

  /* ---------- ponteiro ---------- */
  type Gesto =
    | { tipo: 'traco' }
    | { tipo: 'laco'; antes: string[] }
    | { tipo: 'curva'; id: string }
    | { tipo: 'mover' | 'rotulo'; x: number; y: number; itens: { id: string; s: EstadoForma }[]; marcado: boolean }
    | {
        tipo: 'giro' | 'tamanho' | 'ponto';
        x: number;
        y: number;
        id: string;
        s: EstadoForma;
        h: number;
        marcado: boolean;
      };
  let gesto: Gesto | null = null;
  let ultimo = { id: '', t: 0, x: 0, y: 0 };

  function ponto(e: { clientX: number; clientY: number }): Ponto {
    const r = svg!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * LARGURA, ((e.clientY - r.top) / r.height) * ALTURA];
  }
  const dadosDoAlvo = (alvo: EventTarget | null) =>
    ((alvo as Element | null)?.closest('[data-id],[data-lig],[data-alca],[data-ponto]') as SVGElement | null)
      ?.dataset ?? {};

  function abrirRotulo() {
    onferramenta('formasAparencia');
    uiFormas.focarRotulo++;
  }

  function apertar(e: PointerEvent) {
    if (e.button) return;
    if (uiFormas.tocando || uiFormas.quadroAnimado) return uiFormas.parar();
    const alvo = dadosDoAlvo(e.target);
    const [x, y] = ponto(e);
    e.preventDefault();
    raiz?.focus({ preventScroll: true });
    svg!.setPointerCapture(e.pointerId);
    if (uiFormas.desenhando) {
      traco = [[x, y]];
      gesto = { tipo: 'traco' };
      return;
    }
    const conectando = uiFormas.conectando;
    if (conectando) {
      if (!alvo.id) uiFormas.conectando = null;
      else if (!conectando.de) {
        uiFormas.conectando = { de: alvo.id };
        uiFormas.selecionar([alvo.id]);
      } else if (alvo.id !== conectando.de) uiFormas.ligar(conectando.de, alvo.id);
      return;
    }
    const unica = uiFormas.formas[0];
    if (alvo.alca === 'curva') {
      uiFormas.marcar();
      gesto = { tipo: 'curva', id: uiFormas.ligacoes[0]!.id };
      return;
    }
    if (unica && (alvo.alca || alvo.ponto !== undefined)) {
      const s = { ...(estado(unica, passo) as EstadoForma) };
      gesto = {
        tipo: (alvo.alca as 'giro' | 'tamanho') ?? 'ponto',
        id: unica.id,
        s,
        h: Number(alvo.ponto ?? 0),
        x,
        y,
        marcado: false,
      };
      return;
    }
    if (alvo.lig) {
      if (e.shiftKey) uiFormas.alternar(alvo.lig);
      else uiFormas.selecionar([alvo.lig]);
      onferramenta('formasAparencia');
      return;
    }
    // O redesenho no primeiro clique impede o `dblclick` nativo: conta o tempo.
    const agora = performance.now();
    const id = alvo.id ?? '';
    const duplo = ultimo.id === id && agora - ultimo.t < 350 && Math.hypot(x - ultimo.x, y - ultimo.y) < 10;
    ultimo = duplo ? { id: '-', t: 0, x, y } : { id, t: agora, x, y };
    if (!id) {
      if (duplo) {
        uiFormas.adicionarForma('texto', x, y);
        onferramenta('formasAparencia');
        return;
      }
      gesto = { tipo: 'laco', antes: e.shiftKey ? [...uiFormas.selecao] : [] };
      laco = { x, y, x2: x, y2: y };
      if (!e.shiftKey) uiFormas.selecionar([]);
      return;
    }
    if (e.shiftKey) uiFormas.alternar(id);
    else if (!uiFormas.selecao.has(id)) {
      uiFormas.selecionar([id]);
      uiFormas.editandoPontos = false;
    }
    if (duplo) return abrirRotulo();
    const lista = alvo.rotulo
      ? dados.formas.filter((f) => f.id === id)
      : dados.formas.filter((f) => uiFormas.selecao.has(f.id) && f.nasce <= passo);
    gesto = {
      tipo: alvo.rotulo ? 'rotulo' : 'mover',
      x,
      y,
      itens: lista.map((f) => ({ id: f.id, s: { ...(estado(f, passo) as EstadoForma) } })),
      marcado: false,
    };
  }

  // Ímã: o primeiro item arrastado encaixa no centro do palco e no das outras formas.
  function encaixar(g: Extract<Gesto, { tipo: 'mover' | 'rotulo' }>, dx: number, dy: number): Ponto {
    const guia = g.itens[0]!.s;
    const fora = dados.formas
      .filter((f) => f.nasce <= passo && !g.itens.some((i) => i.id === f.id))
      .map((f) => estado(f, passo) as EstadoForma);
    const achados: ['x' | 'y', number][] = [];
    const ajustar = (eixo: 'x' | 'y', centro: number, d: number) => {
      const alvo = [centro, ...fora.map((s) => s[eixo])].find((v) => Math.abs(guia[eixo] + d - v) < 7);
      if (alvo === undefined) return d;
      achados.push([eixo, alvo]);
      return alvo - guia[eixo];
    };
    const saida: Ponto = [ajustar('x', LARGURA / 2, dx), ajustar('y', ALTURA / 2, dy)];
    imas = achados;
    return saida;
  }

  function mexer(e: PointerEvent) {
    const g = gesto;
    if (!g) return;
    const [x, y] = ponto(e);
    const k = passo;
    if (g.tipo === 'traco') {
      traco = [...traco!, [x, y]];
      return;
    }
    if (g.tipo === 'laco') {
      laco = { ...laco!, x2: x, y2: y };
      const [x0, x1] = [laco.x, x].sort((a, b) => a - b);
      const [y0, y1] = [laco.y, y].sort((a, b) => a - b);
      const dentro = dados.formas.filter((f) => {
        const s = estado(f, k) as EstadoForma;
        return f.nasce <= k && s.x >= x0! && s.x <= x1! && s.y >= y0! && s.y <= y1!;
      });
      uiFormas.selecionar([...g.antes, ...dentro.map((f) => f.id)]);
      return;
    }
    arrastando = true;
    if (g.tipo === 'curva') {
      uiFormas.mudar((d) => {
        const l = d.ligacoes.find((i) => i.id === g.id)!;
        const q = fotos(d, k);
        const t = trajeto(q[l.id] as FotoLigacao, q[l.de] as FotoForma, q[l.para] as FotoForma);
        const curva = (x - t.centro[0]) * t.n[0] + (y - t.centro[1]) * t.n[1];
        gravar(l, k, 'curva', Math.round(Math.max(-200, Math.min(200, curva))));
      });
      return;
    }
    if (!g.marcado) {
      if (Math.hypot(x - g.x, y - g.y) < 3) return;
      uiFormas.marcar();
      g.marcado = true;
    }
    if ('itens' in g) {
      let [dx, dy] = [x - g.x, y - g.y];
      if (g.tipo === 'mover' && !e.altKey) [dx, dy] = encaixar(g, dx, dy);
      else imas = [];
      const [px, py] = g.tipo === 'mover' ? (['x', 'y'] as const) : (['lx', 'ly'] as const);
      uiFormas.mudar((d) => {
        for (const { id, s } of g.itens) {
          const f = d.formas.find((i) => i.id === id)!;
          gravar(f, k, px, Math.round(s[px] + dx));
          gravar(f, k, py, Math.round(s[py] + dy));
        }
      });
      return;
    }
    const s = g.s;
    const a = (s.rot * Math.PI) / 180;
    const [dx, dy] = [x - s.x, y - s.y];
    uiFormas.mudar((d) => {
      const f = d.formas.find((i) => i.id === g.id)!;
      if (g.tipo === 'giro') {
        let r = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
        if (r > 180) r -= 360;
        gravar(f, k, 'rot', e.shiftKey ? Math.round(r / 15) * 15 : Math.round(r));
      } else if (g.tipo === 'tamanho') {
        let rx = Math.max(15, Math.abs(dx * Math.cos(a) + dy * Math.sin(a)));
        let ry = Math.max(15, Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)));
        if (s.forma === 'texto') {
          const escala = Math.max(rx / s.rx, ry / s.ry);
          gravar(f, k, 'tam', Math.round(Math.max(12, Math.min(120, s.tam! * escala))));
          return;
        }
        if (e.shiftKey) {
          const escala = Math.max(rx / s.rx, ry / s.ry);
          [rx, ry] = [s.rx * escala, s.ry * escala];
        }
        gravar(f, k, 'rx', Math.round(rx));
        gravar(f, k, 'ry', Math.round(ry));
      } else {
        const [ex, ey] = [x - g.x, y - g.y];
        const defs = (s.defs ?? Array.from({ length: ALCAS }, () => [0, 0])).map((p) => [...p] as Ponto);
        defs[g.h]![0] = +(defs[g.h]![0] + (ex * Math.cos(a) + ey * Math.sin(a)) / s.rx).toFixed(4);
        defs[g.h]![1] = +(defs[g.h]![1] + (-ex * Math.sin(a) + ey * Math.cos(a)) / s.ry).toFixed(4);
        gravar(f, k, 'defs', defs);
      }
    });
  }

  function soltar() {
    if (arrastando) ultimo = { id: '-', t: 0, x: 0, y: 0 };
    if (gesto?.tipo === 'traco' && traco) {
      const nova = formaDoTraco(traco, CORES[dados.formas.length % CORES.length]!);
      uiFormas.desenhando = false;
      if (nova) uiFormas.adicionar(nova);
    }
    gesto = null;
    traco = null;
    laco = null;
    imas = [];
    arrastando = false;
  }

  function largar(e: DragEvent) {
    const tipo = e.dataTransfer?.getData('application/x-nuwell-forma') ?? '';
    if (!Object.hasOwn(BASES, tipo)) return;
    e.preventDefault();
    uiFormas.adicionarForma(tipo, ...ponto(e));
  }

  /* ---------- teclado ---------- */
  function teclar(e: KeyboardEvent) {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const apagar = k === 'delete' || k === 'backspace';
    let fn: (() => void) | undefined;
    if (ctrl)
      fn = {
        z: e.shiftKey ? uiFormas.refazer : uiFormas.desfazer,
        y: uiFormas.refazer,
        d: () => uiFormas.duplicar(),
        c: () => uiFormas.copiar(),
        v: () => uiFormas.colar(),
        x: () => {
          uiFormas.copiar();
          uiFormas.remover(true);
        },
        a: () =>
          uiFormas.selecionar(
            todos(dados)
              .filter((i) => i.nasce <= passo)
              .map((i) => i.id),
          ),
      }[k];
    else if (apagar) fn = () => uiFormas.remover(e.shiftKey);
    else if (k === 'escape') {
      if (uiFormas.editandoPontos || uiFormas.desenhando || uiFormas.conectando)
        fn = () => {
          uiFormas.editandoPontos = uiFormas.desenhando = false;
          uiFormas.conectando = null;
          traco = null;
        };
      else if (uiFormas.selecao.size) fn = () => uiFormas.selecionar([]);
    } else if (k === 'c') fn = () => uiFormas.conectar();
    else if (k === 't')
      fn = () => {
        uiFormas.adicionarForma('texto');
        onferramenta('formasAparencia');
      };
    else if (k === 'h') fn = () => uiFormas.alternarVisao();
    else if (k === '[' || k === ']') fn = () => uiFormas.camada(k === ']');
    else if (k === ',' || k === '.') fn = () => uiFormas.ir(passo + (k === '.' ? 1 : -1));
    else if (k.startsWith('arrow') && uiFormas.formas.length) {
      const n = e.shiftKey ? 10 : 1;
      const passos: Record<string, [string, number]> = {
        arrowleft: ['x', -n],
        arrowright: ['x', n],
        arrowup: ['y', -n],
        arrowdown: ['y', n],
      };
      const [prop, v] = passos[k]!;
      const ids = new Set(uiFormas.formas.map((f) => f.id));
      fn = () =>
        uiFormas.editar((d) => {
          for (const f of d.formas)
            if (ids.has(f.id)) gravar(f, passo, prop, (estado(f, passo) as EstadoForma)[prop as 'x'] + v);
        });
    }
    if (!fn) return;
    e.preventDefault();
    e.stopPropagation();
    fn();
  }

  /* ---------- barra flutuante ---------- */
  const barra = $derived.by(() => {
    if (
      arrastando ||
      laco ||
      uiFormas.quadroAnimado ||
      uiFormas.desenhando ||
      uiFormas.conectando ||
      uiFormas.editandoPontos
    )
      return null;
    const pontos: Ponto[] = uiFormas.formas.flatMap((f) => {
      const s = quadro[f.id] as FotoForma;
      return s.pts.map((p) => mundo(s)(...p));
    });
    for (const l of uiFormas.ligacoes) {
      const t = trajeto(quadro[l.id] as FotoLigacao, quadro[l.de] as FotoForma, quadro[l.para] as FotoForma);
      pontos.push(t.em(0), t.em(0.5), t.em(1));
    }
    if (!pontos.length) return null;
    const xs = pontos.map((p) => p[0]);
    const ys = pontos.map((p) => p[1]);
    const acima = Math.min(...ys) - 100;
    return {
      x: Math.max(18, Math.min(82, ((Math.min(...xs) + Math.max(...xs)) / 2 / LARGURA) * 100)),
      y: (Math.max(0, Math.min(ALTURA - 60, acima > 0 ? acima : Math.max(...ys) + 18)) / ALTURA) * 100,
    };
  });
  const alterado = $derived(uiFormas.elementos.some((e) => passo > e.nasce && Object.keys(e.mud[passo] ?? {}).length));

  const dica = $derived(
    uiFormas.conectando
      ? uiFormas.conectando.de
        ? pt('Agora clique na forma de destino. Esc cancela.', 'Now click the target shape. Esc cancels.')
        : pt('Clique na forma de origem. Esc cancela.', 'Click the source shape. Esc cancels.')
      : uiFormas.desenhando
        ? pt('Risque um contorno no palco. Esc cancela.', 'Draw an outline on the stage. Esc cancels.')
        : uiFormas.editandoPontos
          ? pt('Arraste os pontos para esculpir. Esc sai.', 'Drag the points to sculpt. Esc exits.')
          : passo
            ? pt('Mudanças valem deste passo em diante.', 'Changes apply from this step onwards.')
            : pt(
                'Cena inicial. Use + abaixo para criar o próximo passo.',
                'Opening scene. Use + below for the next step.',
              ),
  );
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="formas-palco"
  bind:this={raiz}
  tabindex="-1"
  role="application"
  aria-label={pt('Palco de formas', 'Shapes stage')}
  onkeydown={teclar}
>
  <div class="topo">
    <button
      type="button"
      title="{pt('Desfazer', 'Undo')} (Ctrl+Z)"
      disabled={!uiFormas.passado.length}
      onclick={uiFormas.desfazer}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
      {@html IC.desfazer}
    </button>
    <button
      type="button"
      title="{pt('Refazer', 'Redo')} (Ctrl+Shift+Z)"
      disabled={!uiFormas.futuro.length}
      onclick={uiFormas.refazer}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
      {@html IC.refazer}
    </button>
    <p>{dica}</p>
    {#if uiFormas.aviso && uiFormas.passado.length}
      <span class="aviso" role="status">
        {uiFormas.aviso === 'passo'
          ? pt('Passo excluído', 'Step deleted')
          : uiFormas.aviso === 'excluido'
            ? pt('Excluído', 'Deleted')
            : pt('Escondido a partir deste passo', 'Hidden from this step on')}
        <button type="button" onclick={uiFormas.desfazer}>{pt('Desfazer', 'Undo')}</button>
      </span>
    {/if}
  </div>

  <div class="quadro">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <svg
      bind:this={svg}
      class="palco"
      data-fundo={dados.fundo}
      viewBox="0 0 {LARGURA} {ALTURA}"
      style:cursor={uiFormas.desenhando || uiFormas.conectando ? 'crosshair' : 'default'}
      onpointerdown={apertar}
      onpointermove={mexer}
      onpointerup={soltar}
      onpointercancel={soltar}
      ondragover={(e) => e.dataTransfer?.types.includes('application/x-nuwell-forma') && e.preventDefault()}
      ondrop={largar}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG montado por desenho.ts a partir de dados validados e texto escapado -->
      {@html desenho}
      {#if vazio && !uiFormas.desenhando}
        <text x="480" y="270" text-anchor="middle" class="vazio">
          {pt(
            'Adicione uma forma pelo menu, ou dê duplo clique para escrever.',
            'Add a shape from the menu, or double-click to type.',
          )}
        </text>
      {/if}
    </svg>
    {#if barra}
      <div class="flutua" style:left="{barra.x}%" style:top="{barra.y}%">
        {#snippet botao(titulo: string, icone: string, acao: () => void)}
          <button type="button" title={titulo} aria-label={titulo} onclick={acao}>
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
            {@html icone}
          </button>
        {/snippet}
        {#if uiFormas.formas.length}
          {@render botao(pt('Duplicar', 'Duplicate'), IC.copia, () => uiFormas.duplicar())}
          {@render botao(pt('Trazer à frente', 'Bring to front'), IC.frente, () => uiFormas.camada(true))}
          {@render botao(pt('Enviar para trás', 'Send to back'), IC.tras, () => uiFormas.camada(false))}
          {@render botao(pt('Conectar', 'Connect'), IC.ligar, () => uiFormas.conectar())}
        {/if}
        {@render botao(pt('Esconder / mostrar', 'Hide / show'), IC.olho, () => uiFormas.alternarVisao())}
        {#if alterado}{@render botao(pt('Reverter neste passo', 'Revert in this step'), IC.voltar, () =>
            uiFormas.reverter(),
          )}{/if}
        {@render botao(pt('Excluir de todos os passos', 'Delete from all steps'), IC.lixo, () =>
          uiFormas.remover(true),
        )}
      </div>
    {/if}
  </div>

  <div class="trilho">
    <button
      type="button"
      class="redondo"
      title={pt('Tocar a animação', 'Play animation')}
      aria-pressed={uiFormas.tocando}
      onclick={() => uiFormas.tocar()}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
      {@html uiFormas.tocando ? IC.pausa : IC.tocar}
    </button>
    <ol>
      {#each { length: dados.passos } as _, i (i)}
        <li>
          <button
            type="button"
            class="miniatura"
            aria-current={i === passo ? 'step' : undefined}
            aria-label="{pt('Passo', 'Step')} {i + 1}"
            onclick={() => {
              uiFormas.parar();
              uiFormas.editandoPontos = false;
              uiFormas.ir(i);
            }}
          >
            <svg viewBox="0 0 {LARGURA} {ALTURA}" data-fundo={dados.fundo} class="palco">
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG montado por desenho.ts -->
              {@html cena(dados, fotos(dados, i), { uid: `mini-formas-${i}` })}
            </svg>
            <b>{i + 1}</b>
          </button>
          <span>
            <button type="button" title={pt('Duplicar passo', 'Duplicate step')} onclick={() => uiFormas.novoPasso(i)}>
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
              {@html IC.copia}
            </button>
            {#if dados.passos > 1}
              <button type="button" title={pt('Excluir passo', 'Delete step')} onclick={() => uiFormas.excluirPasso(i)}>
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
                {@html IC.lixo}
              </button>
            {/if}
          </span>
        </li>
      {/each}
    </ol>
    <button
      type="button"
      class="redondo"
      title={pt('Novo passo', 'New step')}
      disabled={dados.passos >= LIMITES_FORMAS.passos}
      onclick={() => uiFormas.novoPasso()}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- ícone estático -->
      {@html IC.mais}
    </button>
  </div>
</div>

<style>
  .formas-palco {
    display: grid;
    gap: 10px;
    width: 100%;
    outline: none;
  }
  .topo {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 34px;
  }
  .topo p {
    flex: 1;
    margin: 0;
    font-size: 12px;
    opacity: 0.75;
  }
  .aviso {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    font-weight: 700;
  }
  .quadro {
    position: relative;
  }
  .formas-palco .palco {
    --formas-tinta: #16181d;
    --formas-papel: #fff;
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    background: var(--formas-papel);
    border: 1px solid var(--line);
    border-radius: 8px;
    touch-action: none;
    user-select: none;
  }
  .formas-palco .palco[data-fundo='escuro'] {
    --formas-tinta: #fff;
    --formas-papel: #14161c;
  }
  .vazio {
    fill: #8a949a;
    font-size: 20px;
    pointer-events: none;
  }
  .flutua {
    position: absolute;
    z-index: var(--layer-editor);
    display: flex;
    gap: 2px;
    padding: 4px;
    background: #fff;
    color: #263238;
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.16);
    transform: translateX(-50%);
  }
  .flutua button {
    width: 32px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
  }
  .trilho {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .trilho .redondo {
    flex: none;
    width: 36px;
    padding: 0;
  }
  ol {
    flex: 1;
    display: flex;
    gap: 8px;
    margin: 0;
    padding: 4px;
    overflow-x: auto;
    list-style: none;
  }
  li {
    position: relative;
    flex: none;
    width: 112px;
  }
  .miniatura {
    position: relative;
    display: block;
    width: 100%;
    padding: 2px;
    border: 2px solid transparent;
    border-radius: 8px;
    background: transparent;
  }
  .miniatura[aria-current] {
    border-color: var(--accent, #356fd1);
  }
  .miniatura .palco {
    pointer-events: none;
  }
  .miniatura b {
    position: absolute;
    left: 6px;
    bottom: 6px;
    min-width: 18px;
    border-radius: 4px;
    background: #263238;
    color: #fff;
    font-size: 11px;
    line-height: 18px;
  }
  li span {
    position: absolute;
    top: 4px;
    right: 4px;
    display: none;
    gap: 2px;
  }
  li:hover span,
  li:focus-within span {
    display: flex;
  }
  li span button {
    width: 24px;
    min-height: 24px;
    padding: 0;
    background: #fff;
    color: #263238;
  }
</style>
