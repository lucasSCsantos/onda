-- O corte acompanha o início atual da Ocorrência, inclusive depois de uma remarcação.
create or replace function public.excluir_ocorrencias_seguintes(alvo uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  serie uuid;
  titulo_do_alvo text;
  total integer;
  excluidas integer;
begin
  if not coalesce(public.e_admin(), false) then
    raise exception 'só o Admin exclui Ocorrências' using errcode = '42501';
  end if;

  select e.serie_id, e.titulo into serie, titulo_do_alvo from public.eventos e where e.id = alvo;
  perform public.marcar_no_lote('serie_em_lote', serie::text);

  -- Trava as Ocorrências na mesma ordem antes de ler o corte, mesmo em exclusões simultâneas.
  with ocorrencias as materialized (
    select e.id, e.status, e.inicio
    from public.eventos e
    where e.serie_id = serie
    order by e.id
    for update
  ), recorte as (
    select o.id, o.status, o.inicio
    from ocorrencias o
    where o.id = alvo or o.inicio > (select inicio from ocorrencias where id = alvo)
  ), removidas as (
    delete from public.eventos e
    using recorte r
    where e.id = r.id
      and (r.status in ('rascunho', 'planejado') or (r.status = 'confirmado' and r.inicio > now()))
      and not exists (select 1 from public.presencas p where p.evento_id = r.id)
      and not exists (select 1 from public.chamadas_de_pequeno_grupo c where c.evento_id = r.id)
    returning e.id
  )
  select (select count(*) from recorte), (select count(*) from removidas)
  into total, excluidas;

  if total = 0 then
    raise exception 'Ocorrência não encontrada' using errcode = 'P0001';
  end if;

  if excluidas > 0 then
    perform public.gravar_log(
      'serie.ocorrencias_excluidas', 'serie', serie::text, titulo_do_alvo,
      jsonb_build_object('serie_id', serie, 'alvo', alvo, 'ocorrencias', excluidas, 'preservadas', total - excluidas)
    );
  end if;

  return jsonb_build_object('excluidas', excluidas, 'preservadas', total - excluidas);
end;
$$;

revoke execute on function public.excluir_ocorrencias_seguintes(uuid) from public, anon;
grant execute on function public.excluir_ocorrencias_seguintes(uuid) to authenticated;
