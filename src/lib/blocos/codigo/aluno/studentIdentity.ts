import { armazenamentoDeSessao, armazenamentoLocal } from '../../../windows/armazenamento';

const STUDENT_ID_KEY = 'nuwell-student-id';
const STUDENT_SESSION_PREFIX = 'nuwell-student-session:';

export interface PersistedStudentIdentity {
  studentId: string;
  studentName: string;
  joined?: boolean;
}

const localStore = armazenamentoLocal();
const sessionStore = armazenamentoDeSessao();

function generateStudentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stu-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function lerChave(chave: string): string | null {
  return localStore.ler(chave) ?? sessionStore.ler(chave);
}

function gravarChave(chave: string, valor: string): void {
  localStore.gravar(chave, valor);
  sessionStore.gravar(chave, valor);
}

export function getStableStudentId(): string {
  const existing = lerChave(STUDENT_ID_KEY);
  if (existing) return existing;
  const created = generateStudentId();
  gravarChave(STUDENT_ID_KEY, created);
  return created;
}

export function readSessionIdentity(sessionId: string): PersistedStudentIdentity | null {
  if (!sessionId) return null;
  try {
    const raw = lerChave(`${STUDENT_SESSION_PREFIX}${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedStudentIdentity>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      studentId: typeof parsed.studentId === 'string' && parsed.studentId ? parsed.studentId : getStableStudentId(),
      studentName: typeof parsed.studentName === 'string' ? parsed.studentName : '',
      joined: Boolean(parsed.joined),
    };
  } catch {
    return null;
  }
}

export function writeSessionIdentity(sessionId: string, identity: PersistedStudentIdentity): void {
  if (!sessionId) return;
  gravarChave(`${STUDENT_SESSION_PREFIX}${sessionId}`, JSON.stringify(identity));
}

export function readInitialCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const fromQuery = (params.get('code') || params.get('join') || '').trim();
  if (fromQuery) return fromQuery.toUpperCase();
  const pathMatch = /^\/join\/([A-Za-z0-9_-]{3,64})$/.exec(window.location.pathname);
  return pathMatch ? pathMatch[1].toUpperCase() : '';
}
