// One place for every request. Achievement unlocks that come back from any call are passed to listeners (for toasts).
let token = localStorage.getItem("hol_token");
const unlockFns = new Set();

export const setToken = (t) => { token = t; t ? localStorage.setItem("hol_token", t) : localStorage.removeItem("hol_token"); };
export const hasToken = () => Boolean(token);
export const onUnlock = (fn) => { unlockFns.add(fn); return () => unlockFns.delete(fn); };

export async function api(method, path, body) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try { res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error("Can't reach the game server. Is the backend running on port 5000?"); }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (data && data.unlocked && data.unlocked.length) unlockFns.forEach((fn) => fn(data.unlocked));
  if (!res.ok) {
    const unknown = res.status === 404 && !(data && data.error);  // Flask's own 404 page, not one of our JSON errors
    const err = new Error(data?.error || (unknown
      ? "The server doesn't know this address. An older backend is probably still running. Close old Flask windows, then start the new one."
      : `Request failed (${res.status})`));
    err.status = res.status;
    throw err;
  }
  return data;
}
