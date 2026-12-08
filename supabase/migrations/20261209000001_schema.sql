-- Shuttle tracker: core schema
-- Plan (routes, stops, assignments) is separate from what happened (trips, boardings, locations).

create extension if not exists pgcrypto;

create type user_role as enum ('employee', 'driver', 'dispatcher');
create type route_direction as enum ('to_plant', 'to_home');
create type trip_status as enum ('planned', 'active', 'done', 'cancelled');
create type boarding_status as enum ('pending', 'boarded', 'missed', 'excused', 'dropped_off');
create type boarding_method as enum ('qr', 'tap');

-- One row per person. id = auth.users.id
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text,
  staff_id text unique,
  role user_role not null default 'employee',
  language text not null default 'ar' check (language in ('ar', 'en')),
  push_token text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Secret used by the employee phone to make rotating QR codes (TOTP-style, 30 s).
-- Kept apart from profiles so only the owner and their drivers can read it.
create table employee_qr_secrets (
  employee_id uuid primary key references profiles (id) on delete cascade,
  secret text not null default encode(gen_random_bytes(20), 'hex')
);

create table buses (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,
  seats int not null default 14 check (seats > 0),
  status text not null default 'active' check (status in ('active', 'in_repair', 'retired'))
);

create table stops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_m int not null default 150,
  is_plant_gate boolean not null default false
);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_time time not null,          -- arrival at plant
  end_time time not null,            -- departure from plant
  days_of_week int[] not null default '{0,1,2,3,4,5,6}' -- 0 = Sunday ... 6 = Saturday; dispatcher edits
);

create table routes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  direction route_direction not null,
  shift_id uuid not null references shifts (id),
  default_bus_id uuid references buses (id),
  default_driver_id uuid references profiles (id),
  active boolean not null default true
);

create table route_stops (
  route_id uuid not null references routes (id) on delete cascade,
  stop_id uuid not null references stops (id),
  seq int not null,
  planned_offset_min int not null default 0, -- minutes after trip start
  primary key (route_id, seq),
  unique (route_id, stop_id)
);

-- Which employee rides which route from which stop. One row per direction.
create table assignments (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references profiles (id) on delete cascade,
  route_id uuid not null references routes (id) on delete cascade,
  stop_id uuid not null references stops (id),
  valid_from date not null default current_date,
  valid_to date,
  unique (employee_id, route_id, valid_from)
);

create table trips (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references routes (id),
  service_date date not null,
  bus_id uuid references buses (id),
  driver_id uuid references profiles (id),
  planned_start timestamptz not null,
  actual_start timestamptz,
  actual_end timestamptz,
  status trip_status not null default 'planned',
  current_seq int not null default 0,   -- last stop the bus departed (0 = not yet)
  unique (route_id, service_date)
);

create table boardings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  employee_id uuid not null references profiles (id),
  stop_id uuid not null references stops (id),
  status boarding_status not null default 'pending',
  method boarding_method,
  at timestamptz,
  lat double precision,
  lng double precision,
  flagged boolean not null default false, -- boarded far from the planned stop
  near_notified boolean not null default false,
  unique (trip_id, employee_id)
);

create table bus_locations (
  id bigserial primary key,
  trip_id uuid not null references trips (id) on delete cascade,
  bus_id uuid references buses (id),
  recorded_at timestamptz not null,
  lat double precision not null,
  lng double precision not null,
  speed_mps real,
  heading real
);
create index bus_locations_trip_time on bus_locations (trip_id, recorded_at desc);

create table notifications (
  id bigserial primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  kind text not null, -- bus_near, bus_arrived, missed, delay, sos, trip_changed
  title_en text not null,
  title_ar text not null,
  body_en text,
  body_ar text,
  trip_id uuid references trips (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table audit_log (
  id bigserial primary key,
  actor uuid,
  action text not null,
  detail jsonb,
  at timestamptz not null default now()
);

create index on assignments (route_id);
create index on trips (service_date);
create index on trips (driver_id, service_date);
create index on boardings (employee_id);
create index on notifications (user_id, created_at desc);
