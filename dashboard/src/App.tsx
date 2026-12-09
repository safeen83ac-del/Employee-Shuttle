import type { Session } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent } from "react";
import Live from "./pages/Live";
import People from "./pages/People";
import Planning from "./pages/Planning";
import Reports from "./pages/Reports";
import Trips from "./pages/Trips";
import { staffEmail, supabase, type Profile } from "./supabase";

const PAGES = { live: "Live map", trips: "Today's trips", planning: "Routes & stops", people: "People", reports: "Reports" } as const;
type Page = keyof typeof PAGES;

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [me, setMe] = useState<Profile | null>(null);
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) in PAGES ? (location.hash.slice(1) as Page) : "live");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return setMe(null);
    supabase.from("profiles").select("*").eq("id", session.user.id).single().then(({ data }) => setMe(data as Profile));
  }, [session?.user.id]);

  useEffect(() => {
    location.hash = page;
  }, [page]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  if (me && me.role !== "dispatcher") {
    return (
      <div className="login">
        <p>This dashboard is for dispatchers only. Drivers and employees use the phone app.</p>
        <button onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    );
  }

  return (
    <div className="app">
      <header>
        <strong>Shuttle dispatcher</strong>
        <nav>
          {(Object.keys(PAGES) as Page[]).map((p) => (
            <button key={p} className={p === page ? "active" : ""} onClick={() => setPage(p)}>
              {PAGES[p]}
            </button>
          ))}
        </nav>
        <span className="muted">{me?.full_name}</span>
        <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>
      <main>
        {page === "live" && <Live />}
        {page === "trips" && <Trips />}
        {page === "planning" && <Planning />}
        {page === "people" && <People />}
        {page === "reports" && <Reports />}
      </main>
    </div>
  );
}

function Login() {
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email: staffEmail(staffId), password });
    setError(error ? "Wrong staff ID or password." : "");
  };
  return (
    <form className="login" onSubmit={submit}>
      <h1>Shuttle dispatcher</h1>
      <input placeholder="Staff ID" value={staffId} onChange={(e) => setStaffId(e.target.value)} autoFocus />
      <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="error">{error}</p>}
      <button type="submit">Sign in</button>
    </form>
  );
}
