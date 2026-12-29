# Testes e reproduções: memória obrigatoriamente limitada

Não esquecer: **todos os testes precisam de systemd-run com limite agregado**.
Use `npm test -- scripts/testes/arquivo.test.mjs` ou `./scripts/testes.sh` (suíte toda).
Para scripts avulsos, use `./scripts/teste-memoria-limitada.sh node scripts/browser/script.mjs`.
Nunca execute `node --test` ou um script de navegador diretamente no host.

- `testes.sh`: entrada unificada, pré-carrega o portão e usa TEST_CONCURRENCY (padrão 2), no mesmo cgroup.
- `teste-memoria-limitada.sh`: systemd-run, 4 GiB totais, zero swap, 300 s,
  heap Node de 1536 MiB; lock exclusivo por usuário; sem fallback desprotegido.
- `exigir-limite-memoria.mjs`: verifica o cgroup real, não apenas uma variável.

Ao criar um teste, mantenha estas linhas no início, antes dos demais imports:

```js
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/testes/arquivo.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
```

Inclua o mesmo import em novas reproduções pesadas de navegador. Não copie o
comando systemd-run para cada teste: a implementação fica no wrapper compartilhado.
Não remova o portão para contornar falhas; não aumente o teto
sem instrução do usuário. Lock ocupado retorna 75: aguarde a execução existente.
Não use `assert.deepEqual` em buffers de capturas; use `Buffer.equals`.
Projetos de teste sempre temporários, com `NUWELL_PROJECT_ROOT`, removidos no finally.

Instruções e diagnóstico: [../docs/guias/TESTES-E-MEMORIA.md](../docs/guias/TESTES-E-MEMORIA.md).

Paralelismo autorizado pelo usuário (2026-11-15): `TEST_CONCURRENCY=2 npm test -- scripts/testes/arquivo.test.mjs`. O teto **agregado de 4 GiB permanece**; prefira concorrência 1 ao combinar navegadores pesados. O lock ainda impede grupos independentes simultâneos.
