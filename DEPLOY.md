# Deploying Street Bet to GitHub and AWS

**Plan:** one small EC2 server (Ubuntu 24.04) running Nginx and Gunicorn, with nightly database backups to S3 and free HTTPS from Let's Encrypt.

```
Browser --HTTPS--> Nginx :443 --/api--> Gunicorn :8000 (Flask) --> SQLite (/var/lib/streetbet)
                      |
                      +--> React build (/var/www/streetbet)
```

Run the commands in Part 1 on your PC (PowerShell, one line at a time). Run the commands in Parts 3 and 4 on the server (Linux).

---

## Part 1. Push to GitHub

1. On github.com choose **New repository**. Name it `street-bet`, make it **Public**, and leave "Add a README", ".gitignore" and "license" **unticked**. The project already has them.
2. Tell Git who you are (first time only):
   ```
   git config --global user.name "Richard Ozoeze"
   git config --global user.email "you@example.com"
   ```
3. In the project folder (the one containing `backend`, `frontend` and `deploy`):
   ```
   git init -b main
   git add .
   git status
   ```
   **Read the `git status` list.** It must not show any `.db` file, `node_modules`, `venv` or `dist`. It should show `frontend/package-lock.json`. If something unwanted is listed, stop and fix `.gitignore`.
4. Commit and push:
   ```
   git commit -m "Street Bet: first release"
   git remote add origin https://github.com/GADRICH/street-bet.git
   git push -u origin main
   ```
   A browser window opens the first time so you can sign in. GitHub does not accept account passwords in the terminal. If `git init -b main` fails, update Git to 2.28 or newer.
5. Open the repo's **Actions** tab. The CI workflow runs the backend tests and builds the frontend. Both should go green.

Never commit `streetbet.db` (it holds player password hashes) or any real `SECRET_KEY`.

---

## Part 2. AWS console setup (about 20 minutes)

1. **Billing guard first.** Billing, then Budgets, then create a monthly cost budget of about $5 with an email alert.
2. **Backup bucket.** S3, then Create bucket, for example `streetbet-backups-richard`. Keep **Block all public access** on. Under Management add a lifecycle rule that expires objects after 30 days.
3. **IAM role for the server.** IAM, then Roles, then Create role, choose AWS service and EC2. Skip the managed policies. Create it as `streetbet-ec2-role`, then add this inline policy (replace the bucket name):
   ```json
   {"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:PutObject"],"Resource":"arn:aws:s3:::YOUR-BUCKET/*"}]}
   ```
4. **Security group** `streetbet-sg`. Inbound rules: SSH 22 from **My IP** only, HTTP 80 and HTTPS 443 from anywhere. Do **not** open 5000 or 8000.
5. **Launch the instance.** EC2, then Launch instance:
   - Name `streetbet`, AMI **Ubuntu Server 24.04 LTS**.
   - Type `t3.micro` or `t2.micro`, whichever says free tier eligible for your account.
   - Create a key pair and keep the `.pem` file safe.
   - Pick `streetbet-sg`, set storage to 20 GiB gp3.
   - Under Advanced details set **IAM instance profile** to `streetbet-ec2-role`.
6. **Elastic IP.** EC2, then Elastic IPs, then Allocate, then Associate it with the instance. This keeps the address fixed after reboots. AWS charges a small hourly fee for public IPv4 addresses, so check the current pricing page.
7. **Domain.** Create an `A` record for your domain (and `www`) pointing at the Elastic IP, in Route 53 or at your registrar. Check it with `nslookup yourdomain.com`. You can test over plain HTTP using the IP, but don't enter real passwords until HTTPS is on.

---

## Part 3. Set up the server (once)

Connect from PowerShell, or use **Connect, then EC2 Instance Connect** in the console (a browser terminal, no key file needed):
```
ssh -i C:\path\to\your-key.pem ubuntu@YOUR_ELASTIC_IP
```
If Windows says the key file is "UNPROTECTED", run `icacls your-key.pem /inheritance:r` and then `icacls your-key.pem /grant:r "%USERNAME%:R"` once.

On the server:
```
sudo git clone https://github.com/GADRICH/street-bet.git /opt/streetbet
sudo chown -R ubuntu:ubuntu /opt/streetbet
sudo bash /opt/streetbet/deploy/setup-server.sh
```
Then:
1. Set your bucket: `sudo nano /etc/streetbet.env` and change `BACKUP_BUCKET`. The `SECRET_KEY` was generated for you.
2. Set your domain: `sudo sed -i 's/YOUR_DOMAIN/yourdomain.com/g' /etc/nginx/sites-available/streetbet`
3. First deploy: `bash /opt/streetbet/deploy/deploy.sh`. It installs, builds, starts the API and prints the health check result.
4. HTTPS: `sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com` (say yes to the redirect). Renewal is automatic.
5. Check it: `curl https://yourdomain.com/api/health` should return `{"ok":true,...}`. Open the site, create an account and play a match.

---

## Part 4. Everyday use

| Task | Command (on the server) |
|---|---|
| Release an update | push from your PC, then `bash /opt/streetbet/deploy/deploy.sh` |
| API status | `sudo systemctl status streetbet` |
| API logs | `sudo journalctl -u streetbet -f` |
| Nginx errors | `sudo tail -f /var/log/nginx/error.log` |
| Back up now | `sudo bash -c 'set -a; . /etc/streetbet.env; set +a; /opt/streetbet/deploy/backup.sh'` |

The nightly backup runs at 02:00 UTC. Check the file in the S3 console.

**Restore a backup:** download the `.db.gz` from S3, then
```
sudo systemctl stop streetbet
gunzip -c streetbet-DATE.db.gz | sudo tee /var/lib/streetbet/streetbet.db > /dev/null
sudo chown streetbet:streetbet /var/lib/streetbet/streetbet.db
sudo systemctl start streetbet
```

**Bring over your local database** (optional, skip it to start fresh): stop the service, copy the file up with `scp`, then `chown` it to `streetbet` as above and start the service.

Changing `SECRET_KEY` logs every player out.

## Admin dashboard

The dashboard is at `/admin` (admins also get a link in the account menu). To make the first admin:

1. Create a normal account on the site with a long, unique password.
2. On the server, run this with your username:
   ```
   sudo -u streetbet env DB_PATH=/var/lib/streetbet/streetbet.db PYTHONDONTWRITEBYTECODE=1 /opt/streetbet/backend/venv/bin/python /opt/streetbet/backend/make_admin.py YOUR_USERNAME
   ```

Add `--remove` to take access away. After that, admins can promote other players from the dashboard.
Every change is listed under **Activity**. Private chats are not shown unless a player sends a report.

## Search engines

- `npm run build` writes the landing page's HTML into `index.html`, so it can be read without JavaScript.
- If the domain changes, update it in `frontend/index.html` and in `robots.txt`, `sitemap.xml`, `how-to-play.html` and `privacy.html` under `frontend/public/`.
- Add the site to [Google Search Console](https://search.google.com/search-console) and submit `https://9jastreetgame.online/sitemap.xml`.
- If payouts or rules change in `backend/app.py`, update `how-to-play.html` too.

## Google AdSense (optional)

The IDs live in `frontend/.env.production`. The publisher ID is set, so every build adds Google's script to the page and creates `/ads.txt`.
Ad spaces stay hidden until the slot numbers are filled in. They are on the landing page, under the lobby, and on the Wallet, Trophies and Leaders tabs.
There are none on the match, duel or chat screens, because Google bans ads next to buttons people tap quickly.

1. Deploy, then check that `https://9jastreetgame.online/ads.txt` shows your publisher ID.
2. In AdSense, add the site and request a review.
3. Once approved, create two responsive display ad units.
4. Put their slot numbers in `VITE_ADSENSE_SLOT_LANDING` and `VITE_ADSENSE_SLOT_APP`, push, and deploy again.
5. In AdSense, leave **Auto ads** off so Google doesn't place ads over the game, and turn on the consent message under **Privacy & messaging** for visitors in Europe and the UK.

The privacy page that AdSense requires is `frontend/public/privacy.html`. Read it and keep it accurate.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| 502 Bad Gateway | API not running. Run `sudo systemctl status streetbet` and read the log. |
| `/api` returns 404 | An old process is on the port, or the site root points at the wrong folder. |
| "Too many guest accounts" for a whole class | They share one school IP. Set `GUEST_LIMIT_PER_HOUR=100` in `/etc/streetbet.env` and run `sudo systemctl restart streetbet`. |
| Build runs out of memory | Check swap with `free -h`. The setup script adds 1 GB. |
| Can't SSH | Your home IP changed. Update the SSH rule in the security group. |

## Where to go next

- Define the servers in **Terraform** so the whole setup can be recreated from code.
- Add a GitHub Actions **deploy job** that connects to the server and runs `deploy.sh`.
- Put **CloudFront and S3** in front of the static site, with an **Application Load Balancer** for the API.
- Move from SQLite to **RDS PostgreSQL** (needs the database code changed).
- Add **CloudWatch** alarms and a status page.
