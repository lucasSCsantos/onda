update public.campos_das_categorias as campo
set obrigatorio = false
from public.categorias as categoria
where campo.categoria_id = categoria.id
  and categoria.nome = 'EBD'
  and campo.nome = 'Tema'
  and campo.tipo = 'texto_curto'
  and campo.obrigatorio;
