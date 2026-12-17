import { NextRequest } from "next/server";
import { runAgentLoop, type AgentRunRequest } from "@/lib/agent/runner";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let body: AgentRunRequest;
  try {
    body = (await req.json()) as AgentRunRequest;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!body.prompt || typeof body.prompt !== "string") {
    return new Response(JSON.stringify({ error: "Missing prompt" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        await runAgentLoop(
          {
            prompt: body.prompt,
            files: body.files ?? {},
            provider: body.provider,
            approvedDestructiveIds: body.approvedDestructiveIds,
          },
          emit,
          req.signal
        );
      } catch (err) {
        emit({
          type: "error",
          message: err instanceof Error ? err.message : "Agent execution failed",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
