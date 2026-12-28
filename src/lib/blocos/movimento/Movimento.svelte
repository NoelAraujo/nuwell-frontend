<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import Corpo from './Corpo.svelte';
  import { anguloRampa, marcasRedondas, raioMetros, RAMPA, simular, type Instante } from './fisica';
  import type { DadosMovimento } from './modelo';
  import { spriteDoCorpo } from './sprites';

  let {
    dados,
    etapa = 0,
    animar = false,
    controles = false,
  }: {
    dados: DadosMovimento;
    /** Passo da apresentação, no modo "a cada clique". */
    etapa?: number;
    /** Apresentação no ar: o tempo corre. Fora dela fica uma pose representativa. */
    animar?: boolean;
    controles?: boolean;
  } = $props();

  const uid = $props.id();
  const W = 960;
  const H = 540;
  /** Do centro do corpo ao ponto em que ele toca o chão. */
  const APOIO_VETOR: Record<string, number> = {
    esfera: 20,
    bola: 20,
    carrinho: 20,
    barata: 19,
    foguete: 12,
    caixa: 20,
    satelite: 44,
    disco: 10,
  };
  /** O corpo aponta para onde vai. Os outros ficam em pé. */
  const ORIENTADOS = new Set(['foguete', 'satelite']);
  /** Fração do movimento mostrada parada: trajetória, vetores e corpo legíveis de uma vez. */
  const POSE = { mru: 0.62, mruv: 0.72, obliquo: 0.27, circular: 0.13, pendulo: 0.14, 'plano-inclinado': 0.62 };
  const PAUSA_FIM = 1100;

  const pt = $derived(idioma.atual === 'pt-BR');
  const sim = $derived(simular(dados));
  const reto = $derived(dados.cena === 'mru' || dados.cena === 'mruv');
  const tecnico = $derived(dados.estilo === 'tecnico');
  const graficos = $derived(reto && dados.mostrarGrade);
  const porCliques = $derived(dados.reproducao === 'passos');
  const segmentos = $derived(Math.max(1, dados.passos - 1));
  const spriteAtual = $derived(spriteDoCorpo(dados.corpo));
  const apoio = $derived(spriteAtual?.apoio ?? APOIO_VETOR[dados.corpo] ?? 20);

  // ── Tempo ─────────────────────────────────────────────────────────────────
  // Real quando cabe; movimentos rápidos ou longos demais são levados à faixa que se consegue acompanhar.
  const duracaoTela = $derived(Math.max(2.8, Math.min(7, sim.T)) * 1000);
  let t = $state(untrack(() => simular(dados).T * POSE[dados.cena]));
  let tocando = $state(false);
  /** Aumenta a cada pedido de tocar, para o laço recomeçar mesmo que `tocando` não mude. */
  let pedido = $state(0);

  $effect(() => {
    const { T } = sim;
    const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animar) {
      t = T * POSE[dados.cena];
      tocando = false;
      return;
    }
    if (porCliques) {
      tocando = false;
      const destino = (T * Math.max(0, Math.min(segmentos, etapa))) / segmentos;
      const origem = untrack(() => t);
      // Só avança animando: voltar um passo, ou entrar no slide, posiciona direto.
      if (reduzido || destino <= origem || etapa === 0) {
        t = destino;
        return;
      }
      const inicio = performance.now();
      // O tempo físico corre uniforme: suavizar aqui faria um MRU parecer acelerado.
      const duracao = Math.max(dados.duracao, duracaoTela / segmentos) * ((destino - origem) / (T / segmentos));
      let quadro = requestAnimationFrame(function passo(agora) {
        const u = Math.max(0, Math.min(1, (agora - inicio) / duracao));
        t = origem + (destino - origem) * u;
        if (u < 1) quadro = requestAnimationFrame(passo);
      });
      return () => cancelAnimationFrame(quadro);
    }
    t = reduzido ? T * POSE[dados.cena] : 0;
    tocando = !reduzido;
    return;
  });

  $effect(() => {
    void pedido;
    if (!tocando) return;
    const { T, ciclico } = sim;
    const ritmo = T / duracaoTela;
    let anterior = performance.now();
    let espera = 0;
    let quadro = requestAnimationFrame(function passo(agora) {
      // Aba em segundo plano congela o relógio em vez de dar um salto na volta.
      const dt = Math.max(0, Math.min(64, agora - anterior));
      anterior = agora;
      if (espera > 0) {
        espera -= dt;
        if (espera <= 0) t = 0;
      } else {
        const proximo = untrack(() => t) + dt * ritmo;
        if (proximo < T) t = proximo;
        else if (ciclico) t = proximo % T;
        else {
          t = T;
          espera = PAUSA_FIM;
        }
      }
      quadro = requestAnimationFrame(passo);
    });
    return () => cancelAnimationFrame(quadro);
  });

  function alternar() {
    if (!tocando && t >= sim.T - 1e-6) t = 0;
    tocando = !tocando;
    pedido++;
  }

  // ── Enquadramento: metros → tela ──────────────────────────────────────────
  const AMOSTRAS = 160;
  const amostras = $derived(Array.from({ length: AMOSTRAS + 1 }, (_, i) => sim.em((sim.T * i) / AMOSTRAS)));

  interface Vista {
    escala: number;
    ox: number;
    oy: number;
    solo: number;
  }
  const vista = $derived.by<Vista>(() => {
    if (reto) {
      const xs = amostras.map((a) => a.x);
      const min = Math.min(0, ...xs);
      const max = Math.max(0, ...xs);
      const escala = 700 / Math.max(max - min, 0.5);
      const solo = graficos ? 206 : 330;
      return { escala, ox: 110 - min * escala, oy: solo - apoio, solo };
    }
    if (dados.cena === 'obliquo') {
      // Uma escala só para x e y: o ângulo desenhado é o ângulo pedido.
      const alcance = Math.max(...amostras.map((a) => a.x));
      const altura = Math.max(...amostras.map((a) => a.y));
      const escala = Math.min(700 / alcance, 285 / altura);
      return { escala, ox: (W - 40 - alcance * escala) / 2, oy: 452 - apoio, solo: 452 };
    }
    if (dados.cena === 'circular') return { escala: 162 / raioMetros(dados), ox: W / 2, oy: 292, solo: 0 };
    if (dados.cena === 'pendulo') return { escala: 300 / raioMetros(dados), ox: W / 2, oy: 100, solo: 0 };
    const q = anguloRampa(dados);
    const escala = Math.min(660 / (RAMPA * Math.cos(q)), 300 / (RAMPA * Math.sin(q)));
    return { escala, ox: (W - RAMPA * Math.cos(q) * escala) / 2, oy: 456, solo: 456 };
  });

  interface Ponto {
    x: number;
    y: number;
  }
  function tela(e: Instante): Ponto {
    const x = vista.ox + e.x * vista.escala;
    const y = vista.oy - e.y * vista.escala;
    if (dados.cena !== 'plano-inclinado') return { x, y };
    const q = anguloRampa(dados);
    return { x: x + Math.sin(q) * apoio, y: y - Math.cos(q) * apoio };
  }
  const linha = (pontos: Ponto[]) =>
    pontos.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

  const pontos = $derived(amostras.map(tela));
  const caminho = $derived(linha(pontos));
  const agora = $derived(sim.em(t));
  const p = $derived(tela(agora));
  const percorrido = $derived(linha([...pontos.slice(0, Math.floor((t / sim.T) * AMOSTRAS) + 1), p]));

  function rotacao(e: Instante): number {
    if (dados.cena === 'plano-inclinado') return (anguloRampa(dados) * 180) / Math.PI;
    if (dados.cena === 'pendulo') return (-e.theta * 180) / Math.PI;
    const segueTangente = spriteAtual ? Boolean(spriteAtual.orientado) : ORIENTADOS.has(dados.corpo);
    if (!segueTangente || Math.hypot(e.vx, e.vy) < 1e-6 || reto) return 0;
    return (-Math.atan2(e.vy, e.vx) * 180) / Math.PI;
  }

  /** Instantes igualmente espaçados: é a distância entre eles que mostra se a velocidade muda. */
  const marcas = $derived.by(() => {
    const n = segmentos;
    // Na ida e na volta do pêndulo as marcas cairiam umas sobre as outras.
    const ate = dados.cena === 'pendulo' ? sim.T / 2 : sim.T;
    const total = dados.cena === 'circular' ? n : n + 1;
    return Array.from({ length: total }, (_, i) => {
      const e = sim.em((ate * i) / n);
      return { i, e, p: tela(e) };
    });
  });
  const folgaT = $derived(sim.T * 1e-4);

  // ── Vetores: mesma escala o tempo todo, para o tamanho significar o módulo ─
  const VMAX = 104;
  const AMAX = 78;
  const escalaV = $derived(VMAX / Math.max(1e-6, ...amostras.map((a) => Math.hypot(a.vx, a.vy))));
  const escalaA = $derived(AMAX / Math.max(1e-6, ...amostras.map((a) => Math.hypot(a.ax, a.ay))));
  const PESO = 92;
  /** Entre dois vetores paralelos: o bastante para as pílulas não se tocarem. */
  const AFASTAR = 34;

  /**
   * Regra dos colineares: 1 quando os dois vetores estão sobre a mesma reta, 0 quando já se distinguem.
   * Varia sem degrau, para o vetor deslizar para o lado em vez de saltar.
   */
  function colineares(ax: number, ay: number, bx: number, by: number): number {
    const m = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (m < 1e-9) return 1;
    const u = Math.min(1, Math.abs(ax * by - ay * bx) / m / 0.5);
    return 1 - u * u * (3 - 2 * u);
  }

  // ── Leituras ──────────────────────────────────────────────────────────────
  function num(valor: number, casas = 1): string {
    const texto = (Math.abs(valor) < 0.5 * 10 ** -casas ? 0 : valor).toFixed(casas).replace('-', '−');
    return pt ? texto.replace('.', ',') : texto;
  }
  const curto = (valor: number) =>
    num(valor, Math.abs(valor - Math.round(valor)) < 1e-6 ? 0 : Math.abs(valor) < 0.1 ? 2 : 1);
  const modulo = $derived(Math.hypot(agora.vx, agora.vy));
  const leituras = $derived.by<[string, string, string, string?][]>(() => {
    const tempo: [string, string, string] = ['t', num(t, 2), 's'];
    const v: [string, string, string, string] = ['v', num(reto ? agora.vx : modulo), 'm/s', 'v'];
    if (reto) return [tempo, ['x', num(agora.x), 'm'], v];
    if (dados.cena === 'obliquo') return [tempo, ['x', num(agora.x), 'm'], ['y', num(agora.y), 'm'], v];
    if (dados.cena === 'pendulo') return [tempo, ['θ', num((agora.theta * 180) / Math.PI, 0), '°'], v];
    if (dados.cena === 'circular') return [tempo, ['ω', num(modulo / raioMetros(dados), 2), 'rad/s'], v];
    return [tempo, ['a', num(Math.hypot(agora.ax, agora.ay)), 'm/s²', 'a'], v];
  });

  // ── Gráficos de posição e velocidade (movimentos retilíneos) ──────────────
  const paineis = $derived.by(() => {
    if (!graficos) return [];
    const montar = (nome: string, unidade: string, x0: number, tom: string, valor: (e: Instante) => number) => {
      const valores = amostras.map(valor);
      let min = Math.min(0, ...valores);
      let max = Math.max(0, ...valores);
      if (max - min < 1e-6) max = min + 1;
      const [L, A, base] = [330, 150, 482];
      const X = (tt: number) => x0 + (tt / sim.T) * L;
      const Y = (v: number) => base - ((v - min) / (max - min)) * A;
      const pts = amostras.map((e, i) => ({ x: X(e.t), y: Y(valores[i]!) }));
      return {
        nome,
        unidade,
        x0,
        L,
        A,
        base,
        tom,
        X,
        Y,
        valor,
        pts,
        curva: linha(pts),
        marcasY: marcasRedondas(min, max, 3),
        marcasT: marcasRedondas(0, sim.T, 5).slice(1),
      };
    };
    return [montar('x', 'm', 96, 'corpo', (e) => e.x), montar('v', 'm/s', 540, 'v', (e) => e.vx)];
  });

  const regua = $derived.by(() => {
    if (!dados.mostrarGrade || !(reto || dados.cena === 'obliquo')) return [];
    const xs = amostras.map((a) => a.x);
    return marcasRedondas(Math.min(0, ...xs), Math.max(...xs, 0.5), 6).map((m) => ({
      m,
      x: vista.ox + m * vista.escala,
    }));
  });

  const topo = $derived.by(() => {
    if (dados.cena !== 'obliquo') return null;
    const e = sim.em(sim.T / 2);
    return { ...tela(e), altura: e.y, alcance: sim.em(sim.T).x };
  });

  /** Arco em torno de (cx, cy), de um ângulo a outro, em graus de tela (0 = direita, sentido horário). */
  function arco(cx: number, cy: number, r: number, de: number, ate: number): string {
    const a = (de * Math.PI) / 180;
    const b = (ate * Math.PI) / 180;
    const grande = Math.abs(ate - de) > 180 ? 1 : 0;
    return `M${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}A${r} ${r} 0 ${grande} ${ate > de ? 1 : 0} ${cx + r * Math.cos(b)} ${cy + r * Math.sin(b)}`;
  }
  const grausTheta = $derived((agora.theta * 180) / Math.PI);
  const descricao = $derived(
    [dados.titulo, ...leituras.map(([nome, valor, unidade]) => `${nome} = ${valor} ${unidade}`)]
      .filter(Boolean)
      .join(', '),
  );
  const parar = (evento: Event) => evento.stopPropagation();
</script>

<!--
  Haste em degradê saindo do centro do corpo, ponta triangular e rótulo numa pílula. Componentes são tracejadas.
  Perto de zero tudo encolhe junto, sem inverter de repente.
-->
{#snippet vetor(o: Ponto, dx: number, dy: number, tom: string, letra: string, indice = '', comp = false, empurrar = 0)}
  {@const c = Math.hypot(dx, dy)}
  {#if c > 2}
    {@const cab = Math.min(17, c * 0.5)}
    {@const ux = dx / c}
    {@const uy = dy / c}
    {@const id = `${uid}-v-${letra}${indice}`}
    {@const porte = Math.min(1, (c - 2) / 22)}
    <g class="vetor" class:comp data-tom={tom} opacity={Math.min(1, porte * 1.6)}>
      <linearGradient {id} gradientUnits="userSpaceOnUse" x1={o.x} y1={o.y} x2={o.x + dx} y2={o.y + dy}>
        <stop offset="0" stop-opacity={comp ? 0.24 : 0.14} />
        <stop offset="0.55" stop-opacity="0.72" />
        <stop offset="1" />
      </linearGradient>
      <path
        class="haste-vetor"
        stroke="url(#{id})"
        d="M{o.x} {o.y}L{o.x + ux * (c - cab * 0.72)} {o.y + uy * (c - cab * 0.72)}"
      />
      <path
        class="ponta"
        d="M0 0L{-cab} {-cab * 0.4}V{cab * 0.4}Z"
        transform="translate({o.x + dx} {o.y + dy}) rotate({(Math.atan2(dy, dx) * 180) / Math.PI})"
      />
      {#if dados.mostrarRotulos}
        <g transform="translate({o.x + dx + ux * 19 * porte + empurrar} {o.y + dy + uy * 19 * porte}) scale({porte})">
          <circle class="pilula" r="14.5" />
          <text class="letra" text-anchor="middle" y={indice ? 4.5 : 6}>
            {letra}{#if indice}<tspan class="indice" dx="0.5" dy="4">{indice}</tspan>{/if}
          </text>
        </g>
      {/if}
    </g>
  {/if}
{/snippet}

<!-- Fecha o paralelogramo: mostra que as componentes somam o vetor. -->
{#snippet projecoes(o: Ponto, ax: number, ay: number, bx: number, by: number, forca = 1)}
  <path
    class="paralelogramo"
    opacity={forca}
    d="M{o.x + ax} {o.y + ay}L{o.x + ax + bx} {o.y + ay + by}L{o.x + bx} {o.y + by}"
  />
{/snippet}

<div class="movimento" data-fundo={dados.fundo} data-estilo={dados.estilo}>
  <svg
    viewBox="0 0 {W} {H}"
    role="img"
    aria-label={descricao}
    style:--mov-corpo={dados.corCorpo}
    style:--mov-cor-v={dados.corVelocidade}
    style:--mov-cor-a={dados.corAceleracao}
  >
    <defs>
      <linearGradient id="{uid}-corpo" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" class="claro" />
        <stop offset="1" class="fundo-cor" />
      </linearGradient>
      <radialGradient id="{uid}-esfera" cx="0.36" cy="0.3" r="0.75">
        <stop offset="0" class="luz" />
        <stop offset="0.45" class="cheia" />
        <stop offset="1" class="sombra-cor" />
      </radialGradient>
      <radialGradient id="{uid}-luz" cx="0.36" cy="0.3" r="0.78">
        <stop offset="0.5" stop-color="#000" stop-opacity="0" />
        <stop offset="1" stop-color="#000" stop-opacity="0.3" />
      </radialGradient>
      <radialGradient id="{uid}-chao">
        <stop offset="0" stop-color="#000" stop-opacity="0.34" />
        <stop offset="1" stop-color="#000" stop-opacity="0" />
      </radialGradient>
      <pattern id="{uid}-hachura" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V9" class="hachura" />
      </pattern>
      <pattern id="{uid}-malha" width="30" height="30" patternUnits="userSpaceOnUse">
        <path d="M30 0H0V30" class="malha" />
      </pattern>
    </defs>

    {#if dados.estilo === 'quadro-negro' || dados.fundo !== 'transparente'}
      <rect class="papel" width={W} height={H} rx="14" />
    {/if}
    {#if (tecnico && dados.mostrarGrade) || dados.quadriculado}<rect
        width={W}
        height={H}
        fill="url(#{uid}-malha)"
      />{/if}

    {#if dados.titulo.trim()}<text class="titulo" x="36" y="46">{dados.titulo.trim()}</text>{/if}
    {#if dados.mostrarRotulos}
      <g class="leituras">
        {#each leituras as [nome, valor, unidade, tom], i (nome)}
          {@const x = W - 36 - (leituras.length - 1 - i) * 116}
          <text {x} y="33" text-anchor="end" class="leitura-nome"><tspan class="mat">{nome}</tspan> ({unidade})</text>
          <text {x} y="59" text-anchor="end" class="leitura-valor" data-tom={tom}>{valor}</text>
        {/each}
      </g>
    {/if}

    <!-- Cenário -->
    {#if vista.solo && dados.cena !== 'plano-inclinado'}
      <rect x="56" y={vista.solo} width={W - 112} height="9" fill="url(#{uid}-hachura)" />
      <line class="solo" x1="56" y1={vista.solo} x2={W - 56} y2={vista.solo} />
      {#each regua as { m, x } (m)}
        <line class="tique" x1={x} y1={vista.solo} x2={x} y2={vista.solo + 9} />
        {#if dados.mostrarRotulos}
          <text class="numero" {x} y={vista.solo + 28} text-anchor="middle">{curto(m)}</text>
        {/if}
      {/each}
      {#if dados.mostrarGrade && dados.mostrarRotulos}
        <text class="eixo" x={W - 44} y={vista.solo + 29} text-anchor="middle"><tspan class="mat">x</tspan> (m)</text>
      {/if}
    {:else if dados.cena === 'plano-inclinado'}
      {@const q = anguloRampa(dados)}
      {@const bx = vista.ox + RAMPA * Math.cos(q) * vista.escala}
      {@const ty = vista.oy - RAMPA * Math.sin(q) * vista.escala}
      <path class="rampa" d="M{vista.ox} {vista.oy}V{ty}L{bx} {vista.oy}Z" />
      <rect x="56" y={vista.solo} width={W - 112} height="9" fill="url(#{uid}-hachura)" />
      <line class="solo" x1="56" y1={vista.solo} x2={W - 56} y2={vista.solo} />
      <line class="solo" x1={vista.ox} y1={ty} x2={bx} y2={vista.oy} />
      {#if dados.mostrarGrade}
        <path class="cota" d={arco(bx, vista.oy, 74, 180, 180 + (q * 180) / Math.PI)} />
        {#if dados.mostrarRotulos}
          <text
            class="numero forte"
            x={bx - 112 * Math.cos(q / 2)}
            y={vista.oy - 112 * Math.sin(q / 2) + 7}
            text-anchor="middle"
          >
            <tspan class="mat">θ</tspan> = {curto((q * 180) / Math.PI)}°
          </text>
        {/if}
      {/if}
    {:else if dados.cena === 'circular'}
      {#if dados.mostrarGrade}
        <path
          class="guia"
          d="M{vista.ox - 206} {vista.oy}H{vista.ox + 206}M{vista.ox} {vista.oy - 200}V{vista.oy + 200}"
        />
      {/if}
      <circle class="ponto-fixo" cx={vista.ox} cy={vista.oy} r="4.5" />
      <line class="fio" x1={vista.ox} y1={vista.oy} x2={p.x} y2={p.y} />
      {#if dados.mostrarGrade && grausTheta > 2}
        <path class="cota" d={arco(vista.ox, vista.oy, 26, 0, -Math.min(359.9, grausTheta))} />
        {#if dados.mostrarRotulos}
          {@const meio = agora.theta / 2}
          <text
            class="numero forte mat"
            x={vista.ox + 42 * Math.cos(meio)}
            y={vista.oy - 42 * Math.sin(meio) + 7}
            text-anchor="middle"
          >
            θ
          </text>
        {/if}
      {/if}
      {#if dados.mostrarRotulos}
        <text
          class="numero forte mat"
          x={vista.ox + (p.x - vista.ox) * 0.27 - 17 * Math.sin(agora.theta)}
          y={vista.oy + (p.y - vista.oy) * 0.27 - 17 * Math.cos(agora.theta) + 7}
          text-anchor="middle"
        >
          R
        </text>
      {/if}
    {:else if dados.cena === 'pendulo'}
      {@const L = raioMetros(dados) * vista.escala}
      <rect x={vista.ox - 110} y={vista.oy - 10} width="220" height="10" fill="url(#{uid}-hachura)" />
      <line class="solo" x1={vista.ox - 110} y1={vista.oy} x2={vista.ox + 110} y2={vista.oy} />
      {#if dados.mostrarGrade}
        <line class="guia" x1={vista.ox} y1={vista.oy} x2={vista.ox} y2={vista.oy + L + 34} />
        {#if Math.abs(grausTheta) > 1}
          <path class="cota" d={arco(vista.ox, vista.oy, 74, 90, 90 - grausTheta)} />
        {/if}
        {#if dados.mostrarRotulos}
          <text
            class="numero forte mat"
            opacity={Math.min(1, Math.abs(grausTheta) / 9)}
            x={vista.ox + 94 * Math.sin(agora.theta / 2)}
            y={vista.oy + 94 * Math.cos(agora.theta / 2) + 7}
            text-anchor="middle"
          >
            θ
          </text>
        {/if}
      {/if}
      <line class="fio" x1={vista.ox} y1={vista.oy} x2={p.x} y2={p.y} />
      <circle class="ponto-fixo" cx={vista.ox} cy={vista.oy} r="5.5" />
      {#if dados.mostrarRotulos}
        <text
          class="numero forte mat"
          x={vista.ox + (L / 2) * Math.sin(agora.theta) - 17 * Math.cos(agora.theta)}
          y={vista.oy + (L / 2) * Math.cos(agora.theta) + 17 * Math.sin(agora.theta)}
          text-anchor="middle"
        >
          L
        </text>
      {/if}
    {/if}

    {#if topo && dados.mostrarGrade}
      <g class="maximos" opacity={t >= sim.T / 2 || !animar ? 1 : 0.35}>
        <line class="guia" x1={topo.x} y1={topo.y} x2={topo.x} y2={vista.oy} />
        {#if dados.mostrarRotulos}
          <text class="numero forte" x={topo.x + 12} y={(topo.y + vista.oy) / 2 + 6}>
            <tspan class="mat">H</tspan> = {num(topo.altura)} m
          </text>
          <text class="numero forte" x={topo.x} y={vista.solo + 60} text-anchor="middle">
            <tspan class="mat">A</tspan> = {num(topo.alcance)} m
          </text>
          <path
            class="cota"
            d="M{vista.ox} {vista.solo + 48}V{vista.solo + 60}M{vista.ox} {vista.solo + 54}H{topo.x - 62}M{topo.x +
              62} {vista.solo + 54}H{2 * topo.x - vista.ox}M{2 * topo.x - vista.ox} {vista.solo + 48}V{vista.solo + 60}"
          />
        {/if}
      </g>
      {@const inicial = tela(amostras[0]!)}
      <path class="cota" d={arco(inicial.x, inicial.y, 46, 0, -dados.angulo)} />
      {#if dados.mostrarRotulos && t > sim.T * 0.12}
        {@const meio = (dados.angulo * Math.PI) / 360}
        <text class="numero forte" x={inicial.x + 58 * Math.cos(meio)} y={inicial.y - 58 * Math.sin(meio) + 5}>
          {curto(dados.angulo)}°
        </text>
      {/if}
    {/if}

    <!-- Trajetória: adiante, tracejada e leve; o que já passou, cheia -->
    {#if dados.mostrarTrajetoria}
      {#if !reto}
        <path class="adiante" d={caminho} />
        <path class="passado" d={percorrido} />
      {/if}
      {#each marcas as marca (marca.i)}
        {@const visto = marca.e.t <= t + folgaT}
        {#if dados.estilo === 'estroboscopico'}
          {#if visto && Math.hypot(marca.p.x - p.x, marca.p.y - p.y) > 6}
            <g
              transform="translate({marca.p.x} {marca.p.y}) rotate({rotacao(marca.e)})"
              opacity={0.16 + 0.26 * (marca.e.t / sim.T)}
            >
              <Corpo tipo={dados.corpo} {uid} rolado={marca.e.s * vista.escala} />
            </g>
          {/if}
        {:else if reto}
          <line class="marca-reta" class:visto x1={marca.p.x} y1={vista.solo - 5} x2={marca.p.x} y2={vista.solo + 5} />
        {:else}
          <circle class="marca" class:visto cx={marca.p.x} cy={marca.p.y} r="4.5" />
        {/if}
        {#if tecnico && dados.cena === 'obliquo' && visto}
          <line class="projecao" x1={marca.p.x} y1={marca.p.y} x2={marca.p.x} y2={vista.solo} />
        {/if}
      {/each}
    {/if}

    {#each paineis as g (g.nome)}
      {@const cx = g.X(t)}
      {@const cy = g.Y(g.valor(agora))}
      <g class="grafico" data-tom={g.tom}>
        {#each g.marcasY as m (m)}
          <line class="linha-grade" x1={g.x0} y1={g.Y(m)} x2={g.x0 + g.L} y2={g.Y(m)} />
          {#if dados.mostrarRotulos}
            <text class="numero pequeno" x={g.x0 - 9} y={g.Y(m) + 5} text-anchor="end">{curto(m)}</text>
          {/if}
        {/each}
        {#each g.marcasT as m (m)}
          <line class="tique" x1={g.X(m)} y1={g.Y(0)} x2={g.X(m)} y2={g.Y(0) + 5} />
          {#if dados.mostrarRotulos}
            <text class="numero pequeno" x={g.X(m)} y={g.Y(0) + 21} text-anchor="middle">{curto(m)}</text>
          {/if}
        {/each}
        <path class="eixos" d="M{g.x0} {g.base - g.A - 14}V{g.base}M{g.x0} {g.Y(0)}H{g.x0 + g.L + 14}" />
        <path class="curva-toda" d={g.curva} />
        <path class="curva" d={linha([...g.pts.slice(0, Math.floor((t / sim.T) * AMOSTRAS) + 1), { x: cx, y: cy }])} />
        <line class="guia" x1={cx} y1={cy} x2={cx} y2={g.Y(0)} />
        <circle class="cursor" {cx} {cy} r="6" />
        {#if dados.mostrarRotulos}
          <text class="eixo" x={g.x0 + 10} y={g.base - g.A - 16}>
            <tspan class="mat">{g.nome}</tspan> ({g.unidade})
          </text>
          <text class="eixo" x={g.x0 + g.L + 22} y={g.Y(0) + 5}><tspan class="mat">t</tspan> (s)</text>
        {/if}
      </g>
    {/each}

    <!-- Sombra no chão: some conforme o corpo sobe -->
    {#if vista.solo && dados.cena !== 'plano-inclinado'}
      {@const alto = (vista.solo - apoio - p.y) / 200}
      <ellipse
        cx={p.x}
        cy={vista.solo + 1}
        rx={30 / (1 + alto)}
        ry="4.5"
        fill="url(#{uid}-chao)"
        opacity={1 / (1 + 2.5 * Math.max(0, alto))}
      />
    {/if}

    <g transform="translate({p.x} {p.y}) rotate({rotacao(agora)})">
      <Corpo
        tipo={dados.corpo}
        {uid}
        rolado={dados.cena === 'pendulo' ? 0 : agora.s * vista.escala}
        impulso={dados.cena === 'mruv' && dados.aceleracao > 0}
      />
    </g>

    {#if dados.mostrarVetores}
      {@const vx = agora.vx * escalaV}
      {@const vy = -agora.vy * escalaV}
      {@const ax = agora.ax * escalaA}
      {@const ay = -agora.ay * escalaA}
      {#if dados.cena === 'plano-inclinado'}
        {@const q = anguloRampa(dados)}
        {@const sen = Math.sin(q)}
        {@const cos = Math.cos(q)}
        {#if tecnico}
          {@render projecoes(p, PESO * sen * cos, PESO * sen * sen, -PESO * cos * sen, PESO * cos * cos)}
          {@render vetor(p, PESO * sen * cos, PESO * sen * sen, 'comp', 'P', 'x', true)}
          <!-- Em rampa quase plana Py encosta em P: só a pílula se afasta. -->
          {@render vetor(p, -PESO * cos * sen, PESO * cos * cos, 'comp', 'P', 'y', true, -Math.max(0, 32 - 111 * sen))}
        {/if}
        {@render vetor(p, 0, PESO, 'a', 'P')}
        {@render vetor(p, PESO * cos * sen, -PESO * cos * cos, 'n', 'N')}
        {@render vetor({ x: p.x + sen * AFASTAR, y: p.y - cos * AFASTAR }, vx, vy, 'v', 'v')}
      {:else if reto}
        <!-- Acima do corpo: sobre ele, a inversão do sentido não se veria. -->
        {#if dados.cena === 'mruv'}
          {@render vetor({ x: p.x, y: p.y - apoio - 18 - AFASTAR }, ax, ay, 'a', 'a')}
        {/if}
        {@render vetor({ x: p.x, y: p.y - apoio - 18 }, vx, vy, 'v', 'v')}
      {:else if dados.cena === 'obliquo'}
        {@const junto = tecnico ? colineares(vx, vy, 1, 0) : 0}
        {#if tecnico}
          {@render projecoes(p, vx, 0, 0, vy, 1 - junto)}
          {@render vetor(p, vx, 0, 'comp', 'v', 'x', true)}
          {@render vetor(p, 0, vy, 'comp', 'v', 'y', true)}
        {/if}
        {@render vetor({ x: p.x - (tecnico ? AFASTAR : 0), y: p.y }, ax, ay, 'a', 'g')}
        {@render vetor({ x: p.x, y: p.y - junto * AFASTAR }, vx, vy, 'v', 'v')}
      {:else if dados.cena === 'pendulo'}
        {@const junto = colineares(vx, vy, ax, ay) * AFASTAR}
        {@render vetor(p, ax, ay, 'a', 'a')}
        {@render vetor(
          { x: p.x + junto * Math.sin(agora.theta), y: p.y + junto * Math.cos(agora.theta) },
          vx,
          vy,
          'v',
          'v',
        )}
      {:else}
        {@render vetor(p, ax * 0.8, ay * 0.8, 'a', 'a', 'c')}
        {@render vetor(p, vx, vy, 'v', 'v')}
      {/if}
    {/if}
  </svg>

  {#if controles}
    <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
    <div class="controles" onclick={parar} onpointerdown={parar} ondblclick={parar} onkeydown={parar}>
      <button
        type="button"
        onclick={alternar}
        aria-label={tocando ? (pt ? 'Pausar' : 'Pause') : pt ? 'Reproduzir' : 'Play'}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={tocando ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4.5 2.5v11l9-5.5z'} />
        </svg>
      </button>
      <input
        type="range"
        min="0"
        max={sim.T}
        step={sim.T / 1000}
        value={t}
        oninput={(evento) => {
          tocando = false;
          t = Number(evento.currentTarget.value);
        }}
        aria-label={pt ? 'Instante' : 'Time'}
      />
      <span>{num(t, 2)} s</span>
    </div>
  {/if}
</div>

<style>
  .movimento {
    --mov-tinta: var(--deck-ink, currentColor);
    --mov-papel: transparent;
    position: relative;
    display: grid;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    aspect-ratio: 16 / 9;
    --mov-forca: 94%;
    --mov-letra: #fff;
  }
  .movimento[data-fundo='claro'] {
    --mov-tinta: #16181d;
    --mov-papel: #fff;
  }
  .movimento[data-fundo='escuro'] {
    --mov-tinta: #f4f6f8;
    --mov-papel: #14161c;
    --mov-letra: #14161c;
  }
  .movimento[data-estilo='quadro-negro'] {
    --mov-tinta: #f1f4ec;
    --mov-papel: #20392f;
    --mov-letra: #142820;
  }
  .movimento > svg {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 0;
    /* As cores escolhidas puxam para a tinta do slide: clareiam no fundo escuro, firmam no claro. */
    --mov-v: color-mix(in oklab, var(--mov-cor-v) var(--mov-forca), var(--mov-tinta));
    --mov-a: color-mix(in oklab, var(--mov-cor-a) var(--mov-forca), var(--mov-tinta));
    --mov-trilha: color-mix(in oklab, var(--mov-corpo) var(--mov-forca), var(--mov-tinta));
    --mov-comp: color-mix(in oklab, #0284c7 var(--mov-forca), var(--mov-tinta));
    --mov-n: color-mix(in oklab, #d97706 var(--mov-forca), var(--mov-tinta));
    font-family: var(--font-ui, system-ui, sans-serif);
  }
  /* No fundo escuro a cor só clareia: misturada com branco, perderia a vivacidade. */
  .movimento[data-fundo='escuro'] > svg,
  .movimento[data-estilo='quadro-negro'] > svg {
    --mov-v: oklch(from var(--mov-cor-v) 0.8 calc(c * 1.25) h);
    --mov-a: oklch(from var(--mov-cor-a) 0.73 c h);
    --mov-trilha: oklch(from var(--mov-corpo) 0.74 c h);
    --mov-comp: #38bdf8;
    --mov-n: #fbbf24;
  }
  .papel {
    fill: var(--mov-papel);
  }
  .claro {
    stop-color: color-mix(in oklab, var(--mov-corpo) 84%, #fff);
  }
  .fundo-cor {
    stop-color: color-mix(in oklab, var(--mov-corpo) 86%, #000);
  }
  .luz {
    stop-color: color-mix(in oklab, var(--mov-corpo) 45%, #fff);
  }
  .cheia {
    stop-color: var(--mov-corpo);
  }
  .sombra-cor {
    stop-color: color-mix(in oklab, var(--mov-corpo) 62%, #000);
  }

  text {
    fill: var(--mov-tinta);
  }
  .titulo {
    font-size: 23px;
    font-weight: 650;
  }
  .mat,
  .letra {
    font-family: KaTeX_Math, 'Latin Modern Math', 'Cambria Math', serif;
    font-style: italic;
  }
  .leitura-nome {
    font-size: 14.5px;
    fill-opacity: 0.66;
  }
  .leitura-nome .mat {
    font-size: 18px;
  }
  .leitura-valor {
    font-size: 24px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .leitura-valor[data-tom='v'] {
    fill: var(--mov-v);
  }
  .leitura-valor[data-tom='a'] {
    fill: var(--mov-a);
  }
  .numero {
    font-size: 16px;
    fill-opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }
  .numero.pequeno {
    font-size: 14.5px;
  }
  .numero.forte {
    font-size: 18px;
    fill-opacity: 0.92;
  }
  .numero.forte.mat,
  .numero.forte .mat {
    font-size: 22px;
  }
  .eixo {
    font-size: 15px;
    fill-opacity: 0.8;
  }
  .eixo .mat {
    font-size: 19px;
  }

  .solo {
    stroke: var(--mov-tinta);
    stroke-width: 2.6;
    stroke-linecap: round;
  }
  .hachura {
    stroke: var(--mov-tinta);
    stroke-opacity: 0.34;
    stroke-width: 1.6;
  }
  .malha {
    fill: none;
    stroke: var(--mov-tinta);
    stroke-opacity: 0.09;
    stroke-width: 1;
  }
  .tique {
    stroke: var(--mov-tinta);
    stroke-width: 1.8;
  }
  .rampa {
    fill: var(--mov-tinta);
    fill-opacity: 0.07;
  }
  .guia {
    fill: none;
    stroke: var(--mov-tinta);
    stroke-opacity: 0.38;
    stroke-width: 1.5;
    stroke-dasharray: 5 6;
  }
  .cota {
    fill: none;
    stroke: var(--mov-tinta);
    stroke-opacity: 0.62;
    stroke-width: 1.7;
  }
  .maximos {
    transition: opacity 0.35s ease-out;
  }
  .fio {
    stroke: var(--mov-tinta);
    stroke-opacity: 0.85;
    stroke-width: 2.4;
  }
  .ponto-fixo {
    fill: var(--mov-tinta);
  }

  .adiante,
  .passado {
    fill: none;
    stroke: var(--mov-trilha);
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .adiante {
    stroke-opacity: 0.42;
    stroke-width: 2;
    stroke-dasharray: 2 8;
  }
  .passado {
    stroke-width: 3.2;
  }
  .marca {
    fill: var(--mov-trilha);
    fill-opacity: 0.25;
  }
  .marca.visto {
    fill-opacity: 1;
  }
  .marca-reta {
    stroke: var(--mov-trilha);
    stroke-opacity: 0;
    stroke-width: 5;
    stroke-linecap: round;
  }
  .marca-reta.visto {
    stroke-opacity: 1;
  }
  .projecao {
    stroke: var(--mov-comp);
    stroke-opacity: 0.5;
    stroke-width: 1.4;
    stroke-dasharray: 3 5;
  }

  .vetor {
    --tom: var(--mov-v);
  }
  .vetor[data-tom='a'] {
    --tom: var(--mov-a);
  }
  .vetor[data-tom='comp'] {
    --tom: var(--mov-comp);
  }
  .vetor[data-tom='n'] {
    --tom: var(--mov-n);
  }
  .vetor stop {
    stop-color: var(--tom);
  }
  .haste-vetor {
    fill: none;
    stroke-width: 4;
    stroke-linecap: round;
  }
  .comp .haste-vetor {
    stroke-width: 3;
    stroke-linecap: butt;
    stroke-dasharray: 7 5;
  }
  .ponta,
  .pilula {
    fill: var(--tom);
  }
  .letra {
    font-size: 21px;
    fill: var(--mov-letra);
  }
  .indice {
    font-size: 14px;
  }
  .paralelogramo {
    fill: none;
    stroke: var(--mov-comp);
    stroke-opacity: 0.5;
    stroke-width: 1.8;
    stroke-dasharray: 3.5 3.5;
  }

  .grafico {
    --tom: var(--mov-v);
  }
  .grafico[data-tom='corpo'] {
    --tom: var(--mov-trilha);
  }
  .linha-grade {
    stroke: var(--mov-tinta);
    stroke-opacity: 0.12;
    stroke-width: 1;
  }
  .eixos {
    fill: none;
    stroke: var(--mov-tinta);
    stroke-opacity: 0.75;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .curva,
  .curva-toda {
    fill: none;
    stroke: var(--tom);
    stroke-width: 3.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .curva-toda {
    stroke-width: 2;
    stroke-opacity: 0.3;
  }
  .cursor {
    fill: var(--tom);
  }

  .controles {
    position: absolute;
    right: 50%;
    bottom: 1.5%;
    display: flex;
    align-items: center;
    gap: 10px;
    width: min(360px, 70%);
    padding: 5px 14px 5px 6px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel);
    color: var(--ink);
    opacity: 0;
    transform: translateX(50%);
    transition: opacity 0.18s ease-out;
  }
  .movimento:hover > .controles,
  .controles:focus-within {
    opacity: 1;
  }
  .controles button {
    flex: 0 0 30px;
    width: 30px;
    height: 30px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--accent);
    color: var(--on-accent, #fff);
  }
  .controles button svg {
    width: 14px;
    height: 14px;
    fill: currentColor;
  }
  .controles input {
    flex: 1;
    min-width: 0;
    accent-color: var(--accent);
  }
  .controles span {
    flex: 0 0 auto;
    min-width: 48px;
    font: 500 13px/1 var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  @media (prefers-reduced-motion: reduce) {
    .maximos,
    .controles {
      transition: none;
    }
  }
</style>
