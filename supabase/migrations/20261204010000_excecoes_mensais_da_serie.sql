alter table public.series add constraint series_excecoes_mensais check (
  not (regra ? 'excecoesMensais') or (
    regra ->> 'frequencia' = 'semanal'
    and jsonb_typeof(regra -> 'excecoesMensais') = 'array'
    and regra -> 'excecoesMensais' <@ '[1, 2, 3, 4, 5, "ultimo"]'::jsonb
  )
);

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

  if regra ? 'excecoesMensais' and exists (
    select 1
    from jsonb_to_recordset(ocorrencias) as o(inicio timestamptz)
    cross join lateral (select (o.inicio at time zone 'America/Bahia')::date as dia) as d
    where d.dia < primeiro_dia
      or to_jsonb(extract(dow from d.dia)::integer) is distinct from regra -> 'dias' -> 0
      or regra -> 'excecoesMensais' @> to_jsonb((extract(day from d.dia)::integer - 1) / 7 + 1)
      or (regra -> 'excecoesMensais' ? 'ultimo' and extract(month from d.dia + 7) <> extract(month from d.dia))
  ) then
    raise exception 'As datas das Ocorrências não seguem as exceções da regra semanal.' using errcode = 'P0001';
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
