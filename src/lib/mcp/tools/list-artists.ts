import { createClient } from "@supabase/supabase-js";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

export default defineTool({
  name: "list_artists",
  title: "List artists",
  description: "List tattoo artists on Tart with optional style filter.",
  inputSchema: {
    style: z.string().optional().describe("Filter by tattoo style substring (case-insensitive)."),
    limit: z.number().int().min(1).max(100).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ style, limit }) => {
    const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const q = supabase.from("artists").select("id, name, styles, studio_name, city, hourly_rate, bio, state, og_state_rank").limit(limit ?? 20);
    
    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const artists = (data ?? []).filter(artist => !style || (artist.styles ?? []).some(s => s.toLowerCase().includes(style.toLowerCase())));
    return {
      content: [{ type: "text", text: JSON.stringify(artists) }],
      structuredContent: { artists },
    };
  },
});
