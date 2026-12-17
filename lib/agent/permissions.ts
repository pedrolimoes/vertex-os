import type { AgentToolName, PermissionCheckResult } from "./types";

const SENSITIVE_PATH_PATTERNS = [
  /^\.env($|\.)/i,
  /\.pem$/i,
  /\.key$/i,
  /node_modules\//i,
  /^\.git\//i,
];

const DESTRUCTIVE_TOOLS = new Set<AgentToolName>(["delete_file"]);

const SECRET_PATTERNS = [
  /sk-[a-zA-Z0-9_-]{16,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /nvapi-[a-zA-Z0-9_-]{16,}/g,
  /ghp_[a-zA-Z0-9]{20,}/g,
  /gho_[a-zA-Z0-9]{20,}/g,
];

/**
 * Normalize a project-relative path and reject traversal or absolute paths.
 */
export function normalizeProjectPath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== "string") return null;
  if (rawPath.includes("\0")) return null;

  const trimmed = rawPath.trim().replace(/\\/g, "/");
  if (trimmed.startsWith("/") || /^[a-zA-Z]:/.test(trimmed)) {
    return null;
  }

  const parts = trimmed.split("/").filter((p) => p !== "" && p !== ".");
  const resolved: string[] = [];

  for (const part of parts) {
    if (part === "..") {
      return null;
    }
    resolved.push(part);
  }

  return resolved.join("/");
}

/**
 * Check whether an agent tool call is allowed within the active project sandbox.
 */
export function checkToolPermission(
  tool: AgentToolName,
  args: Record<string, unknown>,
  approvedDestructive = false
): PermissionCheckResult {
  if (tool === "check_diagnostics" || tool === "run_validation") {
    return { decision: "allow" };
  }

  if (tool === "list_directory" || tool === "search_project") {
    const raw = typeof args.path === "string" ? args.path : "";
    if (!raw || raw === "." || raw === "./") {
      return { decision: "allow", normalizedPath: "" };
    }
    const normalized = normalizeProjectPath(raw);
    if (normalized === null) {
      return { decision: "deny", reason: "Path escapes active project directory." };
    }
    return { decision: "allow", normalizedPath: normalized };
  }

  const rawPath = typeof args.path === "string" ? args.path : "";
  const normalized = normalizeProjectPath(rawPath);
  if (!normalized) {
    return {
      decision: "deny",
      reason: "Invalid or out-of-bounds file path. Only project-relative paths are allowed.",
    };
  }

  if (SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return {
      decision: "deny",
      reason: `Access to protected path "${normalized}" is blocked.`,
    };
  }

  if (DESTRUCTIVE_TOOLS.has(tool) && !approvedDestructive) {
    return {
      decision: "confirm",
      normalizedPath: normalized,
      reason: `Deleting "${normalized}" requires explicit user confirmation.`,
    };
  }

  return { decision: "allow", normalizedPath: normalized };
}

/**
 * Redact potential API keys or tokens from tool output or logs.
 */
export function redactSecrets(text: string): string {
  let sanitized = text;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED_KEY]");
  }
  return sanitized;
}
