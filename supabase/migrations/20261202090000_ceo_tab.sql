-- ============================================================================
-- The CEO tab: vehicles kept off the main inventory, behind a password.
--
-- WHAT IT DOES
--   * vi_vehicles.ceo_only files a vehicle under the CEO page instead of the
--     main vehicle list.
--   * Customs duty (paid or not, and how much) is recorded on every vehicle.
--   * One password guards the CEO page. Only an admin (vi_staff.is_admin) can
--     set or change it.
--
-- WHY THE DATABASE ENFORCES IT
--   Hiding the rows in the browser would hide nothing: any staff member could
--   still read them straight from the API. So row-level security itself hides
--   CEO vehicles, and their movement history, from every query unless the
--   request carries a valid unlock token.
--
-- HOW UNLOCKING WORKS
--   vi_ceo_unlock(password) checks the password against a bcrypt hash and
--   returns a random token. The app keeps it for that browser tab only and
--   sends it as the `x-ceo-token` header; PostgREST exposes request headers to
--   SQL, and vi_ceo_unlocked() checks the token's hash against
--   vi_ceo_sessions. So unlocking is per device, not per account: a login
--   shared by the whole yard does not unlock every phone at once. A token
--   lasts eight hours, until "Lock", or until the password changes.
--
--   Five wrong attempts in fifteen minutes and that account is refused until
--   the window passes.
--
-- CHECKING IN WITHOUT THE PASSWORD
--   Whoever checks a car in may file it under the CEO tab without knowing the
--   password: vi_create_ceo_vehicle() inserts it and its opening history
--   entry, and from then on they cannot see it. Moving an existing vehicle in
--   or out of the CEO tab needs the page unlocked.
--
-- ⚠ ADMINS ⚠
--   The first account(s) on the staff roster are made admin below, if nobody
--   is yet. To make someone else an admin, in the SQL editor:
--
--     update public.vi_staff set is_admin = true
--      where user_id = (select id from auth.users where email = 'them@example.com');
--
--   Forgot the password? An admin sets a new one in Settings; there is no need
--   to know the old one.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- Columns
-- ----------------------------------------------------------------------------
alter table public.vi_vehicles
  add column if not exists ceo_only boolean not null default false;

alter table public.vi_vehicles
  add column if not exists customs_duty_paid boolean;

alter table public.vi_vehicles
  add column if not exists customs_duty_amount numeric(14, 2);

alter table public.vi_vehicles drop constraint if exists vi_vehicles_customs_duty_amount_check;
alter table public.vi_vehicles
  add constraint vi_vehicles_customs_duty_amount_check
  check (customs_duty_amount is null or customs_duty_amount >= 0);

comment on column public.vi_vehicles.ceo_only is
  'Filed under the password-protected CEO page, and hidden from everything else.';
comment on column public.vi_vehicles.customs_duty_paid is
  'True paid, false not paid, null not recorded.';

create index if not exists vi_vehicles_ceo_only_idx on public.vi_vehicles (ceo_only);

alter table public.vi_staff
  add column if not exists is_admin boolean not null default false;

-- Whoever was put on the roster first is the owner of the business. Only when
-- nobody is an admin yet, so re-running this never promotes anyone.
update public.vi_staff
   set is_admin = true
 where added_at = (select min(added_at) from public.vi_staff)
   and not exists (select 1 from public.vi_staff where is_admin);

-- ----------------------------------------------------------------------------
-- Password, sessions and attempts. RLS on, with no policies at all: only the
-- SECURITY DEFINER functions below can touch these tables.
-- ----------------------------------------------------------------------------
create table if not exists public.vi_ceo_lock (
  id             boolean primary key default true check (id),
  password_hash  text not null,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references auth.users(id) on delete set null
);
alter table public.vi_ceo_lock enable row level security;

create table if not exists public.vi_ceo_sessions (
  token_hash  text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
alter table public.vi_ceo_sessions enable row level security;

create table if not exists public.vi_ceo_attempts (
  user_id       uuid not null references auth.users(id) on delete cascade,
  attempted_at  timestamptz not null default now()
);
create index if not exists vi_ceo_attempts_user_idx
  on public.vi_ceo_attempts (user_id, attempted_at desc);
alter table public.vi_ceo_attempts enable row level security;

-- ----------------------------------------------------------------------------
-- Checks
-- ----------------------------------------------------------------------------
create or replace function public.vi_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.vi_staff where user_id = auth.uid() and is_admin);
$$;

/** sha256 of the x-ceo-token header, or null when there is none. */
create or replace function public.vi_ceo_token_hash()
returns text
language sql
stable
set search_path = public
as $$
  select encode(
    extensions.digest(
      nullif(current_setting('request.headers', true), '')::json ->> 'x-ceo-token',
      'sha256'
    ),
    'hex'
  );
$$;

create or replace function public.vi_ceo_unlocked()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.vi_is_staff()
     and exists (
       select 1
         from public.vi_ceo_sessions
        where token_hash = public.vi_ceo_token_hash()
          and user_id = auth.uid()
          and expires_at > now()
     );
$$;

-- ----------------------------------------------------------------------------
-- What the app calls
-- ----------------------------------------------------------------------------
create or replace function public.vi_ceo_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'configured', exists (select 1 from public.vi_ceo_lock),
    'unlocked',   public.vi_ceo_unlocked(),
    'expires_at', (select expires_at from public.vi_ceo_sessions
                    where token_hash = public.vi_ceo_token_hash()
                      and user_id = auth.uid()),
    'is_admin',   public.vi_is_admin()
  )
  where public.vi_is_staff();
$$;

create or replace function public.vi_ceo_set_password(p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.vi_is_admin() then
    raise exception 'Only an admin can set the CEO password' using errcode = '42501';
  end if;
  if p_password is null or length(p_password) < 6 then
    raise exception 'The CEO password must be at least 6 characters' using errcode = '22023';
  end if;

  insert into public.vi_ceo_lock (id, password_hash, updated_at, updated_by)
  values (true, extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(), auth.uid())
  on conflict (id) do update
     set password_hash = excluded.password_hash,
         updated_at    = excluded.updated_at,
         updated_by    = excluded.updated_by;

  -- A new password locks every device, including ones unlocked with the old.
  -- `where true`: Supabase's safeupdate refuses a DELETE with no WHERE.
  delete from public.vi_ceo_sessions where true;
  delete from public.vi_ceo_attempts where true;
end;
$$;

/**
 * Returns { ok, token, expires_at } or { ok: false, error }. A wrong password
 * is a result rather than an exception, because an exception would roll back
 * the attempt being counted.
 */
create or replace function public.vi_ceo_unlock(p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash    text;
  v_recent  integer;
  v_token   text;
  v_expires timestamptz := now() + interval '8 hours';
begin
  if not public.vi_is_staff() then
    raise exception 'Only AbujaCar staff can open the CEO page' using errcode = '42501';
  end if;

  select password_hash into v_hash from public.vi_ceo_lock;
  if v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'No CEO password has been set yet. An admin sets it in Settings.');
  end if;

  select count(*) into v_recent
    from public.vi_ceo_attempts
   where user_id = auth.uid()
     and attempted_at > now() - interval '15 minutes';
  if v_recent >= 5 then
    return jsonb_build_object('ok', false, 'error', 'Too many wrong attempts. Try again in 15 minutes.');
  end if;

  if extensions.crypt(coalesce(p_password, ''), v_hash) <> v_hash then
    insert into public.vi_ceo_attempts (user_id) values (auth.uid());
    return jsonb_build_object(
      'ok', false,
      'error', case when v_recent + 1 >= 5
                    then 'Wrong password. Too many attempts: try again in 15 minutes.'
                    else 'Wrong password.' end
    );
  end if;

  delete from public.vi_ceo_attempts where user_id = auth.uid();
  delete from public.vi_ceo_sessions where expires_at <= now();

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.vi_ceo_sessions (token_hash, user_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), auth.uid(), v_expires);

  return jsonb_build_object('ok', true, 'token', v_token, 'expires_at', v_expires);
end;
$$;

create or replace function public.vi_ceo_lock()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.vi_ceo_sessions
   where token_hash = public.vi_ceo_token_hash()
     and user_id = auth.uid();
$$;

/**
 * Checks a vehicle in straight to the CEO tab, with its opening history
 * entry, in one transaction. Works without the password: filing a car away
 * reveals nothing, and the person doing it loses sight of it afterwards.
 */
create or replace function public.vi_create_ceo_vehicle(
  p_vehicle   jsonb,
  p_opened_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r    public.vi_vehicles;
  v_id uuid;
begin
  if not public.vi_is_staff() then
    raise exception 'Only AbujaCar staff can check vehicles in' using errcode = '42501';
  end if;

  r := jsonb_populate_record(null::public.vi_vehicles, p_vehicle);

  insert into public.vi_vehicles (
    id, owner_id, make, model, body_type, year, vin, color, plate_number,
    keys_count, condition, mileage, mileage_unit, registration, interior,
    belongings, photos, price, intake_date, notes,
    customs_duty_paid, customs_duty_amount, status, ceo_only
  )
  values (
    coalesce(r.id, gen_random_uuid()), r.owner_id, r.make, r.model, r.body_type,
    r.year, r.vin, r.color, r.plate_number,
    coalesce(r.keys_count, 1), r.condition, r.mileage, coalesce(r.mileage_unit, 'km'),
    r.registration, r.interior,
    coalesce(r.belongings, '[]'::jsonb), coalesce(r.photos, '[]'::jsonb),
    r.price, coalesce(r.intake_date, current_date), r.notes,
    r.customs_duty_paid, r.customs_duty_amount, 'in_stock', true
  )
  returning id into v_id;

  insert into public.vi_vehicle_events (vehicle_id, event_type, occurred_at, notes)
  values (v_id, 'checked_in', coalesce(p_opened_at, now()), 'Checked in to the yard');

  return v_id;
end;
$$;

revoke all on function public.vi_is_admin()                      from public, anon;
revoke all on function public.vi_ceo_unlocked()                  from public, anon;
revoke all on function public.vi_ceo_status()                    from public, anon;
revoke all on function public.vi_ceo_set_password(text)          from public, anon;
revoke all on function public.vi_ceo_unlock(text)                from public, anon;
revoke all on function public.vi_ceo_lock()                      from public, anon;
revoke all on function public.vi_create_ceo_vehicle(jsonb, timestamptz) from public, anon;
grant execute on function public.vi_is_admin()                   to authenticated;
grant execute on function public.vi_ceo_unlocked()               to authenticated;
grant execute on function public.vi_ceo_status()                 to authenticated;
grant execute on function public.vi_ceo_set_password(text)       to authenticated;
grant execute on function public.vi_ceo_unlock(text)             to authenticated;
grant execute on function public.vi_ceo_lock()                   to authenticated;
grant execute on function public.vi_create_ceo_vehicle(jsonb, timestamptz) to authenticated;

-- ----------------------------------------------------------------------------
-- Row-level security. `(select …)` makes Postgres evaluate the unlock check
-- once per statement rather than once per row.
-- ----------------------------------------------------------------------------
drop policy if exists "vi_vehicles_staff_all" on public.vi_vehicles;
drop policy if exists "vi_vehicles_staff_select" on public.vi_vehicles;
drop policy if exists "vi_vehicles_staff_insert" on public.vi_vehicles;
drop policy if exists "vi_vehicles_staff_update" on public.vi_vehicles;
drop policy if exists "vi_vehicles_staff_delete" on public.vi_vehicles;

create policy "vi_vehicles_staff_select" on public.vi_vehicles
  for select to authenticated
  using (public.vi_is_staff() and (not ceo_only or (select public.vi_ceo_unlocked())));

create policy "vi_vehicles_staff_insert" on public.vi_vehicles
  for insert to authenticated
  with check (public.vi_is_staff() and (not ceo_only or (select public.vi_ceo_unlocked())));

create policy "vi_vehicles_staff_update" on public.vi_vehicles
  for update to authenticated
  using (public.vi_is_staff() and (not ceo_only or (select public.vi_ceo_unlocked())))
  with check (public.vi_is_staff() and (not ceo_only or (select public.vi_ceo_unlocked())));

create policy "vi_vehicles_staff_delete" on public.vi_vehicles
  for delete to authenticated
  using (public.vi_is_staff() and (not ceo_only or (select public.vi_ceo_unlocked())));

-- A movement is visible exactly when its vehicle is: the subquery runs under
-- the vehicle policies above.
drop policy if exists "vi_vehicle_events_staff_all" on public.vi_vehicle_events;
create policy "vi_vehicle_events_staff_all" on public.vi_vehicle_events
  for all to authenticated
  using (
    public.vi_is_staff()
    and exists (select 1 from public.vi_vehicles v where v.id = vehicle_id)
  )
  with check (
    public.vi_is_staff()
    and exists (select 1 from public.vi_vehicles v where v.id = vehicle_id)
  );

-- ----------------------------------------------------------------------------
-- Deleting an owner cascades to their vehicles, and a cascade ignores RLS. So
-- without this, deleting an owner from the Owners page would silently delete
-- CEO vehicles the person doing it cannot even see.
-- ----------------------------------------------------------------------------
create or replace function public.vi_guard_owner_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.vi_vehicles where owner_id = old.id and ceo_only)
     and not public.vi_ceo_unlocked() then
    raise exception 'This owner has vehicles on the CEO page. Unlock the CEO page to delete them.'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

drop trigger if exists vi_guard_owner_delete on public.vi_owners;
create trigger vi_guard_owner_delete
  before delete on public.vi_owners
  for each row execute function public.vi_guard_owner_delete();
