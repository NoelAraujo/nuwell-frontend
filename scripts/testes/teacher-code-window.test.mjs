// MEMÓRIA: não remover este import. Execute via npm test -- scripts/teacher-code-window.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Teste de fumaça da janela privada do professor: rota, reutilização do monitor
// existente e ausência do dashboard na camada projetada. Não abre navegador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ler = (caminho) => readFile(new URL(`../../${caminho}`, import.meta.url), 'utf8');

test('rota /teacher-code reutiliza sessão, atividade e TeacherDraftPanel', async () => {
  const app = await ler('src/App.svelte');
  assert.match(app, /\/teacher-code/, 'App.svelte precisa reconhecer a rota dedicada');
  assert.match(app, /TeacherCodeWindow/, 'App.svelte precisa renderizar a janela dedicada');

  const main = await ler('src/main.ts');
  assert.match(main, /teacher-code/, 'main.ts não deve esperar o projeto na janela do professor');

  const janela = await ler('src/lib/blocos/codigo/TeacherCodeWindow.svelte');
  assert.match(janela, /ensureTeacherSession\(/, 'a janela precisa garantir o token/sessão existente');
  assert.match(janela, /refreshProgress\(/, 'a janela precisa atualizar o progresso pelo store existente');
  assert.match(janela, /TeacherDraftPanel/, 'a janela precisa reutilizar o painel de rascunho');
  assert.match(janela, /sem-sessao/, 'a janela precisa de estado sem sessão');
  assert.match(janela, /Nenhuma atividade de código ativa/, 'a janela precisa de estado vazio');
  assert.match(janela, /Tentar novamente/, 'a janela precisa de ação de nova tentativa');
  assert.match(janela, /Fechar janela/, 'a janela precisa de ação de fechar');
  assert.doesNotMatch(
    janela,
    /localStorage\s*[.(]|sessionStorage\s*[.(]|new\s+BroadcastChannel/,
    'a nova janela não pode copiar sessão/código por armazenamento ou canal próprio',
  );
});

test('monitor do editor abre a janela e a apresentação não projeta o dashboard', async () => {
  const monitor = await ler('src/lib/blocos/codigo/CodeActivityMonitor.svelte');
  assert.match(monitor, /window\.open\('\/teacher-code'/, 'o monitor precisa abrir a rota dedicada');
  assert.match(monitor, /Abrir acompanhamento em outra janela/, 'o botão precisa ser explícito');
  assert.match(monitor, /TeacherDraftPanel/, 'o monitor normal do editor continua com o painel de rascunho');

  const apresentacao = await ler('src/lib/components/PresentationDialog.svelte');
  assert.doesNotMatch(apresentacao, /CodeActivityMonitor/, 'a apresentação não deve montar o monitor de código');
});
