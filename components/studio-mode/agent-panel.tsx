"use client";

import * as React from "react";
import {
  Bot,
  CheckCircle2,
  Circle,
  Loader2,
  Send,
  Square,
  Terminal,
  AlertTriangle,
} from "lucide-react";
import type {
  AgentPlanStep,
  AgentStreamEvent,
  AgentToolCall,
  AgentToolResult,
  ProjectFiles,
} from "@/lib/agent/types";
import { loadSettings } from "@/lib/storage";

interface AgentPanelProps {
  files: ProjectFiles;
  onFilesUpdated: (files: ProjectFiles, modified: string[]) => void;
}

interface ActivityItem {
  id: string;
  kind: "tool" | "message" | "error";
  title: string;
  detail?: string;
  ok?: boolean;
}

export function AgentPanel({ files, onFilesUpdated }: AgentPanelProps) {
  const [prompt, setPrompt] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [status, setStatus] = React.useState<string>("");
  const [plan, setPlan] = React.useState<AgentPlanStep[]>([]);
  const [activities, setActivities] = React.useState<ActivityItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = React.useState<AgentToolCall | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const lastPromptRef = React.useRef<string>("");

  const runAgent = async (
    userPrompt: string,
    approvedDestructiveIds: string[] = []
  ) => {
    if (!userPrompt.trim() || running) return;
    lastPromptRef.current = userPrompt;
    setRunning(true);
    setStatus("Starting agent...");
    setPlan([]);
    setPendingConfirm(null);
    setActivities((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, kind: "message", title: "You", detail: userPrompt },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    const settings = loadSettings();
    const provider =
      settings.provider && settings.apiKey
        ? {
            baseUrl: settings.baseUrl,
            apiKey: settings.apiKey,
            model: settings.model,
          }
        : undefined;

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userPrompt,
          files,
          provider,
          approvedDestructiveIds,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";

        for (const chunk of lines) {
          if (!chunk.startsWith("data: ")) continue;
          const event = JSON.parse(chunk.slice(6)) as AgentStreamEvent;

          if (event.type === "status") {
            setStatus(event.message);
          } else if (event.type === "plan") {
            setPlan(event.steps);
          } else if (event.type === "tool_start") {
            setActivities((prev) => [
              ...prev,
              {
                id: event.call.id,
                kind: "tool",
                title: `${event.call.name}(${JSON.stringify(event.call.args)})`,
              },
            ]);
          } else if (event.type === "tool_result") {
            const resEvent: AgentToolResult = event.result;
            setActivities((prev) =>
              prev.map((a) =>
                a.id === resEvent.toolCallId
                  ? { ...a, ok: resEvent.ok, detail: resEvent.output }
                  : a
              )
            );
            if (resEvent.requiresConfirmation) {
              setPendingConfirm({
                id: resEvent.toolCallId,
                name: resEvent.name,
                args: {},
              });
            }
          } else if (event.type === "files_updated") {
            onFilesUpdated(event.files, event.modified);
          } else if (event.type === "token") {
            setActivities((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}-${Math.random()}`,
                kind: "message",
                title: "VertexOS Agent",
                detail: event.text,
              },
            ]);
          } else if (event.type === "error") {
            setActivities((prev) => [
              ...prev,
              {
                id: `e-${Date.now()}`,
                kind: "error",
                title: "Error",
                detail: event.message,
              },
            ]);
          } else if (event.type === "done") {
            setStatus(event.summary);
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setActivities((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            kind: "error",
            title: "Agent failed",
            detail: err instanceof Error ? err.message : "Unknown error",
          },
        ]);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setRunning(false);
    setStatus("Cancelled");
  };

  return (
    <div className="flex h-full flex-col border-l border-white/10 bg-[#0b0b0c] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2 text-xs font-medium">
          <Bot className="h-4 w-4 text-teal-400" />
          <span>AI Agent</span>
        </div>
        {status && (
          <span className="max-w-[180px] truncate font-mono text-[10px] text-white/50">
            {status}
          </span>
        )}
      </div>

      {plan.length > 0 && (
        <div className="border-b border-white/10 bg-white/[0.02] px-3 py-2">
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-white/40">
            Plan
          </div>
          <div className="space-y-1">
            {plan.map((step) => (
              <div key={step.id} className="flex items-center gap-2 text-xs">
                {step.status === "done" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" />
                ) : step.status === "in_progress" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
                ) : (
                  <Circle className="h-3.5 w-3.5 text-white/30" />
                )}
                <span
                  className={
                    step.status === "done" ? "text-white/60" : "text-white/90"
                  }
                >
                  {step.title}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {activities.length === 0 && (
          <p className="text-xs text-white/45">
            Ask the agent to inspect files, add sections, fix bugs, or refactor components.
          </p>
        )}
        {activities.map((item) => (
          <div
            key={item.id}
            className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 text-xs"
          >
            <div className="flex items-center gap-1.5 font-medium text-white/85">
              {item.kind === "tool" && <Terminal className="h-3.5 w-3.5 text-teal-400" />}
              {item.kind === "error" && (
                <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
              )}
              <span className="truncate">{item.title}</span>
            </div>
            {item.detail && (
              <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-white/65">
                {item.detail}
              </pre>
            )}
          </div>
        ))}
      </div>

      {pendingConfirm && (
        <div className="border-t border-amber-500/30 bg-amber-500/10 p-2.5 text-xs">
          <p className="text-amber-200">
            Agent requested destructive action: <code>{pendingConfirm.name}</code>
          </p>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => runAgent(lastPromptRef.current, [pendingConfirm.id])}
              className="rounded bg-amber-500 px-2.5 py-1 font-medium text-black hover:bg-amber-400"
            >
              Approve
            </button>
            <button
              onClick={() => setPendingConfirm(null)}
              className="rounded border border-white/15 px-2.5 py-1 text-white/75 hover:bg-white/10"
            >
              Deny
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const current = prompt;
          setPrompt("");
          void runAgent(current);
        }}
        className="border-t border-white/10 p-2.5"
      >
        <div className="flex items-center gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask VertexOS Agent to edit..."
            disabled={running}
            className="flex-1 rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white placeholder:text-white/40 focus:border-teal-400 focus:outline-none"
          />
          {running ? (
            <button
              type="button"
              onClick={handleStop}
              className="rounded-md bg-red-500/20 p-1.5 text-red-300 hover:bg-red-500/30"
              title="Stop agent"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!prompt.trim()}
              className="rounded-md bg-teal-400 p-1.5 text-black hover:bg-teal-300 disabled:opacity-40"
              title="Send"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
