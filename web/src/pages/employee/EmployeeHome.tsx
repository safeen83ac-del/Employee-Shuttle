import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { useT } from "../../lib/i18n";
import { makePayload, QR_STEP_SECONDS } from "../../lib/qr";
import { fmtTime, sortStops, supabase, today, TRIP_SELECT, whatsappLink, type BoardingStatus, type Trip } from "../../lib/supabase";

type MyTrip = { status: BoardingStatus; stop_id: string; trip: Trip };
type Alert = { id: number; kind: string; title_en: string; title_ar: string; body_en: string | null; body_ar: string | null; created_at: string };

const tone = (s: string) => (s === "boarded" || s === "dropped_off" ? "good" : s === "missed" ? "bad" : s === "excused" ? "warn" : "");
const SECRET_KEY = "shuttle.qrSecret";

export default function EmployeeHome({ me }: { me: string }) {
  const { t, lang } = useT();
  const [items, setItems] = useState<MyTrip[] | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [showQr, setShowQr] = useState(false);

  const load = useCallback(async () => {
    const [b, n] = await Promise.all([
      supabase.from("boardings").select(`status, stop_id, trip:trips!inner(${TRIP_SELECT})`).eq("trip.service_date", today()),
      supabase.from("notifications").select("id, kind, title_en, title_ar, body_en, body_ar, created_at")
        .eq("user_id", me).gte("created_at", today()).order("created_at", { ascending: false }).limit(10),
    ]);
    if (b.data) {
      const list = (b.data as unknown as MyTrip[]).map((x) => ({ ...x, trip: sortStops(x.trip) }));
      list.sort((x, y) => x.trip.planned_start.localeCompare(y.trip.planned_start));
      setItems(list);
    } else setItems((prev) => prev ?? []);
    if (n.data) setAlerts(n.data as Alert[]);
  }, [me]);

  useEffect(() => {
    load();
    // Live: refresh when my boarding, my trip or my alerts change on the server.
    const ch = supabase
      .channel("employee")
      .on("postgres_changes", { event: "*", schema: "public", table: "boardings" }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "trips" }, load)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (p) => {
        load();
        const a = p.new as Alert;
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(lang === "ar" ? a.title_ar : a.title_en, { body: (lang === "ar" ? a.body_ar : a.body_en) ?? undefined });
        }
      })
      .subscribe();
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
    const timer = setInterval(load, 60000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(timer);
    };
  }, [load, lang]);

  if (!items) return null;
  return (
    <div className="stack">
      <button className="big" onClick={() => setShowQr(true)}>{t("employee.showQr")}</button>
      {showQr && <MyQr me={me} close={() => setShowQr(false)} />}

      {alerts.slice(0, 3).map((a) => (
        <div key={a.id} className={`alert ${a.kind === "missed" ? "sos" : ""}`}>
          <strong>{lang === "ar" ? a.title_ar : a.title_en}</strong> <span className="muted">{fmtTime(a.created_at, lang)}</span>
          {(lang === "ar" ? a.body_ar : a.body_en) && <div>{lang === "ar" ? a.body_ar : a.body_en}</div>}
        </div>
      ))}

      <h2>{t("employee.myTrips")}</h2>
      {items.length === 0 && <p className="muted">{t("common.noTrips")}</p>}
      {items.map((x) => <TripCard key={x.trip.id} item={x} onChange={load} />)}
      <p className="muted small">{t("employee.installHint")}</p>
    </div>
  );
}

function TripCard({ item, onChange }: { item: MyTrip; onChange: () => void }) {
  const { t, lang } = useT();
  const { trip } = item;
  const toPlant = trip.route.direction === "to_plant";
  const stops = trip.route.route_stops;
  const mine = stops.find((rs) => rs.stop.id === item.stop_id);
  const [busy, setBusy] = useState(false);

  const pickup = mine && new Date(new Date(trip.planned_start).getTime() + mine.planned_offset_min * 60000).toISOString();
  const canToggle = (item.status === "pending" || item.status === "excused") && trip.status !== "done" && trip.status !== "cancelled";
  const wa = whatsappLink(trip.driver?.phone ?? null);

  const toggle = async () => {
    setBusy(true);
    await supabase.rpc("set_not_riding", { p_trip: trip.id, p_not_riding: item.status === "pending" });
    setBusy(false);
    onChange();
  };

  return (
    <div className="card stack">
      <div className="row spread">
        <strong className="big">{toPlant ? t("common.morning") : t("common.evening")}</strong>
        <span className={`badge ${tone(item.status)}`}>{t(`boarding.${item.status}`)}</span>
      </div>
      {mine && <div>{t("employee.yourStop", { name: mine.stop.name })}</div>}
      {mine?.stop.description && <div className="muted">{mine.stop.description}</div>}
      <div className="muted">
        {toPlant && pickup ? t("employee.pickup", { time: fmtTime(pickup, lang) }) : t("employee.departs", { time: fmtTime(trip.planned_start, lang) })}
        {trip.bus ? ` · ${t("common.bus", { plate: trip.bus.plate })}` : ""}
      </div>
      {trip.driver && <div className="muted">{t("common.driver", { name: trip.driver.full_name })}</div>}
      {trip.status === "planned" && <div className="muted">{t("employee.busNotStarted")}</div>}
      {trip.status === "active" && item.status === "pending" && (
        <div className="good-text">{t("employee.busOnWay", { n: trip.current_seq, total: stops.length })}</div>
      )}
      {canToggle && (
        <button className="secondary" disabled={busy} onClick={toggle}>
          {item.status === "pending" ? t("employee.notRiding") : t("employee.riding")}
        </button>
      )}
      {wa && trip.status !== "done" && <a className="wa big" href={wa} target="_blank" rel="noreferrer">{t("employee.whatsappDriver")}</a>}
    </div>
  );
}

// QR code that changes every 30 seconds. Works without signal once the secret has been saved on the phone.
function MyQr({ me, close }: { me: string; close: () => void }) {
  const { t } = useT();
  const [secret, setSecret] = useState<string | null>(() => localStorage.getItem(SECRET_KEY));
  const [now, setNow] = useState(Date.now());
  const [img, setImg] = useState("");

  useEffect(() => {
    supabase.from("employee_qr_secrets").select("secret").eq("employee_id", me).single().then(({ data }) => {
      if (data?.secret) {
        localStorage.setItem(SECRET_KEY, data.secret);
        setSecret(data.secret);
      }
    });
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [me]);

  const step = Math.floor(now / 1000 / QR_STEP_SECONDS);
  useEffect(() => {
    if (secret) QRCode.toDataURL(makePayload(me, secret, now), { width: 320, margin: 2 }).then(setImg);
    // re-render only when the 30-second step changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secret, step, me]);

  return (
    <div className="overlay" onClick={close}>
      <div className="qrbox" onClick={(e) => e.stopPropagation()}>
        {img && <img src={img} alt="QR" width={320} height={320} />}
        <p>{t("employee.qrHelp")}</p>
        <p className="muted">{QR_STEP_SECONDS - (Math.floor(now / 1000) % QR_STEP_SECONDS)}s</p>
        <button className="secondary" onClick={close}>{t("employee.hideQr")}</button>
      </div>
    </div>
  );
}
