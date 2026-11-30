# Basis Universal — versão e procedência

- **Versão:** Basis Universal **v1.50**.
- **Origem:** cópia exata de `node_modules/three/examples/jsm/libs/basis/` do
  pacote `three@0.186.1` (commit de atualização do three:
  `302240259d4ae8ae54557f7be6f0515a662f256d`, "deps(basis): Upgrade to Basis
  Universal v1.50").
- **Licença:** Apache-2.0; texto em `LICENSE` nesta pasta.
- **Observação:** o `README.md` do upstream não fixa versão; a versão vem do
  commit do three que substituiu os dois binários.

Os dois binários não trazem string de versão legível; a versão vem do commit do three que substituiu os arquivos.

## SHA-256

| arquivo | SHA-256 |
| --- | --- |
| `basis_transcoder.js` | `8478b5b6d6b74e7d3082b89f6417321d8d1dc0307f2b30d4484bb11b441696a1` |
| `basis_transcoder.wasm` | `6cf17dc889352c42e9acf8897107978d127005fe3386c36a0e3845e27967630a` |

Conferência em 2026-11-29: os dois hashes batem com a cópia de `three@0.186.1`
e com os blobs do commit `30224025` do repositório `mrdoob/three.js`.
