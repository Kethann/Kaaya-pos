# Cafe and restaurant POS

One computer at the billing counter runs the POS. Waiter tablets, the kitchen screen and phones open it in their browser over the shop Wi-Fi. It keeps working when the internet is down.

## Start it

1. Install **Node.js LTS** (22.13 or newer) from nodejs.org on the counter computer. Nothing else is needed.
2. Try it with sample orders: `npm run demo` (or `node backend/server.js --demo`)
3. Run it for real: double-click **`CafePOS.exe`** on Windows (no Node needed, see [docs/EXE.md](docs/EXE.md)), or `start.bat`, or run `./start.sh` on Linux or Mac.
4. The window shows an address such as `http://192.168.1.20:4300`. Open it on each tablet and the kitchen screen. Windows may ask to allow Node through the firewall: allow **private networks**.

Give the counter computer a fixed IP address in the router so the tablets' link never changes.

## Tablets and phones

Any recent Android tablet or phone (Chrome), iPad or iPhone (Safari, iOS 15 or newer), and Windows or Mac computer works. Screens fit phones, tablets in both directions, and large monitors.

- **Open it like an app:** in Chrome, menu, Add to Home screen. On an iPad or iPhone, Share, Add to Home Screen. It then opens full screen, without the address bar.
- **Kitchen screen:** set the tablet's screen timeout to **Never** (Settings, Display). Over the shop Wi-Fi a browser cannot keep the screen on by itself. Keep the tablet on its charger.
- **Kitchen sound:** tap the screen once after the tablet starts or wakes up. iPads only play sound after a tap. Check the volume is up and silent mode is off.
- **Lost Wi-Fi:** each screen reconnects by itself within 40 seconds, and at once when a sleeping tablet wakes.
- **Older iPads** (iPad Air 2, iPad mini 4, iOS 15) work, with slightly plainer colours.

To open the POS from anywhere (the owner sees every report with their PIN): [docs/ONLINE.md](docs/ONLINE.md). To start the POS by itself after a power cut: [docs/EXE.md](docs/EXE.md).

## Open it in VS Code

1. Unzip, then File, Open Folder, and choose `cafe-pos`.
2. Press **F5**. It starts with sample orders and opens the browser. To run the real one, choose "POS for real use" in the Run panel first.
3. Terminal, Run Task, "Run all tests" checks everything after you change code.

## Folders

Each part lives in its own folder, so it can be found, changed and deployed on its own.

```
cafe-pos/
├─ CafePOS.exe        double-click to start the POS (Windows, no Node needed)
├─ start.bat          start it with Node on Windows   (start.sh on Linux or Mac)
├─ README.md          this guide
├─ package.json       npm run start | demo | test | build-exe
├─ frontend/          the screens every device opens (plain HTML, CSS and JavaScript)
├─ backend/           the server on the counter computer: data, devices, backups
├─ site/              the website kaaya-pos.pages.dev: Kaaya POS for everyone, one PIN screen
├─ cloud-test/        the cloud test version of the POS on Cloudflare, for demos (sample data only)
├─ windows/           builds CafePOS.exe, plus the Windows helpers
├─ docs/              guides: the full Kaaya POS guide (PDF), EXE, ONLINE, WEBSITE, RESEARCH
├─ test/              automatic checks (node --test)
└─ data/              your shop's data and backups (made on first start, never shared)
```

| Folder | File | What it holds |
|---|---|---|
| `frontend/` | `index.html`, `menu.html` | The staff app and the customer menu page |
| | `js/engine.js` | All rules: money, GST, orders, bills, table groups, who can do what. The backend runs the same file |
| | `js/app.js` | Every staff screen |
| | `js/dom.js` | Draws HTML, updates the screen, icons |
| | `js/host-server.js` | Talks to the counter computer: commands, live updates, photos |
| | `js/demo-seed.js` | Sample menu, tables, floor plan and staff |
| | `js/menu-view.js`, `js/menu-page.js` | The customer menu |
| | `js/import-export.js` | CSV files for the menu, guests and bills, the monthly report and full backups |
| | `js/upi-qr.js` | UPI QR codes with the amount filled in |
| | `css/app.css` | Colours and layout |
| | `img/`, `fonts/` | Kaaya logo and app icons, the Anek Latin font |
| `docs/` | `EXE.md`, `ONLINE.md`, `WEBSITE.md` | Guides: the exe and power cuts, opening the POS from anywhere, the restaurant website |
| | `RESEARCH.md` | Which open-source POS projects were studied, and why no code was copied |
| `backend/` | `server.js` | Saves the data, serves `frontend/` and connects the devices |
| `site/` | `functions/`, `wrangler.toml`, `public/` | The kaaya-pos.pages.dev website: the POS at `/`, and the screen shown while the counter computer is off |
| `cloud-test/` | `worker.js`, `ist.js`, `wrangler.toml` | The POS on Cloudflare for demos while the laptop is off: same rules, sample data, India time ([docs/ONLINE.md](docs/ONLINE.md)) |
| `windows/` | `build.js`, `launcher.js` | Build `CafePOS.exe` ([docs/EXE.md](docs/EXE.md)) |
| | `Start with Windows - ON.bat` / `OFF.bat` | Start the POS by itself when the computer starts, or stop that |

### Deploying each part

| Part | Where it runs | How to update it |
|---|---|---|
| Backend + frontend | The counter computer, on the shop Wi-Fi | Copy the new `backend/` and `frontend/` folders over the old ones and restart the POS. `data/` is never touched. `CafePOS.exe` needs no rebuild |
| Website (kaaya-pos.pages.dev) | Cloudflare Pages | In `site/`: `npx wrangler pages deploy --branch main` |
| Cloud test version | Cloudflare Workers | In `cloud-test/`: `npx wrangler deploy` (also after frontend changes) |
| CafePOS.exe | The counter computer | Rebuild only to update Node: `npm run build-exe` |

The frontend is served by the backend on purpose: tablets work over the shop Wi-Fi without internet, and the POS data never sits on a public website.

## Sample PINs. Change these before opening

While anyone still uses a sample PIN, the login screen lists them under **Test accounts**: tap a name to sign in. Each person drops off that list as soon as their PIN is changed in Manage, Users & access (or they are made inactive), so a shop that is set up shows none.

Over the internet (the POS opened through a Cloudflare link instead of the shop Wi-Fi) the sample PINs do not work at all and the list is not shown, because those PINs are printed in this guide. Change every PIN on the counter computer before staff sign in from outside. For a temporary test link only, start the POS with `POS_TEST_LINK=1` to allow them. The cloud test version (`cloud-test/`) holds sample data only, so it always lists them.

| PIN | Name | Opens |
|---|---|---|
| 1111 | Rohan | Owner: everything |
| 6666 | Divya | Manager: approvals, menu, tables, reports |
| 2222 | Meera | Counter: orders and billing |
| 3333, 4444 | Arjun, Sana | Waiter tablet |
| 5555 | Chef Ravi | Kitchen screen |

## Before the first day

- Manage, Settings: address, GSTIN, GST rate and UPI ID (FSSAI number is under More settings).
- Manage, Users & access: new names and PINs.
- Manage, Menu and Tables: the sample menu and prices are made up. Replace them.
- Manage, Tables: draw your floor plan (see below).
- Pay ₹1 to your own UPI QR to confirm it reaches the right account.
- Ask your accountant to check one printed bill.

## Daily use

- **Counter:** take orders and bill. The cash drawer is off; the owner can switch it on in Settings, More settings. Type an item code and Enter to add it. `306*2` adds two. F2 sends, F4 opens the bill, Esc goes back.
- **Waiter:** tap a free table, tap how many guests are sitting, then tap items and Send. The − and + next to the table name change the guests later; an order already sent saves the new number by itself.
- **Orders from the counter:** the counter can take table and takeaway orders too. Food ready from a counter table order alerts every waiter (anyone can serve it); a counter takeaway alerts the counter.
- **Food ready:** only the person who took the order gets the alert. A card opens at the top of their screen with the table, the dishes and a **Served** button (**Handed over** for takeaway). After 10 seconds it moves into **Do next**, so nothing is missed: the bell at the top shows how many things are waiting and opens the list. Keeping a finger or the mouse on the card holds it; **Later** moves it at once. Once served, it leaves Do next.
- **Serving:** anyone on the floor can serve any order. Do next shows whose order each item is (your own come first), and the order shows who served each dish.
- **Team numbers:** Analytics and Staff show, per person, the orders they took and the orders they served (each Served or Handed over tap on an order counts once). Food a bill marks as served when it closes a table counts for nobody.
- **Kitchen:** Accept a new ticket, then Ready when it is done. Reject sends a message with the reason to the waiter and counter. The sound repeats until a ticket is accepted. Keys 1 to 9 also work, and Undo stays for 8 seconds.
- **Sold out:** the counter taps Sold out and picks the item. It fades and moves to the end of its category for waiters and customers.

## Floor plan

Tables shows each area (Main hall, Bar counter, Family room…) as a seating map, like a ticket booking screen. Every table has its own shape and chairs, and its colour tells its state: white is free, gold is cooking, green is ready, blue wants the bill, and a red ring means the food is late. Tap a table to open it. Tap an area at the top to see just that area, or switch to Cards for the older list view. Moving an order to another table also uses the map.

To set it up, go to Manage, Tables:

- Drag tables to where they really are. One square is about one metre.
- Tap a table to choose its shape: square, round, long table, booth, sofa or bar stool. Long tables, booths and sofas can be turned.
- Add the entrance, windows, the bar, the cash counter, washrooms and other parts of the room, so new staff find tables quickly.
- Width and Depth set the size of the area. Arrange for me lays the tables out in rows.
- Save layout. Every tablet shows the new plan at once. Two things can never overlap: the plan will not save until they are apart.
- A new area starts when you add a table with a new area name. Rename changes an area's name on every table at once.

The owner, and managers unless the owner switches it off in Users & access, can change the plan.

### Sharing a big table

Two or three separate parties can sit at one big table, each with its own order and bill.

- Open the table's order and tap **New group**. The first party becomes **T7-A**, the new one **T7-B** (up to six: A to F). The guests picker shows which chairs the other groups already use and how many are free.
- The map shows a letter for each group in its own colour (sent, cooking, ready…). Tapping the table asks which group to open, or starts another.
- The kitchen tickets, Do next and the bills say T7-A or T7-B, so food goes to the right people and each pays only their own.
- **Move** a group to another table: on a table already in use you choose to join that order (one bill) or sit as a separate group. To put two groups of the same table on one bill, tap **Move** in one of them, tap the same table, and choose the group to join.
- When the last group leaves, the table is free again; the next party gets the plain name T7.

## Order ID

Every send to the kitchen gets an **Order ID**, such as Order #17. The kitchen ticket, the waiter's tablet, the counter and the printed bill all show the same number, and it starts again from #1 each day. Every bill stores the Order IDs it covers, so Manage, Orders finds a bill by typing #17.

## Send the bill on WhatsApp or SMS

When taking payment, type the guest's mobile number and name in the boxes under the bill. Both are saved with the bill and show on the printed bill, in Bills, in Manage, Orders (search by name or number) and in the CSV download. A known number fills in the name by itself. Names take letters only. A mobile number is 10 digits starting with 6, 7, 8 or 9; a +91 in front is dropped.

Guests are never removed, because their bills point to them. A boss can correct a name in Manage, Customers, and the owner can make a guest inactive there. Inactive guests sit under the Inactive filter, and become active again the next time their number is used at billing. Loyalty points are switched off for now. The code is kept, so they can come back later.

After payment, the Send the bill box has WhatsApp and SMS buttons. Each one opens WhatsApp, or the messages app on that device, with the whole bill typed in. Check it and press send. You can add the number after payment too.

To send an old bill again, open it in Bills or in Manage, Orders. Each bill remembers where it was sent, and Manage, History records who sent it.

WhatsApp needs to be installed or open on WhatsApp Web on that device. SMS works from phones and tablets, and from computers that have a messages app linked to a phone.

## Who can do what

The server checks this, not only the screens.

| Login | Can | Cannot |
|---|---|---|
| Kitchen | Accept, reject, ready, undo ready | See prices, sales or bills, take orders |
| Waiter | Take orders at any table, serve, move tables, ask for the bill, see own totals | Bill, open the drawer, change the menu |
| Counter | All of the waiter's work, billing, drawer, sold out, add and edit menu items | See reports, cancel bills, change tables, accept for the kitchen |
| Manager | All of the above, approvals, cancel bills, tables. Manage: Dashboard, Orders (last 7 days), Master menu, Menu, Staff, History | Change staff, PINs or settings |
| Owner | Everything, including **Users & access** (people, PINs, roles), **Analytics** (all past sales) and Settings | |

Before the kitchen accepts, a waiter can cancel an item alone. After that it needs a manager PIN.

Each employee uses their own PIN, so every order counts for the right person. Idle devices sign out by themselves after 10 minutes (Manage, Settings, More settings). The kitchen screen never signs out by itself. Manage, Staff shows who took the most orders. An order there is one Send to the kitchen.

Staff are never deleted. When someone leaves, the owner opens them in Users & access and taps Make inactive: their PIN stops working and their orders and bills stay. To bring them back, open them again and give a new PIN.

## Change the menu

Menu changes are made in **Master menu** only. At the billing counter, tap the **Menu** tab; owners and managers use Manage, Master menu. Every price change is recorded in Manage, History with the name of whoever made it.

Tap an item to change its price, photo, description or sizes and save. To mark something sold out for today, use **Sold out today** (counter) or Manage, Menu. The counter, tablets, kitchen and customer menu all change at once.

- Sizes are typed as `Regular, Large +50`.
- Customers can see the menu at `http://<counter address>:4300/menu` while they are on the same Wi-Fi. This page only shows the menu. It does not take orders.
- To update the restaurant's own website too, tap **Connect website** and follow [docs/WEBSITE.md](docs/WEBSITE.md).

## Printing

Bills and KOTs are laid out for 80 mm paper. Set the thermal printer as the computer's default. To skip the print window, start Chrome with `--kiosk-printing`. Bills print from whichever device you tap on. The paper KOT option prints at the counter for counter orders only.

## Your data

Everything is in `data/pos.db` on the counter computer.

- **Daily backup file.** Every day the POS writes one full backup file, `kaaya-cafe-and-restaurant-backup-YYYY-MM-DD.json.gz`. It is updated every hour while anything changes, and at every shift close, so the file of a date holds everything as it was at the end of that date. It is saved in `data/backups`.
- **Copy to Google Drive.** Install Google Drive for desktop on the counter computer and sign in with the cafe's Google account. Then in Manage, Backup & import, Daily backup to Google Drive, press **Set up** and choose the Drive folder (the POS finds Google Drive and OneDrive by itself). Each backup file is then also saved there, and Drive uploads it. The Dashboard warns the owner if the copy fails or is more than two days old.
- **Kept:** the last 30 days, then the last file of each month for 3 years, both in `data/backups` and in the Drive folder. Other files in that folder are never touched.
- **Bring it all back** (a new computer, a broken disk, a mistake): start the POS, sign in as the owner, open Manage, Backup & import, **Restore a backup**, and choose any `.json.gz` file from Google Drive (or a `.json` full backup you downloaded). The POS shows what is in the file first. Then everything (menu, tables, staff and PINs, guests, bills, shifts and the history) is as it was on that date. A copy of the data being replaced is saved first.
- The POS also keeps a database copy (`pos-YYYY-MM-DD.db`) at each start and shift close, the last 30. To use one: stop the POS, delete `pos.db`, `pos.db-wal` and `pos.db-shm`, then copy the backup in as `pos.db`.
- The Drive folder setting lives in `data/backup-copy.json`, so a restore never changes it.

## Weekly report by email

Every Monday at 9 am the POS emails last week's sales (Monday to Sunday) to the owner as a PDF: sales against the week before, day by day, payments, order types, best sellers, categories and the team. The email itself shows the main numbers. If the computer is off on Monday, the report goes as soon as it starts.

Set it up in Manage, Monthly report, **Weekly report by email**. It sends from the cafe's Gmail with an *app password* (Google account, Security, 2-Step Verification on, App passwords). The password stays in `data/mail.json` on the counter computer and never reaches a screen. The PDF is printed by the Edge or Chrome already on the computer, and a copy is kept in `data/reports` (and in the Google Drive backup folder, under Weekly reports). **Send last week now** tries it at once.

The full guide, with diagrams, costs and future plans: [docs/Kaaya-POS-Guide.pdf](docs/Kaaya-POS-Guide.pdf).

## Safety

Keep guests on a separate Wi-Fi. Guests who should see the /menu page need the shop Wi-Fi, so prefer the website for them. Traffic inside the shop network is not encrypted, so do not open port 4300 to the internet.

## For developers

No packages to install. `frontend/js/engine.js` holds every rule and runs both on the server and in the browser, `backend/server.js` stores and shares the data, `frontend/js/app.js` draws the screens. Run the tests with `node --test`. The guide PDF is printed from `docs/guide/Kaaya-POS-Guide.html`: open it in Chrome, Print, Save as PDF, with Headers and footers off and Background graphics on. Font: Anek Latin, SIL Open Font License.
