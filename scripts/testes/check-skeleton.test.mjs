// MEMÓRIA: não remover este import. Use npm test -- scripts/check-skeleton.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSkeletonViolations } from '../checks/check-skeleton.mjs';

test('rejects parallel skeleton implementations', () => {
  for (const source of [
    '@keyframes shimmer { from { opacity: 1 } }',
    '@keyframes card-skeleton-pulse { to { opacity: .5 } }',
    '.skeleton { background: #eee }',
    '.card .skeleton-line, .skeleton:hover { }'.replace('.skeleton-line, ', ''),
    '<div class="card skeleton">',
    '<div class:skeleton={loading}>',
  ])
    assert.equal(findSkeletonViolations(source).length, 1, source);
});

test('allows the data-skeleton contract', () => {
  for (const source of [
    '<div use:skeleton={loading}>',
    "setSkeleton('#main-preview', 'content')",
    "import { skeleton } from '$lib/actions/skeleton';",
    '[data-skeleton] { color: red }',
    '/* @keyframes shimmer antigo */',
    '<section data-skeleton="block">',
  ])
    assert.deepEqual(findSkeletonViolations(source), [], source);
});
