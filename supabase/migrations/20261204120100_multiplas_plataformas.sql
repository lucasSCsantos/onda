alter table public.campos_das_categorias
  drop constraint campos_das_categorias_check,
  add constraint campos_das_categorias_opcoes_de_escolha_check
    check ((tipo in ('escolha', 'escolha_multipla')) = (cardinality(opcoes) > 0));

create or replace function public.campo_valido(tipo public.tipo_de_campo, opcoes text[], valor jsonb, nome text default '')
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  texto text := valor #>> '{}';
begin
  case tipo
    when 'texto_curto', 'texto_longo' then
      return jsonb_typeof(valor) = 'string';
    when 'link' then
      return jsonb_typeof(valor) = 'string' and texto ~* '^https?://\S+$';
    when 'valor' then
      return jsonb_typeof(valor) = 'number' and texto::numeric >= 0 and texto::numeric = trunc(texto::numeric);
    when 'data' then
      return jsonb_typeof(valor) = 'string' and texto ~ '^\d{4}-\d{2}-\d{2}$' and texto::date is not null;
    when 'data_hora' then
      return jsonb_typeof(valor) = 'string' and texto ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' and texto::timestamp is not null;
    when 'escolha' then
      return jsonb_typeof(valor) = 'string' and texto = any (opcoes);
    when 'escolha_multipla' then
      -- Valores antigos de Plataforma guardam uma única opção como texto.
      if jsonb_typeof(valor) = 'string' then
        return texto = any (opcoes);
      end if;
      if jsonb_typeof(valor) is distinct from 'array' then
        return false;
      end if;
      return jsonb_array_length(valor) > 0 and (
        select count(distinct item)
        from jsonb_array_elements(valor) item
        where jsonb_typeof(item) = 'string' and (item #>> '{}') = any (opcoes)
      ) = jsonb_array_length(valor);
    when 'lista' then
      return jsonb_typeof(valor) = 'array' and not exists (
        select 1 from jsonb_array_elements(valor) item where jsonb_typeof(item) <> 'string' or btrim(item #>> '{}') = ''
      );
    when 'pessoa' then
      return jsonb_typeof(valor) = 'string' and exists (
        select 1 from public.perfis p
        where p.id::text = texto and p.ativo
          and (p.nivel in ('admin', 'lider') or (p.nivel = 'professor' and campo_valido.nome in ('Professor', 'Auxiliar')))
      );
    when 'checklist' then
      return jsonb_typeof(valor) = 'array' and not exists (
        select 1 from jsonb_array_elements(valor) item
        where jsonb_typeof(item) <> 'object'
          or jsonb_typeof(item -> 'texto') is distinct from 'string'
          or btrim(item ->> 'texto') = ''
          or jsonb_typeof(item -> 'feito') is distinct from 'boolean'
      );
  end case;
exception
  -- Uma data que não existe, como 30/02, não converte.
  when invalid_datetime_format or datetime_field_overflow then
    return false;
end;
$$;

update public.campos_das_categorias as campo
set tipo = 'escolha_multipla'
from public.categorias as categoria
where campo.categoria_id = categoria.id
  and categoria.nome = 'Postagem'
  and campo.nome = 'Plataforma'
  and campo.tipo = 'escolha';
