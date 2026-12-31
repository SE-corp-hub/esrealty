import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import { makeHandler } from "./handler.ts";

// Reads the booking apps' calendars and gives ours back. Everything is in handler.ts and ics.ts; this file only
// hands over the things that exist in Deno alone, so the tests run the same handler in Node.
Deno.serve(makeHandler({ createClient, env: (name: string) => Deno.env.get(name), fetch }));
