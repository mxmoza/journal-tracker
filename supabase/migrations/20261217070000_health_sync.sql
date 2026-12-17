-- Phase 7 : import des données d'Apple Santé (HealthKit) et de Health Connect.
-- Le téléphone lit les pesées et séances avec l'autorisation de la personne, puis les
-- envoie ici. Rien n'est inventé : seules les mesures reçues sont enregistrées.
-- Règles :
-- - une pesée saisie à la main n'est jamais écrasée par une pesée importée ;
-- - une séance importée est reconnue par son identifiant d'origine (external_id),
--   donc un nouvel import la met à jour au lieu de la dupliquer.

create table public.health_sync_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('healthkit','health_connect')),
  last_synced_at timestamptz not null,
  weigh_ins int not null default 0,
  workouts int not null default 0,
  primary key (user_id, source)
);
alter table public.health_sync_state enable row level security;
create policy "read own sync state" on public.health_sync_state
  for select to authenticated using (user_id = (select auth.uid()));
create policy "delete own sync state" on public.health_sync_state
  for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.health_sync_state from authenticated, anon;

create or replace function public.import_health_data(p_source text, p_weigh_ins jsonb, p_workouts jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  w jsonb;
  v_date date;
  dates date[] := '{}';
  wi_saved int := 0; wi_kept_manual int := 0;
  wo_added int := 0; wo_updated int := 0;
  v_new boolean;
  d date;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_source not in ('healthkit','health_connect') then raise exception 'unknown source' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_weigh_ins, '[]')) <> 'array' or jsonb_typeof(coalesce(p_workouts, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_weigh_ins, '[]')) > 500 or jsonb_array_length(coalesce(p_workouts, '[]')) > 500 then
    raise exception 'invalid payload' using errcode = '22023';
  end if;

  for w in select * from jsonb_array_elements(coalesce(p_weigh_ins, '[]')) loop
    v_date := (w->>'date')::date;
    if v_date > current_date + 1 then raise exception 'date in the future' using errcode = '22023'; end if;
    if exists (select 1 from weigh_ins where user_id = uid and date = v_date and source = 'manual') then
      wi_kept_manual := wi_kept_manual + 1;
      continue;
    end if;
    insert into weigh_ins (user_id, date, weight_kg, body_fat_pct, source)
    values (uid, v_date, (w->>'weight_kg')::numeric, nullif(w->>'body_fat_pct', '')::numeric, p_source)
    on conflict (user_id, date) do update set weight_kg = excluded.weight_kg, body_fat_pct = excluded.body_fat_pct, source = excluded.source;
    wi_saved := wi_saved + 1;
  end loop;

  for w in select * from jsonb_array_elements(coalesce(p_workouts, '[]')) loop
    v_date := (w->>'date')::date;
    if v_date > current_date + 1 then raise exception 'date in the future' using errcode = '22023'; end if;
    if coalesce(btrim(w->>'external_id'), '') = '' or char_length(w->>'external_id') > 200 then
      raise exception 'external_id required' using errcode = '22023';
    end if;
    insert into workouts (user_id, date, kind, duration_min, distance_km, calories, source, external_id)
    values (uid, v_date, w->>'kind', (w->>'duration_min')::int, nullif(w->>'distance_km', '')::numeric,
      nullif(w->>'calories', '')::int, p_source, w->>'external_id')
    on conflict (user_id, source, external_id) where external_id is not null do update set
      date = excluded.date, kind = excluded.kind, duration_min = excluded.duration_min,
      distance_km = excluded.distance_km, calories = excluded.calories
    returning (xmax = 0) into v_new;
    if v_new then wo_added := wo_added + 1; else wo_updated := wo_updated + 1; end if;
    dates := dates || v_date;
  end loop;

  foreach d in array coalesce((select array_agg(distinct x) from unnest(dates) x), '{}') loop
    perform refresh_daily_stats(d);
  end loop;

  insert into health_sync_state (user_id, source, last_synced_at, weigh_ins, workouts)
  values (uid, p_source, now(), wi_saved, wo_added + wo_updated)
  on conflict (user_id, source) do update set last_synced_at = now(),
    weigh_ins = health_sync_state.weigh_ins + excluded.weigh_ins, workouts = health_sync_state.workouts + excluded.workouts;

  return jsonb_build_object('weigh_ins_saved', wi_saved, 'weigh_ins_kept_manual', wi_kept_manual,
    'workouts_added', wo_added, 'workouts_updated', wo_updated);
end $$;
revoke execute on function public.import_health_data(text, jsonb, jsonb) from public, anon;
grant execute on function public.import_health_data(text, jsonb, jsonb) to authenticated;
