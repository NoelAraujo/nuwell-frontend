import { ApiError } from './http';
import { temBackend } from './configuracao';

const ACCESS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ACCESS_CODE_LENGTH = 6;

export function gerarCodigoAcessoSessao(): string {
  let code = '';
  for (let i = 0; i < ACCESS_CODE_LENGTH; i += 1) {
    const index = Math.floor(Math.random() * ACCESS_CODE_ALPHABET.length);
    code += ACCESS_CODE_ALPHABET[index];
  }
  return code;
}

/** Traduz falhas HTTP, de rede ou de configuração em mensagens amigáveis e seguras para o professor. */
export function formatarErroAtividade(erro: unknown, padrao: string): string {
  if (!temBackend()) {
    return 'O servidor de atividades ao vivo não está configurado neste ambiente.';
  }
  if (erro instanceof ApiError) {
    if (erro.status === 409) {
      return 'Já existe uma atividade ativa nesta sessão. Encerre a atividade atual antes de iniciar outra.';
    }
    if (erro.status === 401) {
      return 'Sua sessão de professor expirou ou não está autorizada. Tente iniciar novamente.';
    }
    if (erro.status === 403) {
      return erro.message || 'Esta sessão pertence a outro professor ou o acesso foi negado.';
    }
    if (erro.status === 404 || erro.status === 410) {
      return 'Sessão não encontrada ou expirada no servidor.';
    }
    if (erro.status >= 502 && erro.status <= 504) {
      return 'O servidor de atividades está temporariamente indisponível.';
    }
    return erro.message || padrao;
  }
  if (
    erro instanceof TypeError ||
    (erro instanceof Error && /failed to fetch|networkerror|network request failed|load failed/i.test(erro.message))
  ) {
    return 'Não foi possível conectar ao servidor de atividades. Verifique se o backend está no ar.';
  }
  return erro instanceof Error && erro.message ? erro.message : padrao;
}
