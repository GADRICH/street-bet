import { useEffect, useRef } from "react";

// Google AdSense. Set the VITE_ADSENSE_* values (see frontend/.env.production); without them nothing is rendered in production.
// Keep ads off the match and duel screens: Google bans ads next to controls people tap quickly.
const CLIENT = import.meta.env.VITE_ADSENSE_CLIENT;
const SLOTS = { landing: import.meta.env.VITE_ADSENSE_SLOT_LANDING, app: import.meta.env.VITE_ADSENSE_SLOT_APP };

export default function AdSlot({ place }) {
  const ins = useRef(null);
  const slot = SLOTS[place];
  const live = Boolean(CLIENT && slot);
  useEffect(() => {
    if (!live || ins.current.dataset.adsbygoogleStatus) return;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* blocked or not loaded: the page works without it */ }
  }, [live]);

  if (!live && !import.meta.env.DEV) return null;
  return (
    <aside className="ad" aria-label="Advertisement">
      <small>Advertisement</small>
      {live
        ? <ins ref={ins} className="adsbygoogle" style={{ display: "block" }} data-ad-client={CLIENT} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" />
        : <div className="ad-dev">Ad space: {place} (only visible in development)</div>}
    </aside>
  );
}
