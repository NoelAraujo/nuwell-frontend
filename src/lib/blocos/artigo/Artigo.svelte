<script lang="ts">
  import { untrack } from 'svelte';
  import { urlImagemArtigo } from './arquivos';
  import { ordenarDestaquesArtigo, type DadosArtigo, type DestaqueArtigo, type PaginaArtigo } from './modelo';

  interface Props {
    dados: DadosArtigo;
    projeto: string;
    etapa?: number;
    estatico?: boolean;
    apresentacao?: boolean;
    ativo?: boolean;
    imageLoading?: 'eager' | 'lazy';
  }

  let {
    dados,
    projeto,
    etapa = 0,
    estatico = false,
    apresentacao = false,
    ativo = true,
    imageLoading = 'eager',
  }: Props = $props();

  let palcoEl = $state<HTMLDivElement | null>(null);
  let mundoEl = $state<HTMLDivElement | null>(null);
  let palcoW = $state(1280);
  let palcoH = $state(720);
  let dimensoesNaturais = $state<Record<string, { w: number; h: number }>>({});
  let erroImagem = $state<Record<string, boolean>>({});

  type Visao = { s: number; x: number; y: number };
  type FaseCruzada = 'saindo' | 'rolando' | 'entrando';
  let cameraCruzada = $state<Visao | null>(null);
  let faseCruzada = $state<FaseCruzada | null>(null);
  let rafCruzadoId: number | null = null;
  let prevPaginaId: string | null = null;
  let prevPasso = -1;
  let prevVisao: Visao | null = null;

  $effect(() => {
    if (!palcoEl || typeof ResizeObserver === 'undefined') return;
    const atualizar = () => {
      if (!palcoEl) return;
      const rect = palcoEl.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        palcoW = rect.width;
        palcoH = rect.height;
      }
    };
    atualizar();
    const observer = new ResizeObserver(atualizar);
    observer.observe(palcoEl);
    return () => observer.disconnect();
  });

  const destaquesOrdenados = $derived(ordenarDestaquesArtigo(dados.destaques));
  const passo = $derived(Math.max(0, Math.min(destaquesOrdenados.length, etapa)));
  const alvo = $derived<DestaqueArtigo | null>(passo > 0 ? (destaquesOrdenados[passo - 1] ?? null) : null);

  const paginaAtiva = $derived.by<PaginaArtigo | null>(() => {
    if (!dados.paginas.length) return null;
    if (alvo) {
      return dados.paginas.find((p) => p.id === alvo.pagina) ?? dados.paginas[0] ?? null;
    }
    return dados.paginas[0] ?? null;
  });

  const indicePaginaAtiva = $derived(
    paginaAtiva ? Math.max(0, dados.paginas.findIndex((p) => p.id === paginaAtiva.id)) : 0,
  );

  function resolverUrl(referencia: string): string {
    if (!referencia) return '';
    try {
      return urlImagemArtigo(referencia, projeto);
    } catch {
      return '';
    }
  }

  const urlPagina = $derived(paginaAtiva ? resolverUrl(paginaAtiva.imagem) : '');
  const imagemFalhou = $derived(Boolean(paginaAtiva && erroImagem[paginaAtiva.id]));

  const ESPACO_ENTRE_PAGINAS = 72;

  const OCUPACAO_ESTILO: Record<DadosArtigo['estilo'], number> = {
    lente: 0.72,
    marcador: 0.62,
    dossie: 0.66,
    recortado: 0.7,
  };

  interface LayoutPagina {
    pagina: PaginaArtigo;
    indice: number;
    url: string;
    w: number;
    h: number;
    x: number;
    y: number;
  }

  const mundoLayout = $derived.by(() => {
    const medidas = dados.paginas.map((pagina, indice) => {
      const nat = dimensoesNaturais[pagina.id];
      return {
        pagina,
        indice,
        url: resolverUrl(pagina.imagem),
        w: nat?.w ?? pagina.largura ?? 1100,
        h: nat?.h ?? pagina.altura ?? 1420,
      };
    });
    const maxW = medidas.reduce((acc, item) => Math.max(acc, item.w), 0) || 1100;
    let yAtual = 0;
    const paginas: LayoutPagina[] = medidas.map((item, idx) => {
      const x = (maxW - item.w) / 2;
      const y = yAtual;
      yAtual += item.h + (idx < medidas.length - 1 ? ESPACO_ENTRE_PAGINAS : 0);
      return { ...item, x, y };
    });
    return {
      w: maxW,
      h: Math.max(1, yAtual),
      paginas,
    };
  });

  const layoutPaginaAtiva = $derived(
    paginaAtiva ? (mundoLayout.paginas.find((p) => p.pagina.id === paginaAtiva.id) ?? null) : null,
  );

  const tamanhoPagina = $derived(
    layoutPaginaAtiva ? { w: layoutPaginaAtiva.w, h: layoutPaginaAtiva.h } : { w: 1100, h: 1420 },
  );

  function calcularVisaoGeralPagina(pag: LayoutPagina | null): Visao {
    if (!pag) {
      const w = 1100;
      const h = 1420;
      const s = Math.min((palcoW * 0.94) / w, (palcoH * 0.92) / h);
      return { s, x: (palcoW - w * s) / 2, y: (palcoH - h * s) / 2 };
    }
    const s = Math.min((palcoW * 0.94) / pag.w, (palcoH * 0.92) / pag.h);
    return {
      s,
      x: (palcoW - pag.w * s) / 2 - pag.x * s,
      y: (palcoH - pag.h * s) / 2 - pag.y * s,
    };
  }

  const visaoGeral = $derived(calcularVisaoGeralPagina(layoutPaginaAtiva));

  const visao = $derived.by<Visao>(() => {
    if (!alvo || dados.estilo === 'recortado' || !layoutPaginaAtiva) return visaoGeral;
    const { x: px, y: py, w, h } = layoutPaginaAtiva;
    const rx = px + alvo.area.x * w;
    const ry = py + alvo.area.y * h;
    const rw = Math.max(1, alvo.area.largura * w);
    const rh = Math.max(1, alvo.area.altura * h);
    const ocupacao = OCUPACAO_ESTILO[dados.estilo];
    const s = Math.min(
      (palcoW * Math.max(ocupacao, 0.9 * dados.zoom)) / rw,
      (palcoH * ocupacao) / rh,
    );
    return {
      s,
      x: palcoW / 2 - (rx + rw / 2) * s,
      y: palcoH / 2 - (ry + rh / 2) * s,
    };
  });

  const visaoEfetiva = $derived(cameraCruzada ?? visao);
  const focadoEfetivo = $derived(Boolean(alvo) && faseCruzada !== 'saindo' && faseCruzada !== 'rolando');

  function prefereMovimentoReduzido(): boolean {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  function cancelarAnimacaoCruzada() {
    if (rafCruzadoId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafCruzadoId);
    }
    rafCruzadoId = null;
    cameraCruzada = null;
    faseCruzada = null;
  }

  function lerVisaoAtualDoDom(fallback: Visao): Visao {
    if (!mundoEl || typeof getComputedStyle === 'undefined' || typeof DOMMatrix === 'undefined') {
      return fallback;
    }
    const transform = getComputedStyle(mundoEl).transform;
    if (!transform || transform === 'none') return fallback;
    try {
      const m = new DOMMatrix(transform);
      if (Number.isFinite(m.a) && m.a > 0 && Number.isFinite(m.e) && Number.isFinite(m.f)) {
        return { x: m.e, y: m.f, s: m.a };
      }
    } catch {
      // ignora matriz inválida e usa fallback
    }
    return fallback;
  }

  function visaoParaCamera(v: Visao, w: number, h: number) {
    const s = Math.max(0.001, v.s);
    return { cx: (w / 2 - v.x) / s, cy: (h / 2 - v.y) / s, s };
  }

  function cameraParaVisao(c: { cx: number; cy: number; s: number }, w: number, h: number): Visao {
    return { s: c.s, x: w / 2 - c.cx * c.s, y: h / 2 - c.cy * c.s };
  }

  function easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutQuart(t: number): number {
    return 1 - Math.pow(1 - t, 4);
  }

  function interpolarCameras(
    a: { cx: number; cy: number; s: number },
    b: { cx: number; cy: number; s: number },
    e: number,
  ) {
    return {
      cx: a.cx + (b.cx - a.cx) * e,
      cy: a.cy + (b.cy - a.cy) * e,
      s: a.s * Math.pow(b.s / Math.max(0.001, a.s), e),
    };
  }

  function iniciarAnimacaoCruzada(deId: string, paraId: string, fallbackInicio: Visao) {
    const inicioVisao = untrack(() => cameraCruzada) ?? lerVisaoAtualDoDom(fallbackInicio);
    cancelarAnimacaoCruzada();

    const paginas = untrack(() => mundoLayout.paginas);
    const pagDe = paginas.find((p) => p.pagina.id === deId) ?? null;
    const pagPara = paginas.find((p) => p.pagina.id === paraId) ?? null;
    if (!pagDe || !pagPara) return;

    const pw = untrack(() => palcoW);
    const ph = untrack(() => palcoH);
    const overviewDe = calcularVisaoGeralPagina(pagDe);
    const overviewPara = calcularVisaoGeralPagina(pagPara);
    const targetVisao = untrack(() => visao);

    const cam0 = visaoParaCamera(inicioVisao, pw, ph);
    const cam1 = visaoParaCamera(overviewDe, pw, ph);
    const cam2 = visaoParaCamera(overviewPara, pw, ph);
    const cam3 = visaoParaCamera(targetVisao, pw, ph);

    const precisaSair =
      Math.abs(cam0.s - cam1.s) > 0.03 || Math.hypot(cam0.cx - cam1.cx, cam0.cy - cam1.cy) > 16;
    const precisaEntrar =
      Math.abs(cam2.s - cam3.s) > 0.03 || Math.hypot(cam2.cx - cam3.cx, cam2.cy - cam3.cy) > 16;

    const distanciaPaginas = Math.max(1, Math.abs(pagPara.indice - pagDe.indice));
    const d1 = precisaSair ? 360 : 0;
    const d2 = Math.min(900, 420 + (distanciaPaginas - 1) * 140);
    const d3 = precisaEntrar ? 420 : 0;
    const total = d1 + d2 + d3;

    if (total <= 0) return;

    cameraCruzada = inicioVisao;
    faseCruzada = d1 > 0 ? 'saindo' : 'rolando';

    let t0: number | null = null;
    const passoFrame = (agora: number) => {
      if (t0 === null) t0 = agora;
      const decorrido = agora - t0;

      const curPw = untrack(() => palcoW);
      const curPh = untrack(() => palcoH);
      const curTarget = untrack(() => visao);
      const curCam3 = visaoParaCamera(curTarget, curPw, curPh);

      if (decorrido < d1) {
        faseCruzada = 'saindo';
        const e = easeInOutCubic(decorrido / d1);
        cameraCruzada = cameraParaVisao(interpolarCameras(cam0, cam1, e), curPw, curPh);
      } else if (decorrido < d1 + d2) {
        faseCruzada = 'rolando';
        const e = easeInOutCubic((decorrido - d1) / d2);
        cameraCruzada = cameraParaVisao(interpolarCameras(cam1, cam2, e), curPw, curPh);
      } else if (decorrido < total) {
        faseCruzada = 'entrando';
        const e = easeOutQuart((decorrido - d1 - d2) / d3);
        cameraCruzada = cameraParaVisao(interpolarCameras(cam2, curCam3, e), curPw, curPh);
      } else {
        cancelarAnimacaoCruzada();
        return;
      }

      rafCruzadoId = requestAnimationFrame(passoFrame);
    };

    rafCruzadoId = requestAnimationFrame(passoFrame);
  }

  $effect(() => {
    const atualId = paginaAtiva?.id ?? null;
    const atualPasso = passo;
    const targetVisao = visao;

    if (!atualId) {
      cancelarAnimacaoCruzada();
      prevPaginaId = null;
      prevPasso = -1;
      prevVisao = null;
      return;
    }

    if (prevPaginaId === null) {
      prevPaginaId = atualId;
      prevPasso = atualPasso;
      prevVisao = targetVisao;
      return;
    }

    if (atualId === prevPaginaId) {
      if (atualPasso !== prevPasso && rafCruzadoId !== null) {
        cancelarAnimacaoCruzada();
      }
      prevPasso = atualPasso;
      prevVisao = targetVisao;
      return;
    }

    const deId = prevPaginaId;
    const deVisao = prevVisao ?? targetVisao;
    prevPaginaId = atualId;
    prevPasso = atualPasso;
    prevVisao = targetVisao;

    if (estatico || prefereMovimentoReduzido() || typeof requestAnimationFrame === 'undefined') {
      cancelarAnimacaoCruzada();
      return;
    }

    iniciarAnimacaoCruzada(deId, atualId, deVisao);
  });

  $effect(() => {
    if (estatico) cancelarAnimacaoCruzada();
    return () => cancelarAnimacaoCruzada();
  });

  const clipNitido = $derived.by(() => {
    if (!alvo) return 'inset(0% 0% 0% 0% round 4px)';
    const top = Math.max(0, alvo.area.y * 100);
    const left = Math.max(0, alvo.area.x * 100);
    const right = Math.max(0, (1 - alvo.area.x - alvo.area.largura) * 100);
    const bottom = Math.max(0, (1 - alvo.area.y - alvo.area.altura) * 100);
    return `inset(${top.toFixed(3)}% ${right.toFixed(3)}% ${bottom.toFixed(3)}% ${left.toFixed(3)}% round 4px)`;
  });

  const recorte = $derived.by(() => {
    if (!alvo || dados.estilo !== 'recortado') return null;
    const { w, h } = tamanhoPagina;
    const rx = alvo.area.x * w;
    const ry = alvo.area.y * h;
    const rw = Math.max(1, alvo.area.largura * w);
    const rh = Math.max(1, alvo.area.altura * h);
    const margem = 14;
    const s = Math.min(
      (palcoW * 0.7 * dados.zoom) / (rw + 2 * margem),
      (palcoH * 0.74 * dados.zoom) / (rh + 2 * margem),
    );
    const boxW = (rw + 2 * margem) * s;
    const boxH = (rh + 2 * margem) * s;
    return {
      boxW,
      boxH,
      pad: margem * s,
      innerW: rw * s,
      innerH: rh * s,
      imgW: w * s,
      imgH: h * s,
      offsetX: -rx * s,
      offsetY: -ry * s,
    };
  });

  const destaquesPorPagina = $derived.by(() => {
    const mapa: Record<string, Array<DestaqueArtigo & { numero: number }>> = {};
    destaquesOrdenados.forEach((d, idx) => {
      (mapa[d.pagina] ??= []).push({ ...d, numero: idx + 1 });
    });
    return mapa;
  });

  const rxHolofote = $derived(alvo ? `${Math.max(160, alvo.area.largura * tamanhoPagina.w * visao.s * 0.85)}px` : '420px');
  const ryHolofote = $derived(alvo ? `${Math.max(90, alvo.area.altura * tamanhoPagina.h * visao.s * 1.05)}px` : '220px');

  function aoCarregarImagem(paginaId: string, evento: Event) {
    const img = evento.currentTarget as HTMLImageElement;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      dimensoesNaturais = {
        ...dimensoesNaturais,
        [paginaId]: { w: img.naturalWidth, h: img.naturalHeight },
      };
    }
    if (erroImagem[paginaId]) {
      const proximo = { ...erroImagem };
      delete proximo[paginaId];
      erroImagem = proximo;
    }
  }

  function aoFalharImagem(paginaId: string) {
    erroImagem = { ...erroImagem, [paginaId]: true };
  }

  const dispositivoAtivo = $derived(dados.dispositivo && dados.dispositivo !== 'nenhum' ? dados.dispositivo : null);
</script>

{#snippet conteudoTela()}
  {#if !paginaAtiva || !urlPagina || imagemFalhou}
    <div class="artigo-vazio">
      <div class="artigo-vazio-folha">
        <span class="artigo-vazio-titulo">{dados.titulo || 'Artigo'}</span>
        <span class="artigo-vazio-sub">
          {#if !dados.paginas.length}
            Nenhuma página rasterizada associada
          {:else if imagemFalhou}
            Imagem da página indisponível
          {:else}
            Página sem imagem configurada
          {/if}
        </span>
      </div>
    </div>
  {:else}
    <div
      bind:this={mundoEl}
      class="artigo-mundo"
      class:sem-transicao={Boolean(cameraCruzada)}
      style:width="{mundoLayout.w}px"
      style:height="{mundoLayout.h}px"
      style:transform="translate({visaoEfetiva.x}px, {visaoEfetiva.y}px) scale({visaoEfetiva.s})"
    >
      {#each mundoLayout.paginas as pag (pag.pagina.id)}
        {@const ehPaginaAtiva = pag.pagina.id === paginaAtiva.id}
        <div
          class="artigo-pagina"
          style:left="{pag.x}px"
          style:top="{pag.y}px"
          style:width="{pag.w}px"
          style:height="{pag.h}px"
        >
          {#if pag.url}
            <img
              class="artigo-folha artigo-base"
              src={pag.url}
              alt={pag.pagina.rotulo || `Página ${pag.indice + 1}`}
              loading={imageLoading}
              draggable="false"
              onload={(e) => aoCarregarImagem(pag.pagina.id, e)}
              onerror={() => aoFalharImagem(pag.pagina.id)}
            />
          {/if}

          {#if ehPaginaAtiva}
            <img
              class="artigo-folha artigo-nitido"
              src={urlPagina}
              alt=""
              aria-hidden="true"
              loading={imageLoading}
              draggable="false"
              style:clip-path={clipNitido}
            />

            {#if alvo && dados.estilo === 'marcador' && focadoEfetivo}
              <div
                class="artigo-marca"
                style:left="{alvo.area.x * 100}%"
                style:top="{alvo.area.y * 100}%"
                style:width="{alvo.area.largura * 100}%"
                style:height="{alvo.area.altura * 100}%"
              ></div>
            {/if}

            {#if alvo && dados.estilo === 'dossie' && focadoEfetivo}
              {@const ax = alvo.area.x * pag.w}
              {@const ay = alvo.area.y * pag.h}
              {@const aw = alvo.area.largura * pag.w}
              {@const ah = alvo.area.altura * pag.h}
              {@const esp = Math.max(1.5, 4.5 / Math.max(0.2, visao.s))}
              <svg
                class="artigo-riscos"
                viewBox="0 0 {pag.w} {pag.h}"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M{ax - esp * 2} {ay} Q{ax - esp * 4.5} {ay + ah / 2} {ax - esp * 2} {ay + ah}"
                  pathLength="1"
                  style:stroke-width={esp * 1.5}
                />
                <path
                  d="M{ax} {ay + ah + esp * 1.6} Q{ax + aw * 0.5} {ay + ah + esp * 2.8} {ax + aw} {ay + ah + esp * 0.9}"
                  pathLength="1"
                  style:stroke-width={esp}
                  style:transition-delay="220ms"
                />
              </svg>
            {/if}
          {/if}

          {#if !apresentacao && !alvo}
            {#each destaquesPorPagina[pag.pagina.id] ?? [] as item (item.id)}
              <div
                class="artigo-preview"
                style:left="{item.area.x * 100}%"
                style:top="{item.area.y * 100}%"
                style:width="{item.area.largura * 100}%"
                style:height="{item.area.altura * 100}%"
              >
                <span>{item.numero}</span>
              </div>
            {/each}
          {/if}
        </div>
      {/each}
    </div>

    <div class="artigo-luz" aria-hidden="true"></div>

    {#if recorte && focadoEfetivo}
      <div
        class="artigo-recorte"
        style:width="{recorte.boxW}px"
        style:height="{recorte.boxH}px"
        style:padding="{recorte.pad}px"
      >
        <div class="artigo-recorte-janela" style:width="{recorte.innerW}px" style:height="{recorte.innerH}px">
          <img
            src={urlPagina}
            alt=""
            aria-hidden="true"
            draggable="false"
            style:width="{recorte.imgW}px"
            style:height="{recorte.imgH}px"
            style:transform="translate({recorte.offsetX}px, {recorte.offsetY}px)"
          />
        </div>
      </div>
    {/if}

    {#if alvo?.legenda && focadoEfetivo}
      <p class="artigo-legenda">{alvo.legenda}</p>
    {/if}

    {#if dados.paginas.length > 1}
      <div class="artigo-paginacao" aria-hidden="true">
        Pág. {indicePaginaAtiva + 1} / {dados.paginas.length}
      </div>
    {/if}
  {/if}
{/snippet}

<div
  class="artigo-palco {dados.estilo}"
  class:focado={focadoEfetivo}
  class:estatico
  class:com-dispositivo={Boolean(dispositivoAtivo)}
  data-entorno={dados.entorno}
  data-dispositivo={dados.dispositivo}
  data-ativo={ativo ? 'true' : 'false'}
  style:--artigo-desfoque="{dados.desfoque}px"
  style:--artigo-rx={rxHolofote}
  style:--artigo-ry={ryHolofote}
  role="region"
  aria-label={dados.titulo || 'Artigo com destaques'}
>
  {#if dispositivoAtivo === 'notebook'}
    <div class="artigo-dispositivo" data-dispositivo="notebook">
      <div class="artigo-notebook-tampa">
        <span class="artigo-dispositivo-camera" aria-hidden="true"></span>
        <div bind:this={palcoEl} class="artigo-tela">
          {@render conteudoTela()}
        </div>
      </div>
      <div class="artigo-notebook-base" aria-hidden="true">
        <span class="artigo-notebook-entalhe"></span>
      </div>
    </div>
  {:else if dispositivoAtivo}
    <div class="artigo-dispositivo" data-dispositivo={dispositivoAtivo}>
      {#if dispositivoAtivo === 'celular'}
        <span class="artigo-dispositivo-ilha" aria-hidden="true"></span>
      {:else}
        <span class="artigo-dispositivo-camera" aria-hidden="true"></span>
      {/if}
      <div bind:this={palcoEl} class="artigo-tela">
        {@render conteudoTela()}
      </div>
      {#if dispositivoAtivo === 'celular'}
        <span class="artigo-dispositivo-barra" aria-hidden="true"></span>
      {/if}
    </div>
  {:else}
    <div bind:this={palcoEl} class="artigo-tela artigo-tela--cheia">
      {@render conteudoTela()}
    </div>
  {/if}
</div>

<style>
  .artigo-palco {
    position: relative;
    container-type: size;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border-radius: inherit;
    --artigo-t: 950ms;
    --artigo-curva: cubic-bezier(0.16, 1, 0.3, 1);
    --artigo-desfoque: 5px;
  }

  .artigo-tela {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .artigo-tela--cheia {
    border-radius: inherit;
  }

  /* Molduras de dispositivo envolvendo a tela viva do artigo. */
  .artigo-dispositivo {
    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: none;
  }

  .artigo-dispositivo[data-dispositivo='celular'] {
    height: min(92cqh, calc(86cqw * 19.2 / 9));
    aspect-ratio: 9 / 19.2;
    padding: clamp(6px, 1.5cqh, 13px);
    border-radius: clamp(22px, 5.2cqh, 42px);
    background: linear-gradient(155deg, #2d333d 0%, #16191f 52%, #0d0f14 100%);
    box-shadow:
      inset 0 0 0 1.5px rgb(255 255 255 / 0.16),
      inset 0 0 0 3px rgb(0 0 0 / 0.55),
      0 18px 42px rgb(6 10 18 / 0.36),
      0 4px 12px rgb(6 10 18 / 0.22);
  }
  .artigo-dispositivo[data-dispositivo='celular'] > .artigo-tela {
    border-radius: clamp(16px, 3.8cqh, 31px);
    background: #f8fafc;
  }
  .artigo-dispositivo-ilha {
    position: absolute;
    top: clamp(11px, 2.5cqh, 21px);
    left: 50%;
    transform: translateX(-50%);
    z-index: var(--layer-artigo-5);
    width: 28%;
    height: clamp(7px, 1.7cqh, 14px);
    border-radius: 999px;
    background: #0b0d11;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
    pointer-events: none;
  }
  .artigo-dispositivo-barra {
    position: absolute;
    bottom: clamp(10px, 2.1cqh, 18px);
    left: 50%;
    transform: translateX(-50%);
    z-index: var(--layer-artigo-5);
    width: 34%;
    height: clamp(3px, 0.55cqh, 5px);
    border-radius: 999px;
    background: rgb(15 23 42 / 0.36);
    pointer-events: none;
  }

  .artigo-dispositivo[data-dispositivo='tablet'],
  .artigo-dispositivo[data-dispositivo='tablet-paisagem'] {
    padding: clamp(9px, 2.2cqh, 18px);
    border-radius: clamp(16px, 3.4cqh, 28px);
    background: linear-gradient(155deg, #2b303a 0%, #15181e 55%, #0c0e13 100%);
    box-shadow:
      inset 0 0 0 1.5px rgb(255 255 255 / 0.16),
      inset 0 0 0 3px rgb(0 0 0 / 0.5),
      0 20px 46px rgb(6 10 18 / 0.34),
      0 4px 12px rgb(6 10 18 / 0.2);
  }
  .artigo-dispositivo[data-dispositivo='tablet'] {
    height: min(92cqh, calc(88cqw * 4 / 3));
    aspect-ratio: 3 / 4;
  }
  .artigo-dispositivo[data-dispositivo='tablet-paisagem'] {
    width: min(90cqw, calc(90cqh * 4 / 3));
    aspect-ratio: 4 / 3;
  }
  .artigo-dispositivo[data-dispositivo='tablet'] > .artigo-tela,
  .artigo-dispositivo[data-dispositivo='tablet-paisagem'] > .artigo-tela {
    border-radius: clamp(8px, 1.5cqh, 14px);
    background: #f8fafc;
  }
  .artigo-dispositivo[data-dispositivo='tablet'] > .artigo-dispositivo-camera,
  .artigo-dispositivo[data-dispositivo='tablet-paisagem'] > .artigo-dispositivo-camera {
    position: absolute;
    top: clamp(3px, 0.75cqh, 6px);
    left: 50%;
    transform: translateX(-50%);
    width: clamp(4px, 0.75cqh, 6px);
    height: clamp(4px, 0.75cqh, 6px);
    border-radius: 999px;
    background: #334155;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14);
    pointer-events: none;
  }

  .artigo-dispositivo[data-dispositivo='notebook'] {
    width: min(82cqw, calc(78cqh * 16 / 10));
    gap: 0;
    filter: drop-shadow(0 18px 34px rgb(6 10 18 / 0.34));
  }
  .artigo-notebook-tampa {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    aspect-ratio: 16 / 10;
    padding: clamp(8px, 1.8cqh, 15px) clamp(8px, 1.8cqh, 15px) clamp(10px, 2.2cqh, 18px);
    border-radius: clamp(10px, 2cqh, 18px) clamp(10px, 2cqh, 18px) 3px 3px;
    background: linear-gradient(160deg, #272c35 0%, #13161c 58%, #0b0d12 100%);
    box-shadow:
      inset 0 0 0 1.5px rgb(255 255 255 / 0.14),
      inset 0 0 0 3px rgb(0 0 0 / 0.5);
  }
  .artigo-notebook-tampa > .artigo-dispositivo-camera {
    position: absolute;
    top: clamp(3px, 0.65cqh, 5px);
    left: 50%;
    transform: translateX(-50%);
    width: clamp(4px, 0.65cqh, 5px);
    height: clamp(4px, 0.65cqh, 5px);
    border-radius: 999px;
    background: #334155;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.16);
    pointer-events: none;
  }
  .artigo-notebook-tampa > .artigo-tela {
    border-radius: clamp(4px, 0.7cqh, 7px);
    background: #f8fafc;
  }
  .artigo-notebook-base {
    position: relative;
    width: 114%;
    height: clamp(10px, 2.4cqh, 18px);
    border-radius: 2px 2px clamp(8px, 1.8cqh, 14px) clamp(8px, 1.8cqh, 14px);
    background: linear-gradient(180deg, #e2e8f0 0%, #cbd5e1 46%, #94a3b8 100%);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.75),
      inset 0 -2px 3px rgb(15 23 42 / 0.25);
  }
  .artigo-notebook-entalhe {
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    width: 14%;
    height: 40%;
    border-radius: 0 0 6px 6px;
    background: linear-gradient(180deg, #94a3b8, #cbd5e1);
  }

  .artigo-palco.com-dispositivo .artigo-base {
    box-shadow: 0 4px 16px #00000018;
  }

  .artigo-palco.estatico,
  .artigo-palco.estatico * {
    transition-duration: 0ms !important;
  }

  /* Superfícies fotográficas com espaço livre ao centro para a página. */
  .artigo-palco[data-entorno='transparente'] { background: transparent; }
  .artigo-palco[data-entorno='claro'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/carvalho-claro.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='nogueira'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/nogueira.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='escuro'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/carvalho-escuro.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='laboratorio'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/biologia.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='editorial'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/estacao-campo.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='engenharia'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/engenharia.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='cartografia'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/cartografia.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='pesquisador'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/pesquisador.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='eletronica'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/eletronica.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='historia'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/historia.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='quimica'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/quimica.webp') center / cover no-repeat;
  }
  .artigo-palco[data-entorno='arquitetura'] {
    background: linear-gradient(125deg, #ffffff16, transparent 42%, #17100b24), url('/artigos/entornos/arquitetura.webp') center / cover no-repeat;
  }

  .artigo-mundo {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    transition: transform var(--artigo-t) var(--artigo-curva);
    will-change: transform;
  }

  .artigo-mundo.sem-transicao {
    transition: none;
  }

  .artigo-pagina {
    position: absolute;
  }

  .artigo-folha {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
    user-select: none;
  }

  .artigo-base {
    background: #fff;
    box-shadow: 0 8px 36px #00000028;
    transition: filter 600ms var(--artigo-curva);
  }

  .artigo-palco:not([data-entorno='transparente']) .artigo-base {
    box-shadow:
      1px 2px 3px #140e0940,
      4px 7px 12px #24180854,
      14px 22px 44px #100c0824;
  }

  .artigo-nitido {
    opacity: 0;
    pointer-events: none;
    transition:
      opacity 400ms ease-out,
      clip-path var(--artigo-t) var(--artigo-curva),
      filter 600ms var(--artigo-curva);
  }

  /* Estilos de destaque */
  .focado.lente .artigo-base {
    filter: blur(var(--artigo-desfoque)) brightness(0.62);
  }
  .focado.lente .artigo-nitido {
    opacity: 1;
    filter: drop-shadow(0 10px 26px #0004);
  }

  .focado.marcador .artigo-base {
    filter: blur(calc(var(--artigo-desfoque) * 0.5)) grayscale(1) opacity(0.42);
  }
  .focado.marcador .artigo-nitido {
    opacity: 1;
  }

  .artigo-marca {
    position: absolute;
    z-index: var(--layer-artigo-2);
    background: #ffe36b;
    mix-blend-mode: multiply;
    border-radius: 4px 9px 5px 8px;
    pointer-events: none;
    transform-origin: left center;
    animation: artigo-traco 520ms var(--artigo-curva) 120ms both;
  }
  .estatico .artigo-marca {
    animation: none;
  }
  @keyframes artigo-traco {
    from {
      opacity: 0;
      transform: scaleX(0.04);
    }
    to {
      opacity: 1;
      transform: scaleX(1);
    }
  }

  .focado.recortado .artigo-base {
    filter: blur(var(--artigo-desfoque)) sepia(0.35) brightness(0.62);
  }

  .artigo-recorte {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: var(--layer-artigo-4);
    background: #f7f1df;
    border-radius: 3px;
    box-shadow: 0 24px 44px #00000088;
    transform: translate(-50%, -50%) rotate(-2.2deg);
    pointer-events: none;
    transition: transform var(--artigo-t) var(--artigo-curva), box-shadow 600ms var(--artigo-curva);
  }

  .artigo-recorte-janela {
    position: relative;
    overflow: hidden;
  }

  .artigo-recorte-janela img {
    display: block;
    max-width: none;
  }

  .artigo-luz {
    position: absolute;
    inset: 0;
    z-index: var(--layer-artigo-3);
    pointer-events: none;
    opacity: 0;
    transition: opacity 640ms var(--artigo-curva);
    background: radial-gradient(
      ellipse var(--artigo-rx) var(--artigo-ry) at 50% 50%,
      transparent 62%,
      #05060ad9 100%
    );
  }
  .dossie.focado .artigo-luz {
    opacity: 1;
  }
  .dossie.focado .artigo-base {
    filter: blur(calc(var(--artigo-desfoque) * 0.6)) sepia(0.25) brightness(0.8);
  }
  .dossie.focado .artigo-nitido {
    opacity: 1;
    filter: sepia(0.15);
  }

  .artigo-riscos {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: var(--layer-artigo-2);
    overflow: visible;
    pointer-events: none;
  }
  .artigo-riscos path {
    fill: none;
    stroke: #bd3c32;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1;
    stroke-dashoffset: 0;
    animation: artigo-risco 620ms var(--artigo-curva) both;
  }
  .estatico .artigo-riscos path {
    animation: none;
  }
  @keyframes artigo-risco {
    from {
      stroke-dashoffset: 1;
    }
    to {
      stroke-dashoffset: 0;
    }
  }

  .artigo-preview {
    position: absolute;
    z-index: var(--layer-artigo-3);
    border: 2px solid #2f67a5cc;
    border-radius: 4px;
    background: #4682c21c;
    pointer-events: none;
  }
  .artigo-preview span {
    position: absolute;
    top: -18px;
    left: -2px;
    padding: 1px 6px;
    border-radius: 4px 4px 0 0;
    background: #2f67a5;
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.4;
  }

  .artigo-paginacao {
    position: absolute;
    right: 10px;
    bottom: 10px;
    z-index: var(--layer-artigo-5);
    padding: 3px 8px;
    border-radius: 999px;
    background: #0f172aa8;
    color: #f8fafc;
    font-size: 11px;
    font-weight: 600;
    pointer-events: none;
  }

  .artigo-vazio {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    padding: 16px;
  }
  .artigo-vazio-folha {
    display: grid;
    gap: 6px;
    text-align: center;
    padding: 18px 24px;
    border: 1px dashed #94a3b888;
    border-radius: 10px;
    background: #ffffffcc;
    color: #334155;
  }
  .artigo-legenda {
    position: absolute;
    z-index: var(--layer-artigo-5);
    bottom: 5%;
    left: 50%;
    transform: translateX(-50%);
    width: max-content;
    max-width: 80%;
    margin: 0;
    padding: 0.5em 1em;
    border-radius: 999px;
    background: rgb(15 17 21 / 0.86);
    color: #fff;
    font-size: clamp(12px, 2.2cqh, 22px);
    line-height: 1.35;
    text-align: center;
  }

  .artigo-vazio-titulo {
    font-size: 14px;
    font-weight: 700;
  }
  .artigo-vazio-sub {
    font-size: 12px;
    color: #64748b;
  }

  @media (prefers-reduced-motion: reduce) {
    .artigo-palco,
    .artigo-palco * {
      transition-duration: 1ms !important;
      animation-duration: 1ms !important;
    }
  }
</style>
