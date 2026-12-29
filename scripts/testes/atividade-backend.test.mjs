// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividade-backend.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const resultado = await build({
  stdin: {
    contents: [
      "export * from './src/lib/backend/apiFetch.ts';",
      "export * from './src/lib/backend/http.ts';",
      "export * from './src/lib/backend/liveActivity.ts';",
      "export * from './src/lib/backend/liveActivityApi.ts';",
      "export * from './src/lib/backend/liveActivityRealtime.ts';",
      "export * from './src/lib/backend/activityError.ts';",
      "export * from './src/lib/blocos/atividade/enunciado.ts';",
      "export * from './src/lib/blocos/atividade/aluno/sanitizarEnunciado.ts';",
      "export * from './src/lib/blocos/codigo/atividades/formatacao.ts';",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'browser',
  format: 'esm',
  write: false,
  define: { 'import.meta.env': JSON.stringify({ VITE_BACKEND_ENABLED: 'true' }) },
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(resultado.outputFiles[0].text).toString('base64')}`
);

const base = (tipo, kind, id = 'ativ-1') => ({
  id,
  sessionId: 'ABC123',
  sessionCode: 'ABC123',
  activityType: tipo,
  kind,
  title: 'Pergunta',
  lessonId: null,
  slideId: 's1',
  slideTitle: 'Slide',
  activityKey: 'k',
  durationSeconds: 600,
  startedAt: 1000,
  endsAt: 601000,
  status: 'active',
});
const opcoes = [
  { id: 'a', text: 'A' },
  { id: 'b', text: 'B' },
];
const quiz = () => ({
  activity: {
    ...base('quiz', 'quiz.multiple-choice'),
    payload: { activityKey: 'k', question: 'Q', questionHtml: '<p>Q</p>', options: opcoes },
  },
  students: [],
  summary: { optionCounts: { a: 0, b: 0 }, totalAnswered: 0, totalStudents: 0 },
});
const votacao = () => ({
  activity: { ...base('pool', 'poll.multiple-choice'), payload: { activityKey: 'k', question: 'Q', options: opcoes } },
  students: [],
  summary: { optionCounts: {}, totalAnswered: 0, totalStudents: 0 },
});
const aberta = () => ({
  activity: {
    ...base('open-response', 'open-response.text'),
    payload: { activityKey: 'k', prompt: 'P', maxLength: 500, allowImage: true },
  },
  responses: [],
  summary: { totalResponses: 0, typingStudents: 0, connectedStudents: 0, totalStudents: 0 },
});
const resposta = (data, status = 200) => new Response(JSON.stringify({ success: true, data }), { status });

test('atividade ao vivo: type-guards distinguem as três modalidades', () => {
  assert.ok(api.isQuizProgress(quiz()) && !api.isPoolProgress(quiz()));
  assert.ok(api.isPoolProgress(votacao()));
  assert.ok(api.isOpenResponseProgress(aberta()));
  assert.ok(api.isInteractiveProgress(aberta()) && !api.isInteractiveProgress(null));
});

test('atividade ao vivo: rotas, Bearer e envelopes das chamadas HTTP (start, progress, report, end, renameStudent)', async (t) => {
  const chamadas = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    chamadas.push({ url, options });
    if (String(url).endsWith('/student/rename'))
      return new Response(JSON.stringify({ success: true, name: 'Ana' }), { status: 200 });
    return resposta(quiz());
  });
  const pedido = {
    kind: 'quiz.multiple-choice',
    sessionId: 'ABC123',
    slideId: 's1',
    slideTitle: 'Slide',
    question: 'Q',
    questionHtml: '<p>Q</p>',
    options: [
      { id: 'a', text: 'A', correct: true },
      { id: 'b', text: 'B' },
    ],
    correctIndex: 0,
  };
  const iniciado = await api.startLiveActivity(pedido, 'tok-prof');
  assert.equal(api.isQuizProgress(iniciado), true);
  await api.fetchLiveActivityProgress('ABC123', 'quiz.multiple-choice', 'a/b', 'tok-prof');
  await api.reportLiveActivityProgress(
    'ABC123',
    { kind: 'quiz.multiple-choice', activityId: 'ativ-1', studentId: 'al-1', optionId: 'a' },
    'tok-aluno',
  );
  await api.endLiveActivity('ABC123', 'quiz.multiple-choice', 'ativ-1', 'tok-prof');
  const renomeado = await api.renameStudent('ABC123', '  Ana  ', 'al-1', 'tok-aluno');
  assert.equal(renomeado.name, 'Ana');
  await assert.rejects(api.renameStudent('ABC123', '   ', 'al-1', 'tok-aluno'), /vazio/);
  assert.deepEqual(
    chamadas.map((c) => c.url),
    [
      '/api/live-activity/start',
      '/api/live-activity/ABC123/progress?kind=quiz.multiple-choice&activityId=a%2Fb',
      '/api/live-activity/ABC123/progress',
      '/api/live-activity/ABC123/end',
      '/api/live-activity/ABC123/student/rename',
    ],
  );
  assert.equal(chamadas[0].options.headers.get('Authorization'), 'Bearer tok-prof');
  assert.equal(chamadas[2].options.headers.get('Authorization'), 'Bearer tok-aluno');
  assert.equal(chamadas[1].options.cache, 'no-store');
  assert.equal(JSON.parse(chamadas[3].options.body).activityId, 'ativ-1');
  assert.deepEqual(JSON.parse(chamadas[4].options.body), { name: 'Ana', studentId: 'al-1' });
});

test('atividade ao vivo: renameStudent recusa formatos fora de {success,name} com erro tipado', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(JSON.stringify({ success: true, data: { success: true, name: 'Ana' } }), { status: 200 }),
  );
  await assert.rejects(
    api.renameStudent('ABC123', 'Ana', 'al-1', 'tok-aluno'),
    (erro) => erro instanceof api.ApiError && erro.status === 200 && erro.code === 'E_INVALID_PAYLOAD',
  );
});

test('atividade ao vivo: pedidos de votação e resposta aberta usam o schema da modalidade', async (t) => {
  const corpos = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    corpos.push(JSON.parse(options.body));
    return resposta(corpos.length === 1 ? votacao() : aberta());
  });
  await api.startLiveActivity(
    { kind: 'poll.multiple-choice', slideId: 's1', slideTitle: 'S', question: 'Q', options: opcoes },
    't',
  );
  await api.startLiveActivity(
    { kind: 'open-response.text', slideId: 's1', slideTitle: 'S', prompt: 'P', promptHtml: '<p>P</p>' },
    't',
  );
  assert.equal(corpos[0].durationSeconds, 600, 'padrão do schema aplicado');
  assert.equal(corpos[1].allowImage, true);
  assert.equal(corpos[1].maxLength, 500);
});

test('atividade ao vivo: pedido inválido não chega à rede; 409 e resposta sem envelope são recusados', async (t) => {
  const chamadas = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    chamadas.push(url);
    return new Response(JSON.stringify({ success: false, error: { code: 'E_CONFLICT', message: 'Ocupada' } }), {
      status: 409,
    });
  });
  await assert.rejects(
    api.startLiveActivity(
      {
        kind: 'quiz.multiple-choice',
        slideId: 's1',
        slideTitle: 'S',
        question: 'Q',
        options: [{ id: 'a', text: 'A' }],
      },
      't',
    ),
  );
  assert.equal(chamadas.length, 0);
  await assert.rejects(
    api.endLiveActivity('ABC123', 'quiz.multiple-choice', 'x', 't'),
    (e) => e instanceof api.ApiError && e.status === 409,
  );
  globalThis.fetch = async () => new Response(JSON.stringify(quiz()));
  await assert.rejects(api.fetchLiveActivityProgress('ABC123', 'quiz.multiple-choice'), /Invalid canonical payload/);
});

test('atividade ao vivo: upload da foto valida tipo/tamanho/assinatura binária antes da rede, usa FormData e valida a resposta', async (t) => {
  let chamadas = 0;
  let enviado;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    chamadas += 1;
    enviado = { url, options };
    return resposta({
      contentKey: 'ck',
      fileName: 'foto.png',
      mimeType: 'image/png',
      sizeBytes: 3,
      url: '/api/live-activity/ABC123/images/ck',
    });
  });
  await assert.rejects(
    api.uploadOpenResponseImage({
      sessionId: 'ABC123',
      activityId: 'ativ-1',
      studentId: 'al-1',
      image: new File(['<svg>'], 'x.svg', { type: 'image/svg+xml' }),
      token: 'tok',
    }),
    /PNG, JPEG/,
  );
  await assert.rejects(
    api.uploadOpenResponseImage({
      sessionId: 'ABC123',
      activityId: 'ativ-1',
      studentId: 'al-1',
      image: new File([], 'vazio.png', { type: 'image/png' }),
      token: 'tok',
    }),
    /vazio/,
  );
  await assert.rejects(
    api.uploadOpenResponseImage({
      sessionId: 'ABC123',
      activityId: 'ativ-1',
      studentId: 'al-1',
      image: new File(['<script>alert(1)</script>'], 'falso.png', { type: 'image/png' }),
      token: 'tok',
    }),
    /assinatura de imagem válida/,
  );
  assert.equal(chamadas, 0, 'arquivo inválido ou com magic bytes falsos é bloqueado antes do fetch');

  const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const imagem = await api.uploadOpenResponseImage({
    sessionId: 'ABC123',
    activityId: 'ativ-1',
    studentId: 'al-1',
    image: new File([pngMagic], 'foto.png', { type: 'image/png' }),
    token: 'tok-aluno',
  });
  assert.equal(enviado.url, '/api/live-activity/ABC123/open-response-image');
  assert.ok(enviado.options.body instanceof FormData);
  assert.equal(enviado.options.body.get('studentId'), 'al-1');
  assert.equal(enviado.options.body.get('image').name, 'foto.png');
  assert.equal(imagem.contentKey, 'ck');
});

test('segurança: resolveLiveActivityAssetUrl aceita rotas seguras e bloqueia javascript:, data:text, SVG, // e path traversal', () => {
  assert.equal(api.resolveLiveActivityAssetUrl('/api/x/y.png'), '/api/x/y.png');
  assert.equal(api.resolveLiveActivityAssetUrl('https://cdn.exemplo.com/a.png'), 'https://cdn.exemplo.com/a.png');
  assert.equal(api.resolveLiveActivityAssetUrl('blob:abc'), 'blob:abc');
  assert.equal(api.resolveLiveActivityAssetUrl('data:image/png;base64,AA'), 'data:image/png;base64,AA');
  assert.equal(api.resolveLiveActivityAssetUrl('  '), '');
  assert.equal(api.resolveLiveActivityAssetUrl(null), '');
  // Vetores maliciosos bloqueados:
  assert.equal(api.resolveLiveActivityAssetUrl('javascript:alert(1)'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('javascript://coment%0aalert(1)'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('vbscript:msgbox(1)'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('data:image/svg+xml;utf8,<svg onload=alert(1)>'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('//evil.com/p.png'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('/api/../etc/passwd'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('/outro-caminho/a.png'), '');
  assert.equal(api.resolveLiveActivityAssetUrl('https://user:pass@evil.com/a.png'), '');
});

test('segurança: sanitizarEnunciadoHtml e sanitizarLatexEnunciado bloqueiam XSS em HTML, SVG data URL e comandos LaTeX', () => {
  const sujo = [
    '<h2>Título</h2>',
    '<script>alert("xss")</script>',
    '<style>body{display:none}</style>',
    '<iframe src="https://evil.com"></iframe>',
    '<p class="atv-pergunta classe-intrusa" onclick="alert(1)">Pergunta</p>',
    '<img src="javascript:alert(1)" alt="ruim">',
    '<img src="//evil.com/a.png" alt="proto">',
    '<img src="/api/../segredo.png" alt="traversal">',
    '<img src="data:image/svg+xml;utf8,%3Csvg%20onload%3Dalert(1)%3E%3C/svg%3E" alt="svg-xss">',
    '<img src="data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Ccircle%20r%3D%225%22%2F%3E%3C%2Fsvg%3E" alt="svg-limpo">',
    '<img src="data:image/webp;base64,AAAA" alt="webp-limpo" onerror="alert(2)">',
    '<span class="atv-math" data-display="1" data-latex="\\href{javascript:alert(1)}{x^2} + \\htmlData{xss=1}{y}">$$x^2$$</span>',
  ].join('');
  const limpo = api.sanitizarEnunciadoHtml(sujo);
  assert.ok(!limpo.includes('<script'));
  assert.ok(!limpo.includes('<style'));
  assert.ok(!limpo.includes('<iframe'));
  assert.ok(!limpo.includes('onclick'));
  assert.ok(!limpo.includes('onerror'));
  assert.ok(!limpo.includes('classe-intrusa'));
  assert.ok(!limpo.includes('javascript:'));
  assert.ok(!limpo.includes('evil.com'));
  assert.ok(!limpo.includes('segredo.png'));
  assert.ok(!limpo.includes('svg-xss'));
  assert.ok(limpo.includes('svg-limpo'), 'SVG vetorial sem script/evento permanece');
  assert.ok(limpo.includes('webp-limpo'), 'WebP raster permanece sem onerror');
  assert.ok(
    !limpo.includes('\\href') && !limpo.includes('\\htmlData'),
    'comandos LaTeX de link/atributos HTML são removidos',
  );
});

test('teacherSession e formatacao de tempo: formatarErroAtividade, código de sessão e expiração', () => {
  assert.match(api.gerarCodigoAcessoSessao(), /^[A-HJ-NP-Z2-9]{8}$/);
  assert.match(api.formatarErroAtividade(new api.ApiError(409, 'Conflito'), 'Falha'), /Já existe uma atividade ativa/);
  assert.match(api.formatarErroAtividade(new api.ApiError(401, 'Expirou'), 'Falha'), /sessão de professor expirou/);
  assert.match(api.formatarErroAtividade(new api.ApiError(404, 'Sumiu'), 'Falha'), /Sessão não encontrada/);
  assert.match(api.formatarErroAtividade(new api.ApiError(503, 'Caiu'), 'Falha'), /temporariamente indisponível/);
  assert.match(api.formatarErroAtividade(new TypeError('Failed to fetch'), 'Falha'), /Não foi possível conectar/);

  const ativa = { status: 'active', startedAt: 1000, endsAt: 61_000, durationSeconds: 60 };
  assert.equal(api.atividadeExpirada(ativa, 31_000), false);
  assert.equal(api.atividadeExpirada(ativa, 61_000), true);
  assert.equal(api.calcularSegundosRestantes(ativa, 31_000), 30);
  assert.equal(api.calcularPercentualTempoRestante(ativa, 30), 50);
  const encerrada = { ...ativa, status: 'ended' };
  assert.equal(api.calcularSegundosRestantes(encerrada, 31_000), 0);
  assert.equal(api.calcularPercentualTempoRestante(encerrada, 30), 0);
});

test('atividade ao vivo: eventos de tempo real das três modalidades; código e outra sessão são ignorados', () => {
  const envelope = (event, payload) => ({ success: true, data: { event, payload } });
  for (const [evento, dado] of [
    ['quiz:started', quiz()],
    ['poll:progress', votacao()],
    ['pool:ended', votacao()],
    ['open-response:progress', aberta()],
  ]) {
    const lida = api.lerAtualizacaoAtividadeAoVivo(envelope(evento, dado), 'ABC123');
    assert.equal(lida?.fase, evento.split(':')[1], evento);
  }
  assert.equal(api.lerAtualizacaoAtividadeAoVivo(envelope('quiz:progress', quiz()), 'OUTRA'), null);
  assert.equal(api.lerAtualizacaoAtividadeAoVivo(envelope('code-activity:progress', quiz()), 'ABC123'), null);
  assert.equal(api.lerAtualizacaoAtividadeAoVivo({ lixo: true }, 'ABC123'), null);
});

const slide = (atividade, extra = []) => ({
  id: 7,
  category: 'CÁLCULO',
  blocks: [
    { id: 'texto', type: 'texto', data: { texto: 'Seja $f(x)=x^2$ <b>derivável</b>.' } },
    { id: 'eq', type: 'equacao', data: { latex: '\\int_0^1 x\\,dx', legenda: 'Área' } },
    {
      id: 'fig',
      type: 'figura',
      data: { tipo: 'imagem', imagem: 'imagens/a.png', alt: 'Gráfico', legenda: 'Parábola' },
    },
    { id: 'ativ', type: 'atividade', data: atividade },
    ...extra,
  ],
});
const acharAtividade = (s) => s.blocks.find((b) => b.type === 'atividade');

test('enunciado: blocos referenciados entram na ordem declarada, com fórmula marcada e texto escapado', async () => {
  const s = slide({
    modalidade: 'quiz',
    pergunta: 'Qual é a área?',
    opcoes: ['1/3', '1/2'],
    indiceCorreto: 0,
    referencias: ['eq', 'texto', 'fig'],
  });
  const { texto, html } = await api.serializarEnunciadoAtividade({
    slide: s,
    bloco: acharAtividade(s),
    capturarMidia: async () => 'data:image/webp;base64,AAAA',
  });
  assert.equal(texto, 'Qual é a área?');
  assert.ok(html.indexOf('atv-eq') < html.indexOf('Seja'), 'equação antes do texto');
  assert.ok(html.indexOf('Seja') < html.indexOf('<figure>') && html.indexOf('<figure>') < html.indexOf('atv-pergunta'));
  assert.match(html, /data-latex="\\int_0\^1 x\\,dx"/);
  assert.match(html, /&lt;b&gt;derivável&lt;\/b&gt;/, 'HTML do usuário é escapado');
  assert.match(html, /<img src="data:image\/webp;base64,AAAA" alt="Gráfico">/);
  assert.match(html, /<figcaption>Parábola<\/figcaption>/);
});

test('enunciado: referência órfã é ignorada; pergunta vazia usa o texto de apoio; sem nada, recusa', async () => {
  let s = slide({ modalidade: 'resposta-aberta', pergunta: '', referencias: ['sumiu', 'texto'] });
  const ok = await api.serializarEnunciadoAtividade({ slide: s, bloco: acharAtividade(s) });
  assert.match(ok.texto, /^Seja \$f\(x\)=x\^2\$/);
  s = slide({ modalidade: 'resposta-aberta', pergunta: '  ' });
  await assert.rejects(api.serializarEnunciadoAtividade({ slide: s, bloco: acharAtividade(s) }), /Escreva a pergunta/);
});

test('enunciado: figuras dividem o orçamento que sobra do texto; a que não cabe vira legenda e gera aviso', async () => {
  const dois = slide({ modalidade: 'votacao', pergunta: 'Qual?', opcoes: ['a', 'b'], referencias: ['fig', 'fig2'] }, [
    {
      id: 'fig2',
      type: 'figura',
      data: { tipo: 'imagem', imagem: 'imagens/b.png', alt: 'Reta', legenda: 'Reta tangente' },
    },
  ]);
  const vistos = [];
  const capturar = (tamanho) => async (figura, orcamento) => {
    vistos.push([figura.id, orcamento]);
    return `data:image/webp;base64,${'A'.repeat(Math.min(tamanho, orcamento - 40))}`;
  };
  const folgado = await api.serializarEnunciadoAtividade({
    slide: dois,
    bloco: acharAtividade(dois),
    capturarMidia: capturar(5000),
    limiteHtml: 20_000,
  });
  assert.equal(folgado.avisos.length, 0);
  assert.equal((folgado.html.match(/<img /g) ?? []).length, 2);
  assert.ok(folgado.html.length <= 20_000);
  // A primeira figura recebe metade do que sobra; o que ela não usa passa para a segunda.
  assert.ok(vistos[1][1] > vistos[0][1] - 5000, 'sobra da primeira vai para a segunda');

  // Orçamento menor que o mínimo útil: o capturador nem é chamado e o professor é avisado.
  vistos.length = 0;
  const apertado = await api.serializarEnunciadoAtividade({
    slide: dois,
    bloco: acharAtividade(dois),
    capturarMidia: capturar(5000),
    limiteHtml: 1500,
  });
  assert.equal(vistos.length, 0);
  assert.equal(apertado.avisos.length, 2);
  assert.match(apertado.avisos[0], /não coube/);
  assert.ok(!apertado.html.includes('<img') && apertado.html.includes('Parábola'), 'seguem as legendas');

  // Capturador que devolve mais do que o orçamento é descartado.
  const guloso = await api.serializarEnunciadoAtividade({
    slide: dois,
    bloco: acharAtividade(dois),
    capturarMidia: async () => `data:image/webp;base64,${'A'.repeat(30_000)}`,
    limiteHtml: 20_000,
  });
  assert.ok(!guloso.html.includes('<img') && guloso.avisos.length === 2);

  // Sem capturador (ambiente sem tela) não há o que avisar. Texto sozinho acima do teto: recusa.
  const semTela = await api.serializarEnunciadoAtividade({
    slide: dois,
    bloco: acharAtividade(dois),
    limiteHtml: 20_000,
  });
  assert.deepEqual(semTela.avisos, []);
  await assert.rejects(
    api.serializarEnunciadoAtividade({ slide: dois, bloco: acharAtividade(dois), limiteHtml: 20 }),
    /grande demais/,
  );
});

test('enunciado: figura sem mídia (vazia) não gera aviso', async () => {
  const s = slide(
    { modalidade: 'quiz', pergunta: 'Q?', opcoes: ['a', 'b'], indiceCorreto: 0, referencias: ['vazia'] },
    [{ id: 'vazia', type: 'figura', data: { tipo: 'imagem', imagem: '', alt: '', legenda: '' } }],
  );
  const r = await api.serializarEnunciadoAtividade({
    slide: s,
    bloco: acharAtividade(s),
    capturarMidia: async () => null,
  });
  assert.deepEqual(r.avisos, []);
});

test('pedido: quiz marca a correta; votação não; resposta aberta leva limite e foto; todos passam no schema do contrato', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => resposta(quiz()));
  const casos = [
    [
      {
        modalidade: 'quiz',
        pergunta: 'Q?',
        opcoes: ['x', 'y', 'z'],
        indiceCorreto: 2,
        durationSeconds: 90,
        maxStudents: 30,
      },
      'quiz.multiple-choice',
    ],
    [{ modalidade: 'votacao', pergunta: 'Q?', opcoes: ['x', 'y'] }, 'poll.multiple-choice'],
    [{ modalidade: 'resposta-aberta', pergunta: 'Q?', permiteImagem: true, maxCaracteres: 800 }, 'open-response.text'],
  ];
  for (const [dados, kind] of casos) {
    const s = slide(dados);
    const pedido = await api.montarPedidoAtividade({ slide: s, bloco: acharAtividade(s) });
    assert.equal(pedido.kind, kind);
    assert.equal(pedido.slideId, '7:ativ');
    assert.equal(pedido.slideTitle, 'CÁLCULO');
    if (kind === 'quiz.multiple-choice') {
      assert.deepEqual(
        pedido.options.map((o) => [o.id, o.correct]),
        [
          ['a', undefined],
          ['b', undefined],
          ['c', true],
        ],
      );
      assert.equal(pedido.correctIndex, 2);
      assert.equal(pedido.durationSeconds, 90);
      assert.equal(pedido.maxStudents, 30);
    }
    if (kind === 'poll.multiple-choice')
      assert.ok(pedido.options.every((o) => o.correct === undefined) && pedido.correctIndex === undefined);
    if (kind === 'open-response.text') {
      assert.equal(pedido.maxLength, 800);
      assert.equal(pedido.allowImage, true);
      assert.ok(pedido.promptHtml.includes('atv-pergunta'));
    }
    await api.startLiveActivity(pedido, 'tok');
  }
});
