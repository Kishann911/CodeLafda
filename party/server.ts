/** The door of the building: sends a request for a room to that room's own Durable Object. */
import { routePartykitRequest } from "partyserver";
import { ROOM_CODE } from "../game/sim/wire";

export { Office } from "./room";

const allowed = (origin: string | null, env: Cloudflare.Env): boolean => {
  const list = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  return !list.length || (!!origin && list.includes(origin));
};

const worker = {
  async fetch(request: Request, env: Cloudflare.Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") return new Response("CodeLafda rooms are open.", { headers: { "access-control-allow-origin": "*" } });
    return (await routePartykitRequest(request, env, {
      onBeforeConnect(req, lobby) {
        // Refused before a room object is created, so that random addresses cost nothing.
        if (!ROOM_CODE.test(lobby.name.toUpperCase())) return new Response("Not a room code", { status: 400 });
        if (!allowed(req.headers.get("origin"), env)) return new Response("This site may not open rooms here", { status: 403 });
      },
      onBeforeRequest: () => new Response("Rooms speak WebSocket only", { status: 426 }),
    })) ?? new Response("Not found", { status: 404 });
  },
};
export default worker;
