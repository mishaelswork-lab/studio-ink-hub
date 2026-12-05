import { createClient } from "@supabase/supabase-js";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

function userClient(ctx: ToolContext) {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${ctx.getToken()}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export default defineTool({
  name: "send_consultation_message",
  title: "Send consultation message",
  description: "Send a message in one of the signed-in user's consultation threads.",
  inputSchema: {
    consultation_id: z.string().uuid().describe("Consultation thread id."),
    message: z.string().min(1).max(4000).describe("Message body."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ consultation_id, message }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const { data, error } = await userClient(ctx)
      .from("messages")
      .insert({ conversation_id: consultation_id, sender_id: ctx.getUserId(), body: message })
      .select()
      .maybeSingle();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    await userClient(ctx).functions.invoke("notify-new-message", { body: { conversationId: consultation_id, preview: message.slice(0, 140) } });
    return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: { sent: data } };
  },
});
