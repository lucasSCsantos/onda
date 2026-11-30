update public.categorias set duracao_padrao_minutos = 180, nativo_fim = 'obrigatorio', nativo_local = 'oculto'
where nome = 'Pequeno grupo';

delete from public.campos_das_categorias
where categoria_id = (select id from public.categorias where nome = 'Pequeno grupo')
  and nome in ('Grupo', 'Anfitrião');

create table public.pequenos_grupos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (btrim(nome) <> ''),
  lider_id uuid not null references public.perfis(id),
  criado_em timestamptz not null default now()
);

create table public.vinculos_de_pequeno_grupo (
  grupo_id uuid not null references public.pequenos_grupos(id),
  adolescente_id uuid not null references public.adolescentes(id),
  desde timestamptz not null,
  ate timestamptz,
  primary key (adolescente_id, desde),
  check (ate is null or ate >= desde)
);

create unique index vinculo_atual_de_pequeno_grupo
  on public.vinculos_de_pequeno_grupo (adolescente_id) where ate is null;
create index vinculos_por_grupo on public.vinculos_de_pequeno_grupo (grupo_id, desde);

create table public.chamadas_de_pequeno_grupo (
  grupo_id uuid not null references public.pequenos_grupos(id),
  evento_id uuid not null references public.eventos(id),
  lista uuid[] not null,
  presentes uuid[] not null,
  check (presentes <@ lista),
  primary key (grupo_id, evento_id)
);

alter table public.pequenos_grupos enable row level security;
alter table public.vinculos_de_pequeno_grupo enable row level security;
alter table public.chamadas_de_pequeno_grupo enable row level security;

grant select on public.pequenos_grupos, public.vinculos_de_pequeno_grupo, public.chamadas_de_pequeno_grupo to authenticated;
revoke insert, update, delete, truncate on public.pequenos_grupos, public.vinculos_de_pequeno_grupo, public.chamadas_de_pequeno_grupo from anon, authenticated;

create policy "admin ou responsável vê grupo" on public.pequenos_grupos for select to authenticated
using ((select public.e_admin()) or (lider_id = (select auth.uid()) and (select public.e_lideranca())));
create policy "admin vê vínculos" on public.vinculos_de_pequeno_grupo for select to authenticated
using ((select public.e_admin()));
create policy "responsável vê chamadas" on public.chamadas_de_pequeno_grupo for select to authenticated
using ((select public.e_lideranca()) and exists (
  select 1 from public.pequenos_grupos g where g.id = grupo_id and g.lider_id = (select auth.uid())
));

create function public.salvar_pequeno_grupo(grupo uuid, nome_do_grupo text, lider uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.e_admin() or not exists (
    select 1 from public.perfis p where p.id = lider and p.ativo and p.nivel in ('lider', 'admin')
  ) then raise exception 'Responsável inválido' using errcode = '42501'; end if;
  if grupo is null then
    insert into public.pequenos_grupos (nome, lider_id) values (btrim(nome_do_grupo), lider);
  else
    update public.pequenos_grupos set nome = btrim(nome_do_grupo), lider_id = lider where id = grupo;
    if not found then raise exception 'Grupo inexistente'; end if;
  end if;
end;
$$;

create function public.vincular_a_pequeno_grupo(adolescente uuid, grupo uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare instante timestamptz;
begin
  if not public.e_admin() then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  perform 1 from public.adolescentes where id = adolescente and (ativo or grupo is null) for update;
  if not found then raise exception 'Adolescente indisponível'; end if;
  if exists (select 1 from public.vinculos_de_pequeno_grupo
             where adolescente_id = adolescente and grupo_id = grupo and ate is null) then return; end if;

  instante := clock_timestamp();
  update public.vinculos_de_pequeno_grupo set ate = instante where adolescente_id = adolescente and ate is null;
  if grupo is not null then
    insert into public.vinculos_de_pequeno_grupo (grupo_id, adolescente_id, desde) values (grupo, adolescente, instante);
  end if;
end;
$$;

create function public.lista_da_chamada_de_pequeno_grupo(grupo uuid, evento uuid)
returns table (id uuid, nome text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.nome
  from public.pequenos_grupos g
  join public.eventos e on e.id = evento
  join public.categorias c on c.id = e.categoria_id
  left join public.chamadas_de_pequeno_grupo ch on ch.grupo_id = g.id and ch.evento_id = e.id
  cross join lateral unnest(coalesce(ch.lista, array(
    select v.adolescente_id from public.vinculos_de_pequeno_grupo v
    where v.grupo_id = g.id and v.desde <= e.inicio and (v.ate is null or v.ate > e.inicio)
  ))) as membro(id)
  join public.adolescentes a on a.id = membro.id
  where g.id = grupo and g.lider_id = auth.uid() and public.e_lideranca()
    and c.nome = 'Pequeno grupo' and e.inicio >= g.criado_em
    and e.status not in ('cancelado', 'adiado', 'rascunho')
    and (e.inicio at time zone 'America/Bahia')::date <= (now() at time zone 'America/Bahia')::date
  order by a.nome, a.id;
$$;

create function public.salvar_chamada_de_pequeno_grupo(grupo uuid, evento uuid, presentes_na_reuniao uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare lista_da_reuniao uuid[];
begin
  perform 1 from public.pequenos_grupos where id = grupo and lider_id = auth.uid() for update;
  if not found or not public.e_lideranca() then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  perform 1 from public.eventos e join public.categorias c on c.id = e.categoria_id
    join public.pequenos_grupos g on g.id = grupo
    where e.id = evento and c.nome = 'Pequeno grupo' and e.inicio >= g.criado_em
      and e.status not in ('cancelado', 'adiado', 'rascunho')
      and (e.inicio at time zone 'America/Bahia')::date <= (now() at time zone 'America/Bahia')::date
    for share of e;
  if not found then raise exception 'Reunião indisponível'; end if;
  select array(select l.id from public.lista_da_chamada_de_pequeno_grupo(grupo, evento) l) into lista_da_reuniao;
  if presentes_na_reuniao is null or not presentes_na_reuniao <@ lista_da_reuniao then
    raise exception 'A lista do grupo mudou. Atualize a página.';
  end if;

  insert into public.chamadas_de_pequeno_grupo (grupo_id, evento_id, lista, presentes)
  values (grupo, evento, lista_da_reuniao, array(select distinct unnest(presentes_na_reuniao)))
  on conflict (grupo_id, evento_id) do update set presentes = excluded.presentes;
end;
$$;

revoke execute on function public.salvar_pequeno_grupo(uuid, text, uuid),
  public.vincular_a_pequeno_grupo(uuid, uuid), public.lista_da_chamada_de_pequeno_grupo(uuid, uuid),
  public.salvar_chamada_de_pequeno_grupo(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.salvar_pequeno_grupo(uuid, text, uuid),
  public.vincular_a_pequeno_grupo(uuid, uuid), public.lista_da_chamada_de_pequeno_grupo(uuid, uuid),
  public.salvar_chamada_de_pequeno_grupo(uuid, uuid, uuid[]) to authenticated;

create function public.chamadas_pendentes_de_pequenos_grupos(instante timestamptz)
returns table (grupo_id uuid, evento_id uuid, lider_id uuid, fim timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, e.id, g.lider_id, f.fim
  from public.eventos e
  join public.categorias c on c.id = e.categoria_id and c.nome = 'Pequeno grupo'
  join public.pequenos_grupos g on g.criado_em <= e.inicio
  join public.perfis p on p.id = g.lider_id and p.ativo and p.nivel in ('admin', 'lider')
  cross join lateral (select coalesce(e.fim, e.inicio + interval '3 hours') as fim) f
  where e.status not in ('cancelado', 'adiado', 'rascunho')
    and f.fim <= instante and f.fim > instante - interval '24 hours'
    and not exists (
      select 1 from public.chamadas_de_pequeno_grupo ch where ch.grupo_id = g.id and ch.evento_id = e.id
    );
$$;

create function public.gerar_lembretes_de_pequenos_grupos(instante timestamptz)
returns integer language sql security definer set search_path = '' as $$
  select public.criar_notificacoes_agendadas(coalesce(jsonb_agg(jsonb_build_object(
    'pessoa_id', p.lider_id, 'tipo', 'chamada_pendente', 'evento_id', p.evento_id,
    'janela', p.grupo_id::text, 'valida_ate', p.fim + interval '24 hours',
    'titulo', 'Chamada de Pequeno grupo pendente',
    'texto', 'Abra a Chamada para registrar a presença na reunião.',
    'tag', 'chamada_pg:' || p.grupo_id::text,
    'url', '/pequenos-grupos/' || p.grupo_id::text || '/' || p.evento_id::text
  )), '[]'::jsonb))
  from public.chamadas_pendentes_de_pequenos_grupos(instante) p
  left join public.preferencias_de_notificacao pref on pref.pessoa_id = p.lider_id
  where not coalesce('chamada_pendente' = any(pref.tipos_desligados), false);
$$;

revoke execute on function public.chamadas_pendentes_de_pequenos_grupos(timestamptz),
  public.gerar_lembretes_de_pequenos_grupos(timestamptz) from public, anon, authenticated;
grant execute on function public.chamadas_pendentes_de_pequenos_grupos(timestamptz),
  public.gerar_lembretes_de_pequenos_grupos(timestamptz) to service_role;
