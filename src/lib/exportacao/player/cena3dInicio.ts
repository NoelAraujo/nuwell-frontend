import { preencherCartao } from '../../blocos/cena3d/cartao.ts';
import type { DadosCena3d } from '../../blocos/cena3d/modelo.ts';
import { mensagemDeAbrir, repassarTecla } from '../../blocos/cena3d/palcoMockup.ts';
import { importar } from './modulos.ts';

// Parte do player das cenas 3D que fica sempre no HTML: pouco código, sem Three.js. O motor e as disciplinas só são
// abertos (./modulos.ts) quando a primeira cena aparece.

interface ModuloMotor {
  abrir(
    host: HTMLElement,
    dados: DadosCena3d,
    etapa: number,
    aoFalhar: (erro: Error) => void,
  ): Promise<{
    irPara(etapa: number): void;
    destruir(): void;
  }>;
}
interface Plugins {
  extraStepCount?: (wrap: Element, atual: number) => number;
  applyEtapas?: (wrap: Element, passo: number) => void;
}

const ehPortugues = () => document.documentElement.lang === 'pt-BR';

/** Etapa da cena para o passo da apresentação: cada avanço mostra a próxima, até a última. */
function etapaDoPasso(inicial: number, total: number, porEtapas: boolean, passo: number): number {
  return porEtapas ? Math.min(inicial + passo, total - 1) : inicial;
}

/** Cena com o que o motor não desenha: o mockup inteiro vem no arquivo e abre em um iframe. */
function abrirPalco(host: HTMLElement, dados: DadosCena3d, inicial: number) {
  const html = JSON.parse(document.querySelector('script[data-nw-esm="palco.json"]')!.textContent!) as string;
  const embutidas = new Map(JSON.parse(host.dataset.nwImagens ?? '[]') as [string, string][]);
  const quadro = document.createElement('iframe');
  quadro.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;color-scheme:normal;';
  if (!dados.girar) quadro.style.pointerEvents = 'none';
  const cartao = host.querySelector<HTMLElement>('[data-nw-cartao]');
  const enviar = (mensagem: object) => quadro.contentWindow?.postMessage(mensagem, '*');
  let etapa = inicial;
  const mostrar = () => {
    const e = dados.montagem?.etapas[etapa];
    if (!cartao || !e) return;
    const { nome, nota, destaque, fase } = e;
    preencherCartao(cartao, { nome, nota, destaque, fase }, !ehPortugues());
    cartao.hidden = !nota;
    quadro.style.height = nota ? `calc(100% - ${cartao.offsetHeight + 20}px)` : '100%';
  };
  const ouvir = ({ source, data }: MessageEvent) => {
    if (source !== quadro.contentWindow || data?.fonte !== 'formas3d') return;
    if (data.tipo === 'pronto')
      enviar(mensagemDeAbrir(dados.estudio!, etapa, (nome) => embutidas.get(nome) ?? nome));
    else if (data.tipo === 'tecla') repassarTecla(quadro, data.key);
  };
  addEventListener('message', ouvir);
  quadro.srcdoc = html;
  host.append(quadro);
  mostrar();
  return {
    irPara(n: number) {
      etapa = n;
      mostrar();
      enviar({ fonte: 'nuwell', tipo: 'etapa', etapa: n });
    },
    destruir() {
      removeEventListener('message', ouvir);
      quadro.remove();
    },
  };
}

function preparar(host: HTMLElement, slide: Element) {
  const dados = JSON.parse(host.dataset.nwCena3dDados ?? '{}') as DadosCena3d;
  const canvas = host.querySelector<HTMLCanvasElement>('[data-nw-canvas]')!;
  const poster = host.querySelector<HTMLElement>('[data-nw-poster]');
  let etapa = dados.etapa;
  let aberta: Awaited<ReturnType<ModuloMotor['abrir']>> | undefined;
  /** Cada ligar/desligar troca o número: respostas atrasadas de uma ligação antiga são descartadas. */
  let geracao = 0;
  let ligada = false;

  function parar() {
    aberta?.destruir();
    aberta = undefined;
    canvas.hidden = true;
    poster?.removeAttribute('hidden');
    host.querySelector('[data-nw-cartao]')?.setAttribute('hidden', '');
    host.dataset.pronto = 'false';
  }
  function falhar(erro: unknown) {
    if (host.querySelector('[data-nw-falha]')) return;
    console.warn('[nuwell:html] Cena 3D:', erro);
    // O motor avisa a falha antes de responder: a resposta que ainda vai chegar não pode esconder a imagem.
    geracao++;
    parar();
    const aviso = document.createElement('div');
    aviso.dataset.nwFalha = '';
    aviso.setAttribute('role', 'status');
    aviso.className = 'cena3d-aviso';
    aviso.textContent = ehPortugues()
      ? 'Este navegador não abriu a cena 3D.'
      : 'This browser could not open the 3D scene.';
    host.append(aviso);
  }
  function ligar() {
    const minha = ++geracao;
    canvas.hidden = !!dados.estudio;
    (dados.estudio
      ? Promise.resolve(abrirPalco(host, dados, etapa))
      : importar<ModuloMotor>('motor.js').then((motor) => motor.abrir(host, dados, etapa, falhar))
    )
      .then((nova) => {
        if (minha !== geracao) return nova.destruir();
        aberta = nova;
        poster?.setAttribute('hidden', '');
        host.dataset.pronto = 'true';
      })
      .catch((erro) => {
        if (minha === geracao) falhar(erro);
      });
  }
  function atualizar() {
    const ativo = slide.classList.contains('is-active') && !host.closest('[data-fragment-state="future"]');
    if (ativo === ligada) return;
    ligada = ativo;
    host.querySelector('[data-nw-falha]')?.remove();
    if (ativo) return ligar();
    geracao++;
    parar();
  }
  host.addEventListener('nw-etapa', ((e: CustomEvent<number>) => {
    etapa = e.detail;
    aberta?.irPara(etapa);
  }) as EventListener);
  new MutationObserver(atualizar).observe(slide, { attributes: true, attributeFilter: ['class'] });
  const fragmento = host.closest('[data-fragment-state]');
  if (fragmento)
    new MutationObserver(atualizar).observe(fragmento, { attributes: true, attributeFilter: ['data-fragment-state'] });
  atualizar();
}

// Os passos da apresentação são do núcleo do player; aqui só se soma o que as cenas pedem (ao lado de formas e linha do tempo).
const plugins = ((window as unknown as { __NUWELL_PLUGINS__?: Plugins }).__NUWELL_PLUGINS__ ??= {});
const contarAntes = plugins.extraStepCount;
const aplicarAntes = plugins.applyEtapas;
const hospedeiros = (wrap: Element) => wrap.querySelectorAll<HTMLElement>('[data-nw-cena3d]');
const passosDe = (host: HTMLElement) => {
  const dados = JSON.parse(host.dataset.nwCena3dDados ?? '{}') as DadosCena3d;
  return { dados, total: Number(host.dataset.nwEtapas) };
};

plugins.extraStepCount = (wrap, atual) => {
  let maximo = contarAntes ? contarAntes(wrap, atual) : atual;
  for (const host of hospedeiros(wrap)) {
    const { dados, total } = passosDe(host);
    if (dados.porEtapas) maximo = Math.max(maximo, total - dados.etapa);
  }
  return maximo;
};
plugins.applyEtapas = (wrap, passo) => {
  aplicarAntes?.(wrap, passo);
  for (const host of hospedeiros(wrap)) {
    const { dados, total } = passosDe(host);
    const etapa = etapaDoPasso(dados.etapa, total, dados.porEtapas, passo);
    if (Number(host.dataset.nwEtapa) !== etapa) {
      host.dataset.nwEtapa = String(etapa);
      host.dispatchEvent(new CustomEvent('nw-etapa', { detail: etapa }));
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  for (const host of document.querySelectorAll<HTMLElement>('[data-nw-cena3d]')) {
    const slide = host.closest('.nw-slide-wrap');
    if (slide) preparar(host, slide);
  }
});
