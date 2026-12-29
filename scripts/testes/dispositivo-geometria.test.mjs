// MEMÓRIA: não remover este import. Use npm test -- scripts/dispositivo-geometria.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CORES_CORPO,
  FOV_REFERENCIA,
  deslocamentoPixels,
  enquadramentoReferencia,
  janelaViewOffset,
  medidasSombra,
  proporcaoTextura,
  rotacaoTampa,
  sliderParaTamanho,
  tamanhoParaSlider,
  zoomDoTamanho,
} from '../../src/lib/blocos/dispositivo/geometria.ts';
import { CORES_DISPOSITIVO, criarDadosDispositivo } from '../../src/lib/blocos/dispositivo/modelo.ts';
import { aplicarTextura, construirAparelhos } from '../../src/lib/blocos/dispositivo/aparelhos/index.ts';

const perto = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

/* ---------- geometria pura ---------- */

test('enquadramento: distância fixa que acomoda a caixa com margem, por altura ou por largura', () => {
  const caixa = { largura: 1, altura: 2, profundidade: 0.5 };
  const t = Math.tan((FOV_REFERENCIA * Math.PI) / 360);
  // bloco largo: a altura manda
  perto(enquadramentoReferencia(caixa, 2), (2 * 1.13) / (2 * t) + 0.25);
  // bloco estreito: a largura manda
  perto(enquadramentoReferencia({ largura: 4, altura: 1, profundidade: 0 }, 0.5), (4 * 1.15) / (2 * t * 0.5));
  // o aparelho cabe: altura visível na face frontal >= altura da caixa
  const d = enquadramentoReferencia(caixa, 1.5);
  assert.ok(2 * t * (d - caixa.profundidade / 2) >= caixa.altura * 1.13 - 1e-9);
  assert.ok(2 * t * 1.5 * (d - caixa.profundidade / 2) >= caixa.largura * 1.15 - 1e-9);
});

test('enquadramento: bloco mais estreito afasta a câmera; entradas inválidas são recusadas', () => {
  const caixa = { largura: 2.3, altura: 1.6, profundidade: 1.5 };
  assert.ok(enquadramentoReferencia(caixa, 0.5) > enquadramentoReferencia(caixa, 1));
  assert.throws(() => enquadramentoReferencia(caixa, 0), RangeError);
  assert.throws(() => enquadramentoReferencia(caixa, Number.NaN), RangeError);
  assert.throws(() => enquadramentoReferencia(caixa, 1, 180), RangeError);
  assert.throws(() => enquadramentoReferencia({ ...caixa, altura: -1 }, 1), RangeError);
});

test('controle de tamanho é logarítmico, vai de 30% a 400% e ida e volta é estável', () => {
  perto(tamanhoParaSlider(30), 0);
  perto(tamanhoParaSlider(400), 100);
  assert.equal(sliderParaTamanho(0), 30);
  assert.equal(sliderParaTamanho(100), 400);
  for (const p of [30, 45, 100, 200, 399, 400]) perto(sliderParaTamanho(tamanhoParaSlider(p)), p, 1e-9);
  // passos iguais no controle = razões iguais de tamanho
  perto(sliderParaTamanho(60) / sliderParaTamanho(40), sliderParaTamanho(40) / sliderParaTamanho(20), 1e-9);
  // fora da faixa e valores inválidos são limitados
  assert.equal(sliderParaTamanho(-10), 30);
  assert.equal(sliderParaTamanho(500), 400);
  assert.equal(tamanhoParaSlider(1), 0);
  assert.equal(tamanhoParaSlider(9999), 100);
  assert.ok(Number.isFinite(tamanhoParaSlider(Number.NaN)) && Number.isFinite(sliderParaTamanho(Number.NaN)));
});

test('zoom é tamanho/100 e respeita a faixa', () => {
  assert.equal(zoomDoTamanho(100), 1);
  assert.equal(zoomDoTamanho(400), 4);
  assert.equal(zoomDoTamanho(30), 0.3);
  assert.equal(zoomDoTamanho(10), 0.3);
  assert.equal(zoomDoTamanho(1000), 4);
});

test('deslocamento é fração do bloco: proporcional ao tamanho do bloco, limitado e sem -0', () => {
  assert.deepEqual(deslocamentoPixels({ x: 0.5, y: -0.25 }, 800, 400), { x: 400, y: -100 });
  assert.deepEqual(deslocamentoPixels({ x: 0.5, y: -0.25 }, 400, 200), { x: 200, y: -50 }); // mesma composição, bloco menor
  assert.deepEqual(deslocamentoPixels({ x: 3, y: -3 }, 100, 100), { x: 100, y: -100 });
  assert.ok(Object.is(deslocamentoPixels({ x: -0, y: 0 }, 100, 100).x, 0));
  assert.deepEqual(deslocamentoPixels({ x: Number.NaN, y: 0.5 }, 100, 100), { x: 0, y: 50 });
});

test('janela do setViewOffset desloca no sentido oposto e mantém o tamanho do bloco', () => {
  assert.deepEqual(janelaViewOffset({ x: 0.5, y: 0.25 }, 800, 400), {
    fullWidth: 800,
    fullHeight: 400,
    x: -400,
    y: -100,
    width: 800,
    height: 400,
  });
  const centro = janelaViewOffset({ x: 0, y: 0 }, 300, 200);
  assert.ok(Object.is(centro.x, 0) && Object.is(centro.y, 0));
});

test('tampa do notebook: 90° em pé, 0° fechada, 180° deitada; textura em paisagem tem proporção girada', () => {
  perto(rotacaoTampa(90), 0);
  perto(rotacaoTampa(0), Math.PI / 2);
  perto(rotacaoTampa(180), -Math.PI / 2);
  perto(rotacaoTampa(999), -Math.PI / 2);
  perto(proporcaoTextura(0.712, 1.532, false), 0.712 / 1.532);
  perto(proporcaoTextura(0.712, 1.532, true), 1.532 / 0.712);
  assert.throws(() => proporcaoTextura(0, 1, false), RangeError);
});

test('sombra acompanha a base: mais larga que o aparelho e nunca mais rasa que 42% da largura', () => {
  const m = medidasSombra({ largura: 2, altura: 1, profundidade: 0.1 });
  perto(m.largura, 2.44);
  perto(m.profundidade, 0.84);
  perto(medidasSombra({ largura: 1, altura: 1, profundidade: 1 }).profundidade, 1.5);
});

test('as cinco cores do contrato têm material definido', () => {
  assert.deepEqual(Object.keys(CORES_CORPO).sort(), [...CORES_DISPOSITIVO].sort());
  for (const c of Object.values(CORES_CORPO))
    assert.ok(c.metalico > 0 && c.metalico <= 1 && c.rugosidade > 0 && c.rugosidade < 1);
});

/* ---------- construtores (Three.js sem WebGL; canvas simulado) ---------- */

const ctxFalso = new Proxy(
  {},
  {
    get: (_, nome) =>
      nome === 'createRadialGradient' || nome === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {},
    set: () => true,
  },
);
let canvasCriados = 0;
globalThis.document = {
  createElement: () => {
    canvasCriados += 1;
    return { width: 0, height: 0, getContext: () => ctxFalso };
  },
};

function dados(aparelho, extra = {}) {
  const d = criarDadosDispositivo();
  d.aparelho = aparelho;
  if (aparelho === 'conjunto') d.telas.secundaria = { imagem: '', alt: '', ajuste: 'preencher' };
  return Object.assign(d, extra);
}
const todos = (grupo) => {
  const l = [];
  grupo.traverse((o) => l.push(o));
  return l;
};
function observarDescarte(grupo) {
  const eventos = { geometrias: new Set(), materiais: new Set(), mapas: new Set() };
  const total = { geometrias: new Set(), materiais: new Set(), mapas: new Set() };
  for (const o of todos(grupo)) {
    if (!o.geometry) continue;
    total.geometrias.add(o.geometry);
    o.geometry.addEventListener('dispose', () => eventos.geometrias.add(o.geometry));
    for (const m of [o.material].flat()) {
      total.materiais.add(m);
      m.addEventListener('dispose', () => eventos.materiais.add(m));
      if (m.map) {
        total.mapas.add(m.map);
        m.map.addEventListener('dispose', () => eventos.mapas.add(m.map));
      }
    }
  }
  return { eventos, total };
}

test('cada aparelho entrega as telas certas, centralizado, com sombra filha do grupo', () => {
  const esperado = {
    celular: ['principal'],
    tablet: ['principal'],
    notebook: ['principal'],
    conjunto: ['principal', 'secundaria'],
  };
  for (const [aparelho, lados] of Object.entries(esperado)) {
    const r = construirAparelhos(dados(aparelho));
    assert.deepEqual(
      r.telas.map((t) => t.lado),
      lados,
      aparelho,
    );
    for (const t of r.telas) assert.ok(t.largura > 0 && t.altura > 0 && t.malha.isMesh);
    const sombras = todos(r.grupo).filter((o) => o.userData.sombra === true);
    assert.equal(sombras.length, 1, aparelho);
    assert.equal(sombras[0].parent, r.grupo, 'a sombra é filha do grupo que gira');
    const caixa = new THREE.Box3().setFromObject(r.grupo.children[0]);
    const c = caixa.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(c.x) < 1e-6 && Math.abs(c.y) < 1e-6 && Math.abs(c.z) < 1e-6, `${aparelho} centrado`);
    assert.deepEqual(Object.keys(r.grupo.userData.caixa), ['largura', 'altura', 'profundidade']);
    assert.ok(Math.abs(sombras[0].position.y + r.grupo.userData.caixa.altura / 2) < 0.01, 'rente à base');
    r.descartar();
  }
});

test('sombra oculta quando dados.sombra é falso, e o builder não aplica pose no grupo', () => {
  const r = construirAparelhos(dados('celular', { sombra: false }));
  assert.equal(todos(r.grupo).find((o) => o.userData.sombra).visible, false);
  assert.equal(r.grupo.rotation.y, 0);
  assert.equal(r.grupo.rotation.x, 0);
  r.descartar();
  const v = construirAparelhos(dados('celular'));
  assert.equal(todos(v.grupo).find((o) => o.userData.sombra).visible, true);
  v.descartar();
});

test('paisagem gira o aparelho e a textura; notebook e conjunto nunca giram a tela', () => {
  const textura = new THREE.Texture();
  const pais = construirAparelhos(dados('tablet', { orientacao: 'paisagem' }), { principal: textura });
  assert.equal(pais.telas[0].girar, true);
  assert.equal(textura.rotation, -Math.PI / 2);
  assert.equal(pais.telas[0].malha.material.map, textura);
  const ret = construirAparelhos(dados('tablet'));
  assert.equal(ret.telas[0].girar, false);
  assert.ok(
    pais.grupo.userData.caixa.largura > pais.grupo.userData.caixa.altura,
    'tablet em paisagem é mais largo que alto',
  );
  assert.ok(
    ret.grupo.userData.caixa.altura > ret.grupo.userData.caixa.largura,
    'tablet em retrato é mais alto que largo',
  );
  const nb = construirAparelhos(dados('notebook', { orientacao: 'paisagem' }));
  assert.equal(nb.telas[0].girar, false);
  for (const r of [pais, ret, nb]) r.descartar();
  textura.dispose();
});

test('abertura do notebook muda a caixa (tampa articulada na dobradiça)', () => {
  const a = construirAparelhos(dados('notebook', { pose: { rotacao: 0, inclinacao: 0, abertura: 90 } }));
  const b = construirAparelhos(dados('notebook', { pose: { rotacao: 0, inclinacao: 0, abertura: 0 } }));
  assert.ok(a.grupo.userData.caixa.altura > b.grupo.userData.caixa.altura * 5, 'fechado é fino, aberto é alto');
  a.descartar();
  b.descartar();
});

test('sem textura a tela é o quadro neutro; aplicarTextura troca sem refazer e null volta ao neutro', () => {
  const r = construirAparelhos(dados('celular'));
  const mat = r.telas[0].malha.material;
  assert.equal(mat.map, null);
  assert.equal(mat.toneMapped, false);
  const t = new THREE.Texture();
  aplicarTextura(r.telas[0], t);
  assert.equal(mat.map, t);
  assert.equal(mat.color.getHex(), 0xffffff);
  aplicarTextura(r.telas[0], null);
  assert.equal(mat.map, null);
  assert.notEqual(mat.color.getHex(), 0xffffff);
  r.descartar();
  t.dispose();
});

test('reflexo 0 esconde a camada de vidro; valor positivo vira a opacidade', () => {
  const sem = construirAparelhos(dados('celular', { reflexo: 0 }));
  const com = construirAparelhos(dados('celular', { reflexo: 0.07 }));
  const refl = (r) =>
    todos(r.grupo).filter(
      (o) => o.material && o.material.transparent && o.material.metalness === 1 && !o.userData.sombra,
    );
  assert.ok(refl(sem).every((o) => o.visible === false));
  assert.ok(refl(com).length > 0 && refl(com).every((o) => o.visible && o.material.opacity === 0.07));
  sem.descartar();
  com.descartar();
});

test('descartar libera tudo que é do builder (inclusive teclado e sombra) e preserva as texturas do motor', () => {
  for (const aparelho of ['celular', 'tablet', 'notebook', 'conjunto']) {
    const textura = new THREE.Texture();
    let descartada = false;
    textura.addEventListener('dispose', () => {
      descartada = true;
    });
    const r = construirAparelhos(dados(aparelho), { principal: textura, secundaria: textura });
    const { eventos, total } = observarDescarte(r.grupo);
    r.descartar();
    r.descartar(); // idempotente
    assert.equal(eventos.geometrias.size, total.geometrias.size, `${aparelho}: geometrias`);
    assert.equal(eventos.materiais.size, total.materiais.size, `${aparelho}: materiais`);
    assert.equal(descartada, false, `${aparelho}: textura do motor preservada`);
    // mapas do builder (teclado, sombra) descartados; o do motor não
    const proprios = [...total.mapas].filter((m) => m !== textura);
    assert.ok(
      proprios.every((m) => eventos.mapas.has(m)),
      `${aparelho}: mapas do builder`,
    );
    if (aparelho === 'notebook' || aparelho === 'conjunto') assert.ok(proprios.length >= 2, 'teclado e sombra');
    assert.equal(r.grupo.children.length, 0);
    textura.dispose();
  }
  assert.ok(canvasCriados > 0);
});

test('construir e descartar repetidamente não acumula recursos', () => {
  let vivos = 0;
  const original = THREE.BufferGeometry.prototype.dispose;
  for (let i = 0; i < 5; i++) {
    const r = construirAparelhos(dados('conjunto'));
    const geos = new Set(
      todos(r.grupo)
        .filter((o) => o.geometry)
        .map((o) => o.geometry),
    );
    vivos += geos.size;
    let liberadas = 0;
    for (const g of geos)
      g.addEventListener('dispose', () => {
        liberadas += 1;
      });
    r.descartar();
    vivos -= liberadas;
  }
  assert.equal(vivos, 0);
  assert.equal(THREE.BufferGeometry.prototype.dispose, original);
});

test('abertura articula o notebook e o conjunto sem recriar malhas ou texturas', () => {
  for (const tipo of ['notebook', 'conjunto']) {
    const r = construirAparelhos(dados(tipo));
    const objetos = todos(r.grupo),
      tampa = r.grupo.getObjectByName('tampa');
    const caixa = { ...r.grupo.userData.caixa };
    r.grupo.rotation.set(0.2, 0.4, 0);
    r.grupo.position.y = 0.03;
    for (const abertura of [30, 60, 90, 140, 180]) {
      r.atualizarAbertura(abertura);
      perto(tampa.rotation.x, rotacaoTampa(abertura));
      assert.ok(
        todos(r.grupo).every((o, i) => o === objetos[i]),
        'mantém os objetos existentes',
      );
      perto(r.grupo.rotation.x, 0.2);
      perto(r.grupo.rotation.y, 0.4);
      perto(r.grupo.position.y, 0.03);
      perto(r.grupo.getObjectByName('sombra').position.y, -r.grupo.userData.caixa.altura / 2 - 0.004);
    }
    assert.notDeepEqual(r.grupo.userData.caixa, caixa, 'recalcula volume e sombra da composição');
    r.descartar();
  }
});
