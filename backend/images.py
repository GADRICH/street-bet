"""Pictures in chat between friends.

Every upload is opened and saved again as a fresh WebP file. That drops camera data such as GPS location and anything
hidden in the original file. Pictures are only served to the two people in the chat, and to admins when a report
includes the picture. They are deleted after KEEP_DAYS unless an open report still needs them."""
import os
import secrets
import time
import warnings

from flask import g, request, send_file
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 5 * 1024 * 1024
MAX_SIDE = 1600  # longest side after resizing
PER_DAY = 20
KEEP_DAYS = 30
FORMATS = {"JPEG", "PNG", "WEBP"}
Image.MAX_IMAGE_PIXELS = 40_000_000  # refuse decompression bombs (Pillow raises at twice this)


def setup(app, core):
    folder = os.environ.get("UPLOAD_DIR") or os.path.join(os.path.dirname(os.path.abspath(core.DB_PATH)), "uploads")
    os.makedirs(folder, exist_ok=True)
    app.config["MAX_CONTENT_LENGTH"] = MAX_BYTES + 64 * 1024
    q1, qa, qv, run, error = core.q1, core.qa, core.qv, core.run, core.error

    def path_of(pid):
        return os.path.join(folder, f"{pid}.webp")

    def forget(pid):
        try:
            os.remove(path_of(pid))
        except FileNotFoundError:
            pass

    def tidy():
        """Delete pictures past their time, except ones an open report points to."""
        for m in qa("SELECT id, body FROM messages WHERE kind='image' AND body != '' AND ts < ?", time.time() - KEEP_DAYS * 86400):
            if not qv("SELECT COUNT(*) FROM reports WHERE status='open' AND evidence LIKE ?", f'%"{m["body"]}"%'):
                forget(m["body"])
                run("UPDATE messages SET body='' WHERE id=?", m["id"])

    core.forget_images = lambda uid: [forget(m["body"]) for m in qa(  # used when an account is deleted
        "SELECT body FROM messages WHERE kind='image' AND body != '' AND (from_id=? OR to_id=?)", uid, uid)]

    @app.post("/api/chat/<username>/image")
    @core.auth_required
    def chat_image(username):
        if g.user["is_guest"]:
            return core.members_only()
        f, err = core.friend_or_error(username)
        if err:
            return err
        if qv("SELECT COUNT(*) FROM messages WHERE from_id=? AND kind='image' AND ts > ?", g.user["id"], time.time() - 86400) >= PER_DAY:
            return error(f"You can send up to {PER_DAY} pictures a day. Try again tomorrow.", 429)
        upload = request.files.get("image")
        if not upload:
            return error("Choose a picture to send.", 422)
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                img = Image.open(upload.stream)
                if img.format not in FORMATS:
                    return error("Send a JPG, PNG or WebP picture.", 422)
                img = ImageOps.exif_transpose(img)  # keep phone photos the right way up, then drop the camera data
                img.thumbnail((MAX_SIDE, MAX_SIDE))
                img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
                pid = secrets.token_hex(16)
                img.save(path_of(pid), "WEBP", quality=82, method=4)
        except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning, OSError, ValueError):
            return error("That file isn't a picture we can open. Send a JPG, PNG or WebP picture.", 422)
        core.post(g.user["id"], f["id"], pid, "image")
        run("UPDATE users SET msgs_sent = msgs_sent + 1 WHERE id=?", g.user["id"])
        tidy()
        return core.done({"ok": True}, g.user["id"], 201)

    @app.get("/api/images/<pid>")
    @core.auth_required
    def image_get(pid):
        if len(pid) != 32 or not all(c in "0123456789abcdef" for c in pid):
            return error("Picture not found.", 404)
        uid = g.user["id"]
        allowed = q1("SELECT 1 FROM messages WHERE kind='image' AND body=? AND (from_id=? OR to_id=?)", pid, uid, uid) or (
            g.user["is_admin"] and qv("SELECT COUNT(*) FROM reports WHERE evidence LIKE ?", f'%"{pid}"%'))
        if not allowed or not os.path.exists(path_of(pid)):
            return error("This picture is no longer available.", 404)
        resp = send_file(path_of(pid), mimetype="image/webp", max_age=86400)
        resp.headers["Cache-Control"] = "private, max-age=86400"
        resp.headers["Content-Security-Policy"] = "default-src 'none'"
        return resp
