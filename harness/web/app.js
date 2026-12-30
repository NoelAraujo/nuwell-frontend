'use strict';

// Todo texto vindo do modelo ou do servidor entra por textContent ou nós de texto, nunca por innerHTML.

const $ = (id) => document.getElementById(id);
const FINAIS = ['concluido', 'cancelado', 'erro', 'limite'];
const TIPOS = {
  atividade: 'Atividade', caixa: 'Caixa de destaque', cena3d: 'Cena 3D', citacao: 'Citação', codigo: 'Código',
  comparacao: 'Comparação', dinamico: 'Bloco dinâmico', dispositivo: 'Dispositivo', equacao: 'Equação', figura: 'Figura',
  formas: 'Formas', grafos: 'Grafo', imagem: 'Imagem', indicador: 'Indicador', latex: 'LaTeX', lista: 'Lista',
  objeto3d: 'Objeto 3D', relogio: 'Relógio', tabela: 'Tabela', texto: 'Texto', timeline: 'Linha do tempo',
  titulo: 'Título', vazado: 'Texto vazado', video: 'Vídeo',
};
const FERRAMENTAS = {
  descrever_bloco: 'Consultar os campos de um bloco', adicionar_bloco: 'Adicionar um bloco', alterar_bloco: 'Alterar um bloco',
  remover_bloco: 'Remover um bloco', novo_slide: 'Criar um slide', configurar_slide: 'Configurar um slide',
  configurar_aula: 'Configurar a aula', ver_aula: 'Ler a aula atual',
};
const FINAL_TEXTO = {
  concluido: 'A execução foi concluída.',
  cancelado: 'A execução foi cancelada.',
  erro: 'A execução terminou com um erro.',
  limite: 'A execução parou porque atingiu o limite de voltas.',
};

let estado = null; // última resposta de /api/estado
let execucao = null; // execução acompanhada nesta página
let enviando = false;
let versaoAula = 0; // descarta respostas antigas do resumo da aula
let blocosVistos = null;
let consultando = false;
let temporizadorConsulta;

/* ---------- Preferências ---------- */

function ler(chave) {
  try { return localStorage.getItem('harness:' + chave); } catch { return null; }
}
function gravar(chave, valor) {
  try { localStorage.setItem('harness:' + chave, valor); } catch { /* armazenamento indisponível */ }
}

function aplicarTema(tema) {
  document.documentElement.dataset.theme = tema;
  $('tema').textContent = tema === 'dark' ? 'Usar tema claro' : 'Usar tema escuro';
}
const escuroDoSistema = matchMedia('(prefers-color-scheme: dark)');
aplicarTema(ler('tema') || (escuroDoSistema.matches ? 'dark' : 'light'));
escuroDoSistema.addEventListener('change', (e) => { if (!ler('tema')) aplicarTema(e.matches ? 'dark' : 'light'); });
$('tema').addEventListener('click', () => {
  const tema = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  gravar('tema', tema);
  aplicarTema(tema);
});

for (const id of ['temperatura', 'contexto', 'voltas']) {
  $(id).value = ler(id) || '';
  $(id).addEventListener('change', () => gravar(id, $(id).value));
}
let querPensar = ler('pensar') !== 'nao';
$('pensar').checked = querPensar;
$('pensar').addEventListener('change', () => {
  querPensar = $('pensar').checked;
  gravar('pensar', querPensar ? 'sim' : 'nao');
});
$('pedido').value = ler('rascunho') || '';
$('material-aluno').checked = ler('material-aluno') === 'sim';
$('material-aluno').addEventListener('change', () => gravar('material-aluno', $('material-aluno').checked ? 'sim' : 'nao'));
$('pedido').addEventListener('input', () => { gravar('rascunho', $('pedido').value); atualizarControles(); });
$('avancado').addEventListener('toggle', () => {
  $('avancado').querySelector('summary').textContent =
    ($('avancado').open ? 'Ocultar' : 'Mostrar') + ' as configurações avançadas';
});

/* ---------- HTTP ---------- */

async function api(caminho, corpo) {
  const opcoes = corpo === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) };
  let resposta;
  try {
    resposta = await fetch(caminho, opcoes);
  } catch {
    const erro = new Error('Não foi possível falar com o servidor do harness. Confira se ele está rodando.');
    erro.status = 0;
    throw erro;
  }
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = new Error((dados && dados.erro) || `O servidor respondeu com o erro ${resposta.status}.`);
    erro.status = resposta.status;
    throw erro;
  }
  return dados || {};
}

/* ---------- Conexão e modelos ---------- */

function formatarTamanho(t) {
  if (typeof t !== 'number') return t ? String(t) : '';
  return (t / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' GB';
}

function modeloEscolhido() {
  return estado?.modelos?.find((m) => m.nome === $('modelo').value);
}

let assinaturaModelos = '';
function mostrarModelos(modelos) {
  const assinatura = JSON.stringify(modelos);
  if (assinatura === assinaturaModelos) return;
  assinaturaModelos = assinatura;
  const sel = $('modelo');
  const anterior = sel.value || ler('modelo');
  sel.replaceChildren();
  for (const m of modelos) {
    const detalhes = [formatarTamanho(m.tamanho), m.ferramentas ? '' : 'não usa ferramentas', m.pensa ? 'pensa' : '']
      .filter(Boolean).join(', ');
    const opcao = new Option(detalhes ? `${m.nome} (${detalhes})` : m.nome, m.nome);
    opcao.disabled = !m.ferramentas;
    sel.add(opcao);
  }
  const usaveis = modelos.filter((m) => m.ferramentas);
  if (!usaveis.length) {
    const texto = modelos.length ? 'Nenhum modelo instalado usa ferramentas.' : 'Nenhum modelo está instalado.';
    sel.add(new Option(texto, ''), 0);
    sel.value = '';
  } else {
    sel.value = (usaveis.find((m) => m.nome === anterior) || usaveis[0]).nome;
  }
}

function mostrarConexao() {
  const ollama = estado?.ollama;
  let situacao = 'erro', texto, aviso = '';
  if (!estado) {
    texto = 'O servidor do harness não respondeu.';
    aviso = 'Não foi possível falar com o servidor do harness. Inicie-o com o comando "python3 -m harness.servidor" e aguarde.';
  } else if (!ollama.ok) {
    texto = 'O Ollama está desconectado.';
    aviso = `O Ollama não respondeu em ${ollama.url}. Abra o Ollama ou rode o comando "ollama serve".` +
      (ollama.erro ? ` Detalhe do erro: ${ollama.erro}` : '');
  } else {
    situacao = 'ok';
    texto = ollama.versao ? `O Ollama está conectado (versão ${ollama.versao}).` : 'O Ollama está conectado.';
    if (!estado.modelos.length) {
      aviso = 'O Ollama não tem modelos instalados. Instale um com suporte a ferramentas, por exemplo com o comando "ollama pull qwen3:8b".';
    } else if (!estado.modelos.some((m) => m.ferramentas)) {
      aviso = 'Nenhum dos modelos instalados sabe usar ferramentas, que são necessárias para montar a aula. Instale outro, por exemplo com o comando "ollama pull qwen3:8b".';
    }
  }
  // Só reescreve quando muda, para o leitor de tela não repetir o aviso a cada consulta.
  if ($('conexao-texto').textContent !== texto) $('conexao-texto').textContent = texto;
  if ($('aviso-conexao-texto').textContent !== aviso) $('aviso-conexao-texto').textContent = aviso;
  $('conexao').dataset.estado = situacao;
  $('aviso-conexao').hidden = !aviso;
}

function atualizarControles() {
  const rodando = !!execucao && !execucao.fim;
  const modelo = modeloEscolhido();
  const conectado = !!estado?.ollama.ok;
  $('modelo').disabled = rodando || !conectado || !estado.modelos.some((m) => m.ferramentas);
  $('enviar').disabled = enviando || rodando || !conectado || !modelo?.ferramentas || !$('pedido').value.trim();
  $('enviar').textContent = rodando ? 'Há uma execução em andamento' : enviando ? 'Enviando o pedido' : 'Enviar o pedido';

  const semPensar = modelo && !modelo.pensa;
  $('pensar').disabled = !!semPensar;
  $('pensar').checked = semPensar ? false : querPensar;
  $('pensar-nota').textContent = semPensar
    ? 'Este modelo não tem a opção de pensar antes de agir.'
    : 'Com o pensamento ligado, a geração demora mais e costuma errar menos.';
  $('modelo-nota').textContent = estado && estado.modelos.some((m) => !m.ferramentas)
    ? 'Os modelos que não usam ferramentas aparecem desativados, porque não conseguem montar a aula.' : '';

  const temSlides = $('slides').childElementCount > 0;
  $('desfazer').disabled = rodando || !estado;
  $('nova').disabled = rodando || !estado;
  $('baixar').disabled = !temSlides || !estado;
  $('salvar').disabled = rodando || !temSlides || !estado;

  $('barra').hidden = !rodando;
  document.body.classList.toggle('rodando', rodando);
}
$('modelo').addEventListener('change', () => { gravar('modelo', $('modelo').value); atualizarControles(); });

async function consultar() {
  if (consultando) return;
  consultando = true;
  clearTimeout(temporizadorConsulta);
  const versao = versaoAula;
  try {
    estado = await api('/api/estado');
    mostrarModelos(estado.modelos);
    const e = estado.execucao;
    // Retoma a execução depois de recarregar a página ou quando ela foi iniciada em outra aba.
    if (e && (!execucao || (execucao.id !== e.id && !FINAIS.includes(e.estado)))) acompanhar(e.id);
    if (versao === versaoAula && (!execucao || execucao.fim)) mostrarAula(estado.aula);
  } catch {
    estado = null;
  }
  consultando = false;
  mostrarConexao();
  atualizarControles();
  temporizadorConsulta = setTimeout(consultar, estado?.ollama.ok ? 15000 : 4000);
}
$('tentar-de-novo').addEventListener('click', consultar);

/* ---------- Aula ---------- */

function el(tag, classe, texto) {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  if (texto !== undefined) no.textContent = texto;
  return no;
}

function mostrarAula(resumo) {
  const slides = resumo?.slides || [];
  $('aula-titulo').textContent = resumo?.titulo || 'A aula ainda não tem título.';
  $('aula-vazia').hidden = slides.length > 0;
  const vistos = new Set();
  $('slides').replaceChildren(...slides.map((slide, i) => {
    const item = el('li', 'slide');
    item.append(el('h3', '', `Slide ${i + 1}: ${slide.categoria || 'sem categoria'}`));
    const lista = el('ul', 'blocos');
    for (const bloco of slide.blocos) {
      const chave = JSON.stringify([slide.id, bloco.id, bloco.tipo, bloco.rotulo]);
      vistos.add(chave);
      const linha = el('li', blocosVistos && !blocosVistos.has(chave) ? 'novo' : '');
      linha.append(el('span', 'tipo', TIPOS[bloco.tipo] || bloco.tipo), el('span', '', bloco.rotulo || ''));
      lista.append(linha);
    }
    if (!slide.blocos.length) lista.append(el('li', 'nota', 'Este slide ainda não tem blocos.'));
    item.append(lista);
    return item;
  }));
  blocosVistos = vistos;
}

async function recarregarAula() {
  const versao = ++versaoAula;
  try {
    const dados = await api('/api/aula');
    if (versao === versaoAula) mostrarAula(dados.resumo);
  } catch { /* a consulta periódica tenta de novo */ }
  atualizarControles();
}

async function acaoAula(caminho, sucesso) {
  $('aula-mensagem').textContent = '';
  try {
    await api(caminho, {});
    $('aula-mensagem').textContent = sucesso;
    blocosVistos = null;
    await recarregarAula();
  } catch (erro) {
    $('aula-mensagem').textContent = erro.message;
    consultar();
  }
}
$('desfazer').addEventListener('click', () => acaoAula('/api/aula/desfazer', 'A aula voltou ao estado anterior à última execução.'));
$('nova').addEventListener('click', () => $('dialogo-nova').showModal());
$('nova-fechar').addEventListener('click', () => $('dialogo-nova').close());
$('nova-confirmar').addEventListener('click', () => {
  $('dialogo-nova').close();
  acaoAula('/api/aula/nova', 'Uma aula nova e vazia foi criada.');
});

$('baixar').addEventListener('click', () => {
  const link = el('a');
  link.href = '/api/aula/baixar';
  link.download = 'deck.ndjson';
  link.click();
  $('aula-mensagem').textContent = 'O download do arquivo deck.ndjson foi iniciado. Revise o conteúdo antes de usar.';
});

$('salvar').addEventListener('click', () => {
  $('salvar-erro').textContent = '';
  $('salvar-substituir').hidden = true;
  if (!$('nome').value) {
    const titulo = $('aula-titulo').textContent;
    $('nome').value = titulo.startsWith('A aula ainda') ? '' : titulo.slice(0, 80);
  }
  $('dialogo-salvar').showModal();
});
$('salvar-fechar').addEventListener('click', () => $('dialogo-salvar').close());
$('nome').addEventListener('input', () => { $('salvar-substituir').hidden = true; $('salvar-erro').textContent = ''; });

async function salvar(substituir) {
  const nome = $('nome').value.trim();
  if (!nome) { $('salvar-erro').textContent = 'Digite um nome para o projeto.'; return; }
  $('salvar-erro').textContent = '';
  try {
    const dados = await api('/api/aula/salvar', substituir ? { nome, substituir: true } : { nome });
    $('dialogo-salvar').close();
    const onde = dados.caminho || dados.arquivo;
    $('aula-mensagem').textContent = onde ? `A aula foi salva em ${onde}.` : `A aula foi salva no projeto "${nome}".`;
  } catch (erro) {
    $('salvar-erro').textContent = erro.message;
    $('salvar-substituir').hidden = !/já existe/i.test(erro.message);
  }
}
$('form-salvar').addEventListener('submit', (e) => { e.preventDefault(); salvar(false); });
$('salvar-substituir').addEventListener('click', () => salvar(true));

/* ---------- Execução ---------- */

function acompanhar(id) {
  if (execucao) {
    execucao.fonte?.close();
    clearTimeout(execucao.religar);
  }
  execucao = {
    id, seq: -1, fim: null, fonte: null, religar: 0, falhas: 0, segmento: null, chamadas: [],
    inicioLocal: Date.now(), ultimoLocal: Date.now(), passo: 'Aguardando a resposta do modelo.', caiu: false,
  };
  $('registro').replaceChildren();
  $('execucao-pedido').textContent = '';
  $('execucao').hidden = false;
  $('cancelar').disabled = false;
  $('cancelar').textContent = 'Cancelar a execução';
  conectar();
  mostrarPasso();
  atualizarControles();
}

function conectar() {
  const atual = execucao;
  const desde = atual.seq >= 0 ? `?desde=${atual.seq}` : '';
  const fonte = new EventSource(`/api/execucoes/${encodeURIComponent(atual.id)}/eventos${desde}`);
  atual.fonte = fonte;
  fonte.onmessage = (mensagem) => {
    if (atual !== execucao || atual.fim) return;
    let evento;
    try { evento = JSON.parse(mensagem.data); } catch { return; }
    if (typeof evento.seq === 'number') {
      if (evento.seq <= atual.seq) return; // repetido depois de reconectar
      atual.seq = evento.seq;
    }
    atual.falhas = 0;
    atual.caiu = false;
    atual.ultimoLocal = Date.now();
    if (typeof evento.t === 'number') atual.inicioLocal = Math.min(atual.inicioLocal, Date.now() - evento.t * 1000);
    tratar(evento);
  };
  // A reconexão automática do EventSource reenviaria tudo, por isso ela é feita aqui com ?desde=.
  fonte.onerror = () => {
    fonte.close();
    if (atual !== execucao || atual.fim) return;
    atual.caiu = true;
    mostrarPasso();
    atual.religar = setTimeout(reconectar, Math.min(1000 * 2 ** atual.falhas++, 8000));
  };
}

async function reconectar() {
  const atual = execucao;
  let dados;
  try {
    dados = await api('/api/estado');
  } catch {
    if (atual !== execucao || atual.fim) return;
    atual.religar = setTimeout(reconectar, Math.min(1000 * 2 ** atual.falhas++, 8000));
    return;
  }
  if (atual !== execucao || atual.fim) return;
  if (dados.execucao?.id !== atual.id) {
    encerrar('erro', 'O servidor não tem mais esta execução. É provável que ele tenha sido reiniciado.');
    return;
  }
  conectar();
}

// Só acompanha o fim do registro se a pessoa não tiver rolado para cima.
let rolagemPendente = false;
function noRegistro(alterar) {
  const registro = $('registro');
  const noFim = registro.scrollHeight - registro.scrollTop - registro.clientHeight < 40;
  alterar(registro);
  if (noFim && !rolagemPendente) {
    rolagemPendente = true;
    requestAnimationFrame(() => { rolagemPendente = false; registro.scrollTop = registro.scrollHeight; });
  }
}

function escrever(tipo, texto) {
  noRegistro((registro) => {
    if (execucao.segmento?.tipo !== tipo) {
      fecharSegmento();
      const no = document.createTextNode('');
      let caixa;
      if (tipo === 'pensando') {
        caixa = el('details', 'pensamento');
        caixa.open = true;
        const corpo = el('div', 'texto');
        corpo.append(no);
        caixa.append(el('summary', '', 'Pensamento do modelo'), corpo);
      } else {
        caixa = el('div', 'texto');
        caixa.append(no);
      }
      registro.append(caixa);
      execucao.segmento = { tipo, no, caixa };
    }
    execucao.segmento.no.appendData(texto || '');
  });
}

function fecharSegmento() {
  if (execucao.segmento?.tipo === 'pensando') execucao.segmento.caixa.open = false;
  execucao.segmento = null;
}

function nomeFerramenta(nome) {
  return FERRAMENTAS[nome] ? `${FERRAMENTAS[nome]} (${nome})` : nome;
}

function novaChamada(nome, args) {
  const caixa = el('div', 'ferramenta');
  const titulo = el('p', '', `${nomeFerramenta(nome)}: em andamento.`);
  const detalhes = el('details');
  detalhes.append(el('summary', '', 'Ver os dados enviados'), el('pre', '', JSON.stringify(args, null, 2)));
  caixa.append(titulo, detalhes);
  noRegistro((registro) => registro.append(caixa));
  const chamada = { nome, caixa, titulo, pronta: false };
  execucao.chamadas.push(chamada);
  return chamada;
}

function tratar(ev) {
  switch (ev.tipo) {
    case 'inicio':
      $('execucao-pedido').textContent = `Pedido enviado ao modelo ${ev.modelo}: ${ev.pedido}`;
      execucao.passo = 'O modelo está sendo carregado e vai começar a responder.';
      break;
    case 'pensando':
      escrever('pensando', ev.texto);
      execucao.passo = 'O modelo está pensando.';
      break;
    case 'resposta':
      escrever('resposta', ev.texto);
      execucao.passo = 'O modelo está escrevendo a resposta.';
      break;
    case 'ferramenta':
      fecharSegmento();
      novaChamada(ev.nome, ev.args);
      execucao.passo = `Executando a ferramenta: ${nomeFerramenta(ev.nome)}.`;
      break;
    case 'resultado': {
      fecharSegmento();
      const chamada = execucao.chamadas.find((c) => !c.pronta && c.nome === ev.nome) || novaChamada(ev.nome, {});
      chamada.pronta = true;
      noRegistro(() => {
        chamada.caixa.dataset.ok = ev.ok ? 'sim' : 'nao';
        chamada.titulo.textContent = `${nomeFerramenta(ev.nome)}: ${ev.ok ? 'deu certo.' : 'deu erro, e o modelo vai receber a explicação.'}`;
        if (!ev.ok) {
          chamada.caixa.append(el('pre', '', ev.texto));
        } else if (ev.texto) {
          const retorno = el('details');
          retorno.append(el('summary', '', 'Ver o retorno da ferramenta'), el('pre', '', ev.texto));
          chamada.caixa.append(retorno);
        }
      });
      execucao.passo = 'Aguardando a próxima ação do modelo.';
      break;
    }
    case 'aula':
      versaoAula++;
      mostrarAula(ev.resumo);
      atualizarControles();
      break;
    case 'fim':
      encerrar(ev.estado, ev.mensagem, ev.t);
      return;
  }
  mostrarPasso();
}

function duracao(segundos) {
  const s = Math.max(0, Math.round(segundos));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

function mostrarPasso() {
  if (!execucao || execucao.fim) return;
  const texto = execucao.caiu
    ? 'A conexão com o servidor caiu. Tentando reconectar.'
    : $('cancelar').disabled ? 'Aguardando a confirmação do cancelamento.' : execucao.passo;
  if ($('passo').textContent !== texto) $('passo').textContent = texto;
  const parado = (Date.now() - execucao.ultimoLocal) / 1000;
  $('tempo').textContent = `Tempo decorrido: ${duracao((Date.now() - execucao.inicioLocal) / 1000)}.` +
    (parado >= 20 ? ` Não há novidades há ${duracao(parado)}, o que é comum com modelos grandes.` : '');
}
setInterval(mostrarPasso, 1000);

function encerrar(situacao, mensagem, t) {
  execucao.fim = situacao;
  execucao.fonte?.close();
  clearTimeout(execucao.religar);
  fecharSegmento();
  for (const c of execucao.chamadas) {
    if (!c.pronta) c.titulo.textContent = `${nomeFerramenta(c.nome)}: ficou sem resultado.`;
  }
  const titulo = FINAL_TEXTO[situacao] || 'A execução terminou.';
  const final = el('div', 'final');
  final.dataset.estado = situacao;
  final.setAttribute('role', 'status');
  final.append(el('p', '', titulo));
  if (mensagem && mensagem !== titulo) final.append(el('p', 'texto', mensagem));
  if (typeof t === 'number') final.append(el('p', 'nota', `A execução levou ${duracao(t)}.`));
  noRegistro((registro) => registro.append(final));
  const focoNaBarra = $('barra').contains(document.activeElement);
  atualizarControles();
  if (focoNaBarra) $('pedido').focus();
  recarregarAula();
}

$('formulario').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('enviar').disabled) return;
  $('erro-pedido').textContent = '';
  const corpo = { pedido: $('pedido').value.trim(), modelo: $('modelo').value, pensar: $('pensar').checked,
    material_aluno: $('material-aluno').checked };
  for (const [campo, id] of [['temperatura', 'temperatura'], ['contexto', 'contexto'], ['max_voltas', 'voltas']]) {
    const entrada = $(id);
    if (!entrada.checkValidity()) {
      $('avancado').open = true;
      $('erro-pedido').textContent = 'Há um valor inválido nas configurações avançadas. Corrija o campo destacado.';
      entrada.focus();
      return;
    }
    if (entrada.value !== '') corpo[campo] = Number(entrada.value);
  }
  enviando = true;
  atualizarControles();
  try {
    const { id } = await api('/api/execucoes', corpo);
    enviando = false;
    acompanhar(id);
  } catch (erro) {
    enviando = false;
    $('erro-pedido').textContent = erro.status === 409
      ? 'Já há uma execução em andamento, talvez em outra aba. Esta página vai acompanhá-la, e o seu pedido continua no campo acima.'
      : erro.message;
    atualizarControles();
    consultar();
  }
});
$('pedido').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    $('formulario').requestSubmit();
  }
});

$('cancelar').addEventListener('click', async () => {
  const atual = execucao;
  $('cancelar').disabled = true;
  $('cancelar').textContent = 'Cancelando a execução';
  mostrarPasso();
  try {
    await api(`/api/execucoes/${encodeURIComponent(atual.id)}/cancelar`, {});
  } catch (erro) {
    if (atual !== execucao || atual.fim) return;
    $('cancelar').disabled = false;
    $('cancelar').textContent = 'Tentar cancelar novamente';
    noRegistro((registro) => registro.append(el('p', 'erro', `O cancelamento falhou. ${erro.message}`)));
  }
});

atualizarControles();
consultar();
