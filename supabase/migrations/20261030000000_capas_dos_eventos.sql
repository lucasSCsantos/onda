alter table public.eventos
  add column capa_drive_id text check (capa_drive_id ~ '^[A-Za-z0-9_-]{1,200}$');

grant insert (capa_drive_id), update (capa_drive_id) on public.eventos to authenticated;

create or replace function public.criar_serie(categoria uuid, regra jsonb, primeiro_dia date, ocorrencias jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  nova uuid;
  capa_comum text := ocorrencias -> 0 ->> 'capa_drive_id';
  quantas integer;
  ultima timestamptz;
begin
  select count(*), max(o.inicio) into quantas, ultima
  from jsonb_to_recordset(ocorrencias) as o(inicio timestamptz);

  if quantas not between 1 and 53 or (ultima at time zone 'America/Bahia')::date > (primeiro_dia + interval '12 months')::date then
    raise exception 'A Série repete no máximo toda semana, por até 12 meses.' using errcode = 'P0001';
  end if;

  if regra ->> 'frequencia' = 'mensal' and exists (
    select 1
    from (
      select (o.inicio at time zone 'America/Bahia')::date as dia,
        row_number() over (order by o.inicio) as numero
      from jsonb_to_recordset(ocorrencias) as o(inicio timestamptz)
    ) as o
    where o.dia is null
      or (o.numero = 1 and o.dia <> primeiro_dia)
      or (o.numero > 1 and (
        date_trunc('month', o.dia::timestamp) <>
          date_trunc('month', primeiro_dia::timestamp) + (o.numero - 1) * interval '1 month'
        or extract(dow from o.dia)::text <> regra ->> 'diaDaSemana'
        or case regra ->> 'posicao'
          when 'ultimo' then extract(month from o.dia + 7) = extract(month from o.dia)
          else ((extract(day from o.dia)::integer - 1) / 7 + 1)::text <> regra ->> 'posicao'
        end
      ))
  ) then
    raise exception 'As datas das Ocorrências não seguem a regra mensal.' using errcode = 'P0001';
  end if;

  insert into public.series (categoria_id, regra, primeiro_dia)
  values (categoria, regra, primeiro_dia)
  returning id into nova;

  insert into public.eventos (titulo, categoria_id, serie_id, numero_da_ocorrencia, inicio, fim, dia_inteiro, "local", responsavel_id, status, observacoes, link, campos, capa_drive_id)
  select o.titulo, categoria, nova, row_number() over (order by o.inicio), o.inicio, o.fim, coalesce(o.dia_inteiro, false), coalesce(o."local", ''), o.responsavel_id,
    o.status, coalesce(o.observacoes, ''), o.link, coalesce(o.campos, '{}'), capa_comum
  from jsonb_to_recordset(ocorrencias) as o(
    titulo text, inicio timestamptz, fim timestamptz, dia_inteiro boolean, "local" text, responsavel_id uuid,
    status public.status_do_evento, observacoes text, link text, campos jsonb
  )
  order by o.inicio;

  return nova;
end;
$$;

create or replace function public.editar_eventos(alteracoes jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  a record;
  linhas integer;
begin
  for a in
    select * from jsonb_to_recordset(alteracoes) as x(
      id uuid, titulo text, inicio timestamptz, fim timestamptz, dia_inteiro boolean, "local" text, responsavel_id uuid,
      status public.status_do_evento, observacoes text, link text, campos jsonb, editada boolean, capa_drive_id text
    )
  loop
    update public.eventos e
    set titulo = a.titulo, inicio = a.inicio, fim = a.fim, dia_inteiro = coalesce(a.dia_inteiro, false),
      "local" = coalesce(a."local", ''), responsavel_id = a.responsavel_id, status = a.status,
      observacoes = coalesce(a.observacoes, ''), link = a.link, campos = coalesce(a.campos, '{}'),
      editada = coalesce(a.editada, e.editada),
      capa_drive_id = coalesce(a.capa_drive_id, e.capa_drive_id)
    where e.id = a.id;
    get diagnostics linhas = row_count;
    if linhas <> 1 then
      raise exception 'sem permissão para alterar o Evento %', a.id using errcode = '42501';
    end if;
  end loop;
end;
$$;

-- O Professor que lê uma aula com capa também pode consultar a raiz usada
-- para validar a capa, sem abrir o restante das configurações.
create function public.raiz_da_capa(evento uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select c.drive_pasta_raiz_id
  from public.configuracoes c
  where exists (
    select 1 from public.eventos e
    where e.id = evento and e.capa_drive_id is not null
      and (public.e_lideranca() or public.e_professor_da_aula(e.categoria_id, e.campos))
  );
$$;

revoke execute on function public.raiz_da_capa from public, anon;
grant execute on function public.raiz_da_capa to authenticated;

create or replace function public.registrar_alteracao_do_evento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end;
  depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
  mudancas jsonb;
begin
  select coalesce(jsonb_object_agg(chave, case when chave = 'capa_drive_id' then
    jsonb_build_object(
      'antes', case when antes ->> chave is not null then 'Capa anterior' end,
      'depois', case when depois ->> chave is not null then 'Nova capa' end
    )
    else jsonb_build_object('antes', antes -> chave, 'depois', depois -> chave)
  end), '{}')
  into mudancas
  from (select jsonb_object_keys(antes || depois) chave) colunas
  where chave not in ('editado_por', 'editado_em')
    and case when chave = 'capa_drive_id'
      then (antes ->> chave) is distinct from (depois ->> chave)
      else (antes -> chave) is distinct from (depois -> chave)
    end;

  if mudancas = '{}' then
    return null;
  end if;

  insert into public.alteracoes_dos_eventos (evento_id, operacao, feito_por, mudancas)
  values (
    coalesce(new.id, old.id),
    case tg_op when 'INSERT' then 'criacao' when 'UPDATE' then 'edicao' else 'exclusao' end::public.operacao_no_evento,
    (select auth.uid()),
    mudancas
  );
  return null;
end;
$$;

create or replace function public.mudancas_do_evento(mudancas jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with fixas (chave, rotulo, tipo, ordem) as (
    values ('titulo', 'Título', 'texto', 1), ('inicio', 'Início', 'instante', 2), ('fim', 'Fim', 'instante', 3),
      ('dia_inteiro', 'Dia inteiro', 'booleano', 4), ('local', 'Local', 'texto', 5),
      ('responsavel_id', 'Responsável', 'pessoa', 6), ('status', 'Status', 'status', 7),
      ('observacoes', 'Observações', 'texto', 8), ('link', 'Link', 'link', 9), ('capa_drive_id', 'Capa', 'texto', 10)
  ),
  especificos as (
    select k as chave, mudancas #> array['campos', 'antes', k] as antes, mudancas #> array['campos', 'depois', k] as depois
    from jsonb_object_keys(
      case when jsonb_typeof(mudancas #> '{campos,antes}') = 'object' then mudancas #> '{campos,antes}' else '{}' end
      || case when jsonb_typeof(mudancas #> '{campos,depois}') = 'object' then mudancas #> '{campos,depois}' else '{}' end
    ) k
  ),
  nome (id, valor) as (select p.id::text, to_jsonb(p.nome) from public.perfis p),
  itens as (
    select f.ordem, f.rotulo, f.tipo,
      case when f.tipo = 'pessoa' then (select n.valor from nome n where n.id = mudancas #>> array[f.chave, 'antes']) else mudancas #> array[f.chave, 'antes'] end as antes,
      case when f.tipo = 'pessoa' then (select n.valor from nome n where n.id = mudancas #>> array[f.chave, 'depois']) else mudancas #> array[f.chave, 'depois'] end as depois
    from fixas f
    where mudancas ? f.chave
    union all
    select 100 + coalesce(c.ordem, 0), coalesce(c.nome, 'Campo removido da Categoria'), coalesce(c.tipo::text, 'texto'),
      case when c.tipo = 'pessoa' then (select n.valor from nome n where n.id = e.antes #>> '{}') else e.antes end,
      case when c.tipo = 'pessoa' then (select n.valor from nome n where n.id = e.depois #>> '{}') else e.depois end
    from especificos e
    left join public.campos_das_categorias c on c.id::text = e.chave
    where e.antes is distinct from e.depois
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('rotulo', rotulo, 'tipo', tipo, 'antes', coalesce(antes, 'null'), 'depois', coalesce(depois, 'null')) order by ordem, rotulo),
    '[]'
  )
  from itens;
$$;
