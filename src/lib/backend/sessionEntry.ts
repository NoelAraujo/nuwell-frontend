import { armazenamentoLocal } from '../windows/armazenamento';

// Mantém as chaves do frontend original para reconexões na mesma origem.
function ownerSecretStorageKey(sessionCode: string) {
  return `nuwell-teacher-owner-secret:${sessionCode}`;
}

const segredosEmMemoria = new Map<string, string>();
const armazenamento = armazenamentoLocal();

export function getStoredOwnerSecret(sessionCode: string): string | undefined {
  return armazenamento.ler(ownerSecretStorageKey(sessionCode)) || segredosEmMemoria.get(sessionCode);
}

export function storeOwnerSecret(sessionCode: string, ownerSecret: string) {
  segredosEmMemoria.set(sessionCode, ownerSecret);
  armazenamento.gravar(ownerSecretStorageKey(sessionCode), ownerSecret);
}
