# Pyodide + SymPy + mpmath — versão e procedência

- **Pyodide:** 0.27.7.
- **Python embutido:** CPython 3.12.7 (ABI 2024_0, `wasm32`, plataforma
  `emscripten_3_1_58`), conforme `pyodide-lock.json`.
- **SymPy:** 1.13.3 (`sympy-1.13.3-py3-none-any.whl`).
- **mpmath:** 1.3.0 (`mpmath-1.3.0-py3-none-any.whl`).
- **Emscripten:** 3.1.58 (indicado no lockfile do Pyodide).
- **Origem:** distribuição oficial do Pyodide 0.27.7
  (<https://github.com/pyodide/pyodide/releases/tag/0.27.7>; CDN de
  distribuição <https://cdn.jsdelivr.net/pyodide/v0.27.7/full/>). Os wheels
  de SymPy e mpmath são os pacotes fixados em `pyodide-lock.json`.
- **Cópia local:** 2026-12-30, em `public/sympy-verificacao/`.
- **Servimento:** local, sem CDN. `worker.js` resolve a própria pasta
  (`new URL('./', self.location.href)`), carrega `pyodide.js`, a biblioteca
  padrão e os wheels dali e busca `motor.py` na mesma pasta. O SymPy é
  carregado da cópia local. Os nove arquivos de execução somam 18.393.876 bytes
  (≈ 17,5 MiB).
- **Licenças:**
  - Pyodide: **MPL-2.0**; texto em `LICENSE-PYODIDE.txt`.
  - SymPy: **BSD-3-Clause**; texto extraído de
    `sympy-1.13.3.dist-info/LICENSE` em `LICENSE-SYMPY.txt`. O texto
    preserva também os avisos adicionais de outros autores (Diofant, PyDy,
    latex2sympy etc.).
  - mpmath: **BSD-3-Clause**; texto extraído de
    `mpmath-1.3.0.dist-info/LICENSE` em `LICENSE-MPMATH.txt`.
  - CPython/biblioteca padrão embutidos em `pyodide.asm.wasm` e
    `python_stdlib.zip`: **Python Software Foundation License (PSF)**.
  - Emscripten (gerador dos binários WebAssembly): **MIT**.
- **`worker.js` e `motor.py`:** código do projeto (não são arquivos de
  terceiro); os hashes estão registrados abaixo. O worker executa a conferência
  restrita de `motor.py`.

## Avisos e lacunas

- O `python_stdlib.zip` não contém arquivo `LICENSE`/`COPYING`/`NOTICE`:
  foram inspecionadas as 554 entradas, incluindo todas as pastas. A licença
  PSF não está copiada localmente.
- Também não há texto local dedicado à licença MIT do Emscripten; esta pasta
  registra o aviso e a URL oficial. Os binários não trazem um arquivo de
  licença separado.
- O Pyodide é coberto pela MPL-2.0; manter `LICENSE-PYODIDE.txt`, os avisos
  de copyright e a oferta do código-fonte correspondente dos arquivos MPL.
- Conferência em 2026-12-30: os SHA-256 dos wheels batem com
  `pyodide-lock.json`. O `LICENSE-PYODIDE.txt` foi copiado de
  <https://raw.githubusercontent.com/pyodide/pyodide/0.27.7/LICENSE>.
- Os hashes de `worker.js` e `motor.py` refletem o código do projeto no
  momento desta conferência e devem ser atualizados junto com ele.
- Referências oficiais das licenças embutidas:
  <https://github.com/python/cpython/blob/v3.12.7/LICENSE> e
  <https://github.com/emscripten-core/emscripten/blob/3.1.58/LICENSE>.

## SHA-256

### Arquivos de execução e dependências

| arquivo | bytes | SHA-256 |
| --- | ---: | --- |
| `motor.py` | 4161 | `b80e8ce633704b78a63860c6e7e468adf057e8301f53489bbca71142cec01603` |
| `mpmath-1.3.0-py3-none-any.whl` | 418000 | `5c8b3c27ea61c54b90c56a5adf9ddb07d7c3591b80e9f83d4f03009bba6f5ac5` |
| `pyodide.asm.js` | 1255688 | `6b4c90de5b7172873f04f21884d0e9d2274e305fe32116558fe3e4fbe3618d51` |
| `pyodide.asm.wasm` | 10105545 | `a50dd1843f805a0b7c45b61037ee0d7b26dfe85efe0e18ef95a34ad24e401f5f` |
| `pyodide.js` | 14913 | `b4cb23a53aba19c221659b9fb40a2f18281d685691dc06647fb0afd0681baf98` |
| `pyodide-lock.json` | 112205 | `9c45b916001a750f4102fc287494f3eab215909c7535c626a20db80fd6333e2c` |
| `python_stdlib.zip` | 2360737 | `16611534726e5d8ac2bd8f926410b2dcb8d6f49aa24913463533b457a2115c16` |
| `sympy-1.13.3-py3-none-any.whl` | 4119974 | `f36c07ec53e3992f8d02ea833e4e277c51138791f07b508677dd37ef5c2965dd` |
| `worker.js` | 2653 | `3ac95bb4edebe617aacc3186fa516a8aaec3ef0fc0eb6d9c0d210dab9b81b98e` |

### Textos de licença

| arquivo | bytes | SHA-256 |
| --- | ---: | --- |
| `LICENSE-PYODIDE.txt` | 16725 | `1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5` |
| `LICENSE-SYMPY.txt` | 7885 | `07a5e9819f727b4986ad2829c7a29a6320d42575f720eb24d71b7fef573a0286` |
| `LICENSE-MPMATH.txt` | 1537 | `c26cae81da4508e5e249985777a33821f183223ebb74d7f8cfbf90fe7eef2fb7` |
