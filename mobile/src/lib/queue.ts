// Offline outbox for the driver phone. Every action is saved first, then sent in order.
// If there is no signal, actions wait and are retried; nothing the driver does is lost.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export type GpsPoint = { t: string; lat: number; lng: number; speed: number | null; heading: number | null };

export type Action =
  | { kind: "start"; trip: string }
  | { kind: "locations"; trip: string; points: GpsPoint[] }
  | { kind: "board"; trip: string; employee: string; method: "qr" | "tap"; at: string; lat: number | null; lng: number | null; code: string | null }
  | { kind: "unboard"; trip: string; employee: string }
  | { kind: "depart"; trip: string; seq: number }
  | { kind: "end"; trip: string }
  | { kind: "issue"; trip: string; issue: "delay" | "breakdown" | "sos"; note: string | null; lat: number | null; lng: number | null };

const KEY = "outbox.v1";
let chain: Promise<unknown> = Promise.resolve();

// Serialise every read-modify-write of the outbox.
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}

async function read(): Promise<Action[]> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as Action[]) : [];
}

export const pendingCount = async () => (await read()).length;

export function enqueue(action: Action): Promise<void> {
  return locked(async () => {
    const items = await read();
    const last = items[items.length - 1];
    // Merge consecutive GPS batches for the same trip to keep the outbox small.
    if (action.kind === "locations" && last?.kind === "locations" && last.trip === action.trip && last.points.length < 500) {
      last.points.push(...action.points);
    } else {
      items.push(action);
    }
    await AsyncStorage.setItem(KEY, JSON.stringify(items));
  });
}

async function send(a: Action): Promise<void> {
  const call = (() => {
    switch (a.kind) {
      case "start": return supabase.rpc("start_trip", { p_trip: a.trip });
      case "locations": return supabase.rpc("record_locations", { p_trip: a.trip, p_points: a.points });
      case "board": return supabase.rpc("board", {
        p_trip: a.trip, p_employee: a.employee, p_method: a.method, p_at: a.at, p_lat: a.lat, p_lng: a.lng, p_qr_code: a.code,
      });
      case "unboard": return supabase.rpc("unboard", { p_trip: a.trip, p_employee: a.employee });
      case "depart": return supabase.rpc("depart_stop", { p_trip: a.trip, p_seq: a.seq });
      case "end": return supabase.rpc("end_trip", { p_trip: a.trip });
      case "issue": return supabase.rpc("report_issue", { p_trip: a.trip, p_kind: a.issue, p_note: a.note, p_lat: a.lat, p_lng: a.lng });
    }
  })();
  const { error } = await call;
  if (!error) return;
  // A network failure has no Postgres code: keep the action and retry later.
  if (!error.code) throw error;
  // Expired or missing login (PGRST3xx): keep it until the session refreshes.
  if (error.code.startsWith("PGRST3")) throw error;
  // A business rule rejected it (for example an invalid QR code). Retrying will not help: drop it.
  console.warn(`outbox: dropped ${a.kind}: ${error.message}`);
}

let flushing = false;

// Sends queued actions in order. Stops at the first network failure.
export async function flush(): Promise<number> {
  if (flushing) return pendingCount();
  flushing = true;
  try {
    for (;;) {
      const head = (await read())[0];
      if (!head) return 0;
      try {
        await send(head);
      } catch {
        return pendingCount();
      }
      await locked(async () => {
        const items = await read();
        items.shift();
        await AsyncStorage.setItem(KEY, JSON.stringify(items));
      });
    }
  } finally {
    flushing = false;
  }
}
