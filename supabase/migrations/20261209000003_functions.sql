-- Business logic. Phones call these through supabase.rpc(...).
-- All are security definer and check the caller's role themselves.

-- Plant time zone (change with: alter database postgres set app.timezone = '...')
create or replace function plant_tz() returns text language sql stable as $$
  select coalesce(nullif(current_setting('app.timezone', true), ''), 'Asia/Baghdad')
$$;

create or replace function distance_m(lat1 double precision, lng1 double precision,
                                      lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- Rotating QR code: first 8 hex chars of HMAC-SHA256(secret, 30-second step).
-- The mobile app computes the same value (mobile/src/lib/qr.ts).
create or replace function qr_code_for(p_secret text, p_step bigint) returns text
language sql immutable set search_path = public, extensions as $$
  select left(encode(hmac(p_step::text, p_secret, 'sha256'), 'hex'), 8)
$$;

create or replace function notify_user(p_user uuid, p_kind text, p_trip uuid,
  p_title_en text, p_title_ar text, p_body_en text default null, p_body_ar text default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, trip_id, title_en, title_ar, body_en, body_ar)
  values (p_user, p_kind, p_trip, p_title_en, p_title_ar, p_body_en, p_body_ar)
$$;

create or replace function notify_dispatchers(p_kind text, p_trip uuid,
  p_title_en text, p_title_ar text, p_body_en text default null, p_body_ar text default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, trip_id, title_en, title_ar, body_en, body_ar)
  select id, p_kind, p_trip, p_title_en, p_title_ar, p_body_en, p_body_ar
  from profiles where role = 'dispatcher' and active
$$;

-- Create the day's trips and passenger lists from the plan. Safe to run twice.
create or replace function generate_trips(p_date date default current_date) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is not null and not is_dispatcher() then
    raise exception 'not_allowed';
  end if;

  insert into trips (route_id, service_date, bus_id, driver_id, planned_start)
  select r.id, p_date, r.default_bus_id, r.default_driver_id,
    case r.direction
      when 'to_plant' then ((p_date + s.start_time)
        - make_interval(mins => coalesce((select max(planned_offset_min) from route_stops where route_id = r.id), 0)))
        at time zone plant_tz()
      else (p_date + s.end_time) at time zone plant_tz()
    end
  from routes r join shifts s on s.id = r.shift_id
  where r.active and extract(dow from p_date)::int = any (s.days_of_week)
  on conflict (route_id, service_date) do nothing;
  get diagnostics n = row_count;

  insert into boardings (trip_id, employee_id, stop_id)
  select t.id, a.employee_id, a.stop_id
  from trips t join assignments a on a.route_id = t.route_id
  join profiles p on p.id = a.employee_id and p.active
  where t.service_date = p_date and t.status = 'planned'
    and a.valid_from <= p_date and (a.valid_to is null or a.valid_to >= p_date)
  on conflict (trip_id, employee_id) do nothing;

  return n;
end $$;

create or replace function start_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  update trips set status = 'active', actual_start = coalesce(actual_start, now())
  where id = p_trip and status in ('planned', 'active');
  if not found then raise exception 'trip_not_startable'; end if;
end $$;

-- Driver leaves a stop. Marks no-shows (to plant) or drop-offs (to home).
create or replace function depart_stop(p_trip uuid, p_seq int) returns int
language plpgsql security definer set search_path = public as $$
declare t trips; r routes; s stops; n int := 0; b record;
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  select * into t from trips where id = p_trip;
  select * into r from routes where id = t.route_id;
  select st.* into s from route_stops rs join stops st on st.id = rs.stop_id
  where rs.route_id = r.id and rs.seq = p_seq;
  if s.id is null then raise exception 'no_such_stop'; end if;

  if r.direction = 'to_plant' then
    for b in update boardings set status = 'missed'
             where trip_id = p_trip and stop_id = s.id and status = 'pending'
             returning employee_id loop
      n := n + 1;
      perform notify_user(b.employee_id, 'missed', p_trip,
        'You missed the bus', 'فاتتك الحافلة',
        'The bus has left ' || s.name || '. Contact the dispatcher if you need a pickup.',
        'غادرت الحافلة ' || s.name || '. اتصل بالمنسق إذا احتجت إلى نقل.');
    end loop;
    if n > 0 then
      perform notify_dispatchers('missed', p_trip,
        n || ' no-show(s) at ' || s.name, n || ' غياب في ' || s.name);
    end if;
  else
    if p_seq = (select min(seq) from route_stops where route_id = r.id) then
      -- leaving the plant gate: anyone not checked in missed the ride home
      update boardings set status = 'missed' where trip_id = p_trip and status = 'pending';
      get diagnostics n = row_count;
      if n > 0 then
        perform notify_dispatchers('missed', p_trip,
          n || ' employee(s) did not board the return bus', n || ' موظف لم يصعد حافلة العودة');
      end if;
    else
      update boardings set status = 'dropped_off', at = now()
      where trip_id = p_trip and stop_id = s.id and status = 'boarded';
      get diagnostics n = row_count;
    end if;
  end if;

  update trips set current_seq = greatest(current_seq, p_seq) where id = p_trip;
  return n;
end $$;

create or replace function end_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r routes;
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  select r2.* into r from routes r2 join trips t on t.route_id = r2.id where t.id = p_trip;
  if r.direction = 'to_plant' then
    update boardings set status = 'missed' where trip_id = p_trip and status = 'pending';
  else
    update boardings set status = 'dropped_off', at = coalesce(at, now())
    where trip_id = p_trip and status = 'boarded';
  end if;
  update trips set status = 'done', actual_end = now() where id = p_trip;
end $$;

-- Batch upload of GPS points (also used for the offline backlog).
-- p_points: [{"t":"2026-12-09T06:10:00Z","lat":..,"lng":..,"speed":..,"heading":..}, ...]
create or replace function record_locations(p_trip uuid, p_points jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare t trips; n int; last record; b record;
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  select * into t from trips where id = p_trip;
  if t.status not in ('active', 'done') then raise exception 'trip_not_active'; end if;

  insert into bus_locations (trip_id, bus_id, recorded_at, lat, lng, speed_mps, heading)
  select p_trip, t.bus_id, (p->>'t')::timestamptz, (p->>'lat')::float8, (p->>'lng')::float8,
         (p->>'speed')::real, (p->>'heading')::real
  from jsonb_array_elements(p_points) p
  where t.actual_end is null or (p->>'t')::timestamptz <= t.actual_end;
  get diagnostics n = row_count;

  if t.status = 'active' then
    select lat, lng into last from bus_locations where trip_id = p_trip order by recorded_at desc limit 1;
    -- "bus is near" alert: within 1.5 km of a waiting passenger's stop (morning trips)
    for b in
      update boardings bo set near_notified = true
      from stops s, routes r
      where bo.trip_id = p_trip and bo.stop_id = s.id and r.id = t.route_id and r.direction = 'to_plant'
        and bo.status = 'pending' and not bo.near_notified
        and distance_m(last.lat, last.lng, s.lat, s.lng) < 1500
      returning bo.employee_id, s.name
    loop
      perform notify_user(b.employee_id, 'bus_near', p_trip,
        'Your bus is near', 'حافلتك قريبة',
        'The bus is about to reach ' || b.name || '.', 'الحافلة على وشك الوصول إلى ' || b.name || '.');
    end loop;
  end if;
  return n;
end $$;

-- Driver checks an employee in, by QR scan or by tapping their name.
-- p_at / p_lat / p_lng come from the driver phone (it may upload later when offline).
create or replace function board(p_trip uuid, p_employee uuid, p_method boarding_method,
  p_at timestamptz default now(), p_lat double precision default null,
  p_lng double precision default null, p_qr_code text default null)
returns boardings
language plpgsql security definer set search_path = public as $$
declare bo boardings; r routes; s stops; secret text; step bigint; ok boolean := false;
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  select * into bo from boardings where trip_id = p_trip and employee_id = p_employee;
  if bo.id is null then raise exception 'not_on_this_trip'; end if;
  if bo.status in ('boarded', 'dropped_off') then return bo; end if;

  if p_method = 'qr' then
    select q.secret into secret from employee_qr_secrets q where employee_id = p_employee;
    step := floor(extract(epoch from p_at) / 30);
    ok := p_qr_code is not null and p_qr_code in (
      qr_code_for(secret, step - 1), qr_code_for(secret, step), qr_code_for(secret, step + 1));
    if not ok then raise exception 'invalid_qr'; end if;
  end if;

  select r2.* into r from routes r2 join trips t on t.route_id = r2.id where t.id = p_trip;
  if r.direction = 'to_plant' then
    select * into s from stops where id = bo.stop_id;
  else
    select st.* into s from route_stops rs join stops st on st.id = rs.stop_id
    where rs.route_id = r.id order by rs.seq limit 1;
  end if;

  update boardings set status = 'boarded', method = p_method, at = p_at, lat = p_lat, lng = p_lng,
    flagged = p_lat is not null and distance_m(p_lat, p_lng, s.lat, s.lng) > greatest(s.radius_m * 3, 300)
  where id = bo.id returning * into bo;
  return bo;
end $$;

-- Driver undoes a mistaken check-in.
create or replace function unboard(p_trip uuid, p_employee uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  update boardings set status = 'pending', method = null, at = null, lat = null, lng = null, flagged = false
  where trip_id = p_trip and employee_id = p_employee and status = 'boarded';
end $$;

-- Employee: "Not riding today" (or undo), before the bus leaves their stop.
create or replace function set_not_riding(p_trip uuid, p_not_riding boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update boardings set status = case when p_not_riding then 'excused' else 'pending' end::boarding_status
  where trip_id = p_trip and employee_id = auth.uid()
    and status in ('pending', 'excused');
  if not found then raise exception 'too_late'; end if;
end $$;

-- Driver: report a delay or SOS.
create or replace function report_issue(p_trip uuid, p_kind text, p_note text default null,
  p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare b record;
begin
  if not drives_trip(p_trip) then raise exception 'not_your_trip'; end if;
  if p_kind not in ('delay', 'breakdown', 'sos') then raise exception 'bad_kind'; end if;
  insert into audit_log (actor, action, detail)
  values (auth.uid(), 'issue_' || p_kind, jsonb_build_object('trip', p_trip, 'note', p_note, 'lat', p_lat, 'lng', p_lng));
  perform notify_dispatchers(p_kind, p_trip,
    case p_kind when 'sos' then 'SOS from a driver' when 'breakdown' then 'Bus breakdown' else 'Bus delayed' end,
    case p_kind when 'sos' then 'نداء طوارئ من سائق' when 'breakdown' then 'عطل في الحافلة' else 'تأخر الحافلة' end,
    p_note, p_note);
  if p_kind in ('delay', 'breakdown') then
    for b in select employee_id from boardings where trip_id = p_trip and status in ('pending', 'boarded') loop
      perform notify_user(b.employee_id, p_kind, p_trip, 'Your bus is delayed', 'حافلتك متأخرة', p_note, p_note);
    end loop;
  end if;
end $$;

create or replace function update_my_settings(p_language text default null, p_push_token text default null)
returns void language sql security definer set search_path = public as $$
  update profiles set language = coalesce(p_language, language), push_token = coalesce(p_push_token, push_token)
  where id = auth.uid()
$$;

-- Lock down: only signed-in users may call; each function checks the role itself.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function notify_user, notify_dispatchers from authenticated;
