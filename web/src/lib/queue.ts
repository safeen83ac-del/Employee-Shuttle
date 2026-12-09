// Offline outbox for the driver page. Every action is saved on the phone first, then sent in order.
// If there is no signal, actions wait and are retried; nothing the driver does is lost.
import { supabase } from "./supabase";

export type Action =
  | { kind: "start"; trip: string }
  | { kind: "board"; trip: string; employee: string; method: "qr" | "tap"; at: string; code: string | null }
  | { kind: "unboard"; trip: string; employee: string }
  | { kind: "depart"; trip: string; seq: number }
  | { kind: "end"; trip: string }
  | { kind: "issue"; trip: string; issue: "delay" | "breakdown" | "sos"; note: string | null };

const KEY = "shuttle.outbox.v1";
const listeners = new Set<(n: number) => void>();

const read = (): Action[] => JSON.parse(localStorage.getItem(KEY) || "[]");
const write = (items: Action[]) => {
  localStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l(items.length));
};

export const pendingCount = () => read().length;
export function onPendingChange(l: (n: number) => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function enqueue(a: Action) {
  write([...read(), a]);
  void flush();
}

async function send(a: Action): Promise<void> {
  const call = (() => {
    switch (a.kind) {
      case "start": return supabase.rpc("start_trip", { p_trip: a.trip });
      case "board": return supabase.rpc("board", { p_trip: a.trip, p_employee: a.employee, p_method: a.method, p_at: a.at, p_qr_code: a.code });
      case "unboard": return supabase.rpc("unboard", { p_trip: a.trip, p_employee: a.employee });
      case "depart": return supabase.rpc("depart_stop", { p_trip: a.trip, p_seq: a.seq });
      case "end": return supabase.rpc("end_trip", { p_trip: a.trip });
      case "issue": return supabase.rpc("report_issue", { p_trip: a.trip, p_kind: a.issue, p_note: a.note });
    }
  })();
  const { error } = await call;
  if (!error) return;
  // No database error code = network failure: keep it and retry later.
  if (!error.code) throw error;
  // Expired or missing login (PGRST3xx): keep it until the session refreshes.
  if (error.code.startsWith("PGRST3")) throw error;
  // A business rule rejected it (for example an invalid QR code). Retrying will not help: drop it.
  console.warn(`outbox: dropped ${a.kind}: ${error.message}`);
}

let flushing: Promise<number> | null = null;

// Sends queued actions in order and stops at the first network failure. Returns how many are left.
export function flush(): Promise<number> {
  if (!flushing) {
    // Note: clear `flushing` only after the assignment below, never inside the async body
    // (with an empty outbox the body finishes before the assignment and would leave it stuck).
    const run = (async () => {
      for (let head = read()[0]; head; head = read()[0]) {
        try {
          await send(head);
        } catch {
          return read().length;
        }
        write(read().slice(1));
      }
      return 0;
    })();
    flushing = run;
    run.finally(() => {
      if (flushing === run) flushing = null;
    });
  }
  return flushing;
}

// Retry when signal returns, and every 20 seconds while anything is waiting.
window.addEventListener("online", () => void flush());
setInterval(() => {
  if (read().length) void flush();
}, 20000);
