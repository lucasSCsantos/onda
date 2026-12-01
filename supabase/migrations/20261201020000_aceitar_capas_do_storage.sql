alter table public.eventos
  drop constraint eventos_capa_drive_id_check,
  add constraint eventos_capa_drive_id_check check (
    capa_drive_id ~ '^[A-Za-z0-9_-]{1,200}$'
    or capa_drive_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$'
  );
