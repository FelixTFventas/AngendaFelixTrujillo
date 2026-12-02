-- Ejecutar en SQL Editor antes de publicar el selector Captado actualizado.
-- Conserva WhatsApp histórico; no modifica citas, resultados, permisos ni SIMI.
begin;

alter table public.appointments drop constraint if exists appointments_capture_source_check;
alter table public.appointments add constraint appointments_capture_source_check check (
  capture_source is null or capture_source in (
    'WhatsApp', 'Fijo', 'Finca Raíz', 'Proppit', 'Ciencuadras', 'Facebook', 'Instagram',
    'Avisos', 'Pagina Web'
  )
);

create or replace function public.validate_appointment_capture_choices()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.capture_source = 'WhatsApp' then
    if tg_op = 'UPDATE' then
      if old.capture_source = 'WhatsApp' then return new; end if;
    end if;
    raise exception 'WhatsApp solo se conserva en citas antiguas. Selecciona otro medio de captación.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_validate_capture_choices on public.appointments;
create trigger appointments_validate_capture_choices
  before insert or update of capture_source on public.appointments
  for each row execute function public.validate_appointment_capture_choices();
revoke all on function public.validate_appointment_capture_choices() from public, anon, authenticated;

commit;
