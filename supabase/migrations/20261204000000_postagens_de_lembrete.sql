alter table public.eventos
  add column evento_divulgado_id uuid references public.eventos (id) on delete set null,
  add column lembrete_dias_antes integer check (lembrete_dias_antes > 0);

create index eventos_evento_divulgado on public.eventos (evento_divulgado_id) where evento_divulgado_id is not null;

create function public.criar_evento_com_lembretes(evento_id uuid, categoria uuid, evento jsonb, lembretes jsonb)
returns integer[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := auth.uid();
  dia date := ((evento->>'inicio')::timestamptz at time zone 'America/Bahia')::date;
  postagem uuid;
  responsavel uuid;
  gravado uuid;
  criado_em_original timestamptz;
  pulados integer[];
  regra record;
begin
  if eu is null or not public.pode_criar_evento(categoria) then
    raise exception 'sem permissão para criar o Evento' using errcode = '42501';
  end if;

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

  pulados := '{}';
  for regra in
    select posicao::integer, (dia - (item->>'dias')::integer + (item->>'hora')::time)
      at time zone 'America/Bahia' as horario, (item->>'dias')::integer as antecedencia
    from jsonb_array_elements(lembretes) with ordinality as l(item, posicao)
  loop
    if regra.horario <= criado_em_original then
      pulados := array_append(pulados, regra.posicao);
    elsif gravado is not null then
      insert into public.eventos (categoria_id, titulo, inicio, responsavel_id, evento_divulgado_id, lembrete_dias_antes)
      values (postagem, 'Lembrete — ' || (evento->>'titulo'), regra.horario, responsavel, gravado, regra.antecedencia);
    end if;
  end loop;

  return pulados;
end;
$$;

revoke execute on function public.criar_evento_com_lembretes(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.criar_evento_com_lembretes(uuid, uuid, jsonb, jsonb) to authenticated;

create or replace function public.conferir_evento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  editando boolean := tg_op = 'UPDATE';
  eu uuid := (select auth.uid());
  campo public.campos_das_categorias;
  valor jsonb;
  config record;
begin
  if not editando and new.status = 'realizado' then
    raise exception 'um Evento novo não nasce Realizado' using errcode = 'P0001';
  end if;

  if not editando and new.serie_id is not null and not exists (
    select 1 from public.series s where s.id = new.serie_id and s.categoria_id = new.categoria_id
  ) then
    raise exception 'a Série precisa ser da mesma Categoria do Evento' using errcode = 'P0001';
  end if;

  if editando then
    -- O Professor não muda Status, data nem Responsável, nem nada além das observações.
    if eu is not null and public.meu_nivel() = 'professor'
      and (to_jsonb(new) - 'observacoes') is distinct from (to_jsonb(old) - 'observacoes') then
      raise exception 'o Professor edita só as observações' using errcode = '42501';
    end if;

    -- Diante da Série, uma Ocorrência Realizada ou Cancelada fica congelada: só o Admin a edita, e só ela.
    -- O Professor fica de fora: ele só mexe nas observações (conferido acima), e é depois da aula que as escreve.
    if old.serie_id is not null
      and eu is not null
      and not public.e_admin()
      and public.meu_nivel() is distinct from 'professor'
      and public.status_no_momento(old.status, old.inicio, old.fim, old.dia_inteiro) in ('realizado', 'cancelado') then
      raise exception 'uma Ocorrência Realizada ou Cancelada só o Admin edita' using errcode = '42501';
    end if;

    if old.status = 'adiado' and new.status = 'adiado'
      and (new.inicio, new.fim, new.dia_inteiro) is distinct from (old.inicio, old.fim, old.dia_inteiro) then
      new.status := 'planejado';
    end if;

    if new.status = 'realizado'
      and public.status_no_momento(old.status, old.inicio, old.fim, old.dia_inteiro) <> 'realizado'
      and eu is not null
      and not public.pode_marcar_realizado(old.responsavel_id, new.inicio, new.fim, new.dia_inteiro) then
      raise exception 'só o Admin e o Responsável marcam Realizado, e só depois do fim' using errcode = '42501';
    end if;

    if new.status = 'realizado' and now() < public.fim_do_evento(new.inicio, new.fim, new.dia_inteiro) then
      raise exception 'um Evento só fica Realizado depois do fim' using errcode = 'P0001';
    end if;

    if eu is not null then
      new.editado_por := eu;
      new.editado_em := now();
    end if;
  end if;

  -- Campos comuns por Categoria (ADR 0008): o oculto é ignorado, sem apagar o que já estava gravado, e o
  -- obrigatório precisa de valor ao criar ou quando muda. Mesma regra de lerEvento.
  select c.nativo_local, c.nativo_fim, c.nativo_observacoes, c.nativo_link into config
  from public.categorias c where c.id = new.categoria_id;

  if config.nativo_local = 'oculto' then
    new.local := case when editando then old.local else '' end;
  end if;
  if config.nativo_observacoes = 'oculto' then
    new.observacoes := case when editando then old.observacoes else '' end;
  end if;
  if config.nativo_link = 'oculto' then
    new.link := case when editando then old.link else null end;
  end if;
  if config.nativo_fim = 'oculto' then
    -- O fim antigo fica, a menos que a data tenha mudado: aí vale o que o app calculou (sem fim, se o antigo não serve mais).
    if not editando then
      new.fim := null;
    elsif (new.inicio, new.dia_inteiro) is not distinct from (old.inicio, old.dia_inteiro) then
      new.fim := old.fim;
    end if;
  end if;

  if config.nativo_local = 'obrigatorio' and btrim(new.local) = '' and (not editando or new.local is distinct from old.local) then
    raise exception 'preencha “Local”' using errcode = 'P0001';
  end if;
  if config.nativo_fim = 'obrigatorio' and new.fim is null and (not editando or new.fim is distinct from old.fim) then
    raise exception 'preencha “Fim”' using errcode = 'P0001';
  end if;
  if config.nativo_observacoes = 'obrigatorio' and btrim(new.observacoes) = '' and (not editando or new.observacoes is distinct from old.observacoes) then
    raise exception 'preencha “Observações”' using errcode = 'P0001';
  end if;
  if config.nativo_link = 'obrigatorio' and new.link is null and (not editando or new.link is distinct from old.link) then
    raise exception 'preencha “Link”' using errcode = 'P0001';
  end if;

  if new.responsavel_id is not null
    and (not editando or new.responsavel_id is distinct from old.responsavel_id)
    and not exists (
      select 1 from public.perfis p where p.id = new.responsavel_id and p.ativo and p.nivel in ('admin', 'lider')
    ) then
    raise exception 'o Responsável precisa ser da Liderança' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from jsonb_object_keys(new.campos) chave
    where not (editando and old.campos ? chave)
      and not exists (
        select 1 from public.campos_das_categorias c where c.categoria_id = new.categoria_id and c.id::text = chave
      )
  ) then
    raise exception 'campo que não é da Categoria' using errcode = 'P0001';
  end if;

  for campo in select * from public.campos_das_categorias c where c.categoria_id = new.categoria_id loop
    valor := new.campos -> campo.id::text;
    -- Lembretes nascem sem Plataforma. Ela volta a ser exigida ao avançar o Status.
    if new.lembrete_dias_antes is not null and campo.nome = 'Plataforma' then
      continue when new.status in ('rascunho', 'cancelado') and valor is null;
    else
      continue when editando and valor is not distinct from old.campos -> campo.id::text;
    end if;
    if valor is null or valor = 'null' or valor = '[]' or (jsonb_typeof(valor) = 'string' and btrim(valor #>> '{}') = '') then
      if campo.obrigatorio and campo.tipo <> 'checklist' then
        raise exception 'preencha “%”', campo.nome using errcode = 'P0001';
      end if;
    elsif not public.campo_valido(campo.tipo, campo.opcoes, valor, campo.nome) then
      raise exception '“%” fora do formato do tipo', campo.nome using errcode = 'P0001';
    end if;
  end loop;

  return new;
end;
$$;
