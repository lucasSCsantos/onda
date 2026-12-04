alter table public.series
  add column solicitacao_de_lembretes uuid unique,
  add column lembretes_pulados integer[];

-- Só as duas operações de criação podem cruzar a Área do Evento com a da Postagem.
-- O resultado repete a posição da regra no formulário uma vez por horário passado.
create function public.gerar_postagens_de_lembrete(origens jsonb, lembretes jsonb, referencia timestamptz, gravar boolean)
returns integer[]
language plpgsql
set search_path = ''
as $$
declare
  postagem uuid;
  responsavel uuid;
  pulados integer[];
begin
  if jsonb_typeof(lembretes) is distinct from 'array' then
    raise exception 'lembretes inválidos' using errcode = '22023';
  end if;
  if jsonb_array_length(lembretes) not between 1 and 100 then
    raise exception 'informe de 1 a 100 lembretes' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(lembretes) item
    where jsonb_typeof(item->'dias') is distinct from 'number'
      or coalesce(item->>'dias', '') !~ '^[1-9][0-9]{0,6}$'
      or coalesce(item->>'hora', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  ) then
    raise exception 'antecedência ou horário inválido' using errcode = '22023';
  end if;

  select c.id into strict postagem from public.categorias c where c.nome = 'Postagem';

  select p.id into responsavel
  from public.perfis p
  join public.funcoes_das_pessoas fp on fp.pessoa_id = p.id
  join public.funcoes f on f.id = fp.funcao_id
  where p.ativo and p.nivel in ('lider', 'admin')
    and f.nome in ('Líder de comunicação e mídia', 'Líder do ministério')
  order by (f.nome = 'Líder de comunicação e mídia') desc, p.id
  limit 1;

  with horarios as (
    select e.id, e.titulo, l.posicao::integer, (l.item->>'dias')::integer as antecedencia,
      (((e.inicio at time zone 'America/Bahia')::date - (l.item->>'dias')::integer) + (l.item->>'hora')::time)
        at time zone 'America/Bahia' as horario
    from jsonb_to_recordset(origens) as e(id uuid, titulo text, inicio timestamptz)
    cross join jsonb_array_elements(lembretes) with ordinality as l(item, posicao)
  ), criadas as (
    insert into public.eventos (categoria_id, titulo, inicio, responsavel_id, evento_divulgado_id, lembrete_dias_antes)
    select postagem, 'Lembrete — ' || h.titulo, h.horario, responsavel, h.id, h.antecedencia
    from horarios h
    where gravar and h.horario > referencia
  )
  select coalesce(array_agg(h.posicao order by h.posicao) filter (where h.horario <= referencia), '{}')
    into pulados
  from horarios h;

  return pulados;
end;
$$;

revoke execute on function public.gerar_postagens_de_lembrete(jsonb, jsonb, timestamptz, boolean) from public, anon, authenticated;

create or replace function public.criar_evento_com_lembretes(evento_id uuid, categoria uuid, evento jsonb, lembretes jsonb)
returns integer[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := auth.uid();
  gravado uuid;
  criado_em_original timestamptz;
begin
  if eu is null or not public.pode_criar_evento(categoria) then
    raise exception 'sem permissão para criar o Evento' using errcode = '42501';
  end if;

  insert into public.eventos (id, categoria_id, titulo, inicio, fim, dia_inteiro, local, responsavel_id, status, observacoes, link, campos, capa_drive_id)
  select evento_id, categoria, e.titulo, e.inicio, e.fim, e.dia_inteiro, e.local, e.responsavel_id, e.status,
    e.observacoes, e.link, e.campos, e.capa_drive_id
  from jsonb_to_record(evento) as e (
    titulo text, inicio timestamptz, fim timestamptz, dia_inteiro boolean, local text, responsavel_id uuid,
    status public.status_do_evento, observacoes text, link text, campos jsonb, capa_drive_id text
  )
  on conflict (id) do nothing returning id, criado_em into gravado, criado_em_original;

  if gravado is null then
    select e.criado_em into criado_em_original from public.eventos e
    where e.id = evento_id and e.categoria_id = categoria and e.criado_por = eu
      and e.serie_id is null and e.lembrete_dias_antes is null;
    if not found then
      raise exception 'Evento inválido' using errcode = '42501';
    end if;
  end if;

  return public.gerar_postagens_de_lembrete(
    jsonb_build_array(jsonb_build_object('id', evento_id, 'inicio', evento->>'inicio', 'titulo', evento->>'titulo')),
    lembretes, criado_em_original, gravado is not null
  );
end;
$$;

create function public.criar_serie_com_lembretes(
  solicitacao uuid, categoria uuid, regra jsonb, primeiro_dia date, ocorrencias jsonb, lembretes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := auth.uid();
  nova_serie uuid;
  dona uuid;
  categoria_original uuid;
  origens jsonb;
  pulados integer[];
begin
  if eu is null or not public.pode_criar_evento(categoria) then
    raise exception 'sem permissão para criar a Série' using errcode = '42501';
  end if;
  if solicitacao is null then
    raise exception 'informe o identificador da solicitação' using errcode = '22023';
  end if;

  -- Serializa reenvios da mesma criação, preservando a Série e o aviso que já foram gerados.
  perform pg_advisory_xact_lock(hashtextextended(solicitacao::text, 0));
  select s.id, s.criado_por, s.categoria_id, s.lembretes_pulados
    into nova_serie, dona, categoria_original, pulados
  from public.series s where s.solicitacao_de_lembretes = solicitacao;

  if found then
    if dona <> eu or categoria_original <> categoria then
      raise exception 'solicitação inválida' using errcode = '42501';
    end if;
    return jsonb_build_object('serie_id', nova_serie, 'pulados', pulados);
  end if;

  nova_serie := public.criar_serie(categoria, regra, primeiro_dia, ocorrencias);

  select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'inicio', e.inicio)) into origens
  from public.eventos e where e.serie_id = nova_serie;

  pulados := public.gerar_postagens_de_lembrete(origens, lembretes, now(), true);

  update public.series s
  set solicitacao_de_lembretes = solicitacao, lembretes_pulados = pulados
  where s.id = nova_serie;

  return jsonb_build_object('serie_id', nova_serie, 'pulados', pulados);
end;
$$;

revoke execute on function public.criar_serie_com_lembretes(uuid, uuid, jsonb, date, jsonb, jsonb) from public, anon;
grant execute on function public.criar_serie_com_lembretes(uuid, uuid, jsonb, date, jsonb, jsonb) to authenticated;
