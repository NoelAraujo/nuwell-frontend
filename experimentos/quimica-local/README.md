# Reconhecimento local de estruturas

Com Java e uv instalados, execute na raiz do projeto

    uv run experimentos/quimica-local/motor.py

Com o Vite na porta 5190, abra http://127.0.0.1:5190/mockups/quimica/index.html.
Na primeira execução o uv instala as dependências e o motor baixa MolVec 0.9.8 do Maven Central com conferência SHA-256.
As amostras funcionam sem o serviço. Novas imagens ficam apenas na sessão do navegador e na memória do processo local.

O adaptador extrair usa [MolVec](https://github.com/ncats/molvec) para obter Molfile com coordenadas.
O RDKit valida a leitura e produz SMILES, fórmula e dois SVGs. O MOL para download mantém as coordenadas lidas.
O serviço aceita uma estrutura por recorte. Fórmulas sem ligações, sais, abreviações e estereoquímica exigem atenção especial.

Para regenerar o catálogo inteiro, siga as regras de memória do projeto e rode

    ./scripts/teste-memoria-limitada.sh uv run experimentos/quimica-local/motor.py mockups/quimica/entrada-aspirina.png mockups/quimica/amostras/*.png

A primeira entrada é [Aspirin-skeletal.png](https://commons.wikimedia.org/wiki/File:Aspirin-skeletal.png).
Os demais PNGs são do [PubChem PUG REST](https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest), em compound/cid/{CID}/PNG?image_size=500x500.
O arquivo referencias.json vem de compound/cid/{CIDs}/property/SMILES,Title/JSON.
As referências só participam da comparação posterior. A igualdade dos SMILES canônicos não mede a fidelidade visual.

## Prints da web

prints.json registra a página de origem, largura em pixels e CID de referência das 18 capturas de navegador. Os PNGs em prints/ são as entradas usadas no ensaio. O catálogo inclui três leituras por captura. A referência entra apenas após o reconhecimento. A amostra cobre três compostos com seis desenhos por composto e foi usada para ajustar o processamento. Os números não estimam precisão em imagens inéditas.

## Comparação clássica

O ensaio usa OSRA 2.1.3 do Debian Bookworm (GOCR), Imago Console 2.0.0 Linux x64 da EPAM e os resultados diretos do MolVec 0.9.8 no catálogo. Os executáveis não são distribuídos junto com a página. O diretório OCR_ROOT deve conter bin/osra, share/osra e as bibliotecas Debian sob lib/x86_64-linux-gnu. Para regenerar motores.json após atualizar o catálogo, use o limitador na raiz do projeto.

    ./scripts/teste-memoria-limitada.sh env OCR_ROOT=/tmp/qocr/usr IMAGO=/tmp/qocr/imago_console uv run experimentos/quimica-local/comparar.py

O ensaio seleciona a maior estrutura válida se o OSRA devolver várias. A votação agrupa SMILES canônicos idênticos e resolve empates pela ordem MolVec, OSRA, Imago. A detecção de barras seleciona o recorte binarizado quando encontra uma linha com mais de 95% de pixels escuros nas margens superior ou inferior. O gabarito só entra na avaliação. O conjunto inclui a referência duvidosa 112 e o print incompleto 117 para manter o denominador histórico.

## Apresentações reais em vários idiomas

`fontes-pptx.json` registra dez páginas-fonte em português, francês, italiano e chinês, com os links de origem e as restrições de acesso observadas em 2026-12-28. O catálogo é de referências; não copia os decks para o repositório. Para a rodada de OCR foram baixados temporariamente o PPTX do eduCAPES, o deck de espectroscopia da ENS de Lyon e o deck de química orgânica da Sapienza. O PPTX brasileiro tinha nove slides de quiz e texto, sem desenhos de estrutura adequados à comparação. Os decks chineses identificados não puderam ser baixados nessa rodada: houve bloqueio HTTP, links quebrados e CAPTCHA.

As apresentações francesas e italianas foram convertidas com LibreOffice para PDF e rasterizadas. A página 4 do material francês contém cinco estruturas; a página 14 italiana tem a projeção com cunhas do etano. Os recortes mostrados em `mockups/quimica/testes-pptx/` foram selecionados manualmente e processados pelo mesmo MolVec + RDKit do mockup. Quatro dos seis recortes deram SMILES canônico igual ao gabarito montado a partir do desenho. Um recorte do diol deu a fórmula molecular certa, mas a conectividade não foi confirmada; o recorte italiano do etano foi reconhecido como outra estrutura. O OCR aplicado à página francesa inteira gerou `C32H39IO8`, um falso positivo.

Esse resultado descreve somente estas seis regiões selecionadas, não é uma estimativa geral de precisão. A seleção automática da fórmula dentro do slide continua sem solução: usar uma página inteira gera falsos positivos, e até um recorte isolado pode retornar uma estrutura incorreta. Veja a tabela visual em `mockups/quimica/pptx-resultados.html`.
