# Launching Stall Ahead

Run every command in the project folder. Nothing here runs by itself, and only you need access to the accounts.

## 1. Test the database on your PC

```
npm install
npm run db:generate
npm run db:migrate:local
npm run dev
```

Add a stall, restart with `npm run dev`, and check the stall is still there. Then commit the `drizzle` folder:

```
git add drizzle
git commit -m "Add database setup"
git push
```

## 2. Set up Cloudflare

```
npx cf auth login
npx cf d1 create --name stall-ahead --primary-location-hint oc
```

The second command makes the live database, in the Oceania region, and prints its id. The id isn't a secret. Put it in place of `local-only` in both `cloudflare.config.ts` and the `db:migrate:local` line of `package.json`. Your PC will then start a fresh local database, so run `npm run db:migrate:local` again.

Photos need Cloudflare R2. In the [dashboard](https://dash.cloudflare.com), open **Storage & databases > R2 > Overview** and finish the checkout. The first 10 GB is free and anything over is billed. The app stops taking photos at 9 GB. Then:

```
npx cf r2 buckets create --name stall-ahead-photos --location-hint oc
```

## 3. Set up email

Make a free [Resend](https://resend.com) account and an API key. Until you add your own domain, Resend only delivers to the address you signed up with. That's enough for a private trial.

## 4. Add your secrets

Copy `.secrets.example` to `.secrets.production` and fill in all four lines. Use your Resend address for `ADMIN_EMAILS` during the trial.

## 5. Set up the live tables

This changes the live database, so read the files in `drizzle` first. Use the id from step 2:

```
npx cf d1 migrations apply YOUR-DATABASE-ID --dir drizzle
```

## 6. Private trial

```
npm run deploy
```

It prints a free `workers.dev` address. Open it on your phone, add it to your home screen, then try it in flight mode. The address isn't listed anywhere, but anyone who has it can open it.

## 7. Open to everyone

1. Buy a domain and add it to Cloudflare.
2. In Resend, add the domain and the DNS records it shows. Wait until it says verified.
3. Change `EMAIL_FROM` in `.secrets.production`, for example `Stall Ahead <signin@your-domain>`.
4. In `cloudflare.config.ts`, add `domains: ['your-domain']` and `workersDev: false` next to `name`.
5. Remove any test stalls on the admin page, then run `npm run deploy` again.

Resend's free plan sends up to 100 emails a day. People stay signed in for 90 days, so that covers about 100 new sign-ins a day.

## Later changes

If `worker/schema.ts` changes, run `npm run db:generate`, then steps 1 and 5 again before deploying.
