// MEMÓRIA: não remover este import. Execute via ./scripts/teste-memoria-limitada.sh node scripts/beamer-sondagem-geometria.mjs
import '../exigir-limite-memoria.mjs';
import { figureGeometry } from '../../src/lib/deck/figureGeometry.ts';
for (const o of [
  'width=\\linewidth,height=0.45\\textheight,keepaspectratio',
  'scale=0.22',
  'width=0.78\\linewidth,angle=8',
  'width=\\linewidth,trim=450 1300 450 50,clip',
  'height=0.52\\textheight,keepaspectratio',
])
  console.log(o.padEnd(55), JSON.stringify(figureGeometry(o)));
