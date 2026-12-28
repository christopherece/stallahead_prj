# Stall Ahead

Find roadside stalls and honesty boxes across Aotearoa New Zealand.

## Try it

You need [Node.js](https://nodejs.org) 22 or newer.

### Quick look, with no database

```
npm install
npm run dev:demo
```

Open the address it prints (usually http://localhost:5173). To see phone width, press F12 and then Ctrl+Shift+M.

You can sign in with any email address. Nothing is sent: the 6-number code appears in the terminal. Stalls you add last until you stop the program.

### With a database on your own computer

[docs/database.md](docs/database.md) explains the tables in plain words. Then:

```
npm run db:generate
npm run db:migrate:local
npm run dev
```

The first command writes the table setup into a `drizzle` folder. Read it, then commit it. The second applies it to a local database in `.cloudflare/state`. Neither touches the internet.

### Example stalls

Both ways of running show 16 stalls whose names start with "Example". None are real, and `npm run build` leaves them out.

"Near me" works on `localhost`, or on any `https` address. Browsers block location on plain `http`.

## Commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests. They use memory only, never a database |
| `npm run build` | Checks types and builds the app and server |

## Settings

Copy `.dev.vars.example` to `.dev.vars` for local secrets. Git ignores the copy. All are optional in development. A live site needs `AUTH_SECRET` (32 or more random characters), `RESEND_API_KEY` and `EMAIL_FROM`.

## Where things stand

Done: map, list, search, stall page, email sign-in, adding a stall, and editing one you added. Stock buttons, reports, the admin page and offline use come next. It isn't live anywhere yet.

## Map

[MapLibre](https://maplibre.org) draws the map, using [OpenFreeMap](https://openfreemap.org) by default. Set `VITE_MAP_STYLE_URL` to use another provider (see `.env.example`). Keep the attribution in the corner visible: the map data licences require it. If the street map can't load, the app shows an outline of New Zealand from Natural Earth (public domain).

If you change the map provider, also change `connect-src` in `public/_headers`.

Region suggestions use town positions from [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
