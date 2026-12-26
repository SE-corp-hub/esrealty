import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import { makeHandler } from "./handler.ts";

// Paid Location Business Report. Everything is in handler.ts and logic.ts; this file only hands
// over the two things that exist in Deno alone, so the tests can run the same handler in Node.
Deno.serve(makeHandler({ createClient, env: (name: string) => Deno.env.get(name) }));
