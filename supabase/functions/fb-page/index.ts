import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.8";
import { makeGraph } from "../_shared/facebook.ts";
import { makeHandler } from "./handler.ts";

// Staff work on the company's Facebook Page. Everything is in handler.ts, so the tests run the same handler in Node.
const env = (name: string) => Deno.env.get(name);
Deno.serve(makeHandler({ createClient, env, graph: makeGraph({ fetch, token: env("META_PAGE_TOKEN") ?? "", version: env("META_GRAPH_VERSION") }) }));
