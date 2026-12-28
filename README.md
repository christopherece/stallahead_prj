# Honesty Box Finder

Find roadside stalls and honesty boxes across Aotearoa New Zealand. The working name in the app is "Stall Ahead" (`src/brand.ts`).

## Try it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). To see phone width, press F12 and then Ctrl+Shift+M.

The development version shows 16 stalls whose names all start with "Example". None are real. `npm run build` leaves them out, so a production build starts empty.

"Near me" works on `localhost`, or on any `https` address. Browsers block location on plain `http`.

## Commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests |
| `npm run build` | Checks types and builds to `dist/` |

## Where things stand

Done: map, list, search, filters, "Near me" and the stall page. There is no database, sign-in or way to add a stall yet.

## Map

[MapLibre](https://maplibre.org) draws the map, using [OpenFreeMap](https://openfreemap.org) by default. Set `VITE_MAP_STYLE_URL` to use another provider (see `.env.example`). Keep the attribution in the corner visible: the map data licences require it. If the street map can't load, the app shows an outline of New Zealand from Natural Earth (public domain).
