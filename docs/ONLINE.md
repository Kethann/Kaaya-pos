# Open the POS from anywhere

In the shop, tablets and phones open the POS over the shop Wi-Fi and need no internet. This guide is for opening it over the internet as well: for the owner away from the shop, and for showing the POS to others.

## One address for everyone (Cloudflare Pages)

Everyone opens **https://kaaya-pos.pages.dev**, types their PIN and gets their own screens: billing, kitchen, waiter, and for the owner every report. The small program in `site/functions` does this: it fetches the POS from the counter computer through its Cloudflare Tunnel.

1. Give the counter computer a tunnel address (a named Cloudflare Tunnel, for example https://pos.your-domain.com; a temporary trycloudflare.com link changes each time it restarts).
2. Make a secret: any 64 random letters and digits in `data/web-key.txt` on the counter computer. Restart the POS.
3. In Cloudflare, under Workers & Pages, kaaya-pos, Settings, Variables and secrets, add the secret **POS_ORIGIN** (the tunnel address) and the secret **WEB_KEY** (the same text as web-key.txt).
4. Publish from the site folder: `npx wrangler pages deploy --branch main` (it reads `site/wrangler.toml`).

When the counter computer is off, the address shows a Kaaya POS screen that says so, and it opens the PIN screen by itself as soon as the counter computer is back. The owner sees sales and reports by signing in with their PIN, so the counter computer has to be on and online for that.

### Cloud test version (while testing and showing the POS to others)

For demos to the team and clients, the address can use a copy of the POS that runs on Cloudflare instead of the counter computer, so it works while the laptop is off or asleep. It is the same POS (same screens and rules, `frontend/js/engine.js`) with the sample menu, team and test PINs, and India time for days and bill numbers. Its data is test data only and is separate from `data/` on the counter computer. Daily backup files and sending the menu to a website are not part of it.

1. Publish it once from the `cloud-test` folder: `npx wrangler deploy`. Then give it the same secret: `npx wrangler secret put WEB_KEY`.
2. Set the Pages secret **POS_ORIGIN** to `cloud` and publish the Pages site again (step 4). The site reaches it through the service binding in `site/wrangler.toml`; it has no public address of its own.
3. To use the real shop computer instead, set **POS_ORIGIN** back to the counter computer's tunnel address and publish again.

Frontend changes reach the cloud test version only when it is published again (step 1).

From the internet the guide's sample PINs (1111 and so on) do not work and are not listed: change every PIN on the counter computer first. Only for a temporary test, start the POS with `POS_TEST_LINK=1` to allow them.
