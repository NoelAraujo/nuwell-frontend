/**
 * SummationType — detects expandable summation expressions (∑) and expands
 * the first terms as an overlay.
 */

import { EquationTypeBase } from '../equation-type-registry.js';
import { buildSummationExample } from '../../modules/summation-example.ts';
import { buildProductExample } from '../../modules/product-example.ts';
import { traceFallback } from '../../../monitoring/monitor';

export class SummationType extends EquationTypeBase {
  get id() { return 'summation'; }
  get family() { return 'algebra'; }
  get priority() { return 70; }

  detect(latex, _ctx) {
    // Produtório entra pelo MESMO tipo e pelo MESMO overlay: a notação é a mesma
    // forma de operador grande, só muda o operador. O reconhecimento dele vem da
    // AST (`buildProductExample`), que é o recurso-exemplo do F3.4.
    const isProduct = String(latex || '').includes('\\prod');
    if (!isProduct && !String(latex || '').includes('\\sum')) return { confidence: 0 };
    let sum;
    try {
      sum = isProduct ? buildProductExample(latex) : buildSummationExample(latex);
    } catch (error) {
      traceFallback('SummationType.detect', error);
      return { confidence: 0 };
    }
    if (!sum?.expandable) return { confidence: 0 };
    return {
      confidence: 0.9,
      params: {
        overlayLatex: sum.overlayLatex,
        sumAnalysis: sum,
      },
    };
  }

  buttonLabel(params) {
    return params?.sumAnalysis?.operator === 'prod' ? '∏ Produtório' : '∑ Somatório';
  }

  excludes() { return []; }
}
