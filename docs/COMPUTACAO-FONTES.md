# Laboratório de computação: fontes dos chips reais

Área `cpt-chips-*` (`src/lib/cenas3d/catalog/computacao/chips.js`, dados em `src/lib/cenas3d/computacao/chips.js`). Consultas feitas em dezembro de 2026. Os mapas são desenhos próprios: nenhuma figura ou foto de fabricante foi copiada.

## AMD Ryzen 9 9950X (Zen 5, "Granite Ridge")

| Dado | Valor | Fonte |
| --- | --- | --- |
| CCDs; núcleos e L3 por CCD (um CCX); L2 por núcleo | até 2; 8 e 32 MB; 1 MB 16 vias | [1] |
| L1I; L1D; latência do L1D | 32 KB 8 vias; 48 KB 12 vias; 4 ciclos | [1] |
| Latência do L2 | 14 ciclos | [2] |
| Cache de micro-ops; decodificação; despacho | 6K, 16 vias, 2 × 6; 2 × 4; 8 | [1] |
| Renomeação; registradores | inteira 8, vetorial 6; 240 × 64 bits e 384 × 512 bits | [1] |
| ALUs; AGUs; pipes FP; FADD; ROB | 6; 4; 4; 2 ciclos; 448 (224 por thread com SMT) | [1] |
| Elo CCD–IOD (leitura/escrita) | 32 B/ciclo (leitura) [1]; 16 B/ciclo de escrita vem da imprensa e só está no módulo de dados | [1] |
| IOD: DDR5, PCIe, GPU | 128 bits DDR5-5600, 28 vias PCIe 5.0, RDNA 2 de 2 CUs | [1] |
| Área: CCD; IOD | 70,6 mm²; 122 mm² | [3] |
| Frequências base e turbo | 4,3 e 5,7 GHz | [4] |
| Latência da DRAM | pouco mais de 70 ns, DDR5-6000 (medida, não especificação) | [5] |

1. AMD, B. Cohen e M. Subramony, "Next Generation Zen 5 Core", Hot Chips 2024: <https://hc2024.hotchips.org/assets/program/conference/day2/24_HC2024.AMD.Cohen.Subramony.final.pdf>
2. Chips and Cheese, análises do Zen 5 (citado a partir do resultado de busca): <https://chipsandcheese.com/p/discussing-amds-zen-5-at-hot-chips-2024>
3. TechPowerUp, áreas do Zen 5 (citado a partir do resultado de busca): <https://www.techpowerup.com/324562/amd-granite-ridge-and-strix-point-zen-5-die-sizes-and-transistor-counts-confirmed>
4. Página do produto da AMD (citada a partir do resultado de busca; a página não abriu diretamente): <https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-9-9950x.html>
5. Chips and Cheese, "AMD's Ryzen 9950X: Zen 5 on Desktop": <https://chipsandcheese.com/p/amds-ryzen-9950x-zen-5-on-desktop>

Não usados por falta de confirmação: latência do L3 em ciclos (a cena diz "dezenas de ciclos") e tamanhos dos escalonadores inteiros. O guia de otimização oficial (AMD 58455) não foi obtido.

O "≈ 400 ciclos" da DRAM é a conta 70 ns × 5,7 GHz. Ela junta a medida de um sistema com DDR5-6000 ao turbo máximo, portanto é só ordem de grandeza.

**Posições.** O CCD (duas colunas de quatro núcleos, L3 no meio, elo com o IOD no alto) segue o esquema lógico de [1], sem escala entre os blocos. No pacote, só a proporção de área CCD/IOD é respeitada; os lugares são esquemáticos. Dentro do núcleo, os blocos seguem a ordem do fluxo, não o silício.

## NVIDIA AD102 (Ada Lovelace)

Fonte única: NVIDIA, "NVIDIA Ada GPU Architecture" (whitepaper): <https://images.nvidia.com/aem-dam/Solutions/geforce/ada/nvidia-ada-gpu-architecture.pdf>

- Chip completo: 12 GPCs, 72 TPCs, 144 SMs, 18.432 CUDA, 384 bits (12 controladores de 32 bits), L2 de 98.304 KB, 76,3 bilhões de transistores, 608,5 mm².
- RTX 4090: 11 GPCs, 64 TPCs, 128 SMs, 16.384 CUDA, L2 de 73.728 KB.
- GPC: motor de rasterização, 2 partições de 8 ROPs, 6 TPCs; TPC: PolyMorph e 2 SMs.
- SM: 4 partições, cada uma com 64 KB de registradores, L0 de instruções, um escalonador de warp, 16 FP32 mais 16 FP32/INT32, 1 Tensor, 4 LSUs e SFU. Por SM: 128 KB de L1/memória compartilhada, 4 unidades de textura, 1 RT.

**Hipóteses didáticas.** O warp de 32 threads é o modelo de programação CUDA. A cena o emite em dois ciclos em um caminho de 16 unidades; a sequência de passos não reproduz a temporização real. Quais GPCs e TPCs vêm desligados varia de chip para chip: a escolha no desenho é arbitrária. Posições esquemáticas. Os 2 núcleos FP64 por SM não são desenhados.

## CVA6 (RISC-V aberto, OpenHW Group)

- Projeto e documentação: <https://github.com/openhwgroup/cva6> (`docs/03_cva6_design/intro.rst`): 6 estágios, emissão única, load com acerto no L1D em 3 ciclos.
- Tamanhos: `core/include/cv64a6_imafdc_sv39_config_pkg.sv` (L1I 16 KB, L1D 32 KB, placar de 8 entradas).

**Modelo** (`simularCva6`): sem faltas, desvios ou detalhes da busca; resultado adiantado ao fim do EX; um commit por ciclo, embora essa configuração tenha duas portas de commit. O programa é `ld`, `add` dependente e `sub` independente. O número de ciclos é do modelo, não de uma simulação do RTL.

## Fotos de silício

Nenhuma foi usada. Há fotos do CCD Zen 5 publicadas na imprensa, mas a licença não foi verificada.
