import { checkToolPermission, redactSecrets } from "./permissions";
import type { AgentToolCall, AgentToolResult, ProjectFiles } from "./types";

interface ExecuteContext {
  files: ProjectFiles;
  approvedDestructiveIds?: Set<string>;
}

/**
 * Execute a structured agent tool against the active project's file map.
 */
export function executeAgentTool(
  call: AgentToolCall,
  ctx: ExecuteContext
): AgentToolResult {
  const approved = ctx.approvedDestructiveIds?.has(call.id) ?? false;
  const perm = checkToolPermission(call.name, call.args, approved);

  if (perm.decision === "deny") {
    return {
      toolCallId: call.id,
      name: call.name,
      ok: false,
      output: perm.reason ?? "Permission denied.",
    };
  }

  if (perm.decision === "confirm") {
    return {
      toolCallId: call.id,
      name: call.name,
      ok: false,
      requiresConfirmation: true,
      output: perm.reason ?? "Confirmation required.",
    };
  }

  const path = perm.normalizedPath ?? "";

  switch (call.name) {
    case "list_directory": {
      const prefix = path ? `${path}/` : "";
      const entries = new Set<string>();
      for (const filePath of Object.keys(ctx.files)) {
        if (!filePath.startsWith(prefix)) continue;
        const rest = filePath.slice(prefix.length);
        const firstSegment = rest.split("/")[0];
        if (!firstSegment) continue;
        const isDir = rest.includes("/");
        entries.add(isDir ? `${firstSegment}/` : firstSegment);
      }
      const sorted = Array.from(entries).sort();
      return {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output: sorted.length > 0 ? sorted.join("\n") : "(empty directory)",
      };
    }

    case "read_file": {
      const content = ctx.files[path];
      if (content === undefined) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: `File not found: ${path}`,
        };
      }
      const lines = content.split("\n");
      const start =
        typeof call.args.startLine === "number"
          ? Math.max(1, call.args.startLine)
          : 1;
      const end =
        typeof call.args.endLine === "number"
          ? Math.min(lines.length, call.args.endLine)
          : Math.min(lines.length, start + 199);
      const slice = lines
        .slice(start - 1, end)
        .map((line, idx) => `${start + idx}: ${line}`)
        .join("\n");
      return {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output: redactSecrets(slice),
      };
    }

    case "create_file": {
      const content =
        typeof call.args.content === "string" ? call.args.content : "";
      if (ctx.files[path] !== undefined && call.args.overwrite !== true) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: `File already exists: ${path}. Use edit_file or pass overwrite: true.`,
        };
      }
      ctx.files[path] = content;
      return {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output: `Created ${path} (${content.split("\n").length} lines).`,
        modifiedFiles: [path],
      };
    }

    case "edit_file": {
      const existing = ctx.files[path];
      if (existing === undefined) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: `File not found: ${path}`,
        };
      }
      const target = typeof call.args.target === "string" ? call.args.target : "";
      const replacement =
        typeof call.args.replacement === "string" ? call.args.replacement : "";
      if (!target) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: "Missing 'target' string for edit_file.",
        };
      }
      if (!existing.includes(target)) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: `Target snippet not found in ${path}. Read the file first to match exact text.`,
        };
      }
      ctx.files[path] = existing.replace(target, replacement);
      return {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output: `Updated ${path}.`,
        modifiedFiles: [path],
      };
    }

    case "delete_file": {
      if (ctx.files[path] === undefined) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: `File not found: ${path}`,
        };
      }
      delete ctx.files[path];
      return {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output: `Deleted ${path}.`,
        modifiedFiles: [path],
      };
    }

    case "search_project": {
      const query = typeof call.args.query === "string" ? call.args.query : "";
      if (!query) {
        return {
          toolCallId: call.id,
          name: call.name,
          ok: false,
          output: "Missing 'query' string.",
        };
      }
      const lowerQuery = query.toLowerCase();
      const matches: string[] = [];
      for (const [filePath, content] of Object.entries(ctx.files)) {
        if (path && !filePath.startsWith(path)) continue;
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(lowerQuery)) {
            matches.push(`${filePath}:${i + 1}: ${lines[i].trim()}`);
            if (matches.length >= 40) break;
          }
        }
        if (matches.length >= 40) break;
      }
      return {
        toolCallId: call.id,
        name: call.name,
        ok: true,
        output:
          matches.length > 0
            ? redactSecrets(matches.join("\n"))
            : `No matches found for "${query}".`,
      };
    }

    case "check_diagnostics": {
      const issues = runProjectDiagnostics(ctx.files);
      return {
        toolCallId: call.id,
        name: call.name,
        ok: issues.length === 0,
        output:
          issues.length === 0
            ? "No diagnostics issues found."
            : issues.join("\n"),
      };
    }

    case "run_validation": {
      const issues = runProjectDiagnostics(ctx.files);
      const hasPackageJson = Boolean(ctx.files["package.json"]);
      const hasEntry = Boolean(
        ctx.files["app/page.tsx"] ||
          ctx.files["src/App.tsx"] ||
          ctx.files["index.html"]
      );
      const notes: string[] = [];
      if (!hasPackageJson) notes.push("Warning: package.json is missing.");
      if (!hasEntry) notes.push("Warning: No entry page found (app/page.tsx or index.html).");
      const all = [...issues, ...notes];
      return {
        toolCallId: call.id,
        name: call.name,
        ok: issues.length === 0,
        output:
          all.length === 0
            ? "Validation passed: all project files are structurally valid."
            : all.join("\n"),
      };
    }
  }
}

function runProjectDiagnostics(files: ProjectFiles): string[] {
  const issues: string[] = [];
  for (const [filePath, content] of Object.entries(files)) {
    if (filePath.endsWith(".json")) {
      try {
        JSON.parse(content);
      } catch (err) {
        issues.push(
          `${filePath}: Invalid JSON — ${err instanceof Error ? err.message : "parse error"}`
        );
      }
    }
    if (
      (filePath.endsWith(".tsx") || filePath.endsWith(".ts")) &&
      content.includes("<<<<<<<")
    ) {
      issues.push(`${filePath}: Contains unresolved merge conflict markers.`);
    }
  }
  return issues;
}
