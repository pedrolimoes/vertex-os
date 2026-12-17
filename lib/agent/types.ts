export type ProjectFiles = Record<string, string>;

export type AgentToolName =
  | "read_file"
  | "list_directory"
  | "create_file"
  | "edit_file"
  | "delete_file"
  | "search_project"
  | "check_diagnostics"
  | "run_validation";

export type PermissionLevel = "allow" | "confirm" | "deny";

export interface PermissionCheckResult {
  decision: PermissionLevel;
  reason?: string;
  normalizedPath?: string;
}

export interface AgentToolCall {
  id: string;
  name: AgentToolName;
  args: Record<string, unknown>;
}

export interface AgentToolResult {
  toolCallId: string;
  name: AgentToolName;
  ok: boolean;
  output: string;
  requiresConfirmation?: boolean;
  modifiedFiles?: string[];
}

export interface AgentPlanStep {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "done" | "failed";
}

export type AgentStreamEvent =
  | { type: "status"; message: string }
  | { type: "plan"; steps: AgentPlanStep[] }
  | { type: "token"; text: string }
  | { type: "tool_start"; call: AgentToolCall }
  | { type: "tool_result"; result: AgentToolResult }
  | { type: "files_updated"; files: ProjectFiles; modified: string[] }
  | { type: "error"; message: string }
  | { type: "done"; summary: string; modifiedFiles: string[] };
