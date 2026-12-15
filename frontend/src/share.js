// "Share my result": draws a square picture of the result and hands it to the phone's share sheet (WhatsApp, etc.).
// Computers without file sharing download the picture and copy the message instead.
const SITE = "https://9jastreetgame.online";

async function drawCard({ headline, score, detail, pick }) {
  const fonts = Promise.all(["800 96px", "600 40px"].map((f) => document.fonts?.load(`${f} "Bricolage Grotesque"`).catch(() => {})));
  await Promise.race([fonts, new Promise((ok) => setTimeout(ok, 1500))]);  // a slow network shouldn't stall the button
  const S = 1080, c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d"), font = (w, px) => `${w} ${px}px "Bricolage Grotesque", system-ui, sans-serif`;
  x.fillStyle = "#064a2c";
  x.fillRect(0, 0, S, S);
  x.fillStyle = "#f2fcf6";
  x.font = font(800, 46);
  x.fillText("Street Bet", 90, 140);

  x.font = font(800, 104);
  const words = headline.split(" "), lines = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && x.measureText(`${last} ${w}`).width < S - 180) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  lines.slice(0, 3).forEach((l, i) => x.fillText(l, 90, 330 + i * 112));
  const below = 330 + Math.min(lines.length, 3) * 112;
  x.fillStyle = "#9df0c1";
  x.font = font(800, 72);
  x.fillText(score, 90, below + 40);
  x.fillStyle = "#b4dcc5";
  x.font = font(600, 40);
  x.fillText(detail, 90, below + 110);

  [1, 2, 3, 4, 5].forEach((n, i) => {
    const on = n === pick, r = on ? 56 : 48, cx = 138 + i * 132, cy = 870;
    x.beginPath();
    x.arc(cx, cy, r, 0, Math.PI * 2);
    x.fillStyle = on ? "#35d488" : "#d9f7e5";
    x.fill();
    x.fillStyle = on ? "#03170c" : "#07512e";
    x.font = font(800, on ? 52 : 44);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(String(n), cx, cy + 2);
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
  });
  x.fillStyle = "#f2fcf6";
  x.font = font(600, 38);
  x.fillText("Play free at 9jastreetgame.online", 90, 1010);
  return new Promise((ok) => c.toBlob(ok, "image/png"));
}

// Returns what happened so the caller can tell the player.
export async function shareResult(card, message) {
  const text = `${message} ${SITE}`;
  const blob = await drawCard(card);
  const file = blob && new File([blob], "street-bet-result.png", { type: "image/png" });
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "cancelled"; }
  }
  if (file) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  try { await navigator.clipboard.writeText(text); return "saved+copied"; } catch { return "saved"; }
}

export const SHARE_NOTE = {
  "saved+copied": "Picture saved and message copied. Post them on WhatsApp.",
  saved: "Picture saved. Post it on WhatsApp with the link to the game.",
};
