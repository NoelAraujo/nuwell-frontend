import { armazenamentoLocal, type Armazenamento } from '../windows/armazenamento.ts';

export const CHAVE_MOTOR_PROPRIO = 'nuwell-novo-frontend:tikz-proprio';
/** Ativo por padrão desde a etapa 7 (paridade e estúdio aceitos nas etapas 5–6).
 * Preferência salva `false` continua valendo: desativa só novas compilações automáticas,
 * sem ocultar modelos já salvos nem apagar dados. */
export const MOTOR_PROPRIO_PADRAO = true;

export function criarConfiguracaoTikz(armazenamento: Armazenamento, padrao = MOTOR_PROPRIO_PADRAO) {
  const ouvintes = new Set<() => void>();
  const ativo = () => {
    const salvo = armazenamento.ler(CHAVE_MOTOR_PROPRIO);
    return salvo === 'true' ? true : salvo === 'false' ? false : padrao;
  };
  const notificar = () => {
    for (const ouvinte of ouvintes) ouvinte();
  };
  return {
    ativo,
    definir(valor: boolean | null) {
      if (valor === null) armazenamento.remover(CHAVE_MOTOR_PROPRIO);
      else armazenamento.gravar(CHAVE_MOTOR_PROPRIO, String(valor));
      notificar();
    },
    assinar(ouvinte: () => void) {
      ouvintes.add(ouvinte);
      const externo = (evento: StorageEvent) => {
        if (evento.key === CHAVE_MOTOR_PROPRIO || evento.key === null) ouvinte();
      };
      if (typeof window !== 'undefined') window.addEventListener('storage', externo);
      return () => {
        ouvintes.delete(ouvinte);
        if (typeof window !== 'undefined') window.removeEventListener('storage', externo);
      };
    },
  };
}

const configuracao = criarConfiguracaoTikz(armazenamentoLocal());
export const motorProprioAtivo = configuracao.ativo;
export const definirMotorProprioAtivo = configuracao.definir;
export const assinarConfiguracaoTikz = configuracao.assinar;
