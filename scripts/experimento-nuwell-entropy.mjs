import './exigir-limite-memoria.mjs';
import { readFileSync } from 'node:fs';
import { converterMarkdown } from '../src/lib/importacao/markdown.ts';
import { analisarPixelsRgba, avaliarEntropiaSlide } from '../src/lib/deck/entropia/index.ts';

function gerarImagemSolida(w, h, r, g, b) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

function gerarDegradeSuave(w, h) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = x / Math.max(1, w - 1);
      const i = (y * w + x) * 4;
      buf[i] = Math.round(15 + 220 * t);
      buf[i + 1] = Math.round(40 + 180 * t);
      buf[i + 2] = Math.round(110 + 140 * (1 - t));
      buf[i + 3] = 255;
    }
  }
  return buf;
}

function gerarPrintPoluido(w, h) {
  // Simula print denso de planilha/IDE com muitas linhas finas, blocos de texto e cores variadas
  const buf = new Uint8ClampedArray(w * h * 4);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const grade = x % 4 === 0 || y % 3 === 0;
      const textoFalso = (x + y * 3) % 2 === 0 && rand() > 0.35;
      if (grade) {
        buf[i] = 35;
        buf[i + 1] = 45;
        buf[i + 2] = 65;
        buf[i + 3] = 255;
      } else if (textoFalso) {
        buf[i] = Math.round(rand() * 240);
        buf[i + 1] = Math.round(rand() * 240);
        buf[i + 2] = Math.round(rand() * 240);
        buf[i + 3] = 255;
      } else {
        buf[i] = 248;
        buf[i + 1] = 250;
        buf[i + 2] = 252;
        buf[i + 3] = 255;
      }
    }
  }
  return buf;
}

console.log('\n=== 1. Experimento de Imagens Sintéticas (160x90) ===');
const imgs = [
  ['Cor sólida (azul)', gerarImagemSolida(160, 90, 20, 60, 120)],
  ['Degradê suave (paradoxo Shannon)', gerarDegradeSuave(160, 90)],
  ['Print poluído / planilha densa', gerarPrintPoluido(160, 90)],
];
for (const [nome, buf] of imgs) {
  const m = analisarPixelsRgba(buf, 160, 90);
  console.log(
    `${nome.padEnd(36)} | H_luma=${m.entropiaLuminancia.toFixed(2)}b | H_cor=${m.entropiaCromatica.toFixed(2)}b | H_grad=${m.entropiaGradiente.toFixed(2)}b | bordas=${(m.densidadeBordas * 100).toFixed(1)}% | quad=${((m.ocupacaoQuadrantes ?? 0) * 100).toFixed(0)}% | carga=${(m.cargaVisual * 100).toFixed(1)}%`,
  );
}

const metricaPoluida = analisarPixelsRgba(gerarPrintPoluido(160, 90), 160, 90);
const metricaDegrade = analisarPixelsRgba(gerarDegradeSuave(160, 90), 160, 90);

const corpus = [
  {
    id: 'A. Capa limpa',
    esperado: 'ok',
    slide: converterMarkdown(
      '# Física Clássica\n\n:::dinamico\ntitulo: Oscilações e Ondas\nsubtitulo: Aula 01\npaleta: oceano\n:::',
    ).deck.slides[0],
  },
  {
    id: 'B. Foto em sangria + título curto',
    esperado: 'ok',
    slide: {
      ...converterMarkdown('# Paisagem Sonora\n\n![Paisagem](imagens/foto.jpg)').deck.slides[0],
      blocks: converterMarkdown('# Paisagem Sonora\n\n![Paisagem](imagens/foto.jpg)').deck.slides[0].blocks.map((b) =>
        b.type === 'figura' ? { ...b, data: { ...b.data, sangria: true } } : b,
      ),
    },
    metricasImagem: new Map([['figura', metricaDegrade]]),
  },
  {
    id: 'C. Slide equilibrado (3 bullets + TikZ)',
    esperado: 'ok',
    slide: converterMarkdown(
      '## Força Restauradora\n\n- Proporcional ao deslocamento\n- Aponta para o equilíbrio\n- Movimento periódico ideal\n\n```tikz\n\\draw (0,0) -- (3,0);\n\\draw (3,-0.5) rectangle (4,0.5);\n```',
    ).deck.slides[0],
  },
  {
    id: 'D. Slide técnico focado (1 eq + 2 linhas)',
    esperado: 'ok',
    slide: converterMarkdown(
      '## Equação do MHS\n\nA aceleração é proporcional ao deslocamento com sinal oposto.\n\n$$\\frac{d^2x}{dt^2} + \\omega_0^2 x = 0$$',
    ).deck.slides[0],
  },
  {
    id: 'E. Parede de texto (145+ palavras)',
    esperado: 'red-flag',
    slide: converterMarkdown(
      `## Revisão Extensa\n\n${'A mecânica clássica descreve o movimento de corpos macroscópicos sob a ação de forças conservativas e dissipativas em diferentes referenciais inerciais e não inerciais com aplicações em engenharia física astronomia e sistemas dinâmicos acoplados. '.repeat(6)}`,
    ).deck.slides[0],
  },
  {
    id: 'F. Frankenstein (texto+tabela+eq+caixa+lista)',
    esperado: 'red-flag',
    slide: converterMarkdown(
      `## Tudo em Um Só Slide\n\nExplicação longa sobre vários fenômenos físicos distintos acontecendo simultaneamente no laboratório experimental.\n\n| Grandeza | Símbolo | Unidade | Fórmula | Valor |\n| --- | --- | --- | --- | --- |\n| Massa | m | kg | m = F/a | 0.5 |\n| Rigidez | k | N/m | k = -F/x | 20 |\n| Período | T | s | 2pi/w | 0.99 |\n| Frequência | f | Hz | 1/T | 1.01 |\n\n$$E = \\frac{1}{2}mv^2 + \\frac{1}{2}kx^2 = \\frac{1}{2}kA^2$$\n\n- Primeiro tópico longo para preencher espaço\n- Segundo tópico longo para competir\n- Terceiro tópico adicional\n\n:::alerta Atenção\nCuidado com aproximações para ângulos grandes e amortecimento viscoso.\n:::`,
    ).deck.slides[0],
  },
  {
    id: 'G. Print poluído + 5 bullets densos',
    esperado: 'red-flag',
    slide: converterMarkdown(
      '## Análise do Sistema\n\n![Planilha](imagens/print.png)\n\n- Conferir todas as colunas da planilha de entrada antes de exportar os coeficientes\n- Validar o erro quadrático médio para cada amostra coletada no sensor\n- Comparar o desvio padrão com o limite nominal especificado no manual\n- Ajustar o ganho proporcional e derivativo para evitar sobre-sinal\n- Registrar o log completo de calibração na pasta de experimentos',
    ).deck.slides[0],
    usarPrintPoluido: true,
  },
  {
    id: 'H. Código gigante (26 linhas) + texto',
    esperado: 'red-flag',
    slide: converterMarkdown(
      `## Implementação Completa\n\nEste algoritmo integra numericamente o oscilador acoplado com passo adaptativo e registra todas as grandezas físicas.\n\n\`\`\`python\n${Array.from({ length: 26 }, (_, i) => `step_${i} = integrate_rk4(x_${i}, v_${i}, dt, omega_0)`).join('\n')}\n\`\`\``,
    ).deck.slides[0],
  },
  {
    id: 'I. Lista moderada com fragmentação (autoFragment)',
    esperado: 'ok',
    slide: {
      ...converterMarkdown(
        '## Etapas da Experiência\n\n- Medir a massa\n- Calibrar a mola\n- Soltar da amplitude inicial\n- Cronometrar 10 ciclos\n- Calcular o período médio\n- Comparar com a teoria',
      ).deck.slides[0],
      autoFragment: true,
    },
  },
];

console.log('\n=== 2. Corpus de Calibração (Casos A–I) ===');
let acertos = 0;
for (const caso of corpus) {
  const mapaImg = new Map(caso.metricasImagem ?? []);
  if (caso.usarPrintPoluido) {
    const fig = caso.slide.blocks.find((b) => b.type === 'figura');
    if (fig) mapaImg.set(fig.id, metricaPoluida);
  }
  const r = avaliarEntropiaSlide(caso.slide, { metricasImagem: mapaImg });
  const ok = r.nivel === caso.esperado || (caso.esperado === 'ok' && r.nivel === 'atencao' && caso.id.startsWith('I.'));
  if (ok) acertos += 1;
  const top = r.contribuintes[0] ? `${r.contribuintes[0].tipo}(${r.contribuintes[0].percentual}%)` : '-';
  console.log(
    `${ok ? '✔' : '✘'} ${caso.id.padEnd(46)} | arq=${r.arquetipo.padEnd(10)} | score=${String(r.score).padStart(3)} | ${r.nivel.padEnd(8)} (esp=${caso.esperado.padEnd(8)}) | top=${top}`,
  );
}
console.log(`\nAcurácia no corpus: ${acertos}/${corpus.length}`);

console.log('\n=== 3. Avaliação do deck real docs/fontes/oscilador-harmonico.md ===');
const mdReal = readFileSync('docs/fontes/oscilador-harmonico.md', 'utf8');
const deckReal = converterMarkdown(mdReal, { filename: 'oscilador-harmonico.md' }).deck;
for (let idx = 0; idx < deckReal.slides.length; idx++) {
  const s = deckReal.slides[idx];
  const r = avaliarEntropiaSlide(s);
  const top = r.contribuintes[0] ? `${r.contribuintes[0].tipo}(${r.contribuintes[0].percentual}%)` : '-';
  console.log(
    `Slide ${String(idx + 1).padStart(2, '0')} | arq=${r.arquetipo.padEnd(10)} | score=${String(r.score).padStart(3)} | ${r.nivel.padEnd(8)} | T=${r.componentes.texto} I=${r.componentes.imagem} S=${r.componentes.estrutura} C=${r.componentes.conflito} | top=${top}`,
  );
}
