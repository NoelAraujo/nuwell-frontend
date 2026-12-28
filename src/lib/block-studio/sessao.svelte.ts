import { ajustesAoTrocarCena, ehCenaMovimento } from '../blocos/movimento/modelo.ts';
import { validarDadosCena3d } from '../blocos/cena3d/modelo';
import { validarDadosObjeto3d } from '../blocos/objeto3d/modelo';
import { validarDadosGrafos } from '../blocos/grafos/modelo';
import { validarDadosFormas } from '../blocos/formas/modelo';
import { agruparLinhasTimeline } from '../blocos/timeline/ligacao';
import { validarDadosTimeline } from '../blocos/timeline/modelo';
import { validarDadosAtividade } from '../blocos/atividade/modelo';
import { validarDadosArtigo } from '../blocos/artigo/modelo';
import { validarDadosTabela } from '../blocos/tabela/modelo';
import type { Block, BlockAppearance, BlockId, Slide } from '../types';
import { editor } from '../state/editor.svelte';
import { idDeSlide } from '../deck/ndjson';
import { inserirJunto } from '../deck/grade';
import type { Operacao } from '../deck/operacoes';
import {
  registrarOrigensAnotacoes,
  reconciliarRascunhoAnotacoes,
  type OrigensAnotacoes,
} from '../math/annotations/draft';

export interface EnderecoEstudio {
  slideId: number;
  blockId: BlockId;
}

function clonar<T>(valor: T): T {
  return JSON.parse(JSON.stringify(valor)) as T;
}

/** Sessão de estúdio: rascunho isolado por apresentação/slide/bloco. */
class SessaoEstudio {
  endereco = $state<EnderecoEstudio | null>(null);
  /** Base da sessão — o que Aplicar tem como referência e Restaurar devolve. */
  base = $state<Block | null>(null);
  rascunho = $state<Block | null>(null);
  sujo = $state(false);
  blocosNovos = $state<Block[]>([]);
  aviso = $state('');
  private origensAnotacoes: OrigensAnotacoes = new Map();

  get aberto(): boolean {
    return this.endereco !== null && this.rascunho !== null;
  }

  get slide(): Slide | null {
    if (!this.endereco) return null;
    return editor.slides.find((s) => s.id === this.endereco!.slideId) ?? null;
  }

  abrir(slideId: number, blockId: BlockId): boolean {
    const slide = editor.slides.find((s) => s.id === slideId);
    const block = slide?.blocks.find((b) => b.id === blockId);
    if (!slide || !block) return false;
    const copia = clonar(block);
    this.endereco = { slideId, blockId };
    this.base = copia;
    this.rascunho = clonar(copia);
    this.reiniciarOrigensAnotacoes();
    this.zerarEdicao();
    return true;
  }

  private reiniciarOrigensAnotacoes() {
    const bloco = this.rascunho;
    this.origensAnotacoes =
      bloco?.type === 'equacao' && bloco.data.anotacoesEquacao
        ? registrarOrigensAnotacoes(new Map(), bloco.data.anotacoesEquacao, bloco.data.latex ?? '')
        : new Map();
  }

  private zerarEdicao() {
    this.blocosNovos = [];
    this.sujo = false;
    this.aviso = '';
  }

  marcarSujo() {
    if (!this.base || !this.rascunho) return;
    this.sujo = this.blocosNovos.length > 0 || JSON.stringify(this.base) !== JSON.stringify(this.rascunho);
  }

  /** Atualiza `data` do rascunho e marca sujo. */
  atualizarDados(patch: Record<string, unknown>, unset: string[] = []) {
    if (!this.rascunho) return;
    const data = { ...(this.rascunho.data as Record<string, unknown>), ...patch } as Record<string, unknown>;
    for (const chave of unset) delete data[chave];
    // Editar a cena por fora do editor de formas 3D descarta a cópia dele, que passaria por cima.
    if (this.rascunho.type === 'cena3d' && ('montagem' in patch || 'cena' in patch) && !('estudio' in patch))
      delete data.estudio;
    if (this.rascunho.type === 'movimento' && ehCenaMovimento(patch.cena) && patch.cena !== this.rascunho.data.cena)
      Object.assign(data, ajustesAoTrocarCena(patch.cena));
    const antes = this.rascunho;
    if (
      antes.type === 'equacao' &&
      antes.data.anotacoesEquacao &&
      typeof patch.latex === 'string' &&
      !Object.hasOwn(patch, 'anotacoesEquacao') &&
      !unset.includes('anotacoesEquacao')
    ) {
      data.anotacoesEquacao = reconciliarRascunhoAnotacoes(
        antes.data.anotacoesEquacao,
        antes.data.latex ?? '',
        patch.latex,
        this.origensAnotacoes,
      );
    }
    this.rascunho = { ...this.rascunho, data: data } as Block;
    if (this.rascunho.type === 'equacao' && this.rascunho.data.anotacoesEquacao) {
      this.origensAnotacoes = registrarOrigensAnotacoes(
        this.origensAnotacoes,
        this.rascunho.data.anotacoesEquacao,
        this.rascunho.data.latex ?? '',
      );
    }
    this.marcarSujo();
  }

  /** Adições só entram no deck junto com Aplicar; Cancelar descarta o rascunho. */
  adicionarBloco(bloco: Block) {
    this.blocosNovos = [...this.blocosNovos, clonar(bloco)];
    this.marcarSujo();
  }

  /** Mescla aparência no rascunho; `null` restaura. */
  atualizarAparencia(patch: Partial<BlockAppearance> | null) {
    if (!this.rascunho) return;
    if (patch === null) {
      const { aparencia: _omitido, ...resto } = this.rascunho;
      this.rascunho = { ...resto } as Block;
      this.marcarSujo();
      return;
    }
    const atual = { ...(this.rascunho.aparencia ?? {}) } as Record<string, unknown>;
    for (const [campo, valor] of Object.entries(patch)) {
      if (valor === undefined || valor === '') delete atual[campo];
      else atual[campo] = valor;
    }
    const bloco = { ...this.rascunho } as Block & { aparencia?: BlockAppearance };
    if (Object.keys(atual).length) bloco.aparencia = atual as BlockAppearance;
    else delete bloco.aparencia;
    this.rascunho = bloco;
    this.marcarSujo();
  }

  /** Bloco criado de dentro do estúdio (ex.: apoio de uma atividade): entra no slide só ao Aplicar, depois do bloco aberto. */
  adicionarBlocoNovo(bloco: Block) {
    this.blocosNovos = [...this.blocosNovos, clonar(bloco)];
    this.marcarSujo();
  }

  removerBlocoNovo(id: BlockId) {
    this.blocosNovos = this.blocosNovos.filter((bloco) => bloco.id !== id);
    this.marcarSujo();
  }

  /** Volta o rascunho à base da sessão. */
  restaurar() {
    if (!this.base) return;
    this.rascunho = clonar(this.base);
    this.reiniciarOrigensAnotacoes();
    this.zerarEdicao();
  }

  /** Confirma o rascunho via operações canônicas (undo/redo + autosave). */
  aplicar(): { ok: true } | { ok: false; erro: string } {
    const endereco = this.endereco;
    const base = this.base;
    const rascunho = this.rascunho;
    if (!endereco || !base || !rascunho) return { ok: false, erro: 'Sessão de estúdio inválida.' };
    if (rascunho.type === 'objeto3d') {
      const erro = validarDadosObjeto3d(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'cena3d') {
      const erro = validarDadosCena3d(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'grafos') {
      const erro = validarDadosGrafos(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'formas') {
      const erro = validarDadosFormas(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'timeline') {
      const erro = validarDadosTimeline(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'atividade') {
      const erro = validarDadosAtividade(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'tabela') {
      const erro = validarDadosTabela(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    if (rascunho.type === 'artigo') {
      const erro = validarDadosArtigo(rascunho.data);
      if (erro) return { ok: false, erro };
    }
    const s = idDeSlide(endereco.slideId);
    const i = endereco.blockId;
    const ops: Operacao[] = [];

    const dadosBase = base.data as Record<string, unknown>;
    const dadosNovos = rascunho.data as Record<string, unknown>;
    const alterados = Object.fromEntries(
      Object.entries(dadosNovos).filter(([chave, valor]) => JSON.stringify(valor) !== JSON.stringify(dadosBase[chave])),
    );
    const removidos = Object.keys(dadosBase).filter((chave) => !(chave in dadosNovos));
    const atual = this.slide?.blocks.find((bloco) => bloco.id === i);
    if (!atual || atual.type !== base.type)
      return { ok: false, erro: 'O bloco mudou desde a abertura do estúdio. Reabra suas configurações.' };
    const dadosAtuais = atual.data as Record<string, unknown>;
    const iguais = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const conflito = [...Object.keys(alterados), ...removidos].find(
      (chave) => !iguais(dadosAtuais[chave], dadosBase[chave]) && !iguais(dadosAtuais[chave], dadosNovos[chave]),
    );
    if (conflito)
      return {
        ok: false,
        erro: `O campo "${conflito}" foi alterado durante esta edição. Seu rascunho foi preservado; reabra as configurações para revisar a versão atual.`,
      };
    if (
      !iguais(base.aparencia, rascunho.aparencia) &&
      !iguais(atual.aparencia, base.aparencia) &&
      !iguais(atual.aparencia, rascunho.aparencia)
    ) {
      return { ok: false, erro: 'A aparência do bloco foi alterada durante esta edição. Seu rascunho foi preservado.' };
    }
    if (Object.keys(alterados).length || removidos.length) {
      ops.push({ op: 'set', s, i, d: alterados, unset: removidos });
      if (rascunho.type === 'timeline' && rascunho.data.linha) {
        const camposLinha = ['orientacao', 'transicao'] as const;
        const dLinha = Object.fromEntries(camposLinha.filter((c) => c in alterados).map((c) => [c, alterados[c]]));
        const unsetLinha = camposLinha.filter((c) => removidos.includes(c));
        if (Object.keys(dLinha).length || unsetLinha.length) {
          for (const trecho of agruparLinhasTimeline(editor.slides).get(rascunho.data.linha)?.trechos ?? []) {
            if (trecho.slideId === endereco.slideId && trecho.bloco.id === i) continue;
            const removerAqui = unsetLinha.filter((c) => c in trecho.bloco.data);
            if (Object.keys(dLinha).length || removerAqui.length) {
              ops.push({ op: 'set', s: idDeSlide(trecho.slideId), i: trecho.bloco.id, d: dLinha, unset: removerAqui });
            }
          }
        }
      }
    }

    const apBase = base.aparencia ?? null;
    const apNovo = rascunho.aparencia ?? null;
    if (JSON.stringify(apBase) !== JSON.stringify(apNovo)) {
      if (apBase && (!apNovo || Object.keys(apBase).some((campo) => !(campo in apNovo)))) {
        ops.push({ op: 'set-block', s, i, d: { aparencia: null } });
      }
      if (apNovo) ops.push({ op: 'set-block', s, i, d: { aparencia: clonar(apNovo) } });
    }

    let depois = i;
    let grade = this.slide?.grid;
    for (const bloco of this.blocosNovos) {
      ops.push({ op: 'insert', s, bloco: clonar(bloco), depois });
      if (grade) grade = inserirJunto(grade, bloco.id, depois, true);
      depois = bloco.id;
    }
    if (this.blocosNovos.length && grade) ops.push({ op: 'grid', s, g: grade });
    if (!ops.length) return { ok: true };
    const resultado = editor.aplicarOperacoes(ops);
    if (!resultado.ok) return resultado;
    // Renova a base para o estado aplicado: próximos Aplicar partem daqui.
    const aplicado = this.slide?.blocks.find((bloco) => bloco.id === i) ?? rascunho;
    this.base = clonar(aplicado);
    this.rascunho = clonar(aplicado);
    this.reiniciarOrigensAnotacoes();
    this.blocosNovos = [];
    this.sujo = false;
    return { ok: true };
  }

  fechar() {
    this.endereco = null;
    this.base = null;
    this.rascunho = null;
    this.origensAnotacoes = new Map();
    this.zerarEdicao();
  }
}

export const sessaoEstudio = new SessaoEstudio();
