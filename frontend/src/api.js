// One place for every request. Achievement unlocks that come back from any call are passed to listeners (for toasts).
let token = localStorage.getItem("hol_token");
const unlockFns = new Set();

export const setToken = (t) => { token = t; t ? localStorage.setItem("hol_token", t) : localStorage.removeItem("hol_token"); };
export const hasToken = () => Boolean(token);
export const onUnlock = (fn) => { unlockFns.add(fn); return () => unlockFns.delete(fn); };

// Pictures need the login token, which an <img> tag can't send, so they are fetched as data.
export async function apiBlob(path) {
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.blob();
}

export async function api(method, path, body) {
  const headers = {}, form = body instanceof FormData;
  if (body && !form) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try { res = await fetch(path, { method, headers, body: form ? body : body ? JSON.stringify(body) : undefined }); }
  catch {
    throw new Error(navigator.onLine === false
      ? "You're offline. Check your internet connection and try again."
      : "We couldn't connect. Your internet may be slow, so please try again in a moment.");
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (data && data.unlocked && data.unlocked.length) unlockFns.forEach((fn) => fn(data.unlocked));
  if (!res.ok) {
    const unknown = res.status === 404 && !(data && data.error);  // Flask's own 404 page, not one of our JSON errors
    const err = new Error(data?.error || (unknown
      ? "Something went wrong on our side. Please refresh the page and try again."
      : `Request failed (${res.status})`));
    err.status = res.status;
    throw err;
  }
  return data;
}
