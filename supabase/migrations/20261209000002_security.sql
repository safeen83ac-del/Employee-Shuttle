-- Row-level security: each role reads only what it needs.
-- All writes by drivers and employees go through the functions in 0003, never direct table writes.

create or replace function my_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function is_dispatcher() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role() = 'dispatcher', false)
$$;

create or replace function drives_trip(p_trip uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trips where id = p_trip and driver_id = auth.uid())
$$;

create or replace function rides_trip(p_trip uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from boardings where trip_id = p_trip and employee_id = auth.uid())
$$;

-- Driver may see an employee if that employee is on one of the driver's trips today or tomorrow.
create or replace function is_my_passenger(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from boardings b join trips t on t.id = b.trip_id
    where b.employee_id = p_employee and t.driver_id = auth.uid()
      and t.service_date between current_date - 1 and current_date + 1
  )
$$;

alter table profiles enable row level security;
alter table employee_qr_secrets enable row level security;
alter table buses enable row level security;
alter table stops enable row level security;
alter table shifts enable row level security;
alter table routes enable row level security;
alter table route_stops enable row level security;
alter table assignments enable row level security;
alter table trips enable row level security;
alter table boardings enable row level security;
alter table bus_locations enable row level security;
alter table notifications enable row level security;
alter table audit_log enable row level security;

-- profiles
create policy profiles_self on profiles for select using (id = auth.uid());
create policy profiles_driver on profiles for select using (is_my_passenger(id));
create policy profiles_dispatch on profiles for all using (is_dispatcher()) with check (is_dispatcher());
-- employees see their driver's name and phone
create policy profiles_my_driver on profiles for select using (
  exists (select 1 from trips t join boardings b on b.trip_id = t.id
          where t.driver_id = profiles.id and b.employee_id = auth.uid()
            and t.service_date = current_date)
);

-- QR secrets: owner, their drivers (for offline checking), dispatcher
create policy qr_self on employee_qr_secrets for select using (employee_id = auth.uid());
create policy qr_driver on employee_qr_secrets for select using (is_my_passenger(employee_id));
create policy qr_dispatch on employee_qr_secrets for all using (is_dispatcher()) with check (is_dispatcher());

-- reference data: everyone signed in can read, dispatcher writes
create policy buses_read on buses for select using (auth.uid() is not null);
create policy buses_write on buses for all using (is_dispatcher()) with check (is_dispatcher());
create policy stops_read on stops for select using (auth.uid() is not null);
create policy stops_write on stops for all using (is_dispatcher()) with check (is_dispatcher());
create policy shifts_read on shifts for select using (auth.uid() is not null);
create policy shifts_write on shifts for all using (is_dispatcher()) with check (is_dispatcher());
create policy routes_read on routes for select using (auth.uid() is not null);
create policy routes_write on routes for all using (is_dispatcher()) with check (is_dispatcher());
create policy route_stops_read on route_stops for select using (auth.uid() is not null);
create policy route_stops_write on route_stops for all using (is_dispatcher()) with check (is_dispatcher());

-- assignments
create policy assign_self on assignments for select using (employee_id = auth.uid());
create policy assign_dispatch on assignments for all using (is_dispatcher()) with check (is_dispatcher());

-- trips
create policy trips_driver on trips for select using (driver_id = auth.uid());
create policy trips_rider on trips for select using (rides_trip(id));
create policy trips_dispatch on trips for all using (is_dispatcher()) with check (is_dispatcher());

-- boardings: employees see only their own row, never other passengers
create policy board_self on boardings for select using (employee_id = auth.uid());
create policy board_driver on boardings for select using (drives_trip(trip_id));
create policy board_dispatch on boardings for all using (is_dispatcher()) with check (is_dispatcher());

-- bus locations: riders only while the trip is active
create policy loc_rider on bus_locations for select using (
  rides_trip(trip_id) and exists (select 1 from trips t where t.id = trip_id and t.status = 'active')
);
create policy loc_driver on bus_locations for select using (drives_trip(trip_id));
create policy loc_dispatch on bus_locations for select using (is_dispatcher());

-- notifications
create policy notif_self on notifications for select using (user_id = auth.uid());
create policy notif_dispatch on notifications for select using (is_dispatcher());

-- audit log
create policy audit_dispatch on audit_log for select using (is_dispatcher());

-- live updates for apps and dashboard (row-level security still applies)
alter publication supabase_realtime add table bus_locations, boardings, trips;
