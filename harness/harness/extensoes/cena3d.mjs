// Ponte entre o harness (Python) e o catálogo 3D do site: lê um pedido JSON na entrada e devolve um JSON.
// Tudo vem do código do editor: peças, montagem, ligações (netlist), solver e traçado da luz. Nada é redesenhado aqui.
const RAIZ = '../../../src/lib';
const { subjects, items } = await import(`${RAIZ}/cenas3d/catalog/index.js`);
const { makeItem, parseValue, plain } = await import(`${RAIZ}/cenas3d/catalog/data.js`);
const { defaultsOf } = await import(`${RAIZ}/cenas3d/catalog/registro.js`);
const { makeKit } = await import(`${RAIZ}/cenas3d/catalog/kit.js`);
const { T } = await import(`${RAIZ}/cenas3d/three.js`);
const { motorDeMontagem, montagemDeCena } = await import(`${RAIZ}/cenas3d/montagem.ts`);
const { validarDadosCena3d } = await import(`${RAIZ}/blocos/cena3d/modelo.ts`);
const { boardLayout } = await import(`${RAIZ}/cenas3d/circuits/look.js`);
const { fit } = await import(`${RAIZ}/cenas3d/circuits/encaixe.js`);
const { connect } = await import(`${RAIZ}/cenas3d/circuits/netlist.js`);
const { lerCircuitikz } = await import(`${RAIZ}/cenas3d/circuits/tikz.js`);
const { buildPiece, createSim } = await import(`${RAIZ}/cenas3d/circuits/sim.js`);
const { objectMatrix, place } = await import(`${RAIZ}/cenas3d/optics/space.js`);
const { orientacao } = await import(`${RAIZ}/cenas3d/vista.js`);
const { trace } = await import(`${RAIZ}/cenas3d/optics/trace.js`);

// As peças pintam texturas em canvas; no Node basta um canvas que aceita tudo, pois só a geometria interessa.
const nada = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'width' ? 10 : k === 'data' ? new Uint8ClampedArray(4) : nada),
  apply: () => nada,
  set: () => true,
});
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => nada }) };
console.log = console.warn = (...a) => process.stderr.write(a.join(' ') + '\n');

class Recusa extends Error {}
const recusar = (m) => {
  throw new Recusa(m);
};

// ---------- Catálogo ----------
const disciplinaDa = new Map(subjects.flatMap((s) => s.groups.flatMap((g) => g.parts.map((p) => [p.id, s]))));
const cenas = new Map(subjects.flatMap((s) => s.scenes.map((c) => [c.id, { ...c, disciplina: s.id }])));
const simples = (t) => plain(t ?? '').replace(/[^a-z0-9]+/g, ' ').trim();

function peca(nome, prefixo) {
  const t = String(nome ?? '').trim();
  if (items.has(t)) return items.get(t);
  const alvo = simples(t);
  const todas = [...items.values()];
  const achadas =
    [(d) => d.id.slice(d.id.indexOf('-') + 1) === t, (d) => simples(d.name) === alvo, (d) => d.id.endsWith('-' + t)]
      .map((f) => todas.filter(f))
      .map((l) => (l.length > 1 && prefixo ? l.filter((d) => d.id.startsWith(prefixo)) : l))
      .find((l) => l.length === 1) ?? [];
  if (achadas.length) return achadas[0];
  const perto = buscar(t).slice(0, 5);
  recusar(
    `Peça "${t}" não existe.` +
      (perto.length ? ` Parecidas: ${perto.map((d) => `${d.id} (${d.name})`).join(', ')}.` : ' Use cena3d_catalogo(busca=...).'),
  );
}

const palavras = (t) => simples(t).split(' ').filter((p) => p.length > 2 && !['com', 'para', 'uma', 'dos', 'das', 'cena'].includes(p));

function buscar(texto, disciplina) {
  const termos = palavras(texto);
  return [...items.values()]
    .filter((d) => !disciplina || disciplinaDa.get(d.id).id === disciplina)
    .map((d) => {
      const nome = simples(`${d.id} ${d.name}`),
        tudo = `${nome} ${simples(d.words)}`;
      return [termos.reduce((n, t) => n + (nome.includes(t) ? 3 : tudo.includes(t) ? 1 : 0), 0), d];
    })
    .filter(([n]) => n > 0)
    .sort((a, b) => b[0] - a[0])
    .map(([, d]) => d);
}

function valores(def, params = {}) {
  const porChave = new Map((def.params ?? []).map((p) => [p.key, p]));
  return Object.fromEntries(
    Object.entries(params).map(([chave, valor]) => {
      const p =
        porChave.get(chave) ??
        [...porChave.values()].find((q) => simples(q.key) === simples(chave) || simples(q.label) === simples(chave));
      if (!p)
        recusar(`${def.id} não tem o parâmetro "${chave}". Parâmetros: ${[...porChave.keys()].join(', ') || 'nenhum'}.`);
      try {
        return [p.key, parseValue(p, typeof valor === 'boolean' ? (valor ? 'sim' : 'não') : valor)];
      } catch (e) {
        recusar(`${def.id}: ${e.message}.`);
      }
    }),
  );
}

const descreverParametro = (p) => {
  const tipo = p.options
    ? p.options.map(([id]) => id).join('|')
    : typeof p.value === 'boolean'
      ? 'sim|não'
      : p.min == null
        ? 'texto'
        : `${p.min} a ${p.max}${p.unit ? ' ' + p.unit : ''}`;
  return `${p.key}: ${p.label} (${tipo}; padrão ${String(p.value).slice(0, 40)})`;
};

function terminaisDe(def, v) {
  return Object.keys(def.circuit?.({ ...defaultsOf(def), ...v }, makeItem(def.id))?.terminals ?? {});
}

function descreverCena(c) {
  const m = montagemDeCena(c);
  return `Para usar: cena3d_montar(cena="${c.id}").\n"${c.name}" (${c.disciplina}). Etapas: ${m.etapas.map((e) => e.nome).join('; ')}.`;
}

function catalogo({ disciplina, busca, peca: nome, cena: idDaCena }) {
  // Modelos trocam os argumentos: um id de cena em qualquer um deles descreve a cena.
  const pronta = [idDaCena, nome, disciplina, busca].map((x) => cenas.get(String(x ?? '').trim())).find(Boolean);
  if (pronta) return descreverCena(pronta);
  if (nome) {
    const d = peca(nome);
    const t = d.board ? [] : terminaisDe(d);
    return [
      `${d.id}: ${d.name} (${disciplinaDa.get(d.id).id}).`,
      t.length ? `Terminais: ${t.join(', ')}.` : '',
      ...(d.params ?? []).map((p) => '- ' + descreverParametro(p)),
    ]
      .filter(Boolean)
      .join('\n');
  }
  const alvo = disciplina && subjects.find((s) => simples(s.id) === simples(disciplina) || simples(s.name) === simples(disciplina));
  if (disciplina && !alvo)
    recusar(`Disciplina "${disciplina}" não existe. Há: ${subjects.map((s) => s.id).join(', ')}.`);
  if (busca) {
    const pecas = buscar(busca, alvo?.id).slice(0, 12);
    const termos = palavras(busca);
    const prontas = [...cenas.values()]
      .filter((c) => !alvo || c.disciplina === alvo.id)
      .map((c) => [termos.filter((t) => simples(`${c.name} ${c.hint}`).includes(t)).length, c])
      .filter(([n]) => n > 0)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 6)
      .map(([, c]) => c);
    if (!pecas.length && !prontas.length) return 'Nada encontrado. Tente outra palavra ou liste uma disciplina.';
    return [
      prontas.length ? 'Cenas prontas: ' + prontas.map((c) => `${c.id} (${c.name})`).join('; ') : '',
      pecas.length ? 'Peças: ' + pecas.map((d) => `${d.id} (${d.name})`).join('; ') : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (alvo)
    return [
      `Cenas prontas de ${alvo.name}: ${alvo.scenes.map((c) => `${c.id} (${c.name})`).join('; ')}`,
      'Peças:',
      ...alvo.groups.map((g) => `- ${g.name}: ${g.parts.map((p) => p.id).join(', ')}`),
    ].join('\n');
  return (
    'Disciplinas: ' +
    subjects.map((s) => `${s.id} (${s.name}: ${s.scenes.length} cenas prontas)`).join('; ') +
    '\nUse disciplina=..., busca=... ou peca=...'
  );
}

// ---------- Geometria ----------
function caixa(def, params, giro = 0, tamanho) {
  const o = makeItem(def.id, { params, turn: giro, size: tamanho });
  const g = new T.Group();
  def.build(makeKit(g), { ...defaultsOf(def), ...params }, o);
  const b = new T.Box3().setFromObject(g);
  const escala = (tamanho ?? def.size ?? 80) / 80;
  const a = (-giro * Math.PI) / 180;
  const cantos = b.isEmpty()
    ? [[-40, -40]]
    : [
        [b.min.x, b.min.y],
        [b.min.x, b.max.y],
        [b.max.x, b.min.y],
        [b.max.x, b.max.y],
      ];
  if (b.isEmpty()) cantos.push([40, 40]);
  const xs = cantos.map(([x, y]) => (x * Math.cos(a) - y * Math.sin(a)) * escala);
  const ys = cantos.map(([x, y]) => (x * Math.sin(a) + y * Math.cos(a)) * escala);
  return {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
    z1: b.isEmpty() ? 80 : Math.max(0, b.max.z) * escala,
  };
}
const cruzam = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const acima = (n, passo) => Math.ceil(n / passo) * passo;
const redondo = (n) => Math.round(n * 100) / 100;

// ---------- Itens do pedido ----------
const ID = /^[a-z][a-z0-9-]{0,31}$/;
const RESERVADOS = ['id', 'peca', 'nome', 'params', 'cor', 'giro', 'tamanho'];

function lerItens(lista, rotulo, prefixo) {
  if (!Array.isArray(lista) || !lista.length) recusar(`Informe ${rotulo}: uma lista de {"id","peca","params"}.`);
  if (lista.length > 30) recusar(`São no máximo 30 itens em ${rotulo}.`);
  const usados = new Set();
  return lista.map((item, i) => {
    if (!item || typeof item !== 'object') recusar(`${rotulo}[${i}] precisa ser um objeto {"id","peca"}.`);
    const def = peca(item.peca ?? item.tipo, prefixo);
    let id = item.id == null ? '' : simples(item.id).replace(/ /g, '-');
    if (item.id != null && !ID.test(id)) recusar(`id "${item.id}" inválido: use letras minúsculas, números e "-".`);
    if (!id) for (let n = 1; !id || usados.has(id); n++) id = `${def.id.split('-')[1]}${n}`;
    if (usados.has(id)) recusar(`id "${id}" repetido em ${rotulo}.`);
    usados.add(id);
    // Parâmetros soltos no item (R=330 ao lado de "peca") também valem.
    const soltos = Object.fromEntries(Object.entries(item).filter(([k]) => !RESERVADOS.includes(k) && k !== 'tipo'));
    const cor = item.cor && /^#([a-f0-9]{3}){1,2}$/i.test(item.cor) ? item.cor : undefined;
    return {
      id,
      def,
      nome: item.nome ? String(item.nome).slice(0, 60) : undefined,
      cor,
      giro: Number(item.giro) || 0,
      tamanho: Number(item.tamanho) || undefined,
      params: valores(def, { ...soltos, ...item.params }),
    };
  });
}

const pecaDaMontagem = (i, x, y, extra = {}) => ({
  id: i.id,
  peca: i.def.id,
  x: redondo(x),
  y: redondo(y),
  ...(i.nome && { nome: i.nome }),
  ...(i.cor && { cor: i.cor }),
  ...(i.giro && { giro: i.giro }),
  ...(i.tamanho && { tamanho: i.tamanho }),
  ...(Object.keys(i.params).length && { params: i.params }),
  ...extra,
});

function lerVista(v, padrao) {
  const r = { ...padrao };
  for (const [k, min, max] of [
    ['giro', -360, 360],
    ['inclinacao', -360, 360],
    ['zoom', 20, 400],
    ['panX', -3, 3],
    ['panY', -3, 3],
  ])
    if (v?.[k] != null && Number.isFinite(+v[k])) r[k] = Math.min(max, Math.max(min, +v[k]));
  return r;
}

function lerEtapa(e, pecas, vista) {
  if (typeof e === 'string') e = { nome: e };
  if (!e?.nome) recusar('Cada etapa precisa de "nome".');
  const porId = new Map(pecas.map((p) => [p.id, p]));
  const achar = (id) =>
    porId.get(String(id)) ?? recusar(`Etapa "${e.nome}": não há peça "${id}". Peças: ${[...porId.keys()].join(', ')}.`);
  const params = Object.fromEntries(
    Object.entries(e.params ?? {}).map(([id, v]) => [achar(id).id, valores(items.get(achar(id).peca), v)]),
  );
  const foco = [e.foco ?? []].flat().map((id) => achar(id).id);
  return {
    nome: String(e.nome).slice(0, 60),
    vista: lerVista(e.vista, vista),
    ...(Object.keys(params).length && { params }),
    ...(e.nota && { nota: String(e.nota).slice(0, 400) }),
    ...(e.destaque && { destaque: String(e.destaque).slice(0, 80) }),
    ...(foco.length && { foco }),
  };
}

const pino = (id, texto, z, cor = '#4053bb') => ({
  tipo: 'pin',
  texto: String(texto).slice(0, 160),
  ancoras: [{ peca: id, ponto: [0, 0, redondo(z)] }],
  dx: 0,
  dy: -46,
  cor,
});

/** Confere como o editor: esquema e regras do bloco, depois cada peça é construída como na tela. */
function conferirCena(dados) {
  if (dados.montagem && !dados.estudio) roteiroDidatico(dados.montagem);
  const erro = validarDadosCena3d(dados);
  if (erro) recusar(erro);
  if (!dados.montagem) return;
  const motor = motorDeMontagem(dados.montagem);
  for (const o of motor.objetos) items.get(o.fixture).build(makeKit(new T.Group()), { ...defaultsOf(items.get(o.fixture)), ...o.params }, o);
}

// ---------- Circuito ----------
/** Peças da montagem como o solver as vê, com os valores de uma etapa. */
function pecasEletricas(pecas, etapa) {
  return pecas.flatMap((p) => {
    const def = items.get(p.peca);
    if (!def.circuit || p.oculta) return [];
    const params = { ...p.params, ...etapa?.params?.[p.id] };
    const o = { ...makeItem(p.peca, { x: p.x, y: p.y, turn: p.giro, size: p.tamanho, params }), id: p.id };
    const v = { ...defaultsOf(def), ...params };
    const b = buildPiece(p.id, def, v, o, objectMatrix(o, {}).matrix);
    return b ? [b] : [];
  });
}

const si = (x, u) => {
  if (Math.abs(x) < 1e-9) return `0 ${u}`;
  const [f, p] = [
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
  ].find(([f]) => Math.abs(x) >= f) ?? [1e-9, 'n'];
  return `${Number((x / f).toPrecision(3)).toLocaleString('pt-BR')} ${p}${u}`;
};

/** Resolve o circuito e recusa o que um professor não pode mostrar: curto, peça queimada ou circuito aberto. */
function resolver(pecas, etapa) {
  const onde = etapa ? ` na etapa "${etapa.nome}"` : '';
  const lista = pecasEletricas(pecas, etapa);
  const sim = createSim();
  sim.load(lista);
  if (sim.error) recusar(`O circuito não monta${onde}: ${sim.error}`);
  if (!sim.circuit) recusar('O circuito não tem elementos elétricos.');
  const elementos = sim.netlist.elements;
  const nomes = new Map(pecas.map((p) => [p.id, p.nome || p.id]));
  const digital = elementos.some((e) => ['TIMER555', 'GATE', 'FF', 'COUNTER', 'MCU'].includes(e.type));
  const reativo = elementos.some((e) => ['C', 'L'].includes(e.type));
  const medidas = new Map(elementos.map((e) => [e.key, { i2: 0, v2: 0, tensao: 0 }]));
  const somar = (parte) => {
    for (const e of elementos) {
      const m = medidas.get(e.key),
        i = sim.circuit.current(e.key),
        v = sim.circuit.voltage(e.nodes[0]) - sim.circuit.voltage(e.nodes[1] ?? e.nodes[0]);
      m.i2 += i * i * parte;
      m.v2 += v * v * parte;
      m.excesso = (m.excesso ?? 0) + sim.circuit.stress(e.key) * parte;
    }
  };
  if (!sim.fmax && !digital) {
    sim.dc();
    somar(1);
  } else {
    const total = sim.fmax ? 10 / sim.fmax : 2;
    for (let n = 0; n < 1000; n++) {
      sim.advance(total / 1000);
      if (sim.error) recusar(`O circuito não monta${onde}: ${sim.error}`);
      if (n >= 500) somar(1 / 500);
    }
  }
  const queimadas = new Set(Object.keys(sim.circuit.burnt()).map((k) => k.split(':')[0]));
  for (const e of elementos) {
    const [id] = e.key.split(':');
    const m = medidas.get(e.key);
    if (e.type === 'V' && e.imax && Math.sqrt(m.i2) >= 0.98 * e.imax)
      recusar(
        `Curto ou sobrecarga${onde}: ${nomes.get(id)} no limite de ${si(e.imax, 'A')}. Confira as ligações e ponha resistência em série.`,
      );
    if (m.excesso > 1.05) queimadas.add(id);
  }
  if (queimadas.size)
    recusar(
      `Peça queimaria${onde}: ${[...queimadas].map((id) => nomes.get(id)).join(', ')}. Reduza a tensão ou ponha/aumente o resistor em série.`,
    );
  if (!elementos.some((e) => ['V', 'I', 'MCU'].includes(e.type)))
    recusar('O circuito não tem fonte. Acrescente elx-fonte, elx-pilhas, elx-bateria9 ou elx-gerador e ligue-a.');
  const chaveado = reativo || digital || elementos.some((e) => ['SW', 'Q', 'M', 'OPAMP', 'D'].includes(e.type));
  const fontes = elementos.filter((e) => e.type === 'V' || e.type === 'I');
  if (!chaveado && fontes.length && fontes.every((e) => Math.sqrt(medidas.get(e.key).i2) < 1e-7))
    recusar(`Circuito aberto${onde}: a fonte não fornece corrente. A ligação precisa sair do + e voltar ao −.`);
  const linhas = pecas.flatMap((p) => {
    if (p.peca === 'elx-fio' || p.peca === 'elx-protoboard') return [];
    const e = elementos.find((x) => x.key.startsWith(p.id + ':'));
    if (!e) return [];
    const m = medidas.get(e.key);
    // Em peça de três ou mais terminais o primeiro elemento é interno: só a corrente diz algo.
    const tensao = Object.keys(lista.find((x) => x.id === p.id).terminals).length === 2 ? `${si(Math.sqrt(m.v2), 'V')} ` : '';
    return [`${nomes.get(p.id)} ${tensao}${si(Math.sqrt(m.i2), 'A')}`];
  });
  return (sim.fmax ? 'eficaz: ' : '') + linhas.join('; ');
}

const APELIDOS = {
  '+': ['pos', 'vcc', 'mais', 'a'],
  '-': ['neg', 'gnd', 'menos', 'com', 'k', 'b'],
  positivo: ['pos', 'vcc', 'mais', 'a'],
  negativo: ['neg', 'gnd', 'menos', 'com', 'k', 'b'],
  anodo: ['a'],
  catodo: ['k'],
  1: [0],
  2: [1],
};

function lerLigacoes(ligacoes, itens, terminais) {
  if (!Array.isArray(ligacoes) || !ligacoes.length)
    recusar('Informe ligacoes: cada texto é um nó, como ["fonte.pos r1.a", "r1.b led1.a", "led1.k fonte.neg"].');
  const pai = new Map();
  const raiz = (x) => (pai.get(x) === x ? x : raiz(pai.get(x)));
  for (const grupo of ligacoes) {
    const partes = [grupo].flat().flatMap((g) => String(g).split(/[\s,;=>]+|—|–|\s-\s/)).filter((s) => s && s !== '-');
    if (partes.length < 2) recusar(`Ligação "${grupo}" precisa de dois terminais, como "r1.b led1.a".`);
    const rotulos = partes.map((s) => {
      const corte = s.indexOf('.');
      const id = s.slice(0, corte < 0 ? s.length : corte).toLowerCase(),
        nome = corte < 0 ? '' : s.slice(corte + 1);
      const t = terminais.get(id);
      if (!t) recusar(`Ligação "${s}": não há componente "${id}". Ids: ${itens.map((i) => i.id).join(', ')}.`);
      const chave = plain(nome);
      const achado =
        t.find((x) => x === nome) ??
        t.find((x) => plain(x) === chave) ??
        (APELIDOS[chave] ?? []).map((a) => (typeof a === 'number' ? t[a] : t.find((x) => x === a))).find(Boolean);
      if (!achado) recusar(`Ligação "${s}": ${id} tem os terminais ${t.slice(0, 24).join(', ')}.`);
      return `${id}.${achado}`;
    });
    for (const r of rotulos) if (!pai.has(r)) pai.set(r, r);
    for (const r of rotulos.slice(1)) pai.set(raiz(r), raiz(rotulos[0]));
  }
  const nos = new Map();
  for (const r of pai.keys()) nos.set(raiz(r), [...(nos.get(raiz(r)) ?? []), r]);
  return [...nos.values()].filter((n) => n.length > 1);
}

// A topologia vem do leitor do editor. O posicionamento e a conferência dos nós
// continuam no mesmo caminho dos circuitos montados por componentes.
function circuitikz({ codigo, titulo, protoboard }) {
  const { pecas, nos, erros, avisos } = lerCircuitikz(codigo);
  const localizar = (a) => `linha ${a.linha}, coluna ${a.coluna}: ${a.mensagem}`;
  const rever = [...erros, ...avisos.filter((a) => !['troca', 'curto-demais'].includes(a.codigo))];
  if (rever.length) recusar('Revise o Circuitikz antes de montar. ' + rever.slice(0, 4).map(localizar).join('\n'));
  const ids = new Map(pecas.map(({ id }) => [id, simples(id).replace(/ /g, '-')]));
  const componentes = pecas.map(({ id, peca, params }) => ({ id: ids.get(id), nome: id, peca, params }));
  const ligacoes = nos.map(({ terminais }) =>
    terminais.map((t) => {
      const ponto = t.lastIndexOf('.');
      return ids.get(t.slice(0, ponto)) + t.slice(ponto);
    }),
  );
  const saida = circuito({ componentes, ligacoes, titulo, protoboard });
  saida.resumo += '\nNós: ' + ligacoes.map((grupo) => grupo.join(' = ')).join(' | ');
  if (avisos.length) saida.resumo += '\n' + avisos.map(localizar).join('\n');
  return saida;
}

// A placa é vista quase de cima. O mostrador, quase de frente. Compensa a
// perspectiva da câmera de referência (motor/enquadramento.ts) ao trocar de alvo.
function aproximar(x, y, z, inclinacao, zoom) {
  const a = (inclinacao * Math.PI) / 180;
  const escala = (0.825 * zoom) / 100;
  const fator = escala / (1 - ((z * Math.cos(a) - y * Math.sin(a)) * escala) / 2200);
  return {
    giro: 0, inclinacao, zoom,
    panX: redondo((-x * fator) / 678),
    panY: redondo(((y * Math.cos(a) + z * Math.sin(a)) * fator - 64) / 638),
  };
}

// O modelo pode escolher o que explicar, mas a aproximação não depende dele.
// Fios, bancadas e suportes não contam como instrumentos.
function roteiroDidatico(montagem) {
  const { pecas, etapas } = montagem;
  const alvos = pecas.filter((p) => {
    const def = items.get(p.peca);
    return def && !def.board && !def.locked && !p.oculta && !['elx-fio', 'elx-juncao', 'elx-terra'].includes(p.peca);
  });
  if (alvos.length < 2 || !etapas.length) return false;
  const nome = (p) => p.nome || items.get(p.peca).name || p.id;
  const alvo = (e) => alvos.find((p) => e.foco?.includes(p.id) || e.params?.[p.id]);
  let mudou = false;
  const zooms = etapas.map((e) => e.vista.zoom);
  const comparacao = etapas.length > 1 && etapas.some((e) => e.foco?.length > 1 && e.vista.zoom >= 125);
  if (!comparacao && (Math.max(...zooms) < 125 || Math.max(...zooms) < Math.min(...zooms) * 1.18)) {
    // Preservar a sequência dos parâmetros, inclusive quando há só uma vista.
    const existente = etapas.find((e) => alvo(e) && e !== etapas[0]);
    const p = (existente && alvo(existente)) || alvos.find((x) => x.peca === 'opt-lente' || x.peca === 'opt-espelho')
      || alvos.find((x) => !items.get(x.peca).bench) || alvos[0];
    const caixaAlvo = caixa(items.get(p.peca), p.params || {}, p.giro, p.tamanho);
    const { x0, x1, y0, y1, z1 } = caixaAlvo;
    const zoom = Math.max(140, Math.min(310, Math.floor(41000 / Math.max(x1 - x0, y1 - y0, z1, 1))));
    const anterior = etapas.at(-1).vista.zoom;
    const escala = Math.abs(zoom - anterior) < 30 ? zoom + 60 : zoom;
    const vista = lerVista(aproximar(p.x + (x0 + x1) / 2, p.y + (y0 + y1) / 2, (p.altura || 0) + z1 / 2, 36, escala), {});
    if (existente && existente.vista.zoom === 100) existente.vista = vista;
    else {
      if (etapas.length >= 40) recusar('Reserve uma etapa para a aproximação ou varie o zoom nas etapas existentes.');
      const ultima = etapas.at(-1);
      etapas.push({ nome: nome(p).slice(0, 60), vista, foco: [p.id], ...(ultima.params && { params: ultima.params }) });
    }
    mudou = true;
  }
  for (const e of etapas) {
    if (e.nota?.trim()) continue;
    const p = alvo(e);
    if (p) e.nota = 'Observe ' + nome(p) + '. Qual é a função dessa peça no conjunto?';
    else if (e.nome === 'Conexões na placa') e.nota = 'Siga os fios e identifique quais terminais compartilham a mesma tira.';
    else if (e.nome.startsWith('Escala do ')) e.nota = 'Leia a escala e registre a posição do ponteiro com a unidade indicada.';
    else if (e.nome === 'Circuito montado') e.nota = 'Trace o caminho da corrente da fonte até o retorno.';
    else e.nota = 'Localize ' + nome(alvos[0]) + ' e ' + nome(alvos[1]) + '. Como essas peças interagem?';
    mudou = true;
  }
  return mudou;
}

function vistasDoCircuito(pecas, caixas, fora, tamanho) {
  const geral = { nome: 'Circuito montado', vista: { giro: 0, inclinacao: 40, zoom: 100 } };
  const leituras = pecas.flatMap((p) => {
    if (p.peca === 'elx-osciloscopio')
      return [{ nome: 'Osciloscópio', vista: aproximar(p.x - 62, p.y - 28, 122, 70, 220),
        nota: 'Compare os canais. Qual é o intervalo de tempo entre dois picos consecutivos?' }];
    if (p.peca === 'elx-multimetro')
      return [{ nome: 'Multímetro', vista: aproximar(p.x, p.y - 33, 180, 73, 290),
        nota: 'Confira a unidade do visor antes de registrar a leitura.' }];
    if (['elx-voltimetro', 'elx-amperimetro'].includes(p.peca))
      return [{ nome: 'Escala do ' + (p.peca === 'elx-voltimetro' ? 'voltímetro' : 'amperímetro'),
        vista: aproximar(p.x, p.y - 25, 72, 68, 335) }];
    return [];
  });
  if (!tamanho) return [...leituras, geral];
  const bancada = new Set(fora.map((i) => i.id));
  const componentes = pecas.filter((p) => caixas.has(p.id) && !bancada.has(p.id));
  if (!componentes.length) return [...leituras, geral];
  // O halo luminoso do LED ultrapassa as pernas. Enquadrar só o corpo e os terminais.
  const limite = (p) => p.peca === 'elx-led' ? { x0: -50, x1: 50, y0: -16, y1: 16 } : caixas.get(p.id);
  const extremos = (eixo) => [
    Math.min(...componentes.map((p) => p[eixo] + limite(p)[eixo + '0'])),
    Math.max(...componentes.map((p) => p[eixo] + limite(p)[eixo + '1'])),
  ];
  const [x0, x1] = extremos('x');
  const [y0, y1] = extremos('y');
  const zoom = Math.floor(Math.min(350, 69000 / (x1 - x0 + 25), 38500 / (y1 - y0 + 60)));
  if (zoom <= 115) return [...leituras, geral];
  const placa = { nome: 'Conexões na placa', vista: aproximar((x0 + x1) / 2, (y0 + y1) / 2, 16, 17, zoom) };
  return [placa, ...leituras, geral];
}

function circuito(p) {
  const itens = lerItens(p.componentes, 'componentes', 'elx-');
  for (const i of itens) {
    if (['elx-fio', 'elx-protoboard'].includes(i.def.id))
      recusar('Não inclua fios nem protoboard em componentes: o harness cria os dois a partir de ligacoes.');
    if (!i.def.circuit)
      recusar(`${i.def.id} não é peça de circuito. Aqui entram peças elx-...; para as demais use cena3d_montar.`);
    i.giro = 0;
    i.tamanho = undefined;
  }
  const obj = new Map(itens.map((i) => [i.id, pecasEletricas([pecaDaMontagem(i, 0, 0)])[0]]));
  const terminais = new Map(itens.map((i) => [i.id, Object.keys(obj.get(i.id).terminals)]));
  const nos = lerLigacoes(p.ligacoes, itens, terminais);
  const ligados = new Set(nos.flat().map((r) => r.split('.')[0]));
  const soltos = itens.filter((i) => !ligados.has(i.id));
  if (soltos.length) recusar(`Sem ligação: ${soltos.map((i) => i.id).join(', ')}. Ligue ou retire.`);

  // Peça de dois terminais (fonte, resistor, LED...) com um lado solto é circuito aberto.
  const usados = new Set(nos.flat());
  for (const i of itens) {
    const t = terminais.get(i.id);
    const solto = t.length === 2 && t.find((x) => !usados.has(`${i.id}.${x}`));
    if (solto) recusar(`Circuito aberto: falta ligar ${i.id}.${solto}. A corrente precisa sair do + e voltar ao −.`);
  }

  const usarPlaca = p.protoboard !== false && p.protoboard !== 'false';
  const caixas = new Map(itens.map((i) => [i.id, caixa(i.def, i.params)]));
  let montado = null;
  for (const tamanho of usarPlaca ? ['media', 'grande'] : [null]) {
    montado = encaixar(itens, obj, caixas, tamanho);
    if (!montado.fora.some((i) => !i.def.bench && terminais.get(i.id).length <= 3)) break;
  }
  const { lugar, fora, tamanho, furos } = montado;

  // Bancada: atrás da placa, da esquerda para a direita, sem sobrepor.
  if (fora.length) {
    const vao = 40;
    const total = fora.reduce((n, i) => n + caixas.get(i.id).x1 - caixas.get(i.id).x0 + vao, -vao);
    let x = -total / 2;
    for (const i of fora) {
      const c = caixas.get(i.id);
      const px = acima(x - c.x0, 25),
        py = lugar.size ? acima(124 + vao - c.y0, 25) : 0;
      lugar.set(i.id, [px, py]);
      x = px + c.x1 + vao;
    }
  }

  const pecas = [];
  if (tamanho)
    pecas.push({ id: 'placa', peca: 'elx-protoboard', x: 0, y: 0, params: { tamanho } });
  if (itens.some((i) => i.id === 'placa' || /^fio\d+$/.test(i.id))) recusar('Os ids "placa" e "fio1" são reservados.');
  for (const i of itens) pecas.push(pecaDaMontagem(i, ...lugar.get(i.id)));

  // Fios: cada nó vira uma corrente de jumpers, da esquerda para a direita.
  const eletricas = new Map(pecasEletricas(pecas).map((e) => [e.id, e]));
  const posicao = (r) => {
    const corte = r.indexOf('.');
    return eletricas.get(r.slice(0, corte)).terminals[r.slice(corte + 1)];
  };
  const chaveDoPonto = ([x, y]) => `${Math.round(x / 6.25)},${Math.round(y / 6.25)}`;
  const ocupados = new Set([...eletricas.values()].filter((e) => !e.board).flatMap((e) => Object.values(e.terminals).map(chaveDoPonto)));
  const furoPorPonto = new Map(furos.map((f) => [chaveDoPonto(f.point), f]));
  const ponta = (r, rumo) => {
    const aqui = posicao(r),
      furo = furoPorPonto.get(chaveDoPonto(aqui));
    if (!furo) return aqui;
    const livre = furos
      .filter((f) => f.strip === furo.strip && !ocupados.has(chaveDoPonto(f.point)))
      .sort((a, b) => Math.hypot(a.point[0] - rumo[0], a.point[1] - rumo[1]) - Math.hypot(b.point[0] - rumo[0], b.point[1] - rumo[1]))[0];
    if (!livre) return aqui;
    ocupados.add(chaveDoPonto(livre.point));
    return livre.point;
  };
  const outras = ['#eeb215', '#1f57c9', '#178a4c', '#7b3fb5'];
  let fios = 0;
  nos.forEach((no, n) => {
    const nomes = no.map((r) => r.split('.')[1]);
    const cor = nomes.some((t) => ['pos', 'vcc', '5v', 'mais'].includes(t))
      ? '#d42a25'
      : nomes.some((t) => ['neg', 'gnd', 'menos', 'com'].includes(t))
        ? '#1b1d22'
        : outras[n % outras.length];
    const ordem = [...no].sort((a, b) => posicao(a)[0] - posicao(b)[0]);
    for (let k = 1; k < ordem.length; k++) {
      const de = ponta(ordem[k - 1], posicao(ordem[k])),
        para = ponta(ordem[k], de);
      const dx = redondo(para[0] - de[0]),
        dy = redondo(para[1] - de[1]);
      if (Math.abs(dx) > 900 || Math.abs(dy) > 900)
        recusar('A bancada ficou larga demais para os fios. Use menos instrumentos ou divida em duas cenas.');
      pecas.push({ id: `fio${++fios}`, peca: 'elx-fio', x: redondo(de[0]), y: redondo(de[1]), cor, params: { dx, dy } });
    }
  });

  conferirNos(pecas, nos, itens);

  const vista = { giro: 0, inclinacao: 40, zoom: 100 };
  const automaticas = vistasDoCircuito(pecas, caixas, fora, tamanho);
  const etapas = p.etapas?.length ? p.etapas.map((e) => lerEtapa(e, pecas, vista)) : automaticas;
  if (p.etapas?.length) {
    const detalhes = automaticas.slice(0, -1);
    const ultima = etapas.at(-1);
    for (const detalhe of detalhes) {
      const alvo = etapas.find((e, i) => i > 0 && e.foco?.length && !p.etapas[i]?.vista && e.vista.zoom === 100);
      if (alvo && detalhe.nome === 'Conexões na placa') alvo.vista = detalhe.vista;
      else if (!etapas.some((e) => JSON.stringify(e.vista) === JSON.stringify(detalhe.vista)))
        etapas.push({ ...detalhe, ...(ultima.params && { params: ultima.params }) });
    }
  }
  // Um movimento de câmera não muda o circuito.
  const resultados = (p.etapas?.length ? etapas : etapas.slice(-1)).map((e) => [e.nome, resolver(pecas, e)]);
  const marcas = itens.filter((i) => i.nome).map((i) => pino(i.id, i.nome, Math.min(100, caixas.get(i.id).z1)));
  const dados = { montagem: { pecas, marcas, etapas }, ...(p.titulo && { titulo: String(p.titulo).slice(0, 240) }) };
  if (p.nota) etapas[0].nota = String(p.nota).slice(0, 400);
  conferirCena(dados);
  return {
    dados,
    resumo:
      `Circuito montado e conferido (não precisa reler o bloco): ${itens.length} componentes, ${fios} fios${tamanho ? `, protoboard ${tamanho}` : ''}.\n` +
      resultados.map(([nome, r]) => `${nome}: ${r}`).join('\n'),
  };
}

/** Põe cada componente encaixável em furos próprios: tiras exclusivas e corpos sem se cruzar. */
function encaixar(itens, obj, caixas, tamanho) {
  const lugar = new Map(),
    fora = [],
    furos = [];
  if (!tamanho) return { lugar, fora: [...itens], tamanho, furos };
  const planta = boardLayout(tamanho);
  const tira = new Map(planta.links.flatMap((nomes, n) => nomes.map((nome) => [nome, n])));
  // Trilhas ficam livres: só os furos a–j recebem peças.
  furos.push(...planta.holes.filter((h) => /^[a-j]\d+$/.test(h.name)).map((h) => ({ point: [h.x, h.y, 4], strip: tira.get(h.name) })));
  const usadas = new Set(),
    corpos = [];
  const ordenados = [...furos].sort((a, b) => a.point[0] - b.point[0] || b.point[1] - a.point[1]);
  for (const i of itens) {
    const pontos = Object.values(obj.get(i.id).terminals);
    if (i.def.bench || !pontos.length) {
      fora.push(i);
      continue;
    }
    const c = caixas.get(i.id);
    let achou = false;
    for (const y of [31.25, -31.25, 0]) {
      for (const furo of ordenados) {
        if (Math.abs(furo.point[1] - pontos[0][1] - y) > 0.5) continue;
        const x = furo.point[0] - pontos[0][0];
        const corpo = { x0: x + c.x0 + 1, x1: x + c.x1 - 1, y0: y + c.y0 + 1, y1: y + c.y1 - 1 };
        if (corpos.some((o) => cruzam(o, corpo))) continue;
        const movidos = pontos.map(([px, py, pz]) => [px + x, py + y, pz]);
        const livres = furos.filter((f) => !usadas.has(f.strip));
        const ajuste = fit(movidos, livres, { reach: 0.5, free: (h) => !usadas.has(h.strip) });
        if (!ajuste) continue;
        for (const m of movidos) usadas.add(livres.find((f) => Math.hypot(f.point[0] - m[0], f.point[1] - m[1]) < 1).strip);
        corpos.push(corpo);
        lugar.set(i.id, [x, y]);
        achou = true;
        break;
      }
      if (achou) break;
    }
    if (!achou) fora.push(i);
  }
  return { lugar, fora, tamanho, furos };
}

/** O que o netlist do site liga tem de ser exatamente o que foi pedido: nada a mais, nada a menos. */
function conferirNos(pecas, nos, itens) {
  const { nets } = connect(pecasEletricas(pecas));
  // Jumper é um elemento (0,01 Ω), não uma união de nós: para conferir, as duas pontas contam como uma só.
  const pai = new Map();
  const raiz = (n) => (pai.has(n) ? raiz(pai.get(n)) : n);
  for (const f of pecas.filter((p) => p.peca === 'elx-fio')) {
    const [a, b] = [raiz(nets[`${f.id}.a`]), raiz(nets[`${f.id}.b`])];
    if (a !== b) pai.set(a, b);
  }
  for (const rotulo of Object.keys(nets)) nets[rotulo] = raiz(nets[rotulo]);
  const meus = new Set(itens.map((i) => i.id));
  const pedido = new Map(nos.flatMap((no, n) => no.map((r) => [r, n])));
  const visto = new Map();
  for (const [rotulo, net] of Object.entries(nets)) {
    if (!meus.has(rotulo.slice(0, rotulo.indexOf('.')))) continue;
    const grupo = pedido.get(rotulo) ?? rotulo;
    const antes = visto.get(net);
    if (antes && antes.grupo !== grupo && antes.peca !== rotulo.split('.')[0])
      recusar(`A montagem uniu ${antes.rotulo} e ${rotulo} sem ligação pedida. Mude a ordem dos componentes ou use protoboard=false.`);
    if (!antes) visto.set(net, { grupo, rotulo, peca: rotulo.split('.')[0] });
  }
  for (const no of nos)
    if (new Set(no.map((r) => nets[r])).size !== 1) recusar(`A ligação ${no.join(' ')} não fechou na montagem.`);
}

// ---------- Montagem livre ----------
const ARRANJOS = ['linha', 'grade', 'circulo', 'pilha'];

function posicionar(itens, arranjo) {
  const vao = 40;
  const caixas = itens.map((i) => caixa(i.def, i.params, i.giro, i.tamanho));
  const meio = (c) => [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
  const larg = (c) => c.x1 - c.x0,
    prof = (c) => c.y1 - c.y0;
  const todos = itens.map((_, n) => n);
  if (arranjo === 'pilha') {
    let z = 0;
    return caixas.map((c) => {
      const r = { x: -meio(c)[0], y: -meio(c)[1], altura: z, c };
      z += c.z1 + 8;
      return r;
    });
  }
  if (arranjo === 'linha') {
    const total = todos.reduce((n, k) => n + larg(caixas[k]) + vao, -vao);
    if (total <= 1180) {
      let x = -total / 2;
      // y = 0 para todos: numa bancada óptica a luz precisa passar pelo eixo de cada peça.
      return caixas.map((c) => {
        const r = { x: x - c.x0, y: 0, c };
        x += larg(c) + vao;
        return r;
      });
    }
    arranjo = 'grade';
  }
  const cx = Math.max(...caixas.map(larg)) + vao,
    cy = Math.max(...caixas.map(prof)) + vao;
  if (arranjo === 'circulo' && itens.length > 2) {
    const raio = Math.hypot(cx, cy) / (2 * Math.sin(Math.PI / itens.length));
    return caixas.map((c, n) => {
      const a = Math.PI - (2 * Math.PI * n) / itens.length;
      return { x: raio * Math.cos(a) - meio(c)[0], y: raio * Math.sin(a) - meio(c)[1], c };
    });
  }
  const colunas = Math.max(1, Math.min(itens.length, Math.ceil(Math.sqrt((itens.length * cy) / cx))));
  const linhas = Math.ceil(itens.length / colunas);
  return caixas.map((c, n) => ({
    x: ((n % colunas) - (colunas - 1) / 2) * cx - meio(c)[0],
    y: ((linhas - 1) / 2 - Math.floor(n / colunas)) * cy - meio(c)[1],
    c,
  }));
}

function luz(pecas) {
  const colocados = [];
  for (const p of pecas) {
    const def = items.get(p.peca);
    if (!def.optics) continue;
    const o = { ...makeItem(p.peca, { x: p.x, y: p.y, lift: p.altura, turn: p.giro, size: p.tamanho, params: p.params }), id: p.id };
    const { matrix, scale } = objectMatrix(o, {});
    for (const el of def.optics({ ...defaultsOf(def), ...p.params }, o) || []) {
      const q = place(el, matrix, scale);
      q.object = p.id;
      q.element ??= el.id;
      colocados.push(q);
    }
  }
  if (!colocados.length) return '';
  const chegou = [...new Set(trace(colocados, {}).hits.map((h) => h.object))];
  return chegou.length
    ? `\nA luz chega em: ${chegou.join(', ')}.`
    : '\nAtenção: a luz não chega a nenhuma peça. Ponha a fonte primeiro e use arranjo="linha".';
}

// Área livre do palco de referência (motor/enquadramento.ts), com folga para blocos estreitos.
const PALCO = { largura: 620, altura: 360, escala: 0.825 };
const TAMANHO_MAXIMO = 500;

/** Uma peça sozinha é ampliada até ocupar o palco em todas as etapas. O zoom 100 passa a mostrá-la inteira. */
function ampliarPecaUnica(item, etapas, vista) {
  const atual = item.tamanho ?? item.def.size ?? 80;
  const q = orientacao([0, vista.giro, vista.inclinacao, 100, 0, 0, 0, 0]);
  let fator = Infinity;
  for (const e of [{}, ...etapas]) {
    const params = { ...item.params, ...valores(item.def, e?.params?.[item.id] ?? {}) };
    const c = caixa(item.def, params, item.giro, atual);
    const pontos = [c.x0, c.x1].flatMap((x) => [c.y0, c.y1].flatMap((y) => [0, c.z1].map((z) => new T.Vector3(x, y, z).applyQuaternion(q))));
    const vao = (eixo) => Math.max(...pontos.map((v) => v[eixo])) - Math.min(...pontos.map((v) => v[eixo]));
    fator = Math.min(fator, PALCO.largura / (vao('x') * PALCO.escala), PALCO.altura / (vao('y') * PALCO.escala));
  }
  if (Number.isFinite(fator) && fator > 1.1) item.tamanho = Math.min(TAMANHO_MAXIMO, Math.floor(atual * fator));
}

function montar(p) {
  if (p.cena) {
    const cena = cenas.get(String(p.cena).trim()) ?? recusar(`Cena pronta "${p.cena}" não existe. Use cena3d_catalogo.`);
    const titulo = p.titulo ? { titulo: String(p.titulo).slice(0, 240) } : {};
    let dados = { cena: cena.id, ...titulo };
    if (p.experimento) {
      // A abertura fica sem o selo do catálogo, que costuma trazer o resultado antes da observação.
      const montagem = montagemDeCena(cena);
      const { destaque: _, ...abertura } = montagem.etapas[0];
      const proprias = (p.etapas ?? []).map((e) => {
        const lida = lerEtapa(e, montagem.pecas, abertura.vista);
        const params = { ...abertura.params };
        for (const [id, v] of Object.entries(lida.params ?? {})) params[id] = { ...params[id], ...v };
        return { ...lida, ...(Object.keys(params).length && { params }) };
      });
      // Com etapas do agente, as do catálogo saem: elas narram o resultado.
      montagem.etapas = [abertura, ...(proprias.length ? proprias : montagem.etapas.slice(1))];
      // Rótulos também entregam a resposta: nenhum na abertura. Os índices do catálogo não valem para etapas novas.
      const seguintes = montagem.etapas.map((_, i) => i).slice(1);
      montagem.marcas = (montagem.marcas ?? []).flatMap((m) => {
        if (proprias.length) return m.tipo === 'pin' || m.etapas ? [] : [m];
        if (m.tipo !== 'pin') return [m];
        const etapas = (m.etapas ?? seguintes).filter((i) => i > 0);
        return etapas.length ? [{ ...m, etapas }] : [];
      });
      dados = { montagem, ...titulo };
    } else if (p.etapas?.length) {
      const montagem = montagemDeCena(cena);
      const vista = montagem.etapas.at(-1).vista;
      montagem.etapas.push(...p.etapas.map((e) => lerEtapa(e, montagem.pecas, vista)));
      dados = { montagem, ...titulo };
    }
    const copia = montagemDeCena(cena);
    if (!dados.montagem && (roteiroDidatico(copia) || p.nota)) dados.montagem = copia;
    if (p.nota) dados.montagem.etapas[0].nota = String(p.nota).slice(0, 400);
    conferirCena(dados);
    return {
      dados,
      resumo: `Cena pronta ${cena.id} (${cena.name}). Etapas: ${(dados.montagem ?? copia).etapas.map((e) => e.nome).join('; ')}. Peças: ${copia.pecas
        .filter((x) => x.peca !== 'elx-fio')
        .slice(0, 12)
        .map((x) => `${x.id}=${x.peca}`)
        .join(', ')}.`,
    };
  }
  const itens = lerItens(p.pecas, 'pecas');
  // Fonte e componentes lado a lado sem fios parecem um circuito e não são.
  const eletricos = itens.filter((i) => i.def.circuit && !i.def.board);
  const fontes = eletricos.filter((i) =>
    pecasEletricas([pecaDaMontagem(i, 0, 0)])[0]?.elements.some((e) => ['V', 'I', 'MCU'].includes(e.type)),
  );
  if (fontes.length && eletricos.length > 1)
    recusar(
      'Isso é um circuito: use cena3d_circuito com componentes e ligacoes (um texto por nó, como "f.pos r1.a"), para sair com protoboard e fios.',
    );
  const optica = itens.some((i) => i.def.optics);
  const arranjo = p.arranjo ? simples(p.arranjo) : itens.length > 6 && !optica ? 'grade' : 'linha';
  if (!ARRANJOS.includes(arranjo)) recusar(`arranjo "${p.arranjo}" não existe. Use: ${ARRANJOS.join(', ')}.`);
  // Bancadas e placas de base ficam no centro, sob as outras.
  const base = itens.filter((i) => i.def.board || i.def.locked);
  const soltas = itens.filter((i) => !base.includes(i));
  const vista = optica ? { giro: 0, inclinacao: 52, zoom: 100 } : { giro: -20, inclinacao: 58, zoom: 100 };
  if (soltas.length === 1 && !base.length && !optica) ampliarPecaUnica(soltas[0], p.etapas ?? [], vista);
  const lugares = posicionar(soltas, arranjo);
  if (lugares.some((l) => Math.abs(l.x) > 600 || Math.abs(l.y) > 600 || (l.altura ?? 0) > 500))
    recusar('Peças demais para uma cena sem sobreposição. Divida em dois slides.');
  const alturaDe = new Map(soltas.map((i, n) => [i.id, lugares[n].c.z1]));
  const pecas = [
    ...base.map((i) => pecaDaMontagem(i, 0, 0)),
    ...soltas.map((i, n) => pecaDaMontagem(i, lugares[n].x, lugares[n].y, lugares[n].altura ? { altura: redondo(lugares[n].altura) } : {})),
  ];
  const porId = new Map(pecas.map((x) => [x.id, x]));
  const marcas = itens.filter((i) => i.nome).map((i) => pino(i.id, i.nome, alturaDe.get(i.id) ?? 0));
  for (const f of p.fluxos ?? []) {
    const texto = typeof f === 'string' ? f.split(/\s*(?:->|>|→)\s*/) : [f.de, f.para];
    const [de, para] = texto.map(
      (id) => porId.get(String(id).trim()) ?? recusar(`Fluxo: não há peça "${id}". Ids: ${[...porId.keys()].join(', ')}.`),
    );
    if (de === para) recusar('Um fluxo precisa de duas peças diferentes.');
    if (items.get(de.peca).circuit && items.get(para.peca).circuit)
      recusar('Ligação elétrica se faz com cena3d_circuito, não com fluxos.');
    marcas.push({
      tipo: 'fluxo',
      ancoras: [de, para].map((x) => ({ peca: x.id, ponto: [0, 0, redondo((alturaDe.get(x.id) ?? 40) / 2)] })),
      cor: '#4053bb',
      efeito: f.efeito ?? 'particulas',
      largura: 30,
      densidade: 60,
      velocidade: 4,
      idaEVolta: !!f.idaEVolta,
    });
  }
  const etapas = (p.etapas?.length ? p.etapas : [{ nome: 'Visão geral' }]).map((e) => lerEtapa(e, pecas, vista));
  if (p.nota) etapas[0].nota = String(p.nota).slice(0, 400);
  const dados = { montagem: { pecas, marcas, etapas }, ...(p.titulo && { titulo: String(p.titulo).slice(0, 240) }) };
  conferirCena(dados);
  return {
    dados,
    resumo: `Cena montada (${arranjo}): ${pecas.map((x) => `${x.id}=${x.peca}`).join(', ')}.${luz(pecas)}`,
  };
}

function etapa(p) {
  const atual = p.dados;
  if (atual.estudio) recusar('Essa cena foi feita no estúdio 3D; as etapas dela só mudam no editor.');
  let montagem = atual.montagem;
  if (!montagem) {
    const cena = cenas.get(atual.cena) ?? recusar('O bloco não tem cena. Monte com cena3d_montar ou cena3d_circuito.');
    montagem = montagemDeCena(cena);
  }
  const igual = montagem.etapas.findIndex((e) => simples(e.nome) === simples(p.etapa?.nome));
  const antiga = montagem.etapas[igual];
  const nova = lerEtapa(p.etapa, montagem.pecas, (antiga ?? montagem.etapas.at(-1)).vista);
  if (antiga) montagem.etapas[igual] = { ...antiga, ...nova };
  else montagem.etapas.push(nova);
  const eletrico = montagem.pecas.some((x) => x.peca === 'elx-fio');
  const medido = eletrico && nova.params ? `\n${resolver(montagem.pecas, montagem.etapas[igual < 0 ? montagem.etapas.length - 1 : igual])}` : '';
  const dados = { ...atual, montagem };
  conferirCena(dados);
  return {
    dados,
    resumo: `Etapa "${nova.nome}" ${antiga ? 'atualizada' : 'criada'}. Etapas: ${montagem.etapas.map((e) => e.nome).join('; ')}.${medido}`,
  };
}

// O caminho genérico de adicionar_bloco consulta só uma vez as cenas de cada disciplina.
function roteiros({ prefixo }) {
  const ajustes = {};
  for (const [id, cena] of cenas) {
    if (!id.startsWith(prefixo + '-')) continue;
    const montagem = montagemDeCena(cena);
    if (roteiroDidatico(montagem)) ajustes[id] = montagem;
  }
  return { ajustes };
}

function orientar({ dados }) {
  conferirCena(dados);
  return { dados };
}

const ACOES = { roteiros, orientar, catalogo: (p) => ({ resumo: catalogo(p) }), circuito, circuitikz, montar, etapa };

let entrada = '';
for await (const parte of process.stdin) entrada += parte;
const { acao, ...pedido } = JSON.parse(entrada);
try {
  process.stdout.write(JSON.stringify(ACOES[acao](pedido)));
} catch (e) {
  process.stdout.write(JSON.stringify({ erro: e instanceof Recusa ? e.message : `Não foi possível montar a cena: ${e.message}` }));
}
