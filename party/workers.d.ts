/**
 * The few Cloudflare names that the room server uses. The full `@cloudflare/workers-types` redefines `fetch`, `Response`
 * and more for the whole project, which would give the browser code wrong types.
 */
declare namespace Cloudflare {
  interface Env { ALLOWED_ORIGINS?: string; TEST_SPEED?: string }
}
declare module "cloudflare:workers" {
  export abstract class DurableObject<E = Cloudflare.Env> {
    protected ctx: unknown;
    protected env: E;
    constructor(ctx: unknown, env: E);
  }
}
