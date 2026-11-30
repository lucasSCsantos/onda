-- Aceita regras mensais novas sem reescrever Séries já gravadas.
alter table public.series
  drop constraint series_regra_semanal,
  add constraint series_regra_de_repeticao check (
    case regra ->> 'frequencia'
      when 'semanal' then regra -> 'dias' is null
        or case when jsonb_typeof(regra -> 'dias') = 'array' then jsonb_array_length(regra -> 'dias') <= 1 else false end
      when 'mensal' then coalesce(
        regra -> 'posicao' in ('1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '"ultimo"'::jsonb)
        and regra -> 'diaDaSemana' in ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb, '6'::jsonb),
        false
      )
      else false
    end
  ) not valid;

create or replace function public.criar_serie(categoria uuid, regra jsonb, primeiro_dia date, ocorrencias jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  nova uuid;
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

  insert into public.eventos (titulo, categoria_id, serie_id, numero_da_ocorrencia, inicio, fim, dia_inteiro, "local", responsavel_id, status, observacoes, link, campos)
  select o.titulo, categoria, nova, row_number() over (order by o.inicio), o.inicio, o.fim, coalesce(o.dia_inteiro, false), coalesce(o."local", ''), o.responsavel_id,
    o.status, coalesce(o.observacoes, ''), o.link, coalesce(o.campos, '{}')
  from jsonb_to_recordset(ocorrencias) as o(
    titulo text, inicio timestamptz, fim timestamptz, dia_inteiro boolean, "local" text, responsavel_id uuid,
    status public.status_do_evento, observacoes text, link text, campos jsonb
  )
  order by o.inicio;

  return nova;
end;
$$;
