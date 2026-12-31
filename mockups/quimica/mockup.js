const tabela = document.querySelector('tbody')
const modo = document.querySelector('[aria-label="Geometria do desenho"]')
const grupo = document.querySelector('#grupo')
const metodo = document.querySelector('#metodo')
const filtro = document.querySelector('[type=checkbox]')
const aviso = document.querySelector('#status')
const linhas = new Map()

function atualizar() {
  for (const [linha, dados] of linhas) {
    linha.hidden = filtro.checked && linha.classList.contains('ok')
    if (dados) linha.querySelector('td + td img').src =
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(dados[modo.value])
  }
}
modo.onchange = filtro.onchange = atualizar

function inserir(url, nome, referencia) {
  const linha = document.querySelector('template').content.firstElementChild.cloneNode(true)
  const fonte = linha.querySelector('.fonte')
  fonte.textContent = nome
  if (referencia) fonte.href = referencia
  linha.querySelector('a').href = url
  linha.querySelector('img').src = url
  linha.querySelector('span').textContent = 'Lendo imagem…'
  if (referencia) tabela.append(linha)
  else tabela.prepend(linha)
  linhas.set(linha,null)
  return linha
}

function resultado(linha, dados, estado, esperado) {
  linhas.set(linha,dados)
  linha.querySelector('span').textContent = estado
  linha.classList.toggle('ok',estado === 'Estrutura confere')
  if (!dados) return
  linha.querySelector('td + td img').hidden = false
  linha.querySelector('strong').textContent = dados.formula.replace(/\d/g,d=> '₀₁₂₃₄₅₆₇₈₉'[d])
  linha.querySelector('details').hidden = false
  linha.querySelector('pre').textContent = 'SMILES lido\n'+dados.smiles+(esperado?'\n\nReferência\n'+esperado:'')
  const link = linha.querySelector('details a')
  link.download = 'estrutura.mol'
  link.href = URL.createObjectURL(new Blob([dados.mol],{type:'chemical/x-mdl-molfile'}))
}

async function reconhecer(file) {
  if (!file) return
  const linha = inserir(URL.createObjectURL(file),file.name)
  if (file.size > 8000000) return resultado(linha,null,'Máximo de 8 MB')
  try {
    const preparo = ['osra','imago','voto'].includes(metodo.value) ? '-auto' : metodo.value
    linha.querySelector('.fonte').textContent += ' · '+(preparo === '-auto' ? 'MolVec automático' : metodo.selectedOptions[0].text)
    const resposta = await fetch('http://127.0.0.1:8796/ler'+preparo,{
      method:'POST',body:file.slice(0,file.size,'text/plain'),signal:AbortSignal.timeout(30000)
    })
    const dados = await resposta.json()
    resultado(linha,dados,dados?'Revisar leitura':'Sem leitura. Tente um recorte mais nítido.')
    atualizar()
  } catch {
    resultado(linha,null,'Motor local indisponível ou tempo esgotado.')
  }
}
document.querySelector('[type=file]').onchange = e => {
  reconhecer(e.target.files[0])
  e.target.value = ''
}
document.onpaste = e => reconhecer(e.clipboardData.files[0])

let versao = 0
async function exemplos() {
  const atual = ++versao
  for (const linha of linhas.keys()) {
    if (!linha.dataset.exemplo) continue
    URL.revokeObjectURL(linha.querySelector('details a').href)
    linhas.delete(linha)
    linha.remove()
  }
  const web = grupo.selectedIndex === 0
  const sufixo = web ? metodo.value : ''
  const [catalogo,motores] = await Promise.all(['catalogo','motores'].map(async nome =>
    (await fetch(nome+'.json')).json()))
  if (versao !== atual) return
  const lista = catalogo.filter(item=>Boolean(item.url)===web)
  for (const item of lista) {
    if (!web) continue
    const m = motores[item.base]
    const opcoes = {...item.leituras, molvec:item.leituras[''], osra:m.osra, imago:m.imago}
    opcoes['-auto'] = opcoes[m.escolha]
    opcoes.voto = opcoes[m.ordem[0]]
    const avaliar = d => !d ? 'Sem leitura' : d.smiles === item.esperado ? 'Estrutura confere' : 'Divergência'
    item.dados = opcoes[sufixo]
    item.estado = avaliar(item.dados)
    item.resumo = ['molvec','osra','imago'].map((k,i)=>['MolVec','OSRA','Imago'][i]+' · '+avaliar(opcoes[k])).join(' / ')
    if (item.id === 112) item.resumo += ' — A legenda e o desenho divergem. Referência duvidosa.'
    if (item.id === 117) item.resumo += ' — O recorte corta o oxigênio superior.'
  }
  const total = estado => lista.filter(item=>item.estado===estado).length
  aviso.textContent = lista.length+' exemplos · '+total('Estrutura confere')+' correspondências · '+total('Divergência')+' divergências · '+total('Sem leitura')+' sem leitura'
  await Promise.all(lista.map(async item=>{
    const wiki = item.base.startsWith('entrada')
    const fonte = item.url || (wiki ? 'https://commons.wikimedia.org/wiki/File:Aspirin-skeletal.png' :
      'https://pubchem.ncbi.nlm.nih.gov/compound/'+item.cid)
    const origem = web ? item.width+' px · '+new URL(fonte).hostname : wiki?'Wikimedia Commons':'PubChem '+item.cid
    const linha = inserir(item.base+'.png',item.nome+' · '+origem,fonte)
    linha.dataset.exemplo = '1'
    const dados = web ? item.dados : await (await fetch(item.base+'.json')).json()
    if (versao !== atual) return
    resultado(linha,dados,item.estado,item.esperado)
    if (web) {
      const resumo = document.createElement('small')
      resumo.textContent = item.resumo
      linha.cells[1].append(resumo)
    }
  }))
  atualizar()
}
function carregar() {
  exemplos().catch(erro=>{console.error(erro); atualizar(); aviso.textContent='Falha ao carregar exemplos.'})
}
grupo.onchange = metodo.onchange = carregar
carregar()
