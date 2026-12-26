# Connect the restaurant's website

The POS sends the whole menu to the website after every change. It sends again until the website answers, so a short internet cut does not matter. The website never needs to reach the shop.

1. Add an HTTPS address to the website that accepts the menu, such as `https://example.com/api/menu`.
2. In the POS: Manage, Menu, **Connect website**. Paste the address and save.
3. Open it again, copy the secret key, and keep it on the website's server as `MENU_KEY`. Never put it in the page's own code.

## What arrives

A `POST` with JSON. `X-Menu-Signature` is the HMAC-SHA256 of the raw body, in hex, made with the key. Prices are in rupees. Photos are `data:image/jpeg` text, or `null`. Allow bodies of about 8 MB.

```json
{ "sentAt": 1766380000000, "restaurant": "Kaaya Cafe and Restaurant", "currency": "INR", "gstPercent": 5, "gstIncluded": false,
  "categories": [{ "id": "coffee", "name": "Coffee", "items": [{
    "id": "i102", "name": "Cappuccino", "description": "", "price": 180, "type": "veg", "soldOut": false, "photo": null,
    "choices": [{ "name": "Size", "required": true, "max": 1, "options": [{ "name": "Regular", "extra": 0 }, { "name": "Large", "extra": 50 }] }] }] }] }
```

`type` is `veg`, `nonveg` or `egg`. Item ids stay the same when a name or price changes, so attach the 3D models to the ids.

## Example receiver (Node, Express)

```js
const crypto = require('node:crypto');
app.post('/api/menu', express.raw({ type: 'application/json', limit: '10mb' }), async (req, res) => {
  const want = crypto.createHmac('sha256', process.env.MENU_KEY).update(req.body).digest();
  const got = Buffer.from(req.get('X-Menu-Signature') || '', 'hex');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.sendStatus(401);
  const menu = JSON.parse(req.body), last = await loadMenu();     // your own storage
  if (last && menu.sentAt < last.sentAt) return res.sendStatus(200);  // ignore an older copy
  await saveMenu(menu); res.sendStatus(200);
});
```
