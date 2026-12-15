"""Chat pictures and admin session checks. Run with the rest:  python -m unittest -v"""
import io
import os
import time
import unittest
from unittest import mock

from itsdangerous.timed import TimestampSigner
from PIL import Image

from test_smoke import Smoke, a  # sets up a throwaway database first

import images
import make_admin

signup = Smoke.signup
del Smoke  # don't run those tests twice


def picture(fmt="JPEG", size=(2400, 1200), exif=True):
    img = Image.new("RGB", size, (20, 160, 90))
    buf = io.BytesIO()
    if exif:
        info = Image.Exif()
        info[0x8825] = {1: "N", 2: (6.0, 27.0, 0.0)}  # a GPS position, which must not survive
        img.save(buf, fmt, exif=info)
    else:
        img.save(buf, fmt)
    buf.seek(0)
    return buf


class Pictures(unittest.TestCase):
    signup = signup

    def setUp(self):
        self.c = a.app.test_client()

    def friends(self, n1, n2):
        h1, h2 = self.signup(n1), self.signup(n2)
        self.c.post("/api/friends", json={"username": n2}, headers=h1)
        self.c.post("/api/friends", json={"username": n1}, headers=h2)
        return h1, h2

    def send(self, h, to, data, name="photo.jpg"):
        return self.c.post(f"/api/chat/{to}/image", data={"image": (data, name)}, headers=h, content_type="multipart/form-data")

    def last_image(self, h, friend):
        return [m for m in self.c.get(f"/api/chat/{friend}", headers=h).json if m["kind"] == "image"][-1]["image"]

    def test_friends_can_share_and_location_is_removed(self):
        h1, h2 = self.friends("PicA", "PicB")
        self.assertEqual(self.send(h1, "PicB", picture()).status_code, 201)
        pid = self.last_image(h2, "PicA")
        r = self.c.get(f"/api/images/{pid}", headers=h2)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.mimetype, "image/webp")
        img = Image.open(io.BytesIO(r.data))
        self.assertEqual(max(img.size), images.MAX_SIDE)
        self.assertNotIn(0x8825, img.getexif())
        self.assertEqual(self.c.get(f"/api/images/{pid}", headers=self.signup("Stranger")).status_code, 404)

    def test_bad_uploads_are_refused(self):
        h1, h2 = self.friends("PicC", "PicD")
        self.assertEqual(self.send(h1, "PicD", io.BytesIO(b"<svg onload=alert(1)>"), "x.svg").status_code, 422)
        self.assertEqual(self.send(h1, "PicD", picture("GIF", (40, 40), exif=False), "x.gif").status_code, 422)
        self.assertEqual(self.send(h1, "PicD", io.BytesIO(os.urandom(images.MAX_BYTES + 100_000))).status_code, 413)
        self.assertEqual(self.send(h1, "Nobody", picture()).status_code, 404)
        guest = {"Authorization": "Bearer " + self.c.post("/api/guest").json["token"]}
        self.assertEqual(self.send(guest, "PicD", picture()).status_code, 403)

    def test_admin_sees_a_picture_only_once_reported(self):
        h1, h2 = self.friends("PicE", "PicF")
        boss = self.signup("PicBoss")
        make_admin.main(["PicBoss"])
        self.send(h1, "PicF", picture(exif=False))
        pid = self.last_image(h2, "PicE")
        self.assertEqual(self.c.get(f"/api/images/{pid}", headers=boss).status_code, 404)
        self.c.post("/api/reports", json={"username": "PicE", "reason": "Rude picture"}, headers=h2)
        report = self.c.get("/api/admin/reports", headers=boss).json[0]
        self.assertEqual(report["evidence"][-1]["image"], pid)
        self.assertEqual(self.c.get(f"/api/images/{pid}", headers=boss).status_code, 200)

    def test_old_pictures_expire_unless_reported(self):
        h1, h2 = self.friends("PicG", "PicH")
        self.send(h1, "PicH", picture(exif=False))
        pid = self.last_image(h1, "PicH")
        with a.app.app_context():
            a.run("UPDATE messages SET ts=? WHERE body=?", time.time() - (images.KEEP_DAYS + 1) * 86400, pid)
            a.db().commit()
        self.send(h1, "PicH", picture(exif=False))  # cleanup runs on upload
        self.assertIsNone([m for m in self.c.get("/api/chat/PicH", headers=h1).json if m["kind"] == "image"][0]["image"])
        self.assertEqual(self.c.get(f"/api/images/{pid}", headers=h1).status_code, 404)

    def test_daily_limit(self):
        h1, _ = self.friends("PicI", "PicJ")
        with a.app.app_context():
            uid, to = a.user_by_name("PicI")["id"], a.user_by_name("PicJ")["id"]
            for _ in range(images.PER_DAY):
                a.post(uid, to, "0" * 32, "image")
            a.db().commit()
        self.assertEqual(self.send(h1, "PicJ", picture(exif=False)).status_code, 429)


class AdminSessions(unittest.TestCase):
    signup = signup

    def setUp(self):
        self.c = a.app.test_client()

    def test_admin_logins_expire_after_12_hours(self):
        self.signup("OldBoss")
        make_admin.main(["OldBoss"])
        with a.app.app_context():
            uid = a.user_by_name("OldBoss")["id"]
        stamp = int(time.time()) - a.ADMIN_SESSION_SECS - 60
        with mock.patch.object(TimestampSigner, "get_timestamp", lambda _self: stamp):
            old = {"Authorization": "Bearer " + a.signer.dumps({"uid": uid, "v": 0})}
        self.assertEqual(self.c.get("/api/me", headers=old).status_code, 401)
        make_admin.main(["OldBoss", "--remove"])
        self.assertEqual(self.c.get("/api/me", headers=old).status_code, 200)  # players keep their 7 days


if __name__ == "__main__":
    unittest.main()
