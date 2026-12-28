// The church's birthdays for the Program page and Service Slides, loaded only while the program has them on.
// Kept in memory only, and only for the account and church that loaded them.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useChurch } from "./church";
import { useMembersAccess } from "./members";
import { loadBirthdayPeople, type BirthdayPerson } from "./birthdays";

const WAIT_MS = 5000;   // the slides wait this long for birthdays, then are built without them
const NONE: BirthdayPerson[] = [];
const DENIED = "Only admins and pastors can see birthdays. Someone with that access has to start the service.";
const OFFLINE = "Couldn’t reach the database. Check your connection and try again.";
const SLOW = "The birthdays are still loading.";

export interface BirthdaysState {
  state: "off" | "loading" | "ready" | "denied" | "error";
  people: BirthdayPerson[];
  problem: string;      // why there are no birthdays, or ""
  waiting: boolean;     // still worth holding the slides back
  reload: () => void;
  settle: () => Promise<{ people: BirthdayPerson[]; problem: string }>;   // for a button pressed before they arrived
}

export function useBirthdays(on: boolean): BirthdaysState {
  const { session, current } = useChurch();
  const { ready, view } = useMembersAccess();
  const key = view && session && current ? `${session.user.id}/${current.id}` : "";
  const churchId = key ? current!.id : "";
  const [got, setGot] = useState<{ key: string; people: BirthdayPerson[] | null; error: string }>({ key: "", people: null, error: "" });
  const [tries, setTries] = useState(0);
  const [late, setLate] = useState(false);
  const reload = useCallback(() => setTries((n) => n + 1), []);

  useEffect(() => {
    if (!on || !key) return;
    let gone = false;
    // A new try after an error shows Loading; a list already loaded stays while it is read again
    setGot((g) => (g.key === key && g.people ? g : { key, people: null, error: "" }));
    void loadBirthdayPeople(churchId).then(({ data, error }) => {
      if (gone) return;
      setGot((g) => (!error ? { key, people: data, error: "" } : g.key === key && g.people ? g : { key, people: null, error }));
    });
    return () => { gone = true; };
  }, [on, key, churchId, tries]);

  const mine = got.key === key ? got : null;
  const state = !on ? "off"
    : !supabase ? "denied"
    : !ready ? "loading"
    : !key ? (navigator.onLine ? "denied" : "error")
    : mine?.people ? "ready" : mine?.error ? "error" : "loading";

  useEffect(() => {
    if (state !== "loading") { setLate(false); return; }
    const t = window.setTimeout(() => setLate(true), WAIT_MS);
    return () => window.clearTimeout(t);
  }, [state]);

  const people = state === "ready" ? mine!.people! : NONE;
  const problem = state === "denied" ? DENIED : state === "error" ? mine?.error || OFFLINE : state === "loading" && late ? SLOW : "";
  const settle = async () => {
    if (state !== "loading") return { people, problem };
    if (!churchId) return { people: NONE, problem: SLOW };
    const r = await Promise.race([loadBirthdayPeople(churchId), new Promise<null>((done) => setTimeout(() => done(null), WAIT_MS))]);
    return { people: r?.data ?? NONE, problem: r ? r.error ?? "" : SLOW };
  };
  return { state, people, problem, waiting: state === "loading" && !late, reload, settle };
}
