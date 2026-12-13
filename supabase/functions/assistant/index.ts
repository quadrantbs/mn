import { handler } from "./handler.js";

Deno.serve(handler((name: string) => Deno.env.get(name)));
