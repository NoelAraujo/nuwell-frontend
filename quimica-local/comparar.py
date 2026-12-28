# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["rdkit", "jpype1", "pillow"]
# ///
import json, os, subprocess, tempfile
from collections import Counter
from pathlib import Path
from rdkit import Chem
from motor import representar, tem_barras

pasta = Path(__file__).resolve().parents[1]/'public/mockups/quimica'
raiz = Path(os.environ.get('OCR_ROOT','/usr')).resolve()
lib = raiz/'lib/x86_64-linux-gnu'
config = raiz/'share/osra'

def reconhecer(imagem, motor):
    with tempfile.TemporaryDirectory() as tmp:
        saida = Path(tmp)/'resposta.mol'
        env = dict(os.environ, OMP_NUM_THREADS='1')
        if motor == 'osra':
            env.update(LD_LIBRARY_PATH=str(lib), BABEL_LIBDIR=str(lib/'openbabel/3.1.1'),
                       BABEL_DATADIR=str(raiz/'share/openbabel/3.1.1'))
            cmd = [raiz/'bin/osra','-f','sdf','-l',config/'spelling.txt','-a',config/'superatom.txt',imagem]
        else:
            cmd = [os.environ.get('IMAGO','imago_console'),imagem,'-o',saida]
        proc = subprocess.run(cmd, cwd=tmp, env=env, capture_output=True,timeout=15)
        if proc.returncode:
            print(motor, imagem.name, proc.returncode, proc.stderr[:150],proc.stdout[:100])
            return None
        if motor=='imago' and not saida.exists():
            print(proc.stdout[:120])
            return None
        texto = saida.read_text() if motor=='imago' else proc.stdout.decode()
        mols = [Chem.MolFromMolBlock(b) for b in texto.split('$$$$\n') if 'M  END' in b]
        candidatos = [m for m in mols if m and m.GetNumBonds()]
        return representar(max(candidatos,key=lambda m:m.GetNumHeavyAtoms())) if candidatos else None

def comparar():
    catalogo = json.loads((pasta/'catalogo.json').read_text())
    resultados = {}
    for item in catalogo:
        if 'url' not in item:
            continue
        dados = {'molvec':item['leituras']['']}
        for motor in ('osra','imago'):
            dados[motor] = reconhecer(pasta/(item['base']+'.png'),motor)
        votos = Counter(d['smiles'] for d in dados.values() if d)
        ordem = [next(k for k,d in dados.items() if d and d['smiles']==s) for s,_ in votos.most_common()]
        ok = [k for k,d in dados.items() if d and d['smiles']==item['esperado']]
        print(item['id'],ordem,ok,flush=True)
        escolha = '-recorte' if tem_barras((pasta/(item['base']+'.png')).read_bytes()) else ''
        candidatos = []
        for k in (escolha, '', '-3x', '-recorte'):
            d = item['leituras'][k]
            if d and d['smiles'] not in candidatos:
                candidatos.append(d['smiles'])
        resultados[item['base']] = dict(escolha=escolha, acerto=bool(item['leituras'][escolha]) and item['leituras'][escolha]['smiles']==item['esperado'],
                                         disponivel=item['esperado'] in candidatos, osra=dados['osra'],imago=dados['imago'],ordem=ordem,ok=ok)
    for motor in ('molvec','osra','imago'):
        print(motor,sum(motor in r['ok'] for r in resultados.values()))
    print('primeira',sum(bool(r['ordem']) and r['ordem'][0] in r['ok'] for r in resultados.values()),
          'alternativas',sum(bool(r['ok']) for r in resultados.values()))
    print('auto',sum(r['acerto'] for r in resultados.values()), 'com alternativas',sum(r['disponivel'] for r in resultados.values()))
    (pasta/'motores.json').write_text(json.dumps(resultados))

if __name__=='__main__':
    comparar()
