// Converte trechos de frame passados em argv e mostra os blocos. MEMÓRIA: execute via ./scripts/teste-memoria-limitada.sh
import '../exigir-limite-memoria.mjs';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
for (const b of process.argv.slice(2)) {
  const r = converterBeamer(
    String.raw`\documentclass{beamer}\title{T}\begin{document}\begin{frame}{X}${b}\end{frame}\end{document}`,
  );
  console.log(b.slice(0, 60));
  for (const x of r.deck.slides[0].blocks.slice(1)) console.log('   ', x.type, JSON.stringify(x.data).slice(0, 150));
  for (const d of r.diagnosticos) console.log('    !', d.mensagem.slice(0, 120));
}
