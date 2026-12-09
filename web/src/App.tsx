import type { Session } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent } from "react";
import { I18nProvider, useT } from "./lib/i18n";
import { onPendingChange, pendingCount } from "./lib/queue";
import { staffEmail, supabase, type Profile } from "./lib/supabase";
import DriverHome from "./pages/driver/DriverHome";
import DriverTrip from "./pages/driver/DriverTrip";
import EmployeeHome from "./pages/employee/EmployeeHome";
import Live from "./pages/dispatch/Live";
import People from "./pages/dispatch/People";
import Planning from "./pages/dispatch/Planning";
import Reports from "./pages/dispatch/Reports";
import Trips from "./pages/dispatch/Trips";

const PROFILE_KEY = "shuttle.profile";

export default function App() {
  return (
    <I18nProvider>
      <Root />
    </I18nProvider>
  );
}

// One website for everyone: after sign-in each person sees the pages for their role.
function Root() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [me, setMe] = useState<Profile | null>(() => JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"));

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session === null) {
      setMe(null);
      localStorage.removeItem(PROFILE_KEY);
    }
    if (!session) return;
    supabase.from("profiles").select("*").eq("id", session.user.id).single().then(({ data }) => {
      if (!data) return; // offline: keep the saved profile
      setMe(data as Profile);
      localStorage.setItem(PROFILE_KEY, JSON.stringify(data));
    });
  }, [session?.user.id]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  if (!me || me.id !== session.user.id) return null;
  if (me.role === "dispatcher") return <Dispatcher me={me} />;
  return <Mobile me={me} />;
}

function signOut() {
  // Remove everything this phone kept for the person (QR secrets, cached trips), except unsent driver actions.
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith("shuttle.") && k !== "shuttle.outbox.v1" && k !== "shuttle.lang") localStorage.removeItem(k);
  }
  supabase.auth.signOut();
}

function Login() {
  const { t, lang, setLang } = useT();
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: staffEmail(staffId), password });
    setBusy(false);
    setError(!!error);
  };
  return (
    <form className="login" onSubmit={submit}>
      <h1>{t("appName")}</h1>
      <input placeholder={t("login.staffId")} value={staffId} onChange={(e) => setStaffId(e.target.value)} autoCapitalize="none" autoFocus />
      <input placeholder={t("login.password")} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="error">{t("login.failed")}</p>}
      <button type="submit" className="big" disabled={busy || !staffId || !password}>{t("login.submit")}</button>
      <button type="button" className="secondary" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>
        {lang === "ar" ? "English" : "العربية"}
      </button>
    </form>
  );
}

// Driver and employee pages: phone-sized, Arabic or English.
function Mobile({ me }: { me: Profile }) {
  const { t, lang, setLang } = useT();
  const [hash, setHash] = useState(location.hash);
  const [waiting, setWaiting] = useState(pendingCount());
  useEffect(() => {
    const h = () => setHash(location.hash);
    window.addEventListener("hashchange", h);
    const off = onPendingChange(setWaiting);
    return () => {
      window.removeEventListener("hashchange", h);
      off();
    };
  }, []);
  const tripId = hash.startsWith("#trip/") ? hash.slice(6) : null;

  return (
    <div className="mobile">
      <header className="row spread">
        <strong>{t("appName")}</strong>
        <span className="muted">{me.full_name}</span>
        <button className="link" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{lang === "ar" ? "EN" : "ع"}</button>
        <button className="link" onClick={signOut}>{t("common.logout")}</button>
      </header>
      {waiting > 0 && <div className="offline">{t("common.offline", { n: waiting })}</div>}
      <main>
        {me.role === "driver" && !tripId && <DriverHome me={me.id} open={(id) => (location.hash = `trip/${id}`)} />}
        {me.role === "driver" && tripId && <DriverTrip id={tripId} back={() => (location.hash = "")} />}
        {me.role === "employee" && <EmployeeHome me={me.id} />}
      </main>
    </div>
  );
}

const PAGES = { live: "Today", trips: "Trips", planning: "Routes & stops", people: "People", reports: "Reports" } as const;
type Page = keyof typeof PAGES;

// Dispatcher pages: desktop, English.
function Dispatcher({ me }: { me: Profile }) {
  const [page, setPage] = useState<Page>(() => ((location.hash.slice(1) as Page) in PAGES ? (location.hash.slice(1) as Page) : "live"));
  useEffect(() => {
    location.hash = page;
    document.documentElement.dir = "ltr";
    document.documentElement.lang = "en";
  }, [page]);
  return (
    <div className="app">
      <header>
        <strong>Shuttle dispatcher</strong>
        <nav>
          {(Object.keys(PAGES) as Page[]).map((p) => (
            <button key={p} className={p === page ? "active" : ""} onClick={() => setPage(p)}>{PAGES[p]}</button>
          ))}
        </nav>
        <span className="muted">{me.full_name}</span>
        <button className="link" onClick={signOut}>Sign out</button>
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
