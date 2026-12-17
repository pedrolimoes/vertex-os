import { executeAgentTool } from "./tools";
import type {
  AgentPlanStep,
  AgentStreamEvent,
  AgentToolCall,
  ProjectFiles,
} from "./types";

export interface AgentRunRequest {
  prompt: string;
  files: ProjectFiles;
  provider?: {
    baseUrl?: string;
    apiKey?: string;
    model?: string;
  };
  approvedDestructiveIds?: string[];
}

const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "list_directory",
      description: "List files and subdirectories in the active project.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Relative directory path" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read lines from a project file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          startLine: { type: "number" },
          endLine: { type: "number" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_file",
      description: "Create a new file in the project.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
          overwrite: { type: "boolean" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace an exact target snippet in an existing project file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          target: { type: "string" },
          replacement: { type: "string" },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_file",
      description: "Delete a project file (requires user confirmation).",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_project",
      description: "Search for text across project files.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          path: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_diagnostics",
      description: "Check project files for JSON or syntax issues.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "run_validation",
      description: "Validate project structure and entrypoints.",
      parameters: { type: "object", properties: {} },
    },
  },
];

/**
 * Run the VertexOS AI Agent loop, emitting structured stream events.
 */
export async function runAgentLoop(
  req: AgentRunRequest,
  emit: (event: AgentStreamEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const files: ProjectFiles = { ...req.files };
  const approvedSet = new Set(req.approvedDestructiveIds ?? []);
  const modifiedSet = new Set<string>();

  const plan: AgentPlanStep[] = [
    { id: "inspect", title: "Inspect project structure", status: "in_progress" },
    { id: "implement", title: "Apply targeted changes", status: "pending" },
    { id: "verify", title: "Run diagnostics & review", status: "pending" },
  ];
  emit({ type: "plan", steps: plan });

  const hasRemoteProvider = Boolean(
    req.provider?.baseUrl && req.provider?.model && (req.provider?.apiKey || req.provider.baseUrl.includes("localhost") || req.provider.baseUrl.includes("127.0.0.1"))
  );

  if (!hasRemoteProvider) {
    // Deterministic local engine fallback when no API key is configured
    emit({ type: "status", message: "Running in local engine mode (no API key configured)" });

    const listCall: AgentToolCall = { id: "local-1", name: "list_directory", args: { path: "" } };
    emit({ type: "tool_start", call: listCall });
    const listRes = executeAgentTool(listCall, { files, approvedDestructiveIds: approvedSet });
    emit({ type: "tool_result", result: listRes });

    plan[0].status = "done";
    plan[1].status = "in_progress";
    emit({ type: "plan", steps: [...plan] });

    emit({
      type: "token",
      text: `Inspected ${Object.keys(files).length} project files. To run full AI-driven multi-file edits, configure an API key in Studio Settings (OpenRouter, Gemini, OpenAI, or local Ollama).`,
    });

    plan[1].status = "done";
    plan[2].status = "in_progress";
    emit({ type: "plan", steps: [...plan] });

    const diagCall: AgentToolCall = { id: "local-2", name: "run_validation", args: {} };
    emit({ type: "tool_start", call: diagCall });
    const diagRes = executeAgentTool(diagCall, { files, approvedDestructiveIds: approvedSet });
    emit({ type: "tool_result", result: diagRes });

    plan[2].status = "done";
    emit({ type: "plan", steps: [...plan] });
    emit({
      type: "done",
      summary: "Project inspected and validated in local engine mode.",
      modifiedFiles: Array.from(modifiedSet),
    });
    return;
  }

  // Remote OpenAI-compatible tool-calling loop
  const baseUrl = req.provider!.baseUrl!.replace(/\/+$/, "");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (req.provider?.apiKey) {
    headers["Authorization"] = `Bearer ${req.provider.apiKey}`;
  }

  const messages: Array<Record<string, unknown>> = [
    {
      role: "system",
      content:
        "You are VertexOS Agent, a senior full-stack website engineer. Inspect the project with list_directory/read_file/search_project before editing. Make targeted edits with edit_file or create_file. Always run check_diagnostics before finishing. Never expose secrets.",
    },
    {
      role: "user",
      content: req.prompt,
    },
  ];

  const MAX_TURNS = 8;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (signal?.aborted) {
      emit({ type: "error", message: "Agent run cancelled by user." });
      return;
    }

    emit({ type: "status", message: `Agent turn ${turn + 1}/${MAX_TURNS}...` });

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: req.provider!.model,
        messages,
        tools: TOOL_DEFINITIONS,
        tool_choice: "auto",
      }),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      emit({ type: "error", message: `Provider error (${res.status}): ${errText.slice(0, 300)}` });
      return;
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          role?: string;
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };

    const msg = data.choices?.[0]?.message;
    if (!msg) {
      emit({ type: "error", message: "Empty response from AI provider." });
      return;
    }

    if (msg.content) {
      emit({ type: "token", text: msg.content });
    }

    const toolCalls = msg.tool_calls ?? [];
    if (toolCalls.length === 0) {
      plan.forEach((s) => (s.status = "done"));
      emit({ type: "plan", steps: [...plan] });
      emit({
        type: "done",
        summary: msg.content || "Completed.",
        modifiedFiles: Array.from(modifiedSet),
      });
      return;
    }

    messages.push({
      role: "assistant",
      content: msg.content ?? null,
      tool_calls: toolCalls,
    });

    plan[0].status = "done";
    plan[1].status = "in_progress";
    emit({ type: "plan", steps: [...plan] });

    for (const tc of toolCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        parsedArgs = {};
      }

      const call: AgentToolCall = {
        id: tc.id,
        name: tc.function.name as AgentToolCall["name"],
        args: parsedArgs,
      };
      emit({ type: "tool_start", call });

      const result = executeAgentTool(call, {
        files,
        approvedDestructiveIds: approvedSet,
      });
      emit({ type: "tool_result", result });

      if (result.modifiedFiles?.length) {
        result.modifiedFiles.forEach((f) => modifiedSet.add(f));
        emit({
          type: "files_updated",
          files: { ...files },
          modified: result.modifiedFiles,
        });
      }

      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: result.output,
      });
    }
  }

  plan.forEach((s) => (s.status = "done"));
  emit({ type: "plan", steps: [...plan] });
  emit({
    type: "done",
    summary: "Reached maximum agent turns.",
    modifiedFiles: Array.from(modifiedSet),
  });
}
