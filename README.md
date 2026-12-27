# CodeLafda

It is 02:47 in Bengaluru. Prod is down, the sale opens at sunrise, and somebody on this floor is breaking it on purpose.

CodeLafda is a first-person social deduction game that runs in the browser. You walk a real 3D office at night, fix real
JavaScript against real tests, patch cables and restart servers, and watch your colleagues. At the standup you say what
you saw, ask questions, and vote. One or two of you are moles.

![The office at 02:47](app/opengraph-image.jpg)

- **Alone:** a complete match against bots who walk, work, remember who they saw, lie and vote. No server and no account.
- **With friends:** up to ten people by room link. Bots fill the empty seats and take over when somebody drops out.
- **No code needed:** a setting turns every code ticket into "find the broken line".

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev:all       # the game on http://localhost:3000, the room server on port 1999
```

`npm run dev` alone is enough for playing solo.

## Put it online, free

1. **The game:** import the repository on [Vercel](https://vercel.com). There is nothing to configure. Solo play works at once.
2. **Rooms for friends:** run `npx wrangler login` and then `npm run deploy:room` with a free Cloudflare account, and set
   `NEXT_PUBLIC_ROOM_HOST` on Vercel to the address it prints, without `https://`. [party/README.md](party/README.md) has
   the steps, the limits of the free plan and how to allow only your own site.

Without step 2 the game says that playing together is switched off, and everything else works.

## Controls

| | Keyboard and mouse | Gamepad | Phone |
| --- | --- | --- | --- |
| Walk, run | `W` `A` `S` `D`, `Shift` | Left stick, press it to run | Stick, Run |
| Look | Mouse | Right stick | Drag |
| Use | `E` | A | Use |
| Torch, map, phone, talk | `F` `M` `Tab` `T` | LB, View, Menu | Buttons |
| Mole: revoke access, sabotage | `Q` `R` | X, Y | Buttons |

Every key can be changed in the settings, next to picture quality, reduced motion, larger text and sound.

## How a night works

Engineers win when every ticket is closed or every mole is voted out. The mole wins at sunrise, when too few engineers
can still log in, or when the servers overheat.

The building keeps evidence, so a lie can be checked: badge doors log who opened them, merged code is a signed commit, four
cameras are live in the Control Room, and people remember who they met. After the match the replay shows where everybody
really was and which statements were false.

## Where things are

| Folder | What it does |
| --- | --- |
| `game/sim` | The match itself: rules, bots, memory, standups. No browser code, runs in the page or on the server |
| `game/challenges` | 39 bugs with tests, and the sandbox that runs your code in a worker |
| `party` | The room server for Cloudflare Workers |
| `world` | The office, people, light and screens, on three.js |
| `play` | Movement, camera, input and the glue between match and picture |
| `ui` | Everything you read and click |
| `sound` | All sounds, synthesised |
| `tools` | Offline steps that made `public/world`. `npm run bake` recomputes the light after a change to the office |

## Check it

```bash
npm test              # rules, bots, standups, every challenge, the client's logic
npm run typecheck && npm run lint
npm run simulate      # hundreds of matches, to see who wins and how
npm run check:room    # a real room server with real clients, about two minutes
```

## Good to know

- It needs WebGL 2. The first visit downloads about 10 MB.
- Your settings and past nights stay in your browser. Nothing is tracked.
- Code you write runs in a worker without network access, on your own computer only. The room server never runs it: it
  trusts the client's word that the tests passed, so play with people you like.

MIT licence. Art, type and libraries: [CREDITS.md](CREDITS.md).
