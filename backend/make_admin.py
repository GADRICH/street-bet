"""Give (or remove) admin access from the command line. This is the only way to create the first admin.

  python make_admin.py USERNAME
  python make_admin.py USERNAME --remove"""
import sys
import time

import app as core


def main(argv):
    names = [a for a in argv if not a.startswith("--")]
    if len(names) != 1 or set(argv) - set(names) - {"--remove"}:
        print(__doc__)
        return 2
    on = "--remove" not in argv
    with core.app.app_context():
        u = core.user_by_name(names[0])
        if not u:
            print(f"No player called {names[0]}. Create the account on the site first.")
            return 1
        if on and (u["is_guest"] or u["banned"]):
            print("Only active, full accounts can be admins.")
            return 1
        core.run("UPDATE users SET is_admin=? WHERE id=?", int(on), u["id"])
        core.run("INSERT INTO admin_log (admin, action, target, detail, ts) VALUES ('command line', ?, ?, '', ?)",
                 "make admin" if on else "remove admin", u["username"], time.time())
        core.db().commit()
        print(f"{u['username']} is {'now' if on else 'no longer'} an admin.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
