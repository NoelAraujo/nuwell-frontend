// Kit do aluno: Arduino Uno e os módulos que costumam vir com ele. Contrato em ../../circuits/CONTRATO.md.
//
// Arduino e sensores usam o elemento `MCU` do solver: o programa lê as tensões dos pinos e decide as saídas.
// Os programas dependem só do tempo do circuito e das entradas; as leituras da peça os refazem a partir das tensões.
//
// Sinais por pulsos não são chaveados: valem pela média (ver `MCU` em ../../circuits/solver.js).
//   ECHO do HC-SR04: ciclo = 58 µs/cm num período de 60 ms.
//   Servo: pulso de 544 a 2400 µs num período de 20 ms (0° a 180°), como a biblioteca Servo.
import { T } from '../../three.js';
import * as L from '../../circuits/look.js';

const PI = Math.PI;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const si = (x, unit) => L.si(Math.abs(x) < 1e-7 ? 0 : x, unit);
const br = (x, casas = 0) => x.toLocaleString('pt-BR', { maximumFractionDigits: casas });
/** Tensão do terminal `a` em relação a `b`. */
const volts = (s, a, b = 'gnd') => (s ? s.v[a] - s.v[b] : 0);
const PERIODO_ECO = 0.06;
const US_POR_CM = 58e-6;
// Pulsos da biblioteca Servo (ms): 0° e 180°, a cada 20 ms.
const PULSO_0 = 0.544;
const PULSO_180 = 2.4;
const pulsoServo = (angulo) => PULSO_0 + (angulo / 180) * (PULSO_180 - PULSO_0);
const dutyServo = (angulo) => pulsoServo(angulo) / 20;

/* ================= Construção comum ================= */

const box = (k, w, d, h, color, at, kind = 'plastic', opts = {}) =>
  L.put(k, new T.BoxGeometry(w, d, h), L.material(color, kind), { at, ...opts });
const cylZ = (r, h, sides = 32) => new T.CylinderGeometry(r, r, h, sides).rotateX(PI / 2);
const cylY = (r, h, sides = 40) => new T.CylinderGeometry(r, r, h, sides);
const group = (k, at, to = k.root) => {
  const g = new T.Group();
  g.position.set(...at);
  to.add(g);
  return g;
};

/** Texto impresso. `face: 'front'` fica em pé olhando para −Y; `turn` gira o texto deitado. */
function ink(k, text, w, h, at, { color = '#f2f6f8', face = 'top', turn = 0, to } = {}) {
  const node = L.decal(
    k,
    `aluno:${text}:${w}x${h}:${color}`,
    w,
    h,
    (ctx, W, H) => {
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = H * 0.82;
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      const wide = ctx.measureText(text).width;
      if (wide > W * 0.95) ctx.font = `700 ${(size *= (W * 0.95) / wide)}px system-ui, sans-serif`;
      ctx.fillText(text, W / 2, H / 2);
    },
    { at, to, face },
  );
  if (turn) node.rotation.z = turn;
  return node;
}

/** Barra de pinos de módulo: espaçador preto e um pino metálico em cada terminal. */
function pinHeader(k, points) {
  const xs = points.map((p) => p[0]),
    y = points[0][1];
  box(k, Math.max(...xs) - Math.min(...xs) + 12, 11, 7, '#17181c', [(Math.max(...xs) + Math.min(...xs)) / 2, y, 9.5]);
  for (const [x, py] of points) box(k, 3, 3, 20, '#d9b24a', [x, py, 11], 'metal');
}

/* ================= Som ================= */

let audio = null,
  voice = null,
  timer = 0;
/** Mantém o tom enquanto for chamada; sem chamadas por 250 ms, silencia. */
function tone(freq) {
  const Context = globalThis.AudioContext;
  if (!Context) return;
  audio ??= new Context();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  if (!voice) {
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.type = 'square';
    gain.gain.value = 0;
    osc.connect(gain).connect(audio.destination);
    osc.start();
    voice = { osc, gain };
  }
  voice.osc.frequency.setTargetAtTime(freq || 440, audio.currentTime, 0.005);
  voice.gain.gain.setTargetAtTime(freq ? 0.025 : 0, audio.currentTime, 0.01);
  clearTimeout(timer);
  timer = setTimeout(() => {
    voice?.gain.gain.setTargetAtTime(0, audio.currentTime, 0.02);
    voice?.osc.stop(audio.currentTime + 0.2);
    voice = null;
  }, 250);
}

/* ================= Programas ================= */

const PASSO = 0.3; // s por nota
const NOTAS = { dó: 262, ré: 294, mi: 330, fá: 349, sol: 392 };
const MELODIA = 'mi mi fá sol sol fá mi ré dó dó ré mi mi ré ré -'.split(' ');
/** Nota que soa no instante t (silêncio curto entre elas). */
function nota(t) {
  const fase = (t / PASSO) % MELODIA.length;
  const nome = MELODIA[Math.floor(fase)];
  return fase % 1 < 0.85 && nome !== '-' ? [nome, NOTAS[nome]] : null;
}
/** Semáforo de cfg.sinal segundos no verde e no vermelho e 1 s no amarelo. */
function cor(t, sinal) {
  const fase = t % (2 * sinal + 1);
  return fase < sinal ? 'verde' : fase < sinal + 1 ? 'amarelo' : 'vermelho';
}
/** Ângulo da varredura: 0 → 180 → 0 em passos de 15° a cada 0,25 s. */
const varredura = (t) => 180 - Math.abs(180 - ((Math.floor(t / 0.25 + 1e-6) * 15) % 360));

const adc = (io, pino) => Math.round(clamp(io.read(pino) / io.vcc, 0, 1) * 1023);
/** Leitura digital com a faixa indefinida do ATmega: entre 30 % e 60 % vale a leitura anterior. */
function digital(io, pino) {
  const x = io.read(pino) / io.vcc;
  if (x > 0.6) io.mem[pino] = true;
  else if (x < 0.3) io.mem[pino] = false;
  return !!io.mem[pino];
}
const distancia = (echo, vcc) => ((echo / vcc) * PERIODO_ECO) / US_POR_CM;

const PROGRAMAS = {
  piscar: {
    nome: 'Piscar',
    ligacoes: 'LED no D13 → resistor 220 Ω → GND',
    run(io, c) {
      const meio = c.intervalo / 1000;
      const n = Math.floor(io.t / meio + 1e-6);
      io.write('d13', n % 2 === 0);
      return (n + 1) * meio - io.t;
    },
    codigo: (c) => `void setup() {
  pinMode(13, OUTPUT);
}
void loop() {
  digitalWrite(13, HIGH);
  delay(${c.intervalo});
  digitalWrite(13, LOW);
  delay(${c.intervalo});
}`,
  },
  semaforo: {
    nome: 'Semáforo',
    ligacoes: 'Vermelho D12 · amarelo D11 · verde D10 · GND',
    run(io, c) {
      const acesa = cor(io.t, c.sinal);
      io.write('d12', acesa === 'vermelho');
      io.write('d11', acesa === 'amarelo');
      io.write('d10', acesa === 'verde');
      return 0.05;
    },
    codigo: (c) => `void setup() {
  for (int p = 10; p <= 12; p++) pinMode(p, OUTPUT);
}
void acende(int p, int ms) {
  digitalWrite(p, HIGH);
  delay(ms);
  digitalWrite(p, LOW);
}
void loop() {
  acende(10, ${c.sinal * 1000}); // verde
  acende(11, 1000); // amarelo
  acende(12, ${c.sinal * 1000}); // vermelho
}`,
  },
  botao: {
    nome: 'Botão acende LED',
    ligacoes: 'Botão entre D2 e GND · LED no D13',
    run(io) {
      io.input('d2', true);
      io.write('d13', !digital(io, 'd2'));
      return 0.01;
    },
    codigo: () => `void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}
void loop() {
  bool apertado = digitalRead(2) == LOW;
  digitalWrite(13, apertado);
}`,
  },
  potenciometro: {
    nome: 'Brilho com potenciômetro (PWM)',
    ligacoes: 'Potenciômetro 5V–A0–GND · LED no D9',
    run(io) {
      io.pwm('d9', Math.floor(adc(io, 'a0') / 4) / 255);
      return 0.02;
    },
    codigo: () => `void setup() {
  pinMode(9, OUTPUT);
}
void loop() {
  int leitura = analogRead(A0); // 0 a 1023
  analogWrite(9, leitura / 4);  // 0 a 255
}`,
  },
  luz: {
    nome: 'Luz noturna com LDR',
    ligacoes: 'LDR 5V–A0 · 10 kΩ A0–GND · LED no D13',
    run(io, c) {
      io.write('d13', adc(io, 'a0') < c.limiar);
      return 0.05;
    },
    codigo: (c) => `void setup() {
  pinMode(13, OUTPUT);
}
void loop() {
  int luz = analogRead(A0);
  digitalWrite(13, luz < ${c.limiar}); // escuro: acende
}`,
  },
  distancia: {
    nome: 'Distância no monitor serial',
    ligacoes: 'HC-SR04: VCC 5V · Trig D7 · Echo D6 · GND',
    run(io) {
      io.pwm('d7', 10e-6 / PERIODO_ECO);
      io.write('d13', io.read('d6') > 0.005 && distancia(io.read('d6'), io.vcc) < 20);
      return PERIODO_ECO;
    },
    codigo: () => `void setup() {
  pinMode(7, OUTPUT);
  pinMode(6, INPUT);
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  digitalWrite(7, HIGH);
  delayMicroseconds(10);
  digitalWrite(7, LOW);
  float cm = pulseIn(6, HIGH) / 58.0;
  Serial.println(cm);
  digitalWrite(13, cm > 0 && cm < 20);
  delay(60);
}`,
  },
  temperatura: {
    nome: 'Temperatura com LM35',
    ligacoes: 'LM35: +Vs 5V · saída A0 · GND · LED no D13',
    run(io, c) {
      io.write('d13', (adc(io, 'a0') * 500) / 1023 > c.alarme);
      return 0.1;
    },
    codigo: (c) => `void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  float t = analogRead(A0) * 500.0 / 1023; // 10 mV/°C
  Serial.println(t);
  digitalWrite(13, t > ${c.alarme});
  delay(500);
}`,
  },
  presenca: {
    nome: 'Alarme de presença (PIR)',
    ligacoes: 'PIR: VCC 5V · OUT D2 · GND · buzzer no D8',
    run(io) {
      const alguem = digital(io, 'd2');
      io.write('d13', alguem);
      io.write('d8', alguem);
      return 0.05;
    },
    codigo: () => `void setup() {
  pinMode(2, INPUT);
  pinMode(8, OUTPUT);
  pinMode(13, OUTPUT);
}
void loop() {
  bool alguem = digitalRead(2);
  digitalWrite(8, alguem);
  digitalWrite(13, alguem);
}`,
  },
  servo: {
    nome: 'Servo em varredura',
    ligacoes: 'Servo: marrom GND · vermelho 5V · laranja D9',
    run(io) {
      io.pwm('d9', dutyServo(varredura(io.t)));
      return 0.25 - (io.t % 0.25);
    },
    codigo: () => `#include <Servo.h>
Servo servo;
void setup() {
  servo.attach(9);
}
void loop() {
  for (int a = 0; a <= 180; a += 15) { servo.write(a); delay(250); }
  for (int a = 165; a > 0; a -= 15) { servo.write(a); delay(250); }
}`,
  },
  servopot: {
    nome: 'Servo com potenciômetro',
    ligacoes: 'Potenciômetro em A0 · sinal do servo no D9',
    run(io) {
      io.pwm('d9', dutyServo((adc(io, 'a0') / 1023) * 180));
      return 0.02;
    },
    codigo: () => `#include <Servo.h>
Servo servo;
void setup() {
  servo.attach(9);
}
void loop() {
  servo.write(map(analogRead(A0), 0, 1023, 0, 180));
  delay(20);
}`,
  },
  melodia: {
    nome: 'Melodia no buzzer',
    ligacoes: 'Buzzer: + no D8 · − no GND',
    run(io) {
      if (nota(io.t)) io.pwm('d8', 0.5);
      else io.write('d8', false);
      return 0.015;
    },
    codigo: () => `// Ode à Alegria (Beethoven)
int notas[] = {330,330,349,392, 392,349,330,294,
               262,262,294,330, 330,294,294,0};
void setup() {}
void loop() {
  for (int i = 0; i < 16; i++) {
    if (notas[i]) tone(8, notas[i], 255);
    delay(${PASSO * 1000});
  }
}`,
  },
};

/* ================= Arduino Uno ================= */

const Y_FRENTE = -125,
  Y_FUNDO = 112.5;
const fileira = (nomes, x0, y, passo = 12.5) => nomes.map(([id, rotulo], i) => ({ id, rotulo, x: x0 + i * passo, y }));
// Posições da placa real, USB à esquerda. Pinos sem `id` existem mas não ligam (RX, TX, AREF...).
const PINOS = [
  ...fileira(
    [
      ['', 'SCL'],
      ['', 'SDA'],
      ['', 'AREF'],
      ['gnd3', 'GND'],
    ],
    -75,
    Y_FUNDO,
  ),
  ...fileira(
    [13, 12, 11, 10, 9, 8].map((n) => ['d' + n, [11, 10, 9].includes(n) ? '~' + n : String(n)]),
    -25,
    Y_FUNDO,
  ),
  ...fileira(
    [7, 6, 5, 4, 3, 2].map((n) => ['d' + n, [6, 5, 3].includes(n) ? '~' + n : String(n)]),
    62.5,
    Y_FUNDO,
  ),
  ...fileira(
    [
      ['', 'TX1'],
      ['', 'RX0'],
    ],
    137.5,
    Y_FUNDO,
  ),
  ...fileira(
    [
      ['', ''],
      ['', 'IOREF'],
      ['', 'RESET'],
      ['3v3', '3V3'],
      ['5v', '5V'],
      ['gnd', 'GND'],
      ['gnd2', 'GND'],
      ['vin', 'VIN'],
    ],
    -25,
    Y_FRENTE,
  ),
  ...fileira(
    [0, 1, 2, 3, 4, 5].map((n) => ['a' + n, 'A' + n]),
    87.5,
    Y_FRENTE,
  ),
];
const GPIO = [...Array.from({ length: 12 }, (_, i) => 'd' + (i + 2)), ...Array.from({ length: 6 }, (_, i) => 'a' + i)];

function circuitoArduino(v) {
  const terminals = Object.fromEntries(PINOS.filter((p) => p.id).map((p) => [p.id, [p.x, p.y, 4]]));
  const elements = [
    { id: 'gnd2', type: 'R', nodes: ['gnd', 'gnd2'], R: 0.01 },
    { id: 'gnd3', type: 'R', nodes: ['gnd', 'gnd3'], R: 0.01 },
    // Regulador da entrada VIN e do 3V3.
    { id: 'reg', type: 'REG', nodes: ['vin', 'gnd', '5v'], vout: 5, dropout: 1.5, imax: 0.8 },
    { id: 'reg3', type: 'REG', nodes: ['5v', 'gnd', '3v3'], vout: 3.3, dropout: 0.2, imax: 0.15 },
    {
      id: 'mcu',
      type: 'MCU',
      nodes: ['gnd', '5v', ...GPIO],
      pins: GPIO,
      vmin: 4,
      rs: 25,
      run: PROGRAMAS[v.programa].run,
      cfg: { programa: v.programa, intervalo: v.intervalo, sinal: v.sinal, limiar: v.limiar, alarme: v.alarme },
    },
  ];
  if (v.usb) elements.unshift({ id: 'usb', type: 'V', nodes: ['5v', 'gnd'], V: 5, rs: 0.5, imax: 0.5 });
  return { terminals, elements };
}

/** O que o monitor serial (ou a saída do programa) mostra, refeito a partir das tensões nos pinos. */
function saida(v, s) {
  const vcc = volts(s, '5v');
  const leitura = (pino) => Math.round(clamp(volts(s, pino) / vcc, 0, 1) * 1023);
  const nivel = (pino) => (volts(s, pino) > 0.5 * vcc ? 'HIGH' : 'LOW');
  switch (v.programa) {
    case 'piscar':
      return ['Pino 13', nivel('d13')];
    case 'semaforo':
      return ['Sinal aceso', cor(s.t, v.sinal)];
    case 'botao':
      return ['Botão (D2)', volts(s, 'd2') < 0.3 * vcc ? 'apertado' : 'solto'];
    case 'potenciometro':
      return ['A0 → analogWrite', `${leitura('a0')} → ${Math.floor(leitura('a0') / 4)}`];
    case 'luz':
      return ['A0 (luz)', `${leitura('a0')} · LED ${nivel('d13') === 'HIGH' ? 'aceso' : 'apagado'}`];
    case 'distancia': {
      const echo = volts(s, 'd6');
      const cm = distancia(echo, vcc);
      // O sensor responde ao primeiro Trig uns 20 ms depois de ligado.
      if ((s.t ?? 1) < 0.05) return ['Monitor serial', 'aguardando o primeiro eco'];
      return ['Monitor serial', echo > 0.005 && cm <= 450 ? `${br(cm, 1)} cm` : '0 cm (sem eco)'];
    }
    case 'temperatura':
      return ['Monitor serial', `${br((leitura('a0') * 500) / 1023, 1)} °C`];
    case 'presenca':
      return ['Sensor (D2)', volts(s, 'd2') > 0.6 * vcc ? 'movimento!' : 'sem movimento'];
    case 'servo':
      return ['servo.write', `${varredura(s.t)}°`];
    case 'servopot':
      return ['servo.write', `${Math.round((leitura('a0') / 1023) * 180)}°`];
    default:
      return ['Nota no D8', nota(s.t)?.[0] ?? 'pausa'];
  }
}

function desenharArduino(k) {
  const W = 337.5,
    D = 262.5;
  const contorno = new T.Shape();
  const x = W / 2,
    y = D / 2;
  contorno.moveTo(-x, -y);
  contorno.lineTo(x - 22, -y);
  contorno.lineTo(x, -y + 22);
  contorno.lineTo(x, y - 40);
  contorno.lineTo(x - 14, y - 24);
  contorno.lineTo(x - 14, y);
  contorno.lineTo(-x, y);
  L.put(k, new T.ExtrudeGeometry(contorno, { depth: 2, bevelEnabled: false }), L.material('#00828c', 'gloss'), {
    at: [0, 0, 0],
  });
  L.contactShadow(k, W / 1.6, D / 1.6);

  // Barras fêmea: baixas, para o jumper (z = 4) ficar encaixado nelas.
  for (const [x0, x1, py] of [
    [-75, 37.5, Y_FUNDO],
    [62.5, 150, Y_FUNDO],
    [-25, 62.5, Y_FRENTE],
    [87.5, 150, Y_FRENTE],
  ])
    box(k, x1 - x0 + 12.5, 12.5, 3.5, '#131418', [(x0 + x1) / 2, py, 3.75]);
  for (const p of PINOS) {
    box(k, 5, 5, 0.3, '#8d949c', [p.x, p.y, 5.6], 'metal', { shadow: false });
    if (p.rotulo) ink(k, p.rotulo, 26, 10, [p.x, p.y - Math.sign(p.y) * 22, 2.2], { turn: PI / 2 });
  }
  ink(k, 'DIGITAL (PWM ~)', 120, 11, [50, 62, 2.2]);
  ink(k, 'POWER', 56, 11, [15, -80, 2.2]);
  ink(k, 'ANALOG IN', 70, 11, [118, -80, 2.2]);
  ink(k, 'ARDUINO', 118, 30, [50, 30, 2.2]);
  ink(k, 'UNO', 66, 22, [50, 3, 2.2]);

  // USB-B e conector de força, sobrando para fora da placa.
  box(k, 80, 60, 54, '#c3c9d0', [-145, 60, 29], 'brushed');
  box(k, 1, 42, 36, '#20232a', [-185.5, 60, 30]);
  box(k, 2, 26, 9, '#d9dde2', [-186, 60, 30]);
  box(k, 70, 46, 54, '#15161a', [-147, -82, 29]);
  L.put(k, new T.CylinderGeometry(16, 16, 2, 32).rotateZ(PI / 2), L.material('#2c2f36', 'rubber'), {
    at: [-182.5, -82, 32],
  });
  L.put(k, new T.CylinderGeometry(4, 4, 6, 16).rotateZ(PI / 2), L.material('#c9ced5', 'chrome'), {
    at: [-184, -82, 32],
  });
  // ATmega328P em DIP-28.
  box(k, 176, 40, 4, '#1b1c20', [62, -42, 4]);
  for (let i = 0; i < 14; i++)
    for (const s of [-1, 1]) box(k, 5, 8, 5, '#c5ccd4', [-23 + i * 13, -42 + s * 21, 4.5], 'metal');
  box(k, 176, 36, 16, '#1d1f24', [62, -42, 14], 'epoxy');
  ink(k, 'ATMEGA328P-PU', 120, 16, [66, -42, 22.2], { color: '#b4bac2' });
  // USB-serial, cristal, capacitores, reset e ICSP.
  box(k, 34, 34, 7, '#1d1f24', [-62, 48, 5.5], 'epoxy');
  L.put(k, new T.CapsuleGeometry(9, 30, 4, 16).rotateZ(PI / 2), L.material('#cfd4da', 'brushed'), {
    at: [-62, 8, 8],
  });
  for (const cy of [-42, -74]) {
    L.put(k, cylZ(15, 30), L.material('#c9ced5', 'chrome'), { at: [-88, cy + 8, 17] });
    box(k, 30, 6, 0.4, '#20232a', [-88, cy + 19, 32.3], 'plastic', { shadow: false });
  }
  box(k, 30, 30, 9, '#c9ced5', [-145, 112, 6.5], 'brushed');
  L.put(k, cylZ(9, 9), L.material('#c8342c', 'gloss'), { at: [-145, 112, 15] });
  ink(k, 'RESET', 34, 10, [-145, 90, 2.2]);
  for (let i = 0; i < 6; i++)
    box(k, 3, 3, 24, '#d9b24a', [146 + (i % 2) * 12, -28 + Math.floor(i / 2) * 12, 13], 'metal');
  box(k, 26, 38, 6, '#15161a', [152, -16, 5]);
  ink(k, 'ICSP', 30, 10, [152, 12, 2.2]);

  const led = (px, py, cor, rotulo) => {
    const mat = L.material('#d8d6c8', 'gloss', { emissive: new T.Color(cor), emissiveIntensity: 0 });
    L.put(k, new T.BoxGeometry(12, 7, 4), mat, { at: [px, py, 4] });
    ink(k, rotulo, 16, 10, [px - 17, py, 2.2]);
    const halo = L.glow(k, { at: [px, py, 9], color: cor, size: 36, level: 0 });
    return (aceso) => {
      mat.emissiveIntensity = aceso ? 1.6 : 0;
      halo.set(aceso ? 0.9 : 0);
    };
  };
  return { on: led(116, 36, '#37e06a', 'ON'), l: led(-20, 58, '#ffb020', 'L') };
}

const arduino = {
  id: 'elx-arduino',
  name: 'Arduino Uno',
  words: 'microcontrolador placa programar robótica atmega código sketch',
  icon: 'M2 5h20v14H2zM2 8h4v4H2M8 16h9M6 8h12M9 11h7v2H9z',
  params: [
    {
      key: 'programa',
      label: 'Programa',
      value: 'piscar',
      options: Object.entries(PROGRAMAS).map(([id, p]) => [id, p.nome]),
    },
    {
      key: 'intervalo',
      label: 'Intervalo',
      unit: 'ms',
      min: 100,
      max: 2000,
      step: 50,
      value: 500,
      when: (v) => v.programa === 'piscar',
    },
    {
      key: 'sinal',
      label: 'Verde e vermelho',
      unit: 's',
      min: 1,
      max: 10,
      step: 1,
      value: 3,
      when: (v) => v.programa === 'semaforo',
    },
    {
      key: 'limiar',
      label: 'Acender abaixo de',
      min: 0,
      max: 1023,
      step: 1,
      value: 500,
      when: (v) => v.programa === 'luz',
    },
    {
      key: 'alarme',
      label: 'Alarme acima de',
      unit: '°C',
      min: 0,
      max: 100,
      step: 1,
      value: 30,
      when: (v) => v.programa === 'temperatura',
    },
    { key: 'som', label: 'Ouvir a melodia', value: true, when: (v) => v.programa === 'melodia' },
    { key: 'usb', label: 'Cabo USB ligado', value: true },
  ],
  circuit: circuitoArduino,
  readings(v, s) {
    const p = PROGRAMAS[v.programa];
    const corrente = Math.abs(s?.i.mcu ?? 0);
    const estado = !s
      ? ['Placa', 'ligue um jumper para simular']
      : volts(s, '5v') < 4
        ? ['Placa', 'sem alimentação (USB ou VIN 7–12 V)']
        : saida(v, s);
    return [
      ['Ligações', p.ligacoes],
      estado,
      corrente > 0.04
        ? ['Atenção', `${si(corrente, 'A')} num pino (máx. 40 mA): falta resistor?`]
        : ['Maior corrente num pino', si(corrente, 'A')],
      ['Código', p.codigo(v)],
    ];
  },
  model:
    'ATmega328P simplificado: saídas de 5 V com 25 Ω, pull-up de 35 kΩ e ADC de 10 bits. O PWM não é chaveado: vale a corrente média.',
  build(k, v) {
    const leds = desenharArduino(k);
    k.onCircuit((s) => {
      const ligado = volts(s, '5v') > 4;
      leds.on(ligado);
      leds.l(ligado && volts(s, 'd13') > 2.5);
      if (v.programa === 'melodia' && v.som && ligado && s.linked) tone(nota(s.t)?.[1]);
    });
  },
};

/* ================= Fonte de protoboard MB102 ================= */

// Trilhas da protoboard (`boardLayout` em ../../circuits/look.js): nas duas bordas o + fica do lado de cima.
const TRILHAS = { mais1: 106.25, menos1: 93.75, mais2: -93.75, menos2: -106.25 };
const SAIDAS = [
  ['5', '5 V'],
  ['3.3', '3,3 V'],
  ['0', 'Desligada'],
];
const mb102 = {
  id: 'elx-fonte-mb102',
  name: 'Fonte de protoboard',
  words: 'mb102 alimentação 5v 3,3v módulo usb energia',
  icon: 'M3 7h18v10H3zM6 17v3M9 17v3M15 17v3M18 17v3M10 10l-2 3h4l-2 3',
  params: [
    { key: 'ligada', label: 'Ligada', value: true },
    { key: 'cima', label: 'Trilhas de cima', options: SAIDAS, value: '5' },
    { key: 'baixo', label: 'Trilhas de baixo', options: SAIDAS, value: '5' },
  ],
  circuit(v) {
    const terminals = Object.fromEntries(Object.entries(TRILHAS).map(([nome, y]) => [nome, [0, y, 4]]));
    const elements = [{ id: 'comum', type: 'R', nodes: ['menos1', 'menos2'], R: 0.01 }];
    for (const [n, lado] of [
      [1, v.cima],
      [2, v.baixo],
    ])
      if (v.ligada && +lado > 0)
        elements.push({ id: 'v' + n, type: 'V', nodes: ['mais' + n, 'menos' + n], V: +lado, rs: 0.3, imax: 0.7 });
    return { terminals, elements };
  },
  readings: (v, s) => [
    ['Trilhas de cima', s ? si(volts(s, 'mais1', 'menos1'), 'V') : '—'],
    ['Trilhas de baixo', s ? si(volts(s, 'mais2', 'menos2'), 'V') : '—'],
    ['Corrente em cima', si(Math.abs(s?.i.v1 ?? 0), 'A')],
    ['Corrente embaixo', si(Math.abs(s?.i.v2 ?? 0), 'A')],
  ],
  model: 'Duas saídas reguladas com negativo comum, 0,3 Ω e limite de 700 mA. Entrada (6,5–12 V) não simulada.',
  build(k, v) {
    box(k, 160, 236, 5, '#15161a', [-78, 0, 16], 'gloss');
    for (const y of Object.values(TRILHAS)) {
      box(k, 3.5, 3.5, 20, '#d9b24a', [0, y, 9], 'metal');
      box(k, 11, 11, 7, '#17181c', [0, y, 10]);
    }
    // Conector de força, USB, chave e reguladores.
    box(k, 70, 48, 52, '#15161a', [-125, 66, 45]);
    L.put(k, new T.CylinderGeometry(15, 15, 2, 32).rotateZ(PI / 2), L.material('#2c2f36', 'rubber'), {
      at: [-161, 66, 48],
    });
    box(k, 50, 66, 34, '#c3c9d0', [-130, -58, 36], 'brushed');
    for (const y of [28, -12]) {
      box(k, 36, 30, 10, '#1d1f24', [-62, y, 23.5], 'epoxy');
      box(k, 12, 30, 3, '#c3c9d0', [-86, y, 20], 'metal');
    }
    L.pushButton(k, { at: [-102, 4, 18], pressed: !!v.ligada, color: 'white', r: 13 });
    for (const [y, lado, nome] of [
      [88, v.cima, 'CIMA'],
      [-88, v.baixo, 'BAIXO'],
    ]) {
      for (let i = 0; i < 3; i++) box(k, 4, 4, 18, '#d9b24a', [-52 + i * 13, y, 27], 'metal');
      box(k, 27, 11, 14, '#e8c51e', [-39 + (lado === '5' ? -6.5 : lado === '3.3' ? 6.5 : 30), y, 27]);
      ink(k, `${nome}  5V · OFF · 3V3`, 96, 11, [-44, y - Math.sign(y) * 16, 18.7]);
    }
    ink(k, 'MB102', 60, 18, [-40, 56, 18.7]);
    for (const [nome, y] of Object.entries(TRILHAS))
      ink(k, nome.startsWith('mais') ? '+' : '−', 12, 12, [-13, y, 18.7]);
    const mat = L.material('#d8d6c8', 'gloss', { emissive: new T.Color('#37e06a'), emissiveIntensity: 0 });
    L.put(k, new T.BoxGeometry(11, 8, 5), mat, { at: [-18, 0, 21] });
    k.onCircuit((s) => {
      mat.emissiveIntensity = volts(s, 'mais1', 'menos1') > 1 || volts(s, 'mais2', 'menos2') > 1 ? 1.6 : 0;
    });
  },
};

/* ================= Sensores ================= */

/** Pontos dos terminais de um módulo, em passos de 12,5 a partir de x0. */
const emLinha = (nomes, x0, y = 0) => Object.fromEntries(nomes.map((n, i) => [n, [x0 + 12.5 * i, y, 4]]));

const HC = emLinha(['vcc', 'trig', 'echo', 'gnd'], -25);
const hcsr04 = {
  id: 'elx-hcsr04',
  name: 'Sensor ultrassônico',
  words: 'hc-sr04 distância ultrassom sonar robô',
  icon: 'M3 7h18v10H3zM8 12h.01M16 12h.01M8 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6M16 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6',
  params: [{ key: 'distancia', label: 'Distância do obstáculo', unit: 'cm', min: 2, max: 400, step: 1, value: 30 }],
  circuit: (v) => ({
    terminals: HC,
    elements: [
      { id: 'consumo', type: 'R', nodes: ['vcc', 'gnd'], R: 330 },
      { id: 'entrada', type: 'R', nodes: ['trig', 'gnd'], R: 1e5 },
      {
        id: 'mcu',
        type: 'MCU',
        nodes: ['gnd', 'vcc', 'trig', 'echo'],
        pins: ['trig', 'echo'],
        vmin: 4,
        cfg: { cm: v.distancia },
        run(io, c) {
          if (io.read('trig') > 3e-4) io.pwm('echo', (c.cm * US_POR_CM) / PERIODO_ECO);
          else io.write('echo', false);
          return 0.02;
        },
      },
    ],
  }),
  readings: (v, s) => [
    ['Distância', `${br(v.distancia)} cm`],
    ['Pulso no Echo', `${br(v.distancia * 58)} µs`],
    [
      'Estado',
      !s || volts(s, 'vcc') < 4 ? 'sem alimentação' : volts(s, 'echo') > 0.005 ? 'medindo' : 'sem pulso no Trig',
    ],
  ],
  model: 'Echo dura 58 µs por centímetro (ida e volta do som). Os pulsos são representados pela tensão média.',
  build(k, v) {
    const azul = L.material('#1762a8', 'gloss');
    L.put(k, new T.BoxGeometry(225, 4, 100), azul, { at: [0, 14, 66] });
    pinHeader(k, Object.values(HC));
    for (const [x] of Object.values(HC)) box(k, 3, 16, 3, '#d9b24a', [x, 7, 20], 'metal');
    for (const [x, letra] of [
      [-65, 'T'],
      [65, 'R'],
    ]) {
      L.put(k, cylY(40, 46), L.material('#c3c9d0', 'brushed'), { at: [x, -11, 70] });
      L.put(k, cylY(31, 2), L.material('#22242a', 'rubber'), { at: [x, -35, 70] });
      L.put(k, new T.TorusGeometry(34, 4, 10, 48).rotateX(PI / 2), L.material('#e0e4e8', 'chrome'), {
        at: [x, -34, 70],
      });
      ink(k, letra, 16, 16, [x, 11.8, 24], { face: 'front' });
    }
    ink(k, 'HC-SR04', 58, 14, [0, 11.8, 108], { face: 'front' });
    ink(k, 'Vcc Trig Echo Gnd', 74, 10, [-6, 11.8, 28], { face: 'front' });
    L.contactShadow(k, 140, 40, { at: [0, 6, 0] });
    // Ondas na frente dos transdutores enquanto mede.
    const mat = new T.MeshBasicMaterial({ color: '#4aa3ff', transparent: true, opacity: 0, depthWrite: false });
    const ondas = [0, 1, 2].map(() => {
      const arco = new T.Mesh(new T.TorusGeometry(1, 0.035, 6, 32, PI / 2), mat.clone());
      arco.rotation.z = -PI * 0.75;
      arco.position.set(0, -40, 70);
      arco.raycast = () => {};
      k.root.add(arco);
      return arco;
    });
    let medindo = false;
    const mostrar = (t) =>
      ondas.forEach((o, i) => {
        const f = (t * 0.9 + i / 3) % 1;
        o.scale.setScalar(20 + f * 80);
        o.material.opacity = medindo ? 0.7 * (1 - f) : 0;
        o.visible = medindo;
      });
    mostrar(0);
    k.onCircuit((s) => (medindo = volts(s, 'echo') > 0.005));
    return mostrar;
  },
};

const LM = emLinha(['vs', 'out', 'gnd'], -12.5);
const lm35 = {
  id: 'elx-lm35',
  name: 'Sensor de temperatura',
  words: 'lm35 temperatura termômetro analógico calor',
  icon: 'M10 4h4v9a4 4 0 1 1-4 0zM12 9v7M17 6h3M17 10h2',
  params: [{ key: 'temperatura', label: 'Temperatura', unit: '°C', min: 0, max: 100, step: 0.5, value: 25 }],
  circuit: (v) => ({
    terminals: LM,
    elements: [
      { id: 'consumo', type: 'R', nodes: ['vs', 'gnd'], R: 80000 },
      {
        id: 'mcu',
        type: 'MCU',
        nodes: ['gnd', 'vs', 'out'],
        pins: ['out'],
        vmin: 4,
        rs: 1,
        cfg: { graus: v.temperatura },
        run(io, c) {
          io.analog('out', c.graus * 0.01);
          return 0.05;
        },
      },
    ],
  }),
  readings: (v, s) => [
    ['Temperatura', `${br(v.temperatura, 1)} °C`],
    ['Saída', s ? si(volts(s, 'out'), 'V') : '—'],
    ['Pinos', '+Vs · saída · GND (face plana à frente)'],
  ],
  model: 'Saída de 10 mV/°C com alimentação de 4 a 30 V. Sem temperaturas negativas (fonte simples).',
  build(k) {
    L.to92(k, { label: ['LM35', 'DZ'], terminals: Object.values(LM) });
  },
};

const PIR = emLinha(['vcc', 'out', 'gnd'], -12.5, -50);
const pir = {
  id: 'elx-pir',
  name: 'Sensor de presença PIR',
  words: 'hc-sr501 movimento infravermelho alarme',
  icon: 'M4 19h16M6 19a6 6 0 0 1 12 0M12 8V4M6 10L4 8M18 10l2-2',
  params: [{ key: 'movimento', label: 'Há movimento', value: false }],
  circuit: (v) => ({
    terminals: PIR,
    elements: [
      { id: 'consumo', type: 'R', nodes: ['vcc', 'gnd'], R: 1e5 },
      {
        id: 'mcu',
        type: 'MCU',
        nodes: ['gnd', 'vcc', 'out'],
        pins: ['out'],
        vmin: 4.5,
        rs: 1000,
        cfg: { movimento: v.movimento },
        run(io, c) {
          io.analog('out', c.movimento ? 3.3 : 0);
          return 0.05;
        },
      },
    ],
  }),
  readings: (v, s) => [
    ['Movimento', v.movimento ? 'detectado' : 'nenhum'],
    ['Saída OUT', s ? si(volts(s, 'out'), 'V') : '—'],
    ['Estado', !s || volts(s, 'vcc') < 4.5 ? 'sem alimentação (5 V)' : 'ligado'],
  ],
  model: 'Módulo HC-SR501: saída de 3,3 V enquanto há movimento. Tempo de retenção não simulado.',
  build(k, v) {
    box(k, 160, 130, 5, '#15703f', [0, 8, 14], 'gloss');
    pinHeader(k, Object.values(PIR));
    box(k, 112, 112, 12, '#e4e2da', [0, 14, 22]);
    const dome = new T.SphereGeometry(52, 14, 7, 0, PI * 2, 0, PI / 2).rotateX(PI / 2);
    L.put(k, dome, L.material('#dcdad2', 'gloss', { flatShading: true }), { at: [0, 14, 28] });
    ink(k, 'VCC OUT GND', 60, 10, [0, -52, 16.8]);
    L.contactShadow(k, 100, 90, { at: [0, 8, 0] });
    if (v.movimento) L.glow(k, { at: [0, 14, 84], color: '#ff5040', size: 70, level: 0.7 });
  },
};

/* ================= Atuadores ================= */

const SG = emLinha(['gnd', 'vcc', 'sinal'], -12.5, -100);
const sg90 = {
  id: 'elx-sg90',
  name: 'Micro servo SG90',
  words: 'servomotor servo motor braço robô 9g',
  icon: 'M5 10h14v10H5zM2 14h3M19 14h3M12 10V6M12 6l7-3',
  params: [],
  circuit: () => ({
    terminals: SG,
    elements: [
      { id: 'motor', type: 'R', nodes: ['vcc', 'gnd'], R: 500, pmax: 0.3 },
      { id: 'entrada', type: 'R', nodes: ['sinal', 'gnd'], R: 1e5 },
    ],
  }),
  readings(v, s) {
    const angulo = anguloServo(s);
    return [
      ['Braço', angulo === null ? 'parado' : `${br(angulo)}°`],
      ['Pulso', angulo === null ? 'sem sinal' : `${br(pulsoServo(angulo), 2)} ms`],
      ['Fios', 'marrom GND · vermelho 5 V · laranja sinal'],
    ];
  },
  model: 'Pulso de 544 a 2400 µs a cada 20 ms leva o braço de 0° a 180°. Alimentação de 4 a 6 V.',
  build(k) {
    const azul = L.material('#1e63c4', 'gloss', { transparent: true, opacity: 0.92 });
    L.put(k, new T.BoxGeometry(115, 60, 108), azul, { at: [0, 20, 56] });
    L.put(k, new T.BoxGeometry(160, 56, 11), azul, { at: [0, 20, 82] });
    L.put(k, cylZ(29, 24), azul, { at: [-27, 20, 122] });
    L.put(k, cylZ(13, 14), azul, { at: [13, 20, 117] });
    L.put(k, cylZ(11, 12, 20), L.material('#e9e7df', 'plastic'), { at: [-27, 20, 140] });
    ink(k, 'TowerPro', 76, 18, [0, -10.3, 56], { face: 'front' });
    ink(k, 'Micro Servo SG90', 96, 14, [0, -10.3, 34], { face: 'front' });
    const braco = group(k, [-27, 20, 148]);
    box(k, 96, 14, 6, '#f1efe8', [36, 0, 0], 'plastic', { to: braco });
    L.put(k, cylZ(14, 8), L.material('#f1efe8', 'plastic'), { at: [0, 0, 0], to: braco });
    L.put(k, cylZ(4, 3), L.material('#c9ced5', 'chrome'), { at: [0, 0, 5], to: braco });
    pinHeader(k, Object.values(SG));
    Object.values(SG).forEach(([x, y], i) =>
      L.lead(
        k,
        [
          [x * 0.6, -11, 16],
          [x * 0.6, -45, 7],
          [x, -75, 9],
          [x, y, 16],
        ],
        {
          radius: 3.4,
          color: ['#6b3d22', '#d42a25', '#e86a14'][i],
          bend: 14,
        },
      ),
    );
    L.contactShadow(k, 90, 46, { at: [0, 20, 0] });
    // 0° aponta para a direita; 180°, para a esquerda (visto de cima).
    braco.rotation.z = PI / 2;
    k.onCircuit((s) => {
      const angulo = anguloServo(s);
      if (angulo !== null) braco.rotation.z = (angulo * PI) / 180;
    });
  },
};
/** Ângulo pedido pelo sinal, ou null sem alimentação ou sem um pulso válido. */
function anguloServo(s) {
  const vcc = volts(s, 'vcc');
  if (!s || vcc < 4) return null;
  const pulso = (volts(s, 'sinal') / vcc) * 20; // ms
  return pulso < 0.4 || pulso > 2.6 ? null : clamp((pulso - PULSO_0) / (PULSO_180 - PULSO_0), 0, 1) * 180;
}

const SEM = emLinha(['gnd', 'r', 'y', 'g'], -25, -75);
const semaforo = {
  id: 'elx-led-semaforo',
  name: 'Módulo semáforo',
  words: 'leds vermelho amarelo verde trânsito sinal',
  icon: 'M8 3h8v18H8zM12 7h.01M12 12h.01M12 17h.01',
  params: [],
  circuit: () => ({
    terminals: SEM,
    elements: [
      ['r', 1e-18],
      ['y', 4e-19],
      ['g', 2e-20],
    ].flatMap(([cor, Is]) => [
      { id: 'res' + cor, type: 'R', nodes: [cor, 'a' + cor], R: 220 },
      { id: cor, type: 'D', nodes: ['a' + cor, 'gnd'], Is, n: 2, imax: 0.03 },
    ]),
  }),
  readings: (v, s) =>
    [
      ['r', 'Vermelho'],
      ['y', 'Amarelo'],
      ['g', 'Verde'],
    ].map(([cor, nome]) => [nome, si(Math.max(0, s?.i[cor] ?? 0), 'A')]),
  model: 'Três LEDs de cátodo comum, cada um com seu resistor de 220 Ω já na placa: liga direto no Arduino.',
  build(k) {
    box(k, 80, 190, 5, '#15161a', [-6, 10, 14], 'gloss');
    pinHeader(k, Object.values(SEM));
    const leds = [
      ['r', '#ff2a20', 76],
      ['y', '#ffc21a', 24],
      ['g', '#22e060', -28],
    ].map(([id, cor, y]) => {
      const mat = L.material(cor, 'gloss', {
        emissive: new T.Color(cor),
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.9,
      });
      L.put(k, cylZ(22, 8), mat, { at: [-6, y, 20] });
      L.put(k, new T.SphereGeometry(20, 28, 14, 0, PI * 2, 0, PI / 2).rotateX(PI / 2), mat, { at: [-6, y, 24] });
      const halo = L.glow(k, { at: [-6, y, 40], color: cor, size: 100, level: 0 });
      return [
        id,
        (i) => {
          const nivel = clamp((i ?? 0) / 0.012, 0, 1);
          mat.emissiveIntensity = nivel * 1.4;
          halo.set(nivel * 0.85);
        },
      ];
    });
    ink(k, 'GND R  Y  G', 56, 10, [-6, -58, 16.8]);
    L.contactShadow(k, 50, 115, { at: [-6, 10, 0] });
    k.onCircuit((s) => leds.forEach(([cor, acender]) => acender(s.i[cor])));
  },
};

/* ================= Bateria de 9 V com clipe ================= */

const clipe = {
  id: 'elx-clipe-9v',
  name: 'Bateria 9 V com clipe',
  words: 'bateria pilha 9 volts clipe energia vin',
  icon: 'M5 7h14v14H5zM8 7V4h3v3M14 7V4h2v3M9 14h6M12 11v6',
  params: [{ key: 'tensao', label: 'Tensão da bateria', unit: 'V', min: 6, max: 9.6, step: 0.1, value: 9 }],
  circuit: (v) => ({
    terminals: { mais: [150, -12.5, 4], menos: [150, 12.5, 4] },
    elements: [{ id: 'v', type: 'V', nodes: ['mais', 'menos'], V: v.tensao, rs: 2 }],
  }),
  readings: (v, s) => [
    ['Tensão nos fios', s ? si(volts(s, 'mais', 'menos'), 'V') : `${br(v.tensao, 1)} V`],
    ['Corrente', si(Math.abs(s?.i.v ?? 0), 'A')],
    ['Fios', 'vermelho + · preto −'],
  ],
  model: 'Bateria alcalina com 2 Ω de resistência interna; a descarga não é simulada.',
  build(k, v) {
    box(k, 200, 130, 84, '#1c1e24', [-70, 0, 43], 'gloss');
    box(k, 62, 131, 85, '#c9773f', [-139, 0, 43], 'metal');
    ink(k, '9V', 80, 56, [-40, 0, 85.7], { color: '#f4f6f8' });
    ink(k, 'ALCALINA 6LR61', 130, 18, [-50, -65.6, 36], { face: 'front' });
    box(k, 26, 112, 70, '#121317', [43, 0, 43], 'rubber');
    for (const [y, cor] of [
      [-30, '#d42a25'],
      [30, '#1b1d22'],
    ]) {
      const fim = Math.sign(y) * 12.5;
      L.lead(
        k,
        [
          [55, y, 44],
          [85, y, 40],
          [112, fim, 9],
          [150, fim, 14],
        ],
        { radius: 3.6, color: cor, bend: 16 },
      );
      box(k, 3, 3, 14, '#d9b24a', [150, fim, 7], 'metal');
      box(k, 9, 9, 9, cor, [150, fim, 16]);
    }
    ink(k, '+', 18, 18, [43, -32, 78.4]);
    ink(k, '−', 18, 18, [43, 32, 78.4]);
    L.contactShadow(k, 140, 90, { at: [-55, 0, 0] });
  },
};

export default {
  groups: [{ name: 'Kit do aluno', parts: [arduino, mb102, clipe, semaforo, sg90, hcsr04, lm35, pir] }],
  scenes: [],
};
