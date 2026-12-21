const AZUL = '#4053bb';

/** Etiqueta pintada na própria folha: acompanha a camada quando ela se afasta das outras. */
const etiqueta = (texto, cor = '#172338') => [
  { tipo: 'retangulo', x: 14, y: 336, w: 220, h: 50, cor, opacidade: 78 },
  { tipo: 'texto', x: 26, y: 342, w: 196, h: 38, cor: '#ffffff', texto },
];

const terreno = {
  id: 'for-cena-terreno-camadas',
  name: 'Terreno em camadas',
  hint: 'Superfície, aquífero e rocha',
  build({ part, step }) {
    const camada = (name, fundo, lift) =>
      part('for-camada', {
        name,
        lift,
        params: { largura: 260, comprimento: 260, espessura: 14, fundo },
        desenho: etiqueta(name),
      });
    const rocha = camada('Rocha', 'rocha', 0);
    const aquifero = camada('Aquífero', 'agua', 14);
    const superficie = camada('Superfície', 'relevo', 28);
    const vista = { turn: -30, tilt: 52, zoom: 165 };
    const afastada = { turn: -30, tilt: 60, zoom: 100, pan: [0, 0.02] };
    const separar = [
      [superficie, { elevacao: 190 }],
      [aquifero, { elevacao: 95 }],
      [rocha, { elevacao: 0 }],
    ];
    step('Montado', vista, [], {
      badge: 'Três camadas, uma sobre a outra',
      note: 'O terreno que vemos é só a camada de cima. Embaixo dela há água e, mais fundo, rocha.',
    });
    step('Afastadas', afastada, separar, {
      badge: 'Superfície · aquífero · rocha',
      note: 'Afastadas, as camadas aparecem inteiras: de cima para baixo, o solo, a água guardada e a rocha firme.',
    });
    step('O aquífero', afastada, separar, {
      focus: [aquifero],
      badge: 'A água da chuva se guarda aqui',
      note: 'A chuva atravessa o solo e fica entre os grãos da rocha porosa. É dali que sai a água dos poços.',
    });
  },
};

const NIVEIS = [
  ['01', 'Dados brutos', '#08886f', 200],
  ['02', 'Processamento', '#0098bc', 156],
  ['03', 'Análise', '#3f68e9', 112],
  ['04', 'Decisão', '#754ae0', 68],
];
const ESPACO = 84;

const nivel = (numero, nome) => [
  { tipo: 'texto', x: 20, y: 270, w: 360, h: 80, cor: '#ffffff', texto: `${numero} ${nome}` },
];

const piramide = {
  id: 'for-cena-piramide-dados',
  name: 'Pirâmide de dados',
  hint: 'Quatro níveis ligados por fluxos',
  build({ part, flow, step }) {
    const [brutos, processamento, analise, decisao] = NIVEIS.map(([numero, nome, cor, lado], i) =>
      part('for-camada', {
        name: nome,
        color: cor,
        lift: i * ESPACO,
        params: { largura: lado, comprimento: lado, espessura: 6, fundo: 'cor' },
        desenho: nivel(numero, nome),
      }),
    );
    const subir = (de, para) =>
      flow([de, [0, 0, 6]], [para, [0, 0, 0]], { efeito: 'particulas', largura: 44, cor: '#eb4c26' });
    subir(brutos, processamento);
    subir(processamento, analise);
    subir(analise, decisao);
    step('Os quatro níveis', { turn: -35, tilt: 60, zoom: 125, pan: [0, 0.05] }, [], {
      badge: 'Do dado à decisão',
      note: 'Cada nível usa o que vem do nível de baixo. Quanto mais alto, menos itens e mais valor.',
    });
    step('Dos dados à informação', { turn: -35, tilt: 60, zoom: 125, pan: [0, 0.05] }, [], {
      focus: [brutos, processamento],
      badge: 'Limpar e organizar',
      note: 'Os dados brutos são limpos e organizados no processamento.',
    });
    step('Da análise à decisão', { turn: -35, tilt: 60, zoom: 125, pan: [0, 0.05] }, [], {
      focus: [analise, decisao],
      badge: 'Entender e escolher',
      note: 'A análise encontra padrões. Com eles, alguém decide o que fazer.',
    });
    step('Vista de cima', { turn: 0, tilt: 8, zoom: 170 }, [], {
      badge: 'Os níveis encolhem para cima',
      note: 'De cima, os níveis formam uma pirâmide: a base é a mais larga.',
    });
  },
};

const solidos = {
  id: 'for-cena-solidos',
  name: 'Sólidos geométricos',
  hint: 'Volumes de cilindro, cone e esfera',
  build({ part, pin, step }) {
    part('for-camada', {
      name: 'Chão',
      lift: -3,
      color: '#dfe8f7',
      params: { largura: 420, comprimento: 300, espessura: 3, fundo: 'cor' },
    });
    const cilindro = part('for-cilindro', {
      x: -110,
      y: -70,
      params: { raioBase: 30, raioTopo: 30, altura: 60 },
      name: 'Cilindro',
    });
    const cone = part('for-cone', { x: 0, y: -70, params: { raio: 30, altura: 60 }, name: 'Cone' });
    const esfera = part('for-esfera', { x: 110, y: -70, params: { raio: 30 }, name: 'Esfera' });
    const cubo = part('for-cubo', {
      x: -50,
      y: 70,
      params: { largura: 50, profundidade: 50, altura: 50 },
      name: 'Cubo',
    });
    const piramide = part('for-piramide', {
      x: 50,
      y: 70,
      params: { lados: 4, raio: 35, altura: 50 },
      name: 'Pirâmide',
    });
    const geral = { turn: -12, tilt: 56, zoom: 130, pan: [0, 0.02] };
    const etiquetas = [
      ['Cilindro', cilindro, [0, 0, 0], 34],
      ['Cone', cone, [0, 0, 0], 34],
      ['Esfera', esfera, [0, 0, 0], 34],
      ['Cubo', cubo, [0, 0, 50], -50],
      ['Pirâmide', piramide, [0, 0, 50], -50],
    ];
    for (const [nome, peca, ponto, dy] of etiquetas) pin(nome, peca, ponto, [0, dy], AZUL);
    step('Cinco sólidos', geral, [], {
      badge: 'Três têm a mesma base e a mesma altura',
      note: 'Cilindro, cone e esfera têm o mesmo raio. A altura do cilindro e do cone é o diâmetro da esfera.',
    });
    step('Cone e cilindro', geral, [], {
      focus: [cilindro, cone],
      badge: 'V cone = V cilindro ÷ 3',
      note: 'Com a mesma base e a mesma altura, o cone ocupa um terço do cilindro: cabem três cones.',
    });
    step('A esfera', geral, [], {
      focus: [cilindro, esfera],
      badge: 'V esfera = 2/3 do V cilindro',
      note: 'Uma esfera de mesmo raio ocupa dois terços do cilindro que a envolve.',
    });
    step('Faces, arestas e vértices', { turn: -12, tilt: 56, zoom: 190, pan: [0, -0.06] }, [], {
      focus: [cubo, piramide],
      badge: 'V − A + F = 2',
      note: 'Cubo: 8 − 12 + 6 = 2. Pirâmide de base quadrada: 5 − 8 + 5 = 2. Vale para todo poliedro convexo.',
    });
  },
};

export default [terreno, piramide, solidos];
