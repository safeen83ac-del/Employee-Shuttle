import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import { fmtTime, supabase, today, type Trip } from "../../lib/supabase";

export default function DriverHome({ me, open }: { me: string; open: (tripId: string) => void }) {
  const { t, lang } = useT();
  const [trips, setTrips] = useState<Trip[] | null>(null);

  useEffect(() => {
    const cacheKey = `shuttle.driverTrips.${today()}`;
    supabase
      .from("trips")
      .select("id, service_date, planned_start, status, current_seq, bus:buses(plate), route:routes(id, name, direction)")
      .eq("driver_id", me)
      .eq("service_date", today())
      .neq("status", "cancelled")
      .order("planned_start")
      .then(({ data, error }) => {
        if (error) {
          // offline: show what was loaded earlier today
          setTrips(JSON.parse(localStorage.getItem(cacheKey) || "[]"));
          return;
        }
        localStorage.setItem(cacheKey, JSON.stringify(data));
        setTrips(data as unknown as Trip[]);
      });
  }, [me]);

  if (!trips) return null;
  return (
    <div className="stack">
      <h2>{t("driver.todaysTrips")}</h2>
      {trips.length === 0 && <p className="muted">{t("common.noTrips")}</p>}
      {trips.map((trip) => (
        <button key={trip.id} className="card tile" onClick={() => open(trip.id)}>
          <div className="row spread">
            <strong className="big">{trip.route.direction === "to_plant" ? t("common.morning") : t("common.evening")}</strong>
            <span className={`badge ${trip.status === "active" ? "good" : ""}`}>{t(`status.${trip.status}`)}</span>
          </div>
          <div>{trip.route.name}</div>
          <div className="muted">
            {fmtTime(trip.planned_start, lang)}
            {trip.bus ? ` · ${t("common.bus", { plate: trip.bus.plate })}` : ""}
          </div>
        </button>
      ))}
    </div>
  );
}
