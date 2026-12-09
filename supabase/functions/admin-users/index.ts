// Dispatcher-only user management: create staff logins, reset passwords, deactivate.
// Staff sign in with staff ID + password; the login email is synthetic (<staffid>@staff.shuttle.local).
import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const staffEmail = (staffId: string) => `${staffId.trim().toLowerCase()}@staff.shuttle.local`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: who } = await admin.auth.getUser(jwt);
  if (!who.user) return json({ error: "not_signed_in" }, 401);
  const { data: me } = await admin.from("profiles").select("role, active").eq("id", who.user.id).single();
  if (me?.role !== "dispatcher" || !me.active) return json({ error: "not_allowed" }, 403);

  const body = await req.json();
  const log = (action: string, detail: unknown) =>
    admin.from("audit_log").insert({ actor: who.user!.id, action, detail });

  switch (body.action) {
    case "create": {
      const { full_name, staff_id, role, phone, password, language } = body;
      if (!full_name || !staff_id || !password || password.length < 8) return json({ error: "missing_fields" }, 400);
      if (!["employee", "driver", "dispatcher"].includes(role)) return json({ error: "bad_role" }, 400);
      const { data, error } = await admin.auth.admin.createUser({
        email: staffEmail(staff_id),
        password,
        email_confirm: true,
      });
      if (error) return json({ error: error.message }, 400);
      const id = data.user.id;
      const { error: pErr } = await admin.from("profiles").insert({
        id, full_name, staff_id: staff_id.trim(), role, phone: phone || null, language: language === "en" ? "en" : "ar",
      });
      if (pErr) {
        await admin.auth.admin.deleteUser(id);
        return json({ error: pErr.message }, 400);
      }
      if (role === "employee") await admin.from("employee_qr_secrets").insert({ employee_id: id });
      await log("user_create", { id, staff_id, role });
      return json({ id });
    }
    case "set_password": {
      if (!body.id || !body.password || body.password.length < 8) return json({ error: "missing_fields" }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password });
      if (error) return json({ error: error.message }, 400);
      await log("user_password_reset", { id: body.id });
      return json({ ok: true });
    }
    case "set_active": {
      await admin.from("profiles").update({ active: !!body.active }).eq("id", body.id);
      await admin.auth.admin.updateUserById(body.id, { ban_duration: body.active ? "none" : "876000h" });
      await log(body.active ? "user_enable" : "user_disable", { id: body.id });
      return json({ ok: true });
    }
    case "new_qr": {
      // Invalidates an employee's old QR codes (for example after a lost phone).
      await admin.from("employee_qr_secrets").upsert({ employee_id: body.id, secret: crypto.randomUUID().replaceAll("-", "") });
      await log("qr_reset", { id: body.id });
      return json({ ok: true });
    }
    default:
      return json({ error: "unknown_action" }, 400);
  }
});
