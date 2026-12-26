# What I studied and what I used

I cloned 18 open-source restaurant POS and kitchen-display projects on 22 December 2026. I went through their feature lists, read the kitchen-screen and GST code of a few, and compared screenshots from seven. I did not install or run them.

**No code was copied.** This POS is written from scratch. That matters if you sell it: several of these projects are AGPL, which would oblige you to share your source code with customers who use it.

| Project | Licence | Best idea there | What I did with it |
|---|---|---|---|
| vul-os/beepbite | MIT or Apache | Kitchen keyboard shortcuts, recall, live connection state, 86 list | Keys 1 to 9 mark a ticket ready, 8-second Undo, recall shelf, one Sold out sheet |
| Raktim94/orderrestro | AGPL, or paid | UPI QR with the exact bill amount, prices always worked out on the server | Both used. The QR also works with no internet |
| FreeOpenSourcePOS/FloCafe | MIT | Offline-first, split payments, audit log, daily backups, customer token screen | All five used |
| BenJonesVA/OpenEats | MIT | Dark kitchen screen, very large ticket buttons, item count on menu tiles | Used, with white paper-style tickets for stronger contrast |
| SuruchBoss/PaynEat | Apache | Oldest ticket first, late tickets turn red, cash count at close, roles checked on the server | All used. The expected cash is hidden until the count is entered |
| arrjunn/SwiftServe | None given | GST after discount, unbroken bill numbers, whole-paise money | Same rules, my own code |
| satisfecho/pos | AGPL | Waiter floor screen, new-order sound | Used, with a "Do next" list |
| ury-erp/ury, pos, mosaic | AGPL | KOT per kitchen section, table moves | Sections: Kitchen, Tandoor, Bar |
| ahmedali5530/restaurant-pos | Own licence (PSAL) | Kitchen name routing, day summary | Kitchen-language item names, drawer report |
| zhameersheraz/kds-app | None given | Colour by waiting time | Grey, gold, red. You set the late limit |
| evan361425/flutter-pos-system | Apache | Simple cash drawer counting | Count by note |
| longnick/small-pos-open-source | MIT | A table is freed only after full payment | Used |
| openfront-restaurant, OpenKDS, RestoPOS, Restaurant_POS_System | Various | General layout reference | Nothing specific |

## Where I tried to do better

1. **Fewer kitchen taps.** orderrestro's standard flow is Accept, Start preparing, Mark ready, Mark served. Here the kitchen taps Accept, then Ready, and the waiter taps Served.
2. **The screen says what to do next.** The table map has a "Do next" list: food to carry, bills to take, orders running late.
3. **Strong colour always means something.** Gold is cooking, green is ready, blue wants the bill, red is late. Menus use pale colours so they never compete.
4. **"Cook together".** When the same dish is on two or more tickets, the kitchen sees the total and can cook one batch.
5. **Fast typing at the counter.** Type `306*2` and Enter for two of item 306.
6. **Notes stand out.** An allergy or "no onion" note is a red strip on the ticket.

## Not included yet

Swiggy and Zomato orders, ingredient stock and recipes, card-machine integration, automatic UPI confirmation, reservations, several branches, and ordering from your customer QR website.
