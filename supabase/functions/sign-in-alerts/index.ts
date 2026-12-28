import { handle } from "./worker.ts";

Deno.serve(request => handle(request, key => Deno.env.get(key), fetch));
