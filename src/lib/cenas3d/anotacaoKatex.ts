import 'katex/dist/katex.min.css';
import { desenharComKatex } from './anotacao.ts';

// Só o aplicativo importa este módulo: o player exportado não leva as fontes do KaTeX.
desenharComKatex();
