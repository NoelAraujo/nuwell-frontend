import { armazenamentoDeSessao } from '../windows/armazenamento';
import { temBackend } from './configuracao';

export type SessionRole = 'professor' | 'student';

const SESSION_STORAGE_KEY = 'nuwell-live-session';
const armazenamentoSessao = armazenamentoDeSessao();

interface PersistedSessionState {
  sessionId: string;
  accessCode: string;
  role: SessionRole;
  userId: string;
  professorName: string;
}

function readPersistedSession(): Partial<PersistedSessionState> {
  try {
    const raw = armazenamentoSessao.ler(SESSION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : '',
      accessCode: typeof parsed.accessCode === 'string' ? parsed.accessCode : '',
      role: parsed.role === 'professor' || parsed.role === 'student' ? parsed.role : 'student',
      userId: typeof parsed.userId === 'string' ? parsed.userId : '',
      professorName: typeof parsed.professorName === 'string' ? parsed.professorName : '',
    };
  } catch {
    return {};
  }
}

function writePersistedSession(state: PersistedSessionState) {
  if (!state.sessionId && !state.accessCode) {
    armazenamentoSessao.remover(SESSION_STORAGE_KEY);
    return;
  }
  armazenamentoSessao.gravar(SESSION_STORAGE_KEY, JSON.stringify(state));
}

export class SessionStore {
  userId = $state('');
  sessionId = $state('');
  accessCode = $state('');
  role = $state<SessionRole>('student');
  isSessionActive = $state(false);
  isMockMode = $state(!temBackend());
  authToken = $state<string | null>(null);
  professorName = $state('');

  constructor() {
    const saved = readPersistedSession();
    this.sessionId = saved.sessionId ?? '';
    this.accessCode = saved.accessCode ?? '';
    this.role = saved.role ?? 'student';
    this.userId = saved.userId ?? '';
    this.professorName = saved.professorName ?? '';
  }

  private persist() {
    writePersistedSession({
      sessionId: this.sessionId,
      accessCode: this.accessCode,
      role: this.role,
      userId: this.userId,
      professorName: this.professorName,
    });
  }

  setUser(id: string) {
    this.userId = id;
    this.persist();
  }

  setSessionId(id: string) {
    this.sessionId = id;
    if (!this.accessCode) this.accessCode = id;
    this.persist();
  }

  setAccessCode(code: string) {
    this.accessCode = code;
    this.persist();
  }

  setRole(role: SessionRole) {
    this.role = role;
    this.persist();
  }

  setSessionActive(active: boolean) {
    this.isSessionActive = active;
  }

  setAuthToken(token: string | null) {
    this.authToken = token;
  }

  setMockMode(isMock: boolean) {
    this.isMockMode = isMock;
  }

  setProfessorName(name: string) {
    this.professorName = name;
    this.persist();
  }

  clearSession() {
    this.sessionId = '';
    this.accessCode = '';
    this.authToken = null;
    this.isSessionActive = false;
    this.persist();
  }
}

export const sessionStore = new SessionStore();
