# The room server

Online matches need one small server that holds the room, runs the bots and checks every move. It runs on
[Cloudflare Workers](https://developers.cloudflare.com/workers/) with one Durable Object per room, built with
[PartyServer](https://github.com/cloudflare/partykit/tree/main/packages/partyserver). Solo play does not need it.

It used to run on PartyKit's own hosting. That service stopped accepting deployments in October 2026.

## Run it on your computer

```bash
npm run dev:room      # the room server on http://localhost:1999
npm run dev           # the game, in a second terminal
```

`npm run dev:all` starts both. Nothing needs an account or a key.

To play from other devices in the same network, start the server with `npm run dev:room -- --ip 0.0.0.0` and set
`NEXT_PUBLIC_ROOM_HOST` for the game to `<your computer's address>:1999`.

## Put it online, free

You need a free Cloudflare account. No card is needed.

1. `npx wrangler login` opens the browser once and connects this computer to your account.
2. `npm run deploy:room` uploads the server and prints its address, for example
   `https://codelafda-rooms.<your-subdomain>.workers.dev`. Open it: it should say "CodeLafda rooms are open."
3. In the settings of the website's host (on Vercel: Settings, Environment Variables), add
   `NEXT_PUBLIC_ROOM_HOST` with that address **without** `https://`. Then deploy the website again, because the value is
   built into the page.
4. Allow only your own site to open rooms: in `party/wrangler.jsonc`, set `ALLOWED_ORIGINS` to the website's address, for
   example `"https://codelafda.vercel.app"`. Several addresses are separated by commas. Run `npm run deploy:room` again.

After changing anything in `game/sim` or `party`, run `npm run deploy:room` again. Running rooms are ended by a new
version, so do it when nobody is playing.

## What the free plan holds

The limits are counted per day and start again at 00:00 UTC. Nothing is ever charged on the free plan: when a limit is
reached, new requests fail until the next day.

| Limit | Per day | What that means here |
| --- | --- | --- |
| Requests | 100,000 (20 incoming WebSocket messages count as one) | about 14 matches of 15 minutes with ten people |
| Durable Object time | 13,000 GB-seconds | about 28 hours of open rooms |

These two "what that means" figures are calculated from the published prices, not measured on a live account. See
[Cloudflare's current limits](https://developers.cloudflare.com/durable-objects/platform/pricing/).

A room stops its clock when everybody has left (after 15 seconds in the lobby, one minute in a match), and closes after
25 minutes in which nobody does anything in the lobby or on the final screen.

## Check it

```bash
npx tsx scripts/check-room.ts
```

starts the real server on this computer, connects real clients and checks seats, host rights, reconnecting, bots taking
over, cheating, floods, secrets and one complete match. It takes about two minutes.

## How it works

- `server.ts` is the door: it refuses wrong room codes and other websites before a room is created.
- `room.ts` is one room: it owns a `Match` from `game/sim`, ticks it twelve times a second and sends each person only
  what that person may know.
- A person who loses the connection keeps their seat. After six seconds a bot plays for them, and it hands the seat back
  when they return. The private token for the seat lives in the browser tab.
- `workers.d.ts` holds the few Cloudflare types that are needed. The complete type package would change the types of the
  browser code too.
- `TEST_SPEED` is only for the check above. Do not set it on the real server.
