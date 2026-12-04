alter table public.eventos
  add column lembrete_inicio_automatico timestamptz,
  add column lembrete_status_antes_de_adiar public.status_do_evento,
  drop constraint eventos_check1,
  add constraint eventos_responsavel_por_status check (
    status = 'rascunho' or responsavel_id is not null
    or (lembrete_dias_antes is not null and (status = 'cancelado'
      or (status = 'adiado' and lembrete_status_antes_de_adiar is not distinct from 'rascunho')))
  ),
  add constraint eventos_lembrete_adiado check (
    lembrete_status_antes_de_adiar is null or (
      status = 'adiado' and evento_divulgado_id is not null and lembrete_dias_antes is not null
      and lembrete_status_antes_de_adiar in ('rascunho', 'planejado', 'confirmado')
    )
  );

-- Campos de controle internos não mudam a classificação de uma alteração de Status.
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
  select coalesce(jsonb_object_agg(chave, jsonb_build_object('antes', antes -> chave, 'depois', depois -> chave)), '{}')
  into mudancas
  from (select jsonb_object_keys(antes || depois) chave) colunas
  where chave not in ('editado_por', 'editado_em', 'lembrete_inicio_automatico', 'lembrete_status_antes_de_adiar')
    and (antes -> chave) is distinct from (depois -> chave);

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

-- A data dos Rascunhos que já foram ajustados fica manual. Os demais guardam o horário automático atual.
update public.eventos e
set lembrete_inicio_automatico = e.inicio
where e.lembrete_dias_antes is not null and not exists (
  select 1 from public.alteracoes_dos_eventos a
  where a.evento_id = e.id and a.operacao = 'edicao' and a.mudancas ?| array['inicio', 'dia_inteiro']
);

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
  status_divulgado public.status_do_evento;
begin
  if not editando and new.status = 'realizado' then
    raise exception 'um Evento novo não nasce Realizado' using errcode = 'P0001';
  end if;

  if not editando and new.serie_id is not null and not exists (
    select 1 from public.series s where s.id = new.serie_id and s.categoria_id = new.categoria_id
  ) then
    raise exception 'a Série precisa ser da mesma Categoria do Evento' using errcode = 'P0001';
  end if;

  if not editando and new.lembrete_dias_antes is not null then
    new.lembrete_inicio_automatico := new.inicio;
    select e.status into status_divulgado from public.eventos e where e.id = new.evento_divulgado_id;
    if status_divulgado = 'adiado' then
      new.lembrete_status_antes_de_adiar := new.status;
      new.status := 'adiado';
    elsif status_divulgado = 'cancelado' then
      new.status := 'cancelado';
    end if;
  end if;

  if editando then
    if old.lembrete_dias_antes is not null then
      if (new.inicio, new.dia_inteiro) is distinct from (old.inicio, old.dia_inteiro)
        and new.lembrete_inicio_automatico is not distinct from old.lembrete_inicio_automatico then
        new.lembrete_inicio_automatico := null;
      end if;
      if old.lembrete_status_antes_de_adiar is not null and new.status not in ('adiado', 'cancelado')
        and new.lembrete_status_antes_de_adiar is not null then
        raise exception 'Remarque o Evento divulgado para retomar o lembrete.' using errcode = 'P0001';
      end if;
      if new.status = 'cancelado' then
        new.lembrete_status_antes_de_adiar := null;
      end if;
    end if;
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

    if old.status = 'adiado' and new.status = 'adiado' and old.lembrete_status_antes_de_adiar is null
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
      continue when (new.status in ('rascunho', 'cancelado') or new.lembrete_status_antes_de_adiar = 'rascunho') and valor is null;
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

-- O Evento divulgado pode pertencer a outra Área. A escrita automática fica limitada às Postagens vinculadas.
create function public.acompanhar_evento_divulgado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  dia_novo date;
begin
  if tg_op = 'DELETE' or new.status = 'cancelado' then
    update public.eventos p
    set status = 'cancelado'
    where p.evento_divulgado_id = old.id
      and public.status_no_momento(p.status, p.inicio, p.fim, p.dia_inteiro) not in ('realizado', 'cancelado');
    return old;
  end if;

  if new.status = 'adiado' then
    update public.eventos p
    set status = 'adiado', lembrete_status_antes_de_adiar = p.status
    where p.evento_divulgado_id = old.id
      and public.status_no_momento(p.status, p.inicio, p.fim, p.dia_inteiro) in ('rascunho', 'planejado', 'confirmado');
    return new;
  end if;

  if (new.inicio, new.fim, new.dia_inteiro) is not distinct from (old.inicio, old.fim, old.dia_inteiro) then
    return new;
  end if;

  dia_novo := (new.inicio at time zone 'America/Bahia')::date;
  with horarios as (
    select p.id, case when p.lembrete_inicio_automatico is not null then
      (dia_novo - p.lembrete_dias_antes + (p.lembrete_inicio_automatico at time zone 'America/Bahia')::time)
        at time zone 'America/Bahia'
    end as novo_inicio
    from public.eventos p
    where p.evento_divulgado_id = old.id
      and (p.status = 'rascunho' or p.lembrete_status_antes_de_adiar is not null)
    order by p.id
    for update
  )
  update public.eventos p
  set inicio = coalesce(h.novo_inicio, p.inicio),
    fim = p.fim + (coalesce(h.novo_inicio, p.inicio) - p.inicio),
    lembrete_inicio_automatico = h.novo_inicio,
    -- Um Confirmado vencido durante a suspensão volta para revisão, sem virar Realizado sozinho.
    status = case
      when p.lembrete_status_antes_de_adiar = 'confirmado'
        and public.fim_do_evento(coalesce(h.novo_inicio, p.inicio), p.fim + (coalesce(h.novo_inicio, p.inicio) - p.inicio), p.dia_inteiro) <= now()
        then 'planejado'::public.status_do_evento
      else coalesce(p.lembrete_status_antes_de_adiar, p.status)
    end,
    lembrete_status_antes_de_adiar = null
  from horarios h
  where p.id = h.id
    and (p.lembrete_status_antes_de_adiar is not null or h.novo_inicio is distinct from p.lembrete_inicio_automatico);

  return new;
end;
$$;

revoke execute on function public.acompanhar_evento_divulgado() from public, anon, authenticated;

create trigger ao_remarcar_evento_divulgado
after update of inicio, fim, dia_inteiro, status on public.eventos
for each row
when ((old.inicio, old.fim, old.dia_inteiro, old.status) is distinct from (new.inicio, new.fim, new.dia_inteiro, new.status))
execute function public.acompanhar_evento_divulgado();

-- Antes da exclusão, o vínculo ainda está presente e pode localizar os lembretes pendentes.
create trigger ao_excluir_evento_divulgado
before delete on public.eventos
for each row execute function public.acompanhar_evento_divulgado();

-- Sincroniza Postagens criadas antes desta migração com o estado atual do Evento que divulgam.
with horarios as (
  select p.id, ((e.inicio at time zone 'America/Bahia')::date - p.lembrete_dias_antes
    + (p.lembrete_inicio_automatico at time zone 'America/Bahia')::time) at time zone 'America/Bahia' as inicio
  from public.eventos p join public.eventos e on e.id = p.evento_divulgado_id
  where p.lembrete_inicio_automatico is not null and p.status = 'rascunho'
    and e.status not in ('adiado', 'cancelado')
)
update public.eventos p
set inicio = h.inicio, fim = p.fim + (h.inicio - p.inicio), lembrete_inicio_automatico = h.inicio
from horarios h where p.id = h.id and p.inicio <> h.inicio;

update public.eventos p
set status = 'cancelado'
from public.eventos e
where p.evento_divulgado_id = e.id and e.status = 'cancelado'
  and public.status_no_momento(p.status, p.inicio, p.fim, p.dia_inteiro) not in ('realizado', 'cancelado');

update public.eventos p
set status = 'adiado', lembrete_status_antes_de_adiar = p.status
from public.eventos e
where p.evento_divulgado_id = e.id and e.status = 'adiado'
  and public.status_no_momento(p.status, p.inicio, p.fim, p.dia_inteiro) in ('rascunho', 'planejado', 'confirmado');
