import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { staffEmail } from "./config";
import { registerForPush } from "./push";
import { supabase, type Profile } from "./supabase";

type AuthState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  signIn: (staffId: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!session) {
        setProfile(null);
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, staff_id, role, language, phone")
        .eq("id", session.user.id)
        .single();
      if (cancelled) return;
      setProfile((data as Profile) ?? null);
      setLoading(false);
      registerForPush().catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user.id]);

  const value: AuthState = {
    loading,
    session,
    profile,
    signIn: async (staffId, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email: staffEmail(staffId), password });
      return !error;
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
