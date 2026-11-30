// The phone login's memory (docs/mobile/MOBILE_PLAN.md step 1): the last
// username signed in on this device and the name to greet them with, so next
// time only the password is typed. Never the password. Kept in localStorage;
// anything unreadable counts as nothing remembered.
const KEY = "login.remembered";

export type RememberedLogin = { username: string; name: string | null };

export const readRememberedLogin = (): RememberedLogin | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    return saved && typeof saved.username === "string" && saved.username ? { username: saved.username, name: saved.name || null } : null;
  } catch {
    return null;
  }
};

export const saveRememberedLogin = (value: RememberedLogin) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ username: value.username, name: value.name }));
  } catch {
    // this visit only
  }
};

export const forgetRememberedLogin = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {}
};

// The first name to greet with: the staff member's or client's name from the
// login answer, written as a name («ΕΛΕΝΗ» → «Ελενη», «Μαρία Κ.» → «Μαρία»).
export const greetingName = (displayName: string | null | undefined): string | null => {
  const first = (displayName || "").trim().split(/\s+/)[0];
  if (!first) return null;
  const isAllCaps = first === first.toLocaleUpperCase("el") && first !== first.toLocaleLowerCase("el");
  if (!isAllCaps) return first;
  const lower = first.toLocaleLowerCase("el").replace(/σ$/, "ς");
  return lower.charAt(0).toLocaleUpperCase("el") + lower.slice(1);
};

// Which greeting fits the hour: morning until noon, afternoon until six,
// evening after (in Greek both later ones are «Καλησπέρα»).
export const greetingKey = (hour: number): "morning" | "afternoon" | "evening" =>
  hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
