import { generateRequestDetails } from "npm:web-push@4.0.0";
import { notifier } from "./handler.js";
Deno.serve(notifier((name: string) => Deno.env.get(name), generateRequestDetails));
