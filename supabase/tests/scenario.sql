-- End-to-end check of one morning trip and one return trip.
-- Run against a test database only (see supabase/tests/run.sh). Fails loudly on any wrong result.
\set ON_ERROR_STOP 1
set search_path = public, extensions;

-- people
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000d'), ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2'),
  ('00000000-0000-0000-0000-0000000000e3');
insert into profiles (id, full_name, staff_id, role) values
  ('00000000-0000-0000-0000-00000000000d', 'Dispatcher', 'D1', 'dispatcher'),
  ('00000000-0000-0000-0000-0000000000a1', 'Driver One', 'DR1', 'driver'),
  ('00000000-0000-0000-0000-0000000000e1', 'Emp One', 'E1', 'employee'),
  ('00000000-0000-0000-0000-0000000000e2', 'Emp Two', 'E2', 'employee'),
  ('00000000-0000-0000-0000-0000000000e3', 'Emp Three', 'E3', 'employee');
insert into employee_qr_secrets (employee_id, secret) values
  ('00000000-0000-0000-0000-0000000000e1', 'secret-e1'),
  ('00000000-0000-0000-0000-0000000000e2', 'secret-e2'),
  ('00000000-0000-0000-0000-0000000000e3', 'secret-e3');

insert into buses (id, plate) values ('00000000-0000-0000-0000-0000000000b1', 'BUS-1');
insert into stops (id, name, lat, lng, is_plant_gate) values
  ('00000000-0000-0000-0000-000000000051', 'Stop A', 36.1900, 44.0100, false),
  ('00000000-0000-0000-0000-000000000052', 'Stop B', 36.2000, 44.0300, false),
  ('00000000-0000-0000-0000-000000000059', 'Plant gate', 36.3000, 44.1000, true);
insert into shifts (id, name, start_time, end_time) values
  ('00000000-0000-0000-0000-0000000000f1', 'Day', '07:30', '16:00');
insert into routes (id, name, direction, shift_id, default_bus_id, default_driver_id) values
  ('00000000-0000-0000-0000-0000000000c1', 'Route 1 morning', 'to_plant', '00000000-0000-0000-0000-0000000000f1',
   '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c2', 'Route 1 evening', 'to_home', '00000000-0000-0000-0000-0000000000f1',
   '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');
insert into route_stops values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000051', 1, 0),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000052', 2, 10),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000059', 3, 40),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000059', 1, 0),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000052', 2, 30),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000051', 3, 40);
insert into assignments (employee_id, route_id, stop_id, valid_from)
select e, r, s, current_date - 1 from (values
  ('00000000-0000-0000-0000-0000000000e1'::uuid, '00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-000000000051'::uuid),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000051'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000052'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000051'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000052')) v(e, r, s);

create or replace function pg_temp.assert(ok boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FAILED: %', msg; end if; raise notice 'ok: %', msg; end $$;

-- dispatcher generates today's trips
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select pg_temp.assert(generate_trips(current_date) = 2, 'two trips created');
select pg_temp.assert(generate_trips(current_date) = 0, 'running twice creates nothing');
select pg_temp.assert((select count(*) from boardings) = 5, 'five passenger rows');
select pg_temp.assert((select to_char(planned_start at time zone 'Asia/Baghdad', 'HH24:MI') from trips
  where route_id = '00000000-0000-0000-0000-0000000000c1') = '06:50', 'morning trip starts 40 min before 07:30');

-- employee 3 says not riding
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e3';
select set_not_riding((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'), true);
select pg_temp.assert((select count(*) from boardings) = 2, 'employee sees only own rows');
select pg_temp.assert((select count(*) from profiles) = 2, 'employee sees self and driver only');
select pg_temp.assert((select count(*) from employee_qr_secrets) = 1, 'employee sees only own QR secret');

-- employee cannot start a trip
do $$ begin
  perform start_trip((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'));
  raise exception 'should have failed';
exception when others then
  if sqlerrm <> 'not_your_trip' then raise; end if;
end $$;

-- driver runs the morning trip
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select start_trip((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'));
select record_locations((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'),
  jsonb_build_array(jsonb_build_object('t', now(), 'lat', 36.1910, 'lng', 44.0110, 'speed', 8)));
reset role;
select pg_temp.assert((select count(*) from notifications where kind = 'bus_near') = 2, 'bus-near alert for 2 waiting at Stop A');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.assert((select count(*) from employee_qr_secrets) = 3, 'driver can read passengers QR secrets');

-- employee 1 boards by QR (code from the phone), employee 2 never shows
select pg_temp.assert((board(
  (select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'),
  '00000000-0000-0000-0000-0000000000e1', 'qr', now(), 36.1901, 44.0101,
  qr_code_for('secret-e1', floor(extract(epoch from now()) / 30)::bigint))).status = 'boarded', 'QR boarding works');
do $$ begin
  perform board((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'),
    '00000000-0000-0000-0000-0000000000e2', 'qr', now(), null, null, 'deadbeef');
  raise exception 'should have failed';
exception when others then
  if sqlerrm <> 'invalid_qr' then raise; end if;
end $$;
select pg_temp.assert(depart_stop((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'), 1) = 1,
  'one no-show at Stop A');
select depart_stop((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'), 2);
select end_trip((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c1'));

reset role;
select pg_temp.assert((select string_agg(p.staff_id || '=' || b.status, ',' order by p.staff_id)
  from boardings b join profiles p on p.id = b.employee_id join trips t on t.id = b.trip_id
  where t.route_id = '00000000-0000-0000-0000-0000000000c1') = 'E1=boarded,E2=missed,E3=excused', 'morning results');
select pg_temp.assert((select count(*) from notifications where kind = 'missed') = 2, 'missed alert to employee and dispatcher');

-- return trip: E1 taps in at the gate, E3 is missing; E1 dropped off at Stop A
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select start_trip((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c2'));
select board((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c2'),
  '00000000-0000-0000-0000-0000000000e1', 'tap', now(), 36.4000, 44.2000);
select depart_stop((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c2'), 1);
select depart_stop((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c2'), 2);
select depart_stop((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c2'), 3);
select end_trip((select id from trips where route_id = '00000000-0000-0000-0000-0000000000c2'));
reset role;
select pg_temp.assert((select string_agg(p.staff_id || '=' || b.status || '/' || b.flagged, ',' order by p.staff_id)
  from boardings b join profiles p on p.id = b.employee_id join trips t on t.id = b.trip_id
  where t.route_id = '00000000-0000-0000-0000-0000000000c2') = 'E1=dropped_off/true,E3=missed/false',
  'evening results, far-away tap flagged');

-- after the trip, employees can no longer see the bus location
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.assert((select count(*) from bus_locations) = 0, 'no location visible after trip ends');
reset role;
\echo ALL SCENARIO CHECKS PASSED
