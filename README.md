# Little Worlds on your own server

One Docker container runs Little Worlds, Home, Move, Meals and Firmware. Everything you save is in the `data` folder next to this file, on the server itself. You can rebuild or delete the container without losing it.

You need Docker with Compose. The image has no outside packages beyond Node.

## 1. Start it

Copy this folder to the server. Then, inside it:

    cp env.example .env
    id -u && id -g          # if these aren't both 1000, put them in .env as PUID and PGID
    docker compose up -d --build
    docker compose logs     # shows your setup code

## 2. Choose how you reach it

Pick one. Phones and the "Add to Home Screen" app work best over https.

**Tailscale (private, recommended).** Only your own devices can reach it. With Tailscale on the server and on your devices:

    sudo tailscale serve --bg 8080

It prints your https address.

**A public domain name.** Point the domain at the server, open ports 80 and 443, set `DOMAIN=` in `.env`, then:

    docker compose --profile web up -d

Caddy gets the https certificate by itself. Anyone can see the sign-in page this way, so use a long password there. The app accepts 3 characters, which is only safe on a home network or a private one such as Tailscale.

**Your home network only.** Set `BIND=0.0.0.0` in `.env`, run `docker compose up -d`, and open `http://SERVER-ADDRESS:8080`. Passwords aren't encrypted on the way, so only do this on a network you trust.

Already have a reverse proxy? Point it at `http://127.0.0.1:8080` and have it pass the `Host` and `X-Forwarded-Proto` headers.

## 3. Make your account and bring your data

1. Open the address, enter the setup code, and choose a name and password.
2. In each app inside Claude, press "Download my data": Little Worlds on Plan, Home on All chores, Move on History, Meals on Recipes, Firmware on Progress.
3. On your server, open Plan, then "Account, backups and people", and pick the five files.

From then on use the server's address. The two copies don't sync with each other.

## 4. Connect Muse (optional)

Muse runs in Meta's cloud, so it needs a public https address. With a public domain, you have one already. With Tailscale, you can open only the bridge and keep the rest private:

    sudo tailscale funnel --bg --https=8443 --set-path=/bridge http://127.0.0.1:8080/bridge

Make a key on the Account page. Tell Muse to add a custom MCP server at `https://YOUR-ADDRESS/bridge/mcp` (add `:8443` after the name if you used the line above) with a bearer token, and enter the key in its secure prompt, never in the chat.

The key can add recipes and workouts and read the names of those already there. It can't change or delete anything, or see your tasks, weight or other data.

## Looking after it

- **Backups:** the server keeps one copy for each of the last 14 days in `data/backups`. They are on the same disk, so also copy the `data` folder somewhere else now and then. To restore one, run `docker compose down`, delete `data/little-worlds.db-wal` and `data/little-worlds.db-shm` if they exist, copy the backup over `data/little-worlds.db`, and start again.
- **Updates:** replace everything except `data` and `.env`, then run `docker compose up -d --build`.
- **Forgotten password:** `docker compose exec little-worlds node server.mjs reset NAME`
- **Another person:** add them on the Account page. They start with nothing filled in: no tasks, chores, meals or study plan. Their lists are separate and private in the app. Whoever runs the server can still open the database file.

## What is different from the version in Claude

- "From Instagram" is hidden in Meals and Move, because it used Claude to read posts. The bridge replaces it.
- There are no phone notifications yet.
- Weather comes from weather.gov (US only), for the place set in `.env`. Sunrise and sunset stay set to your current area.
- Two links in Firmware still open documents in your Claude account.
