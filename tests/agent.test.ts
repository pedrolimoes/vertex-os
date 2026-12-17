import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checkToolPermission,
  normalizeProjectPath,
  redactSecrets,
} from "../lib/agent/permissions";
import { executeAgentTool } from "../lib/agent/tools";

describe("agent permissions", () => {
  it("normalizes valid relative paths and rejects traversal", () => {
    assert.equal(normalizeProjectPath("app/page.tsx"), "app/page.tsx");
    assert.equal(normalizeProjectPath("./src/index.ts"), "src/index.ts");
    assert.equal(normalizeProjectPath("../secrets.txt"), null);
    assert.equal(normalizeProjectPath("/etc/passwd"), null);
  });

  it("blocks access to .env and .git paths", () => {
    const envCheck = checkToolPermission("read_file", { path: ".env.local" });
    assert.equal(envCheck.decision, "deny");

    const gitCheck = checkToolPermission("read_file", { path: ".git/config" });
    assert.equal(gitCheck.decision, "deny");
  });

  it("requires confirmation for destructive delete_file", () => {
    const res = checkToolPermission("delete_file", { path: "app/page.tsx" }, false);
    assert.equal(res.decision, "confirm");

    const approved = checkToolPermission("delete_file", { path: "app/page.tsx" }, true);
    assert.equal(approved.decision, "allow");
  });

  it("redacts API keys from output", () => {
    const out = redactSecrets("key=sk-1234567890abcdef123456");
    assert.equal(out, "key=[REDACTED_KEY]");
  });
});

describe("agent tools", () => {
  it("creates, reads, edits, searches, and validates project files", () => {
    const files: Record<string, string> = {
      "package.json": '{"name":"demo","version":"0.1.0"}',
      "app/page.tsx": "export default function Home() { return <h1>Hello</h1>; }",
    };

    const listRes = executeAgentTool(
      { id: "1", name: "list_directory", args: { path: "" } },
      { files }
    );
    assert.equal(listRes.ok, true);
    assert.match(listRes.output, /package\.json/);

    const createRes = executeAgentTool(
      {
        id: "2",
        name: "create_file",
        args: { path: "components/Hero.tsx", content: "export const Hero = () => <div />;" },
      },
      { files }
    );
    assert.equal(createRes.ok, true);
    assert.ok(files["components/Hero.tsx"]);

    const editRes = executeAgentTool(
      {
        id: "3",
        name: "edit_file",
        args: { path: "app/page.tsx", target: "Hello", replacement: "VertexOS" },
      },
      { files }
    );
    assert.equal(editRes.ok, true);
    assert.match(files["app/page.tsx"], /VertexOS/);

    const searchRes = executeAgentTool(
      { id: "4", name: "search_project", args: { query: "VertexOS" } },
      { files }
    );
    assert.equal(searchRes.ok, true);
    assert.match(searchRes.output, /app\/page\.tsx:1/);

    const diagRes = executeAgentTool(
      { id: "5", name: "check_diagnostics", args: {} },
      { files }
    );
    assert.equal(diagRes.ok, true);
  });
});
