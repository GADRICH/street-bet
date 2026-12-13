# STREET BET (React + Flask)

Built by **Richard Ozoeze** · [GitHub](https://github.com/GADRICH) · [LinkedIn](https://www.linkedin.com/in/richard-ozoeze)

Bet play-naira on a number against an AI rival or a friend. Wallet, bank and friend loans, chat, trophies,
daily bonus, online duels, light/dark mode. Play money only.

## Run (Windows PowerShell: one command per line)

```
cd backend
python -m venv venv
pip install -r requirements.txt
python app.py
```

Second window:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (macOS/Linux: `source venv/bin/activate`).
Existing databases upgrade themselves on start (new accounts start with ₦5,000).

## Run it for real

See [DEPLOY.md](DEPLOY.md) for pushing to GitHub and deploying on AWS (EC2, Nginx, Gunicorn, S3 backups, HTTPS).
In production set `STREETBET_ENV=production` and a strong `SECRET_KEY`. The app refuses to start without one.
Tests: `cd backend` then `python -m unittest -v`. CI runs them on every push.

## Money

- New players start with ₦5,000 in their wallet. A match **buy-in** (₦500 to ₦5,000) leaves the wallet and becomes your chips.
- At the end of a match you **cash out** your chips into the wallet. Win the match for a 10% winner's purse. You can cash out early between rounds.
- Broke (under ₦500)? Claim the **daily bonus** (₦500, +₦100 per day in a row), borrow from the **bank** (20% interest, limit grows with rating), or **ask a friend** for an interest-free loan.
- Repay loans from the Wallet tab. Debt counts against your net worth on the Richest board.

## Guests

- The login page has a **Try as guest** button: instant account with ₦5,000, no sign-up. Guests can play the AI, claim the daily bonus, use the bank and earn trophies.
- Friends, chat, gifts, friend loans and duels need a full account. Guests don't appear on leaderboards.
- A banner (and the account menu) offers **Save my progress**: pick a username and password and the same account keeps its money, trophies and stats.
- Guest accounts that are never saved are deleted after 14 days. Each device can create 20 guests per hour.

## Social

- Add friends by username. Chat, send gifts, ask for loans and challenge them to a **duel**.
- Duel: both players buy in, pick a number and stake each round at the same time (45 s per round, idle players get an automatic minimum bet), most chips after 5 rounds wins.
- 20 trophies unlock as you play and pay rewards into your wallet.

## Rules of a round

- Pick 1-5 and a stake. Hit the hidden number: win 4x your stake. Miss: lose it.
- Once per match against the AI: Juju (cross out 2 wrong numbers, pays 2.5x) and Shield (lose nothing on a miss).
- Twists from round 2: Jackpot (+1 multiple), Owambe (10% party bonus), NEPA (rival's stake hidden).

## API notes

- The server holds hidden numbers and every wallet change goes through one function that logs it in the history.
- Protected routes need `Authorization: Bearer <token>`. Set `SECRET_KEY` before deploying.
- Chat and duels use polling (every 1.5 to 6 seconds), no websockets needed.
