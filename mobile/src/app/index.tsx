import { router } from "expo-router";
import { useEffect } from "react";
import { Loading } from "../components/ui";
import { useAuth } from "../lib/auth";

// Sends each person to their own home screen.
export default function Index() {
  const { loading, session, profile } = useAuth();
  useEffect(() => {
    if (loading) return;
    if (!session || !profile) router.replace("/login");
    else if (profile.role === "driver") router.replace("/driver");
    else router.replace("/employee");
  }, [loading, session, profile]);
  return <Loading />;
}
