# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["rdkit", "jpype1", "pillow"]
# ///
import hashlib, io, json, sys, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import jpype
import numpy as np
from PIL import Image, ImageOps
from rdkit import Chem
from rdkit.Chem import rdDepictor, rdMolDescriptors
from rdkit.Chem.Draw import rdMolDraw2D

def iniciar():
    jar = Path.home()/'.cache/nuwell/molvec-0.9.8.jar'
    jar.parent.mkdir(parents=True, exist_ok=True)
    data = jar.read_bytes() if jar.exists() else urllib.request.urlopen(
        'https://repo.maven.apache.org/maven2/gov/nih/ncats/molvec/0.9.8/molvec-0.9.8-jar-with-dependencies.jar', timeout=20).read()
    if hashlib.sha256(data).hexdigest() != '7012c1fa602e54c68bbac60d3ea737b400b698ba60e99c7bb0beffc88ebe2b19':
        raise ValueError('Arquivo MolVec inválido')
    jar.write_bytes(data)
    jpype.startJVM('-Xmx512m','-Djava.awt.headless=true',classpath=[str(jar)])
    return jpype.JClass('gov.nih.ncats.molvec.Molvec')

def recortar(cinza):
    tinta = np.asarray(cinza) < 180
    densidade = tinta.mean(axis=1)
    linhas = np.flatnonzero((densidade > 0) & (densidade < .88))
    if not linhas.size:
        return cinza
    grupos = np.split(linhas, np.where(np.diff(linhas) > max(4, cinza.width*.035))[0]+1)
    faixa = max(grupos, key=lambda g:g[-1]-g[0])
    x = np.flatnonzero(tinta[faixa].any(axis=0))
    corte = cinza.crop((int(x[0]),int(faixa[0]),int(x[-1])+1,int(faixa[-1])+1))
    return ImageOps.expand(corte, 10, fill=255)

def extrair(data, ampliar):
    with Image.open(io.BytesIO(data), formats=['PNG','JPEG','WEBP']) as im:
        if im.width*im.height > 16000000:
            raise ValueError()
        im = ImageOps.exif_transpose(im).convert('RGBA')
    im.thumbnail((950,950))
    fundo = Image.new('RGB', im.size, 'white')
    fundo.paste(im, mask=im.getchannel('A'))
    buf = io.BytesIO()
    cinza = fundo.convert('L')
    if ampliar:
        cinza.thumbnail((480,480))
    if ampliar == 'recorte':
        cinza = recortar(cinza)
        cinza = cinza.resize(tuple(v*2 for v in cinza.size), Image.Resampling.LANCZOS).point(lambda v: 255 if v > 175 else 0)
    elif ampliar:
        cinza = ImageOps.autocontrast(cinza).resize(tuple(v*3 for v in im.size), Image.Resampling.LANCZOS)
    cinza.save(buf,'PNG')
    return str(motor.ocr(jpype.JArray(jpype.JByte)(buf.getvalue())))

def desenhar(mol):
    tela = rdMolDraw2D.MolDraw2DSVG(680,420)
    tela.drawOptions().clearBackground = False
    tela.DrawMolecule(mol)
    tela.FinishDrawing()
    return tela.GetDrawingText()

def tem_barras(data):
    with Image.open(io.BytesIO(data), formats=['PNG','JPEG','WEBP']) as im:
        if im.width*im.height > 16000000:
            raise ValueError()
        y = np.asarray(im.convert('L'))
        margem = max(1, im.height//8)
        bordas = np.concatenate((y[:margem], y[-margem:]))
        return bool(((bordas < 60).mean(axis=1) > .95).any())

def converter(data, ampliar=False):
    if ampliar == 'auto':
        ampliar = 'recorte' if tem_barras(data) else False
    return representar(Chem.MolFromMolBlock(extrair(data, ampliar)))

def representar(mol):
    if not mol or not mol.GetNumBonds():
        raise ValueError()
    resultado = dict(mol=Chem.MolToMolBlock(mol), smiles=Chem.MolToSmiles(mol),
                     formula=rdMolDescriptors.CalcMolFormula(mol), original=desenhar(mol))
    rdDepictor.Compute2DCoords(mol)
    resultado['organizada'] = desenhar(mol)
    return resultado

class API(BaseHTTPRequestHandler):
    def do_POST(self):
        origem = self.headers.get('Origin')
        if origem not in ('http://127.0.0.1:5190','http://localhost:5190') or self.path not in ('/ler','/ler-3x','/ler-recorte','/ler-auto'):
            return self.send_error(403)
        tamanho = int(self.headers.get('Content-Length','0'))
        if not 0 < tamanho <= 8000000:
            return self.send_error(413)
        try:
            resposta = converter(self.rfile.read(tamanho), {'/ler-auto':'auto','/ler':False,'/ler-3x':True,'/ler-recorte':'recorte'}[self.path])
        except Exception as erro:
            print(erro, file=sys.stderr)
            resposta = None
        self.send_response(200 if resposta else 422)
        self.send_header('Access-Control-Allow-Origin',origem)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(json.dumps(resposta).encode())

if __name__ == '__main__':
    motor = iniciar()
    if len(sys.argv)==1:
        HTTPServer(('127.0.0.1',8796), API).serve_forever()
    for arquivo in map(Path,sys.argv[1:]):
        try:
            dados = converter(arquivo.read_bytes())
            print(arquivo,dados['formula'],flush=True)
        except Exception as erro:
            print(arquivo,repr(erro),flush=True)
            dados = None
        arquivo.with_suffix('.json').write_text(json.dumps(dados))
    pasta = Path(__file__).resolve().parents[1]/'public/mockups/quimica'
    refs = json.loads(Path(__file__).with_name('referencias.json').read_text())['PropertyTable']['Properties']
    catalogo = []
    for ref in sorted(refs,key=lambda r:r['CID']!=2244):
        cid = ref['CID']
        esperado = Chem.MolToSmiles(Chem.MolFromSmiles(ref['SMILES']))
        for base in (['entrada-aspirina'] if cid==2244 else []) + [f'amostras/{cid}']:
            leitura = json.loads((pasta/f'{base}.json').read_text())
            estado = 'Sem leitura' if not leitura else 'Estrutura confere' if leitura['smiles']==esperado else 'Divergência'
            print(cid,estado)
            catalogo.append(dict(base=base,cid=cid,nome=ref['Title'],estado=estado,esperado=esperado))
    for item in json.loads(Path(__file__).with_name('prints.json').read_text()):
        ref = next(r for r in catalogo if r['cid']==item['cid'])
        base = f"prints/{item['id']}"
        data = (pasta/f'{base}.png').read_bytes()
        estados = []
        leituras = {}
        for ampliar in (False, True, 'recorte'):
            try:
                dados = converter(data, ampliar)
            except Exception as erro:
                print(repr(erro))
                dados = None
            chave = base + ('-recorte' if ampliar=='recorte' else '-3x' if ampliar else '')
            leituras[chave[len(base):]] = dados
            estados.append('Sem leitura' if not dados else 'Estrutura confere' if dados['smiles']==ref['esperado'] else 'Divergência')
        print(base, estados,flush=True)
        catalogo.append(dict(ref, **item,leituras=leituras,base=base,estado=estados[0],tratada=estados[1],recorte=estados[2]))
    (pasta/'catalogo.json').write_text(json.dumps(catalogo,indent=2))
