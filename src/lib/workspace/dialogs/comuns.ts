import { EXTENSOES_IMPORTACAO_NAVEGADOR, type ProgressoImportacaoNavegador } from '../../importacao/clienteNavegador';
import { LIMITE_IMPORTACAO } from '../../importacao/pacote';
import { armazenamentoLocal } from '../../windows/armazenamento';
import { ACCEPT_IMPORT } from '../dashboardDialogsArquivos';
import { workspaceState } from '../estado.svelte';
import { pastaDoProjeto } from '../filtros';
import type { EstagioImportacao } from '../import';

const armazenamento = armazenamentoLocal();
const CHAVE_ULTIMO_PROJETO = 'nuwell-dashboard:ultimo-projeto';

export function projetoPorId(id: string) {
  return workspaceState.dados.projetos.find((p) => p.id === id);
}

export function apresentacaoPorId(id: string) {
  return workspaceState.dados.apresentacoes.find((a) => a.id === id);
}

export function pastaPorId(id: string) {
  return workspaceState.dados.pastas.find((f) => f.id === id);
}

export function lembrarUltimoProjeto(id: string): void {
  if (projetoPorId(id)) armazenamento.gravar(CHAVE_ULTIMO_PROJETO, id);
}

export function projetoInicialDoDashboard(preferido?: string): string {
  if (preferido && projetoPorId(preferido)) return preferido;
  const visao = workspaceState.visao;
  if (visao.startsWith('project:')) {
    const id = visao.slice('project:'.length);
    if (projetoPorId(id)) return id;
  }
  const ultimo = armazenamento.ler(CHAVE_ULTIMO_PROJETO);
  if (ultimo && projetoPorId(ultimo)) return ultimo;
  return workspaceState.dados.projetos[0]?.id ?? '';
}

export function erroMensagemModal(err: unknown, pt: boolean): string {
  return err instanceof Error
    ? err.message
    : pt
      ? 'A operação não foi concluída. Tente novamente.'
      : 'The operation could not be completed. Try again.';
}

export function opcoesProjetosDashboard() {
  const { projetos, pastas, pastaPadrao } = workspaceState.dados;
  return projetos.map((p) => ({
    value: p.id,
    label: p.nome,
    hint: pastaDoProjeto(p.id, projetos, pastas, pastaPadrao)?.nome,
  }));
}

export function opcoesPastasDashboard() {
  return workspaceState.dados.pastas.map((f) => ({
    value: f.id,
    label: f.nome,
    hint: f.caminho,
  }));
}

export function opcoesApresentacoesDashboard() {
  return workspaceState.dados.apresentacoes.map((a) => ({
    value: a.id,
    label: a.titulo,
    hint: projetoPorId(a.projetoId)?.nome,
  }));
}

function formatarTamanhoArquivo(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extensaoDe(nome: string): string {
  const minusculo = nome.toLowerCase();
  const ponto = minusculo.lastIndexOf('.');
  return ponto >= 0 ? minusculo.slice(ponto) : '';
}

const EXTENSOES_ACEITAS = new Set<string>([
  ...EXTENSOES_IMPORTACAO_NAVEGADOR,
  ...ACCEPT_IMPORT.split(',')
    .map((ext) => ext.trim().toLowerCase())
    .filter(Boolean),
]);

export function validarArquivosImportacao(arr: readonly File[], pt: boolean): string {
  const recusados = arr.filter((arquivo) => !EXTENSOES_ACEITAS.has(extensaoDe(arquivo.name)));
  const grandes = arr.filter((arquivo) => arquivo.size > LIMITE_IMPORTACAO);
  const total = arr.reduce((soma, arquivo) => soma + arquivo.size, 0);
  // Arquivos de apoio (um .csv ao lado do .tex) seguem junto sem atrapalhar: só recusa quando
  // NENHUM arquivo escolhido é de um formato que o importador lê.
  if (recusados.length === arr.length) {
    const nomes = recusados.map((arquivo) => arquivo.name).join(', ');
    return pt
      ? `${recusados.length === 1 ? 'Este arquivo não é aceito' : 'Estes arquivos não são aceitos'}: ${nomes}`
      : `${recusados.length === 1 ? 'This file is not accepted' : 'These files are not accepted'}: ${nomes}`;
  }
  if (grandes.length) {
    const nome = grandes[0]?.name ?? '';
    const tamanho = formatarTamanhoArquivo(grandes[0]?.size ?? 0);
    return pt
      ? `${nome} tem ${tamanho}; o limite é ${formatarTamanhoArquivo(LIMITE_IMPORTACAO)}.`
      : `${nome} is ${tamanho}; the limit is ${formatarTamanhoArquivo(LIMITE_IMPORTACAO)}.`;
  }
  if (total > LIMITE_IMPORTACAO) {
    return pt
      ? `Os arquivos somam ${formatarTamanhoArquivo(total)}; o limite é ${formatarTamanhoArquivo(LIMITE_IMPORTACAO)}.`
      : `The files total ${formatarTamanhoArquivo(total)}; the limit is ${formatarTamanhoArquivo(LIMITE_IMPORTACAO)}.`;
  }
  return '';
}

function textoEstagioImport(stage: EstagioImportacao | '', pt: boolean): string {
  if (stage === 'prepare') return pt ? 'Convertendo arquivos…' : 'Converting files…';
  if (stage === 'commit') return pt ? 'Salvando apresentação…' : 'Saving presentation…';
  if (stage === 'adopt') return pt ? 'Vinculando ao projeto…' : 'Linking to project…';
  return pt ? 'Importando…' : 'Importing…';
}

export function textoProgressoImportacao(
  stage: EstagioImportacao | '',
  progresso: ProgressoImportacaoNavegador | null,
  pt: boolean,
): string {
  if (stage !== 'prepare' || !progresso || progresso.estagio !== 'prepare') {
    return textoEstagioImport(stage, pt);
  }
  const porcentagem = progresso.porcentagem === undefined ? '' : ` ${Math.round(progresso.porcentagem)}%`;
  if (progresso.fase === 'lendo') return pt ? `Lendo arquivos…${porcentagem}` : `Reading files…${porcentagem}`;
  if (progresso.fase === 'descompactando') {
    return pt ? `Descompactando pacote…${porcentagem}` : `Extracting package…${porcentagem}`;
  }
  if (progresso.fase === 'validando') return pt ? `Validando arquivos…${porcentagem}` : `Validating files…${porcentagem}`;
  if (progresso.fase === 'assets') return pt ? `Preparando imagens…${porcentagem}` : `Preparing images…${porcentagem}`;
  return pt ? `Convertendo apresentação…${porcentagem}` : `Converting presentation…${porcentagem}`;
}
