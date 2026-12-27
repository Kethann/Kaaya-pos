# See your sales from anywhere (online copy)

The POS keeps running in the shop as before. It also sends a copy of every bill to your own free Google Firebase project. You open a dashboard on your phone, from anywhere, and sign in with your Google account.

- **Billing never waits for the internet.** Bills queue on the counter computer and go up when the line is back, even after a power cut.
- **Only you can read it.** The counter computer can only add bills. Only the Google accounts you list can read them.
- **Guests' mobile numbers and names stay in the shop.** They are not sent, unless you set `"sendGuestDetails": true`.
- **Free.** A cafe stays well inside Firebase's free plan (Spark). No card is needed.

It takes about 20 minutes, once.

## 1. Make the Firebase project

1. Open **console.firebase.google.com** and sign in with the owner's Google account.
2. **Create a project.** Name it, for example `kaaya-pos`. Google Analytics is not needed: switch it off. Press **Create project**.

## 2. Make the database

1. In the left menu: **Build, Firestore Database, Create database**.
2. If asked for an edition, choose **Standard**. Location: **asia-south1 (Mumbai)**. You cannot change it later.
3. Choose **Start in production mode**, then **Create**.

## 3. Switch on sign-in and add the shop account

1. **Build, Authentication, Get started.**
2. **Sign-in method** tab: turn on **Email/Password** (the first switch only) and save. Then **Add new provider, Google**: turn it on, choose your email as the support email, and save.
3. **Users** tab, **Add user**. This is the counter computer's own login. For example, email `shop@kaaya-pos.com` (it does not need to be a real mailbox) and a long password. Write both down.

## 4. Fill in cloud.json

1. In Firebase: the gear icon, **Project settings, General**. Under **Your apps**, press the **`</>`** (Web) button. Give it any nickname, then press **Register app**. Do not tick Firebase Hosting here.
2. It shows a block with `apiKey: "..."` and `projectId: "..."`. Keep that page open.
3. In the cafe-pos folder, open the `windows` folder and double-click **Online check.bat**. It makes the file `data\cloud.json`.
4. Open `data\cloud.json` in Notepad and fill it in:

```json
{
  "apiKey": "AIzaSy...the apiKey from Firebase...",
  "projectId": "kaaya-pos",
  "shopEmail": "shop@kaaya-pos.com",
  "shopPassword": "the shop account password from step 3",
  "ownerEmails": ["your.name@gmail.com"],
  "sendGuestDetails": false
}
```

`ownerEmails` holds the Google accounts that may open the dashboard. For two people: `["you@gmail.com", "partner@gmail.com"]`.

Keep `cloud.json` private: it holds the shop account password. That account can only add bills, never read them.

## 5. Run the check

Double-click **Online check.bat** again. It signs in as the shop and writes the Firebase files into the `dashboard` folder. It then says the rules are **not published yet**. That is expected.

## 6. Publish the rules and the dashboard

Do this on a computer with Node.js. The counter computer does not need it. Open a terminal in the `cafe-pos\dashboard` folder and run:

```
npx firebase-tools@latest login
npx firebase-tools@latest deploy --only firestore:rules,hosting
```

The first command opens the browser: sign in with the owner's Google account. The second ends with **Deploy complete!**

## 7. Check again, then restart the POS

Double-click **Online check.bat**. Every line should say **OK**, ending with **All good**. Close the POS window and start it again. Its window now shows:

```
Online copy           on, to Firebase project kaaya-pos. Dashboard: https://kaaya-pos.firebaseapp.com
```

## 8. Open the dashboard

On your phone, open **https://YOUR-PROJECT-ID.firebaseapp.com** and sign in with Google. Add it to the home screen (Chrome menu, Add to Home screen) so it opens like an app.

It shows today, yesterday, the last 7 days or this month: sales, bills, GST, how guests paid, best sellers, staff, and every bill. Today updates by itself as bills are made.

At the top it says **Shop connected**, or **No contact since 7:40 pm** if the counter computer has had no power or internet for over 12 minutes. Bills made meanwhile are safe there and appear when it is back.

## Or put the dashboard on Cloudflare Pages or GitHub Pages

Firebase Hosting (step 6) is the simplest. If you would rather host the dashboard page elsewhere, the data still lives in Firebase, so do steps 1 to 5 first. **Online check.bat** writes `dashboard\public\firebase-config.json`, which tells the page which Firebase project to use. It holds only the public web settings, never the shop password.

1. Publish the security rules only. In a terminal in the `cafe-pos\dashboard` folder:
   ```
   npx firebase-tools@latest login
   npx firebase-tools@latest deploy --only firestore:rules
   ```
2. Put the page online. Upload only the **contents of `dashboard\public`**, never `firestore.rules` or the `data` folder:
   - **Cloudflare Pages** (no Git needed): dash.cloudflare.com, **Workers & Pages, Create, Pages, Upload assets**. Give it a name, such as `kaaya-sales`, drag in the files from `dashboard\public`, then **Deploy**. The address is like `https://kaaya-sales.pages.dev`.
   - **GitHub Pages:** make a new repository, **Add file, Upload files**, and add the files from `dashboard\public`. Then **Settings, Pages**: Source **Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**. The address is like `https://your-name.github.io/kaaya-sales/`. On a free GitHub account the repository must be public: anyone could read the page's code, but no sales data or password is in it.
3. Allow that address to sign in: in Firebase, **Authentication, Settings, Authorized domains, Add domain**, and type the address without `https://`, such as `kaaya-sales.pages.dev` or `your-name.github.io`.
4. Open the address on your phone and sign in with Google.
5. So the POS window shows the right link, add the address to `data\cloud.json`: `"dashboard": "https://kaaya-sales.pages.dev",`

Do step 2 again after you update the POS, so the dashboard's report code matches the counter. After changing `ownerEmails`, run Online check.bat and step 1 again.

## One address for everyone (Cloudflare Pages)

With the dashboard on Cloudflare Pages, the same address can also open the POS itself: staff go to **https://kaaya-pos.pages.dev**, type their PIN and get their own screens (billing, kitchen, waiter, owner). The sales dashboard moves to **/dashboard/** on that address. The small program in `dashboard/functions` does this: it fetches the POS from the counter computer through its Cloudflare Tunnel.

1. Give the counter computer a tunnel address (a named Cloudflare Tunnel, for example https://pos.your-domain.com; a temporary trycloudflare.com link changes each time it restarts).
2. Make a secret: any 64 random letters and digits in `data/web-key.txt` on the counter computer. Restart the POS.
3. In Cloudflare, under Workers & Pages, kaaya-pos, Settings, Variables and secrets, add the secret **POS_ORIGIN** (the tunnel address) and the secret **WEB_KEY** (the same text as web-key.txt).
4. Publish from the dashboard folder: `npx wrangler pages deploy --branch main` (it reads `dashboard/wrangler.toml`).
5. In cloud.json, set `"dashboard": "https://kaaya-pos.pages.dev/dashboard/"`.

The PIN screen gets a link to the sales dashboard, and the dashboard sign-in gets a link back. When the counter computer is off, the address shows a Kaaya POS screen with **Owner sign in** (the sales dashboard, which keeps working) and a note for staff; it opens the PIN screen by itself as soon as the counter computer is back.

### Cloud test version (while testing and showing the POS to others)

For demos to the team and clients, the address can use a copy of the POS that runs on Cloudflare instead of the counter computer, so it works while the laptop is off or asleep. It is the same POS (same screens and rules, `frontend/js/engine.js`) with the sample menu, team and test PINs, and India time for days and bill numbers. Its data is test data only and is separate from `data/` on the counter computer. Daily backup files, the online copy to Firebase (Kaaya Sales does not show its bills) and sending the menu to a website are not part of it.

1. Publish it once from the `cloud-test` folder: `npx wrangler deploy`. Then give it the same secret: `npx wrangler secret put WEB_KEY`.
2. Set the Pages secret **POS_ORIGIN** to `cloud` and publish the Pages site again (step 4). The site reaches it through the service binding in `dashboard/wrangler.toml`; it has no public address of its own.
3. To use the real shop computer instead, set **POS_ORIGIN** back to the counter computer's tunnel address and publish again.

Frontend changes reach the cloud test version only when it is published again (step 1).

From the internet the guide's sample PINs (1111 and so on) do not work and are not listed: change every PIN on the counter computer first. Only for a temporary test, start the POS with `POS_TEST_LINK=1` to allow them.

## Test accounts (for testing only)

To let someone try the dashboard without the owner's Google account, add email and password accounts in Firebase (Authentication, Users, Add user), then list them in `cloud.json` with their **User UID** from that list:

```json
"testViewers": [{ "email": "test1@kaaya-pos.test", "uid": "the User UID" }]
```

Run Online check.bat and publish the rules again (step 6, or step 1 of the Pages section). They sign in with the email form under the Google button. They can read every sale, so before giving the POS to a client: remove `testViewers`, delete those users in Firebase, and publish the rules again.

## When something is wrong

The POS window prints what is wrong in plain words, and **Online check.bat** tests every step. Common fixes:

| Message | Fix |
|---|---|
| shopEmail or shopPassword is wrong | Check them in `cloud.json` against Authentication, Users |
| the security rules are not published yet | Step 6 |
| No Firestore database | Step 2, and check `projectId` |
| Dashboard says **No access** | Sign in with an account in `ownerEmails`. After changing that list: steps 5 and 6 again |

- **Change who can see it:** edit `ownerEmails`, then do steps 5 and 6 again.
- **Switch it off:** add `"enabled": false` to `cloud.json` and restart the POS. Bills keep working.
- **After restoring a backup,** every bill is sent again. That is safe: each bill is stored once, under its own id.
- **New counter computer:** copy the whole `data` folder. `cloud.json` and any bills still waiting to go up are inside it.
