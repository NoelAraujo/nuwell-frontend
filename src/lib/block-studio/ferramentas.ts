import { interpretarLinhasDestacadas } from '../blocos/codigo/linhas';
import { estadoEstudio } from '../state/editorStudio.svelte';
import type { Block, BlockAppearance, BlockType } from '../types';
import { nota, pilha } from './controlesHtml';
import { avaliarCodigo } from './executarCodigo';
import type { DadosFerramenta } from './ferramentasComuns';
import { RENDERIZADORES_FERRAMENTA } from './ferramentasRegistro';
import { t } from './i18n';
import { sessaoEstudio } from './sessao.svelte';

function dados(bloco: Block): DadosFerramenta {
  return bloco.data as DadosFerramenta;
}

/** Renderiza os controles da ferramenta ativa sobre o rascunho. */
export function renderizarFerramenta(type: BlockType, toolId: string, bloco: Block): string {
  const renderizador = RENDERIZADORES_FERRAMENTA[`${type}:${toolId}`];
  if (!renderizador) return pilha(nota(t('studio.local')));
  return renderizador({ d: dados(bloco), ap: (bloco.aparencia ?? {}) as BlockAppearance });
}

const CHAVES_DE_APARENCIA_ESCOLHA = new Set(['alinhamento', 'alinhamentoVertical', 'espaco']);

/** Grava um campo `data-k` no rascunho. */
function aplicarCampo(elemento: HTMLElement, valor: string | boolean | number) {
  const chave = elemento.dataset.k;
  const rascunho = sessaoEstudio.rascunho;
  if (!chave || !rascunho) return;
  if (CHAVES_DE_APARENCIA_ESCOLHA.has(chave)) {
    sessaoEstudio.atualizarAparencia({ [chave]: valor } as Partial<BlockAppearance>);
    return;
  }
  const d = dados(rascunho);
  const ehCodigo = rascunho.type === 'codigo';
  if (ehCodigo && chave === 'linhasDestacadas' && elemento instanceof HTMLInputElement) {
    const linhas = interpretarLinhasDestacadas(String(valor), String(d.codigo ?? '').split('\n').length);
    elemento.setCustomValidity(linhas === null ? t('code.linesInvalid') : '');
    elemento.setAttribute('aria-invalid', String(linhas === null));
    if (linhas === null) {
      estadoEstudio.mensagem = t('code.linesInvalid');
      return;
    }
    estadoEstudio.mensagem = '';
    sessaoEstudio.atualizarDados({ linhasDestacadas: linhas });
    return;
  }
  if (ehCodigo && chave.startsWith('atividades.')) {
    const subchave = chave.slice('atividades.'.length);
    const atual = (typeof d.atividades === 'object' && d.atividades !== null ? d.atividades : {}) as Record<
      string,
      unknown
    >;
    const convertido =
      subchave === 'durationSeconds' || subchave === 'maxStudents' ? Math.round(Number(valor)) : Boolean(valor);
    sessaoEstudio.atualizarDados({ atividades: { ...atual, [subchave]: convertido } });
    return;
  }
  if (ehCodigo && chave === 'codigo') {
    const total = String(valor).split('\n').length;
    const destaques = Array.isArray(d.linhasDestacadas) ? (d.linhasDestacadas as number[]) : [];
    const existentes = destaques.filter((linha) => linha <= total);
    if (existentes.length !== destaques.length) {
      sessaoEstudio.atualizarDados({ codigo: valor, linhasDestacadas: existentes });
      estadoEstudio.mensagem = t('code.linesRemoved');
      return;
    }
  }
  // Campos que o modelo ainda não persiste: guardamos como extras em `data`
  // (o codec NDJSON preserva chaves desconhecidas em `d`).
  sessaoEstudio.atualizarDados({ [chave]: valor });
}

function aplicarAparencia(elemento: HTMLElement, valor: string | number | boolean | undefined) {
  const chave = elemento.dataset.ak;
  if (!chave) return;
  sessaoEstudio.atualizarAparencia({ [chave]: valor } as Partial<BlockAppearance>);
}

/** Roteia o valor para aparência (`data-ak`) ou dados (`data-k`). */
function aplicarValor(elemento: HTMLElement, valor: string | number | boolean) {
  if (elemento.dataset.ak) aplicarAparencia(elemento, valor);
  else aplicarCampo(elemento, valor);
}

function eventoAlvo(event: Event): HTMLElement | null {
  return event.target instanceof HTMLElement ? event.target : null;
}

function onInput(event: Event) {
  const elemento = eventoAlvo(event);
  if (!elemento || !sessaoEstudio.rascunho) return;
  if (elemento instanceof HTMLInputElement && elemento.type === 'color') {
    const hex = elemento.value;
    aplicarValor(elemento, hex);
    elemento
      .closest('.studio-color-line')
      ?.querySelector('[data-studio-color-hex]')
      ?.replaceChildren(hex.toUpperCase());
    return;
  }
  if (elemento instanceof HTMLInputElement && elemento.type === 'range') {
    const valor = Number(elemento.value);
    const rotulo = elemento.closest('label')?.querySelector('span');
    if (rotulo) {
      const base = rotulo.textContent?.split('·')[0]?.trim() ?? '';
      rotulo.textContent = `${base} · ${valor}`;
    }
    aplicarValor(elemento, valor);
    return;
  }
  if (elemento instanceof HTMLTextAreaElement || (elemento instanceof HTMLInputElement && elemento.type === 'text')) {
    aplicarValor(elemento, elemento.value);
  }
}

function onChange(event: Event) {
  const elemento = eventoAlvo(event);
  if (!elemento || !sessaoEstudio.rascunho) return;
  if (elemento instanceof HTMLSelectElement) {
    aplicarValor(elemento, elemento.value);
    return;
  }
  if (!(elemento instanceof HTMLInputElement) || elemento.type !== 'checkbox') return;
  const chave = elemento.dataset.k;
  if (!chave) return;
  if (chave === 'semSubtitulo') {
    sessaoEstudio.atualizarDados(
      { semSubtitulo: !elemento.checked ? true : undefined },
      !elemento.checked ? [] : ['semSubtitulo'],
    );
    return;
  }
  sessaoEstudio.atualizarDados({ [chave]: elemento.checked });
}

function aplicarEscolha(botao: HTMLButtonElement, escolha: string) {
  const valor = botao.dataset.v ?? '';
  botao
    .closest('.studio-control-choice')
    ?.querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b === botao)));
  if (CHAVES_DE_APARENCIA_ESCOLHA.has(escolha)) {
    sessaoEstudio.atualizarAparencia({
      [escolha]: escolha === 'espaco' ? Number(valor) : valor,
    } as Partial<BlockAppearance>);
  } else {
    sessaoEstudio.atualizarDados({ [escolha]: valor });
  }
}

function copiarFonte(d: DadosFerramenta) {
  void navigator.clipboard?.writeText(String(d.codigo ?? ''));
}

async function executarCodigo(d: DadosFerramenta, raiz: HTMLElement, sinal?: AbortSignal) {
  const saida = raiz.querySelector('[data-run-output]');
  const texto = await avaliarCodigo(String(d.codigo ?? ''), String(d.linguagem ?? ''), sinal);
  if (saida && !sinal?.aborted && raiz.isConnected) saida.textContent = texto;
}

function executarAcao(acao: string, d: DadosFerramenta, raiz: HTMLElement, sinal?: AbortSignal) {
  if (acao === 'copy-source') copiarFonte(d);
  else if (acao === 'run-code') void executarCodigo(d, raiz, sinal);
}

/** Delegação de eventos dos controles → mutação no rascunho. */
export function ligarControles(raiz: HTMLElement, _preview?: HTMLElement): () => void {
  let execucao: AbortController | null = null;

  function onClick(event: Event) {
    const elemento = eventoAlvo(event);
    if (!elemento || !sessaoEstudio.rascunho) return;
    const botao = elemento.closest('button');
    if (!botao) return;

    const escolha = botao.dataset.choice;
    if (escolha) {
      aplicarEscolha(botao, escolha);
      return;
    }
    // Amostras da paleta (`paletaCampo`): o rascunho muda e os controles se redesenham.
    if (botao.dataset.colorValue !== undefined) {
      aplicarValor(botao, botao.dataset.colorValue);
      return;
    }
    if (botao.hasAttribute('data-color-reset')) {
      if (botao.dataset.ak) aplicarAparencia(botao, undefined);
      else if (botao.dataset.k) sessaoEstudio.atualizarDados({}, [botao.dataset.k]);
      return;
    }
    const acao = botao.dataset.action;
    if (!acao) return;
    if (acao === 'run-code') {
      execucao?.abort();
      execucao = new AbortController();
    }
    executarAcao(acao, dados(sessaoEstudio.rascunho), raiz, execucao?.signal);
  }

  raiz.addEventListener('input', onInput);
  raiz.addEventListener('change', onChange);
  raiz.addEventListener('click', onClick);
  return () => {
    execucao?.abort();
    raiz.removeEventListener('input', onInput);
    raiz.removeEventListener('change', onChange);
    raiz.removeEventListener('click', onClick);
  };
}
