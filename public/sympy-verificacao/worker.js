/* Conferência isolada. A entrada é interpretada no motor restrito (motor.py), nunca como código Python. */
var base = new URL('./', self.location.href).href;
var erroImportacao = null;
try {
  importScripts(new URL('pyodide.js', base).href);
} catch (erro) {
  erroImportacao = String(erro);
}

var motor = null;
var carregando = null;
var fila = Promise.resolve();

async function carregar() {
  if (motor) return motor;
  if (!carregando) {
    carregando = (async function () {
      if (erroImportacao) throw new Error('pyodide.js: ' + erroImportacao);
      var py = await loadPyodide({ indexURL: base });
      await py.loadPackage('sympy');
      var resposta = await fetch(new URL('motor.py', base).href);
      if (!resposta.ok) throw new Error('motor.py: HTTP ' + resposta.status);
      var codigo = await resposta.text();
      await py.runPythonAsync(codigo);
      return py;
    })();
  }
  motor = await carregando;
  return motor;
}

async function processar(dados) {
  var id = dados && typeof dados === 'object' ? dados.id : 0;
  var itens = dados && typeof dados === 'object' && Array.isArray(dados.itens) ? dados.itens.slice(0, 200) : null;
  if (!itens) {
    self.postMessage({ id: id, tipo: 'erro', mensagem: 'pedido inválido' });
    return;
  }
  var py;
  try {
    py = await carregar();
  } catch (erro) {
    self.postMessage({ id: id, tipo: 'erro', mensagem: String(erro) });
    return;
  }
  for (var i = 0; i < itens.length; i++) {
    var item = itens[i] && typeof itens[i] === 'object' ? itens[i] : {};
    var indice = Number(item.indice);
    var a = typeof item.a === 'string' ? item.a : '';
    var b = typeof item.b === 'string' ? item.b : '';
    if (erroImportacao) break;
    var estado = 'não verificado';
    var motivo = 'fora-da-gramatica';
    if (a && b && a.length <= 400 && b.length <= 400) {
      try {
        py.globals.set('entrada_a', a);
        py.globals.set('entrada_b', b);
        var texto = py.runPython('conferir_um(entrada_a, entrada_b)');
        var saida = JSON.parse(texto);
        estado = saida && typeof saida.estado === 'string' ? saida.estado : 'não verificado';
        motivo = saida && typeof saida.motivo === 'string' ? saida.motivo : undefined;
      } catch (erro) {
        estado = 'não verificado';
        motivo = 'motor';
      }
    }
    self.postMessage({ id: id, tipo: 'item', indice: indice, estado: estado, motivo: motivo });
  }
  self.postMessage({ id: id, tipo: 'fim' });
}

self.onmessage = function (evento) {
  var dados = evento.data;
  fila = fila
    .then(function () {
      return processar(dados);
    })
    .catch(function () {});
};
