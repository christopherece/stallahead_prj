# What the database stores

The tables are described in `worker/schema.ts`. Changing that file changes nothing by itself: you run the commands in the README.

| Table | What it holds | Shown to the public? |
| --- | --- | --- |
| `stalls` | One row per stall: name, place, directions, products and prices, payment methods, photo, stock and when it was last checked | Yes, except who added it, whose stall it is and whether it's hidden |
| `users` | The email address of each person who has signed in | No |
| `sign_in_codes` | The latest 6-number code for each email, scrambled. Codes work once, for 10 minutes | No |
| `sessions` | Which devices are signed in, for up to 90 days. The key is scrambled | No |
| `reports` | Problems people reported: which stall, the reason, an optional note, and whether it's been dealt with | No, only admins |
| `rate_limits` | How often something was tried recently. Internet addresses are scrambled first | No |

- A new stall is linked to the person who added it. If they tick "This is my stall", it's also linked to them as the owner. That is ready for owner features later. Nobody checks the claim yet.
- Photos are kept in file storage (Cloudflare R2), not in the database.
- **Hide** keeps a stall in the table but never sends it to the app. It can be shown again.
- **Remove** wipes the stall's details and deletes its photo. An empty row stays behind so that old reports still point at something. It can't be undone.
- A new stall counts as confirmed once somebody other than the person who added it taps a stock button.

- Stock updates made without signal carry the time of the tap. A newer check always wins, and anything over a week old is ignored.

## Limits

| Action | Limit |
| --- | --- |
| Asking for sign-in codes | 5 an hour per email, 20 an hour per internet address |
| Trying a code | 5 tries per code, 30 an hour per internet address |
| Adding stalls | 10 a day per person, 20 a day per internet address |
| Editing stalls | 60 a day per person |
| Stock buttons | 6 an hour per stall and 60 an hour in total, per internet address |
| Reports | 2 a day per stall and 10 a day in total, per internet address |
| Photos | 1.5 MB each, 9 GB in total |
