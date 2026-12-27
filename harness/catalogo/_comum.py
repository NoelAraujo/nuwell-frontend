"""Vocabulário repetido entre as áreas. Não é uma área: o nome com "_" fica fora do catálogo."""

# Cores que valem o mesmo nos estúdios; preto, cinza, amarelo etc. mudam de um para outro.
CORES_VIVAS = {'azul': '#2563eb', 'verde': '#16a34a', 'vermelho': '#dc2626', 'vermelha': '#dc2626',
               'laranja': '#ea580c', 'roxo': '#7c3aed', 'roxa': '#7c3aed', 'rosa': '#db2777'}

# Opções negativas ("ocultar", "sem subtítulo"): "esconda" grava True. São 'escolha', e não 'liga'.
OCULTAR = dict({p: True for p in ('esconda', 'esconder', 'oculte', 'ocultar', 'tire', 'tirar', 'remova', 'sem',
                                  'desative')},
               **{p: False for p in ('mostre', 'mostrar', 'exiba', 'exibir', 'ative')})
