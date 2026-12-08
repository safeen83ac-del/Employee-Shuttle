// Sends one notification to the user's phone through Expo push.
// Called by the database trigger in migration 0004. Only the alert text leaves the plant,
// never locations or attendance data.
import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

Deno.serve(async (req) => {
  const auth = req.headers.get("Authorization") ?? "";
  if (auth !== `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`) {
    return new Response("forbidden", { status: 403 });
  }
  const { notification_id } = await req.json();

  const { data: n, error } = await supabase
    .from("notifications")
    .select("id, title_en, title_ar, body_en, body_ar, trip_id, kind, user:profiles(push_token, language)")
    .eq("id", notification_id)
    .single();
  if (error || !n) return new Response("not found", { status: 404 });

  // deno-lint-ignore no-explicit-any
  const user = (n as any).user as { push_token: string | null; language: string };
  if (!user?.push_token) return new Response("no token", { status: 200 });

  const ar = user.language === "ar";
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      to: user.push_token,
      title: ar ? n.title_ar : n.title_en,
      body: (ar ? n.body_ar : n.body_en) ?? undefined,
      sound: "default",
      priority: n.kind === "sos" ? "high" : "default",
      data: { kind: n.kind, trip_id: n.trip_id },
    }),
  });

  if (res.ok) {
    await supabase.from("notifications").update({ sent_at: new Date().toISOString() }).eq("id", n.id);
  }
  return new Response(await res.text(), { status: res.ok ? 200 : 502 });
});
