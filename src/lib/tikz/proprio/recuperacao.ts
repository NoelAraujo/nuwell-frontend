import { prepareTikzSource } from '../source.ts';
import type { PreparedTikzSource } from '../source.ts';
import type { Figura, TikzMotor } from './modelo.ts';

export interface MotivoRecuperacao {
  codigo: string;
  mensagem: string;
  recurso?: string;
}

export type ResultadoRecuperacao<Imagem> =
  | { tipo: 'imagem'; imagem: Imagem; ultimaImagem: Imagem }
  | { tipo: 'tex'; svg: string; ultimaImagem?: Imagem; motivo: MotivoRecuperacao }
  | { tipo: 'erro'; erro: unknown; ultimaImagem?: Imagem; motivo: MotivoRecuperacao };

export interface EntradaRecuperacao<Imagem> {
  figura: Figura;
  fonte?: string | PreparedTikzSource;
  motor?: TikzMotor;
  modeloEditado: boolean;
  ultimaImagem?: Imagem;
  signal?: AbortSignal;
}

export interface DependenciasRecuperacao<Imagem> {
  renderizar: (figura: Figura, opcoes?: { signal?: AbortSignal }) => Promise<Imagem>;
  tex: (fonte: PreparedTikzSource, opcoes?: { signal?: AbortSignal }) => Promise<string>;
}

function fontePreparada(fonte: string | PreparedTikzSource): PreparedTikzSource {
  return typeof fonte === 'string' ? prepareTikzSource(fonte) : fonte;
}

function verificarCancelamento(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Desenho cancelado.', 'AbortError');
}

function motivoDe(erro: unknown): MotivoRecuperacao {
  const estruturado = erro as { motivo?: MotivoRecuperacao; message?: unknown } | null;
  if (estruturado?.motivo && typeof estruturado.motivo.codigo === 'string') return estruturado.motivo;
  return {
    codigo: erro instanceof Error && erro.name === 'AbortError' ? 'cancelado' : 'erro-proprio',
    mensagem: erro instanceof Error ? erro.message : 'Falha ao desenhar a figura.',
  };
}

/** Mantém a imagem anterior enquanto tenta recuperar uma falha de desenho. */
export function criarRecuperacaoDesenho<Imagem>(dependencias: DependenciasRecuperacao<Imagem>) {
  return async function executar(entrada: EntradaRecuperacao<Imagem>): Promise<ResultadoRecuperacao<Imagem>> {
    const { figura, fonte, ultimaImagem, signal } = entrada;
    const motor = entrada.motor ?? 'auto';
    try {
      // O modelo editado representa a verdade atual, mesmo se o bloco pedir TeX.
      if (entrada.modeloEditado || motor !== 'tex') {
        verificarCancelamento(signal);
        const imagem = await dependencias.renderizar(figura, { signal });
        verificarCancelamento(signal);
        return { tipo: 'imagem', imagem, ultimaImagem: imagem };
      }
    } catch (erro) {
      const motivo = motivoDe(erro);
      if (signal?.aborted || motivo.codigo === 'cancelado')
        return { tipo: 'erro', erro, ultimaImagem, motivo: { ...motivo, codigo: 'cancelado' } };
      if (motor !== 'auto' || entrada.modeloEditado || !fonte) {
        return { tipo: 'erro', erro, ultimaImagem, motivo };
      }
      try {
        verificarCancelamento(signal);
        const svg = await dependencias.tex(fontePreparada(fonte), { signal });
        verificarCancelamento(signal);
        return { tipo: 'tex', svg, ultimaImagem, motivo };
      } catch (erroTex) {
        const motivoTex = motivoDe(erroTex);
        if (signal?.aborted || motivoTex.codigo === 'cancelado') {
          return { tipo: 'erro', erro: erroTex, ultimaImagem, motivo: { ...motivoTex, codigo: 'cancelado' } };
        }
        return {
          tipo: 'erro',
          erro: erroTex,
          ultimaImagem,
          motivo: { ...motivoTex, recurso: motivo.codigo },
        };
      }
    }

    // TeX explicitamente escolhido só prevalece quando não há modelo editado.
    if (motor === 'tex') {
      try {
        verificarCancelamento(signal);
        if (!fonte) throw new Error('Fonte TikZ indisponível para compilação TeX.');
        const svg = await dependencias.tex(fontePreparada(fonte), { signal });
        verificarCancelamento(signal);
        return {
          tipo: 'tex',
          svg,
          ultimaImagem,
          motivo: { codigo: 'motor-forcado', mensagem: 'Motor TeX escolhido.' },
        };
      } catch (erro) {
        const motivo = motivoDe(erro);
        return {
          tipo: 'erro',
          erro,
          ultimaImagem,
          motivo: signal?.aborted ? { ...motivo, codigo: 'cancelado' } : motivo,
        };
      }
    }
    return {
      tipo: 'erro',
      erro: new Error('Falha ao desenhar a figura.'),
      ultimaImagem,
      motivo: { codigo: 'erro-proprio', mensagem: 'Falha ao desenhar a figura.' },
    };
  };
}
