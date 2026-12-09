-- Scheduled jobs and push delivery.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Create tomorrow's trips every evening at 20:00 plant time (cron runs in UTC; 17:00 UTC = 20:00 Baghdad),
-- and today's trips at 03:00 UTC in case the plan changed.
select cron.schedule('generate-trips-tomorrow', '0 17 * * *', $$select public.generate_trips(current_date + 1)$$);
select cron.schedule('generate-trips-today', '0 3 * * *', $$select public.generate_trips(current_date)$$);

-- Close trips a driver forgot to end: 30 minutes after the planned last stop, plus 2 hours of slack.
create or replace function auto_close_trips() returns void
language plpgsql security definer set search_path = public as $$
begin
  update boardings b set status = 'missed'
  from trips t join routes r on r.id = t.route_id
  where b.trip_id = t.id and t.status = 'active' and r.direction = 'to_plant'
    and b.status = 'pending' and t.actual_start < now() - interval '3 hours';
  update boardings b set status = 'dropped_off', at = coalesce(b.at, now())
  from trips t join routes r on r.id = t.route_id
  where b.trip_id = t.id and t.status = 'active' and r.direction = 'to_home'
    and b.status = 'boarded' and t.actual_start < now() - interval '3 hours';
  update trips set status = 'done', actual_end = now()
  where status = 'active' and actual_start < now() - interval '3 hours';
end $$;
select cron.schedule('auto-close-trips', '*/15 * * * *', $$select public.auto_close_trips()$$);

-- Trim detailed GPS after 90 days (privacy rule in the design plan).
select cron.schedule('trim-locations', '30 0 * * *',
  $$delete from public.bus_locations where recorded_at < now() - interval '90 days'$$);

-- Push: each new notification calls the "push" edge function.
-- Set once per install (see docs/INSTALL.md):
--   alter database postgres set app.push_url = 'http://api-gw:8000/functions/v1/push';
--   alter database postgres set app.push_key = '<service role key>';
create or replace function send_push() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare url text := current_setting('app.push_url', true);
        key text := current_setting('app.push_key', true);
begin
  if coalesce(url, '') <> '' then
    perform net.http_post(
      url := url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
      body := jsonb_build_object('notification_id', new.id));
  end if;
  return new;
end $$;

create trigger notifications_push after insert on notifications
for each row execute function send_push();

revoke execute on function auto_close_trips, send_push from public, anon, authenticated;
