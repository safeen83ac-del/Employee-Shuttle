import { useEffect, useState, type FormEvent } from "react";
import { adminUsers, supabase, type Profile, type Role } from "../../lib/supabase";

const blank = { full_name: "", staff_id: "", phone: "", role: "employee" as Role, password: "", language: "ar" };

export default function People() {
  const [people, setPeople] = useState<Profile[]>([]);
  const [form, setForm] = useState(blank);
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("");

  const load = () =>
    supabase.from("profiles").select("*").order("role").order("full_name").then(({ data }) => setPeople((data ?? []) as Profile[]));
  useEffect(() => { load(); }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const r = await adminUsers({ action: "create", ...form });
    if (r.error) return setMsg(`Could not add: ${r.error}`);
    setMsg(`Added ${form.full_name}. They sign in with staff ID ${form.staff_id} and the password you set.`);
    setForm(blank);
    load();
  };

  const act = async (body: Record<string, unknown>, done: string) => {
    const r = await adminUsers(body);
    setMsg(r.error ? `Failed: ${r.error}` : done);
    load();
  };

  const resetPassword = (p: Profile) => {
    const pw = prompt(`New password for ${p.full_name} (at least 8 characters):`);
    if (pw) act({ action: "set_password", id: p.id, password: pw }, `Password changed for ${p.full_name}.`);
  };

  const update = async (p: Profile, patch: Partial<Profile>) => {
    await supabase.from("profiles").update(patch).eq("id", p.id);
    load();
  };

  const shown = people.filter((p) => `${p.full_name} ${p.staff_id} ${p.role}`.toLowerCase().includes(filter.toLowerCase()));
  const count = (r: Role) => people.filter((p) => p.role === r && p.active).length;

  return (
    <>
      <div className="card">
        <h2>Add a person</h2>
        <form className="row" onSubmit={create}>
          <input required placeholder="Full name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          <input required placeholder="Staff ID" value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })} />
          <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            <option value="employee">Employee</option>
            <option value="driver">Driver</option>
            <option value="dispatcher">Dispatcher</option>
          </select>
          <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
            <option value="ar">Arabic</option>
            <option value="en">English</option>
          </select>
          <input required minLength={8} placeholder="First password (8+)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <button type="submit">Add</button>
        </form>
        {msg && <p className="muted">{msg}</p>}
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>People</h2>
          <span className="muted">{count("employee")} employees · {count("driver")} drivers · {count("dispatcher")} dispatchers</span>
          <input placeholder="Search" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <table>
          <thead><tr><th>Name</th><th>Staff ID</th><th>Role</th><th>Phone</th><th>Language</th><th>Status</th><th /></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} style={{ opacity: p.active ? 1 : 0.5 }}>
                <td>{p.full_name}</td>
                <td>{p.staff_id}</td>
                <td>{p.role}</td>
                <td>
                  <input defaultValue={p.phone ?? ""} onBlur={(e) => e.target.value !== (p.phone ?? "") && update(p, { phone: e.target.value || null })} />
                </td>
                <td>{p.language === "ar" ? "Arabic" : "English"}</td>
                <td>{p.active ? "Active" : "Disabled"}</td>
                <td className="row">
                  <button className="link" onClick={() => resetPassword(p)}>Reset password</button>
                  {p.role === "employee" && (
                    <button className="link" onClick={() => act({ action: "new_qr", id: p.id }, `Old QR codes of ${p.full_name} no longer work. They must reopen the app with signal.`)}>
                      New QR
                    </button>
                  )}
                  <button className="link" onClick={() => act({ action: "set_active", id: p.id, active: !p.active }, "Saved.")}>
                    {p.active ? "Disable" : "Enable"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
