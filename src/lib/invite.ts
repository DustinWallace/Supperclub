const INVITE_KEY = "supperclub.householdInvite";

// Pull ?invite= out of the address bar and keep it for this tab only.
// The household effect reads it after sign-in.
export function captureInviteFromUrl(): void {
  if (typeof location === "undefined") return;
  const params = new URLSearchParams(location.search);
  const token = params.get("invite");
  if (!token) return;
  sessionStorage.setItem(INVITE_KEY, token);
  params.delete("invite");
  const search = params.toString();
  const next = `${location.pathname}${search ? `?${search}` : ""}${location.hash}`;
  history.replaceState(null, "", next);
}

export function peekInvite(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  return sessionStorage.getItem(INVITE_KEY);
}

export function clearInvite(): void {
  sessionStorage.removeItem(INVITE_KEY);
}

export function inviteUrl(token: string): string {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("invite", token);
  return url.toString();
}
