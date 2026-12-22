const MATERIAIS = [
  ['matte', 'Fosco'],
  ['metal', 'Metálico'],
  ['glow', 'Luminoso'],
  ['glass', 'Vidro'],
];

/**
 * Parâmetros que toda forma sólida compartilha. `organico: false` tira o contorno orgânico (setas e texto
 * não têm superfície para ondular).
 */
function parametrosComuns({ organico = true } = {}) {
  return [
    { key: 'material', label: 'Material', value: 'matte', options: MATERIAIS },
    { key: 'opacidade', label: 'Opacidade', unit: '%', min: 5, max: 100, step: 1, value: 100 },
    ...(organico
      ? [
          {
            key: 'organico',
            label: 'Contorno orgânico (0 é o sólido exato)',
            unit: '%',
            min: 0,
            max: 100,
            step: 1,
            value: 0,
          },
          { key: 'respirar', label: 'Respirar (contorno em movimento)', value: false, when: (v) => v.organico > 0 },
        ]
      : []),
  ];
}

/** Opções do kit para o material escolhido. No vidro a opacidade reduz a transparência padrão. */
function aparencia({ material, opacidade }) {
  const fracao = opacidade / 100;
  const opacity = material === 'glass' ? (opacidade >= 100 ? 1 : 0.28 * fracao) : fracao;
  return { look: material, opacity };
}

const FREQUENCIA = 6;
/** Ondulação do mockup: a mesma função da posição normalizada, mais uma fase que anda com o tempo. */
function fatorOrganico(x, y, z, fase, quanto) {
  return (
    1 +
    quanto *
      (0.2 * Math.sin(FREQUENCIA * x + 3 * z + fase) +
        0.16 * Math.sin(FREQUENCIA * y + fase * 1.7) +
        0.13 * Math.cos(7 * z - 3 * x - fase))
  );
}

/**
 * Malha de um sólido com a base em z = 0, nítida ou orgânica. A geometria nasce centrada na origem.
 * Devolve o passo da animação quando a forma respira, senão nada.
 */
function corpo(k, geometria, cor, v, { plano = false, duplo = false } = {}) {
  const { organico = 0, respirar = false } = v;
  if (plano) geometria = geometria.toNonIndexed();
  geometria.computeBoundingBox();
  const caixa = geometria.boundingBox;
  const dimensao = Math.max(...caixa.getSize(new k.T.Vector3()).toArray()) || 1;
  const malha = k.mesh(geometria, cor, { ...aparencia(v), double: duplo });
  const posicoes = geometria.attributes.position;
  const base = posicoes.array.slice();
  const quanto = (organico / 100) * 0.7;
  const assentar = () => {
    geometria.computeBoundingBox();
    malha.position.z = -geometria.boundingBox.min.z;
  };
  function deformar(fase) {
    for (let i = 0; i < base.length; i += 3) {
      const [x, y, z] = [base[i] / dimensao, base[i + 1] / dimensao, base[i + 2] / dimensao];
      const f = fatorOrganico(x, y, z, fase, quanto);
      posicoes.setXYZ(i / 3, base[i] * f, base[i + 1] * f, base[i + 2] * f);
    }
    posicoes.needsUpdate = true;
    geometria.computeVertexNormals();
    geometria.computeBoundingSphere();
    assentar();
  }
  if (organico > 0) deformar(0);
  else {
    if (plano) geometria.computeVertexNormals();
    assentar();
  }
  return organico > 0 && respirar ? (t) => deformar(t) : undefined;
}

const SEGMENTOS = 24;
/** Mais divisões quando a forma vai ondular: com poucos vértices o contorno ficaria anguloso. */
const divisoes = (v, comum, organica) => (v.organico > 0 ? organica : comum);

export { SEGMENTOS, aparencia, corpo, divisoes, parametrosComuns };
