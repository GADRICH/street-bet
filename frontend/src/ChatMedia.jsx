import { useEffect, useRef, useState } from "react";
import { apiBlob } from "./api.js";
import Icon from "./Icon.jsx";

export const EMOJIS = [..."😀😂🤣😅😊😍😘😎🤩🥳😏😜🤔🙄😴😭😡🤯😱🥺😇🤗🤫🙈🙏👏👍👎👌🤝💪👀🔥💯✨🎉🎊🏆🥇🎯🎲💰💸⚽❤️💚💔😤🫡🤲👑"]
  .reduce((out, ch) => (/️/.test(ch) && out.length ? [...out.slice(0, -1), out[out.length - 1] + ch] : [...out, ch]), []);

// Emoji button for the message box. Picking keeps it open so several can be added.
export function EmojiPicker({ onPick }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div className="emoji" ref={box}>
      <button type="button" className="icon-btn" aria-label="Add an emoji" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="smile" size={20} /></button>
      {open && (
        <div className="emoji-pop" role="dialog" aria-label="Emojis">
          {EMOJIS.map((e) => <button key={e} type="button" onClick={() => onPick(e)}>{e}</button>)}
        </div>
      )}
    </div>
  );
}

// Shrinks a picture in the browser before upload, so big phone photos send quickly. The server checks and re-saves it again.
export async function preparePicture(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Send a JPG, PNG or WebP picture.");
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("That picture couldn't be opened. Try another one."); }
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";  // transparent areas become white rather than black
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("That picture couldn't be prepared. Try another one.");
  return blob;
}

const cache = new Map();  // picture id -> object URL, so polling the chat doesn't download it again

export function ChatImage({ id }) {
  const [src, setSrc] = useState(cache.get(id) || null);
  const [gone, setGone] = useState(!id);
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!id || cache.has(id)) return;
    let live = true;
    apiBlob(`/api/images/${id}`).then((b) => {
      const url = URL.createObjectURL(b);
      cache.set(id, url);
      if (live) setSrc(url);
    }).catch(() => live && setGone(true));
    return () => { live = false; };
  }, [id]);
  useEffect(() => {
    if (!big) return;
    const esc = (e) => e.key === "Escape" && setBig(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [big]);
  if (gone) return <span className="pic gone"><Icon name="image" size={16} /> Picture no longer available</span>;
  if (!src) return <span className="pic loading" aria-label="Loading picture" />;
  return (
    <>
      <button type="button" className="pic" onClick={() => setBig(true)} aria-label="Open picture"><img src={src} alt="Picture sent in chat" /></button>
      {big && (
        <div className="modal-back viewer" onClick={() => setBig(false)} role="dialog" aria-modal="true" aria-label="Picture">
          <img src={src} alt="Picture sent in chat" />
          <button type="button" className="icon-btn close" aria-label="Close" onClick={() => setBig(false)}><Icon name="close" size={22} /></button>
        </div>
      )}
    </>
  );
}
