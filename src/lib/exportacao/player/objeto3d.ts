import { criarCena } from '../../blocos/objeto3d/cena';
import type { DadosObjeto3d } from '../../blocos/objeto3d/modelo';

declare const __NW_DECODERS__: Record<string, string>;

type EscopoMidia = Window & { __NUWELL_MIDIA__?: (id: string) => string };
const midia = () => (window as EscopoMidia).__NUWELL_MIDIA__;

function montarRotulos(host: HTMLElement, dados: DadosObjeto3d) {
  const ns = 'http://www.w3.org/2000/svg';
  const linhas = document.createElementNS(ns, 'svg');
  linhas.setAttribute('viewBox', '0 0 100 100');
  linhas.setAttribute('preserveAspectRatio', 'none');
  linhas.setAttribute('aria-hidden', 'true');
  linhas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  host.append(linhas);

  const itens = dados.rotulos.map((rotulo) => {
    const linha = document.createElementNS(ns, 'line');
    linha.setAttribute('x2', String(rotulo.caixa.x * 100));
    linha.setAttribute('y2', String(rotulo.caixa.y * 100));
    linha.setAttribute('vector-effect', 'non-scaling-stroke');
    linha.style.cssText = 'stroke:var(--ink);stroke-width:1.5;visibility:hidden;';
    linhas.append(linha);
    const texto = document.createElement('span');
    texto.textContent = rotulo.texto;
    texto.style.cssText = 'position:absolute;width:max-content;max-width:40%;overflow-wrap:anywhere;' +
      'background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:4px;' +
      'padding:.35em .6em;pointer-events:none;visibility:hidden;' +
      'font-size:calc(14px * var(--deck-slide-content-scale,1) * var(--deck-content-scale,1));' +
      'transform:translate(min(0px,calc(var(--espaco-x) - 100%)),min(0px,calc(var(--espaco-y) - 100%)));';
    texto.style.left = `${rotulo.caixa.x * 100}%`;
    texto.style.top = `${rotulo.caixa.y * 100}%`;
    host.append(texto);
    return { rotulo, linha, texto };
  });
  return {
    itens,
    remover() {
      linhas.remove();
      for (const { texto } of itens) texto.remove();
    },
  };
}

function ativar(host: HTMLElement, canvas: HTMLCanvasElement, dados: DadosObjeto3d, url: string) {
  const controller = new AbortController();
  const { signal } = controller;
  let frame = 0;
  let anterior = 0;
  let cena: Awaited<ReturnType<typeof criarCena>> | undefined;
  const manual = dados.camera.permitirGiro;
  const rotulos = montarRotulos(host, dados);
  const animar = !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    (dados.rotacao.modo === 'automatica' || Boolean(dados.animacao.clipe));

  function falhar(erro: unknown) {
    console.warn('[nuwell:html] Objeto 3D:', erro);
    controller.abort();
    rotulos.remover();
    host.dataset.pronto = 'false';
    canvas.classList.add('oculto');
    host.querySelector('.object3d-poster')?.classList.remove('oculto');
    const texto = document.createElement('div');
    texto.className = 'object3d-status';
    texto.setAttribute('role', 'status');
    texto.textContent = document.documentElement.lang === 'pt-BR'
      ? 'Não foi possível abrir o objeto 3D neste navegador.'
      : 'This browser could not open the 3D object.';
    texto.dataset.nwFalha = '';
    host.append(texto);
  }

  function desenhar(agora: number) {
    frame = 0;
    if (!cena || signal.aborted || document.hidden) return;
    const { clientWidth: largura, clientHeight: altura } = host;
    if (!largura || !altura) return;
    try {
      const pontos = cena.desenhar(dados, largura, altura, anterior ? (agora - anterior) / 1000 : 0, animar, manual);
      anterior = agora;
      host.dataset.pronto = 'true';
      canvas.classList.remove('oculto');
      host.querySelector('.object3d-poster')?.classList.add('oculto');
      for (const { rotulo, linha, texto } of rotulos.itens) {
        const ponto = pontos.find((p) => p.id === rotulo.id);
        const visibilidade = ponto?.visivel ? '' : 'hidden';
        linha.style.visibility = texto.style.visibility = visibilidade;
        if (!ponto?.visivel) continue;
        linha.setAttribute('x1', String(ponto.x * 100));
        linha.setAttribute('y1', String(ponto.y * 100));
        texto.style.setProperty('--espaco-x', `${(1 - rotulo.caixa.x) * largura}px`);
        texto.style.setProperty('--espaco-y', `${(1 - rotulo.caixa.y) * altura}px`);
      }
    } catch (erro) {
      falhar(erro);
      return;
    }
    if (animar) invalidar();
  }

  function invalidar() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(desenhar);
  }

  const resize = new ResizeObserver(invalidar);
  resize.observe(host);
  document.addEventListener('visibilitychange', () => { anterior = 0; invalidar(); }, { signal });
  canvas.style.touchAction = manual ? 'none' : 'auto';
  canvas.tabIndex = manual ? 0 : -1;
  canvas.addEventListener('wheel', (e) => { if (manual) e.stopPropagation(); }, { signal });
  canvas.addEventListener('keydown', (e) => {
    if (!manual || !cena) return;
    const movimentos: Record<string, [number, number, number]> = {
      ArrowLeft: [-5, 0, 0], ArrowRight: [5, 0, 0], ArrowUp: [0, -5, 0], ArrowDown: [0, 5, 0],
      '+': [0, 0, -0.1], '=': [0, 0, -0.1], '-': [0, 0, 0.1],
    };
    const movimento = movimentos[e.key];
    if (e.key === 'Home') cena.restaurar();
    else if (movimento) cena.moverCamera(...movimento);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, { signal });
  void criarCena(canvas, url, dados, signal, {
    invalidar, interagir: () => {}, perda: falhar, progresso: () => {},
    aviso: async () => true, decoders: __NW_DECODERS__,
  }).then((nova) => {
    if (signal.aborted) return nova.descartar();
    cena = nova;
    invalidar();
  }).catch((erro) => { if (!signal.aborted) falhar(erro); });
  return () => {
    controller.abort();
    resize.disconnect();
    rotulos.remover();
    cancelAnimationFrame(frame);
    host.querySelector('.object3d-status[data-nw-falha]')?.remove();
  };
}

document.addEventListener('DOMContentLoaded', () => {
  for (const host of document.querySelectorAll<HTMLElement>('[data-nw-modelo]')) {
    const canvas = host.querySelector('canvas');
    const id = host.dataset.nwModelo;
    if (!canvas || !id) continue;
    const dados = JSON.parse(host.dataset.nwModeloDados ?? '{}') as DadosObjeto3d;
    const slide = host.closest('.nw-slide-wrap');
    if (!slide) continue;
    let desligar: (() => void) | undefined;
    function atualizar() {
      const ativo = slide!.classList.contains('is-active') && !host.closest('[data-fragment-state="future"]');
      if (!ativo) {
        desligar?.();
        desligar = undefined;
        return;
      }
      const url = midia()?.(id!);
      if (!desligar && url) desligar = ativar(host, canvas!, dados, url);
    }
    const observer = new MutationObserver(atualizar);
    observer.observe(slide, { attributes: true, attributeFilter: ['class'] });
    const fragmento = host.closest('[data-fragment-state]');
    if (fragmento) observer.observe(fragmento, { attributes: true, attributeFilter: ['data-fragment-state'] });
    atualizar();
  }
});
