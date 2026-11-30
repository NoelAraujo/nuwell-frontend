# Draco — versão e procedência

- **Versão:** 1.5.6 (build **glTF** de `google/draco`).
- **Origem:** cópia exata de `node_modules/three/examples/jsm/libs/draco/gltf/`
  do pacote `three@0.186.1` (commit de atualização do three:
  `a79f0788dced39e925d001a9566931f03d984951`, "DRACOLoader: Update Draco
  decoders to v1.5.6").
- **Licença:** Apache-2.0; texto em `LICENSE` nesta pasta.
- **Observação:** estes arquivos coincidem com a subpasta `gltf/` do three, não
  com a build padrão de `examples/jsm/libs/draco/`. O `README.md` do upstream
  descreve as duas variantes, mas não fixa versão.

Os três binários não trazem string de versão legível; a versão vem do commit do three que substituiu os arquivos.

## SHA-256

| arquivo | SHA-256 |
| --- | --- |
| `draco_decoder.js` | `8625489da79a805f4f2a7d511c3e52d8b4085608a9d2a4d5f4f9de5db0aea04f` |
| `draco_decoder.wasm` | `a680d927bed9cb864ddbd63521868891af2bfbe755092761b4837487618df8ac` |
| `draco_wasm_wrapper.js` | `8bb2952d2ba7d67e1414f8df819410cb0434a666be53f671fff75f68843d76f6` |

Conferência em 2026-11-29: os três hashes batem com a cópia de `three@0.186.1`
e com os blobs do commit `a79f0788` do repositório `mrdoob/three.js`.
