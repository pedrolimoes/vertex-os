"use client";

import * as React from "react";
import {
  ChevronRight,
  Code2,
  FileCode2,
  Folder,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type { ProjectFiles } from "@/lib/agent/types";
import { AgentPanel } from "./agent-panel";

interface WorkspaceIDEProps {
  files: ProjectFiles;
  onFilesChange: (files: ProjectFiles, modified?: string[]) => void;
}

export function WorkspaceIDE({ files, onFilesChange }: WorkspaceIDEProps) {
  const filePaths = React.useMemo(() => Object.keys(files).sort(), [files]);
  const [selectedPath, setSelectedPath] = React.useState<string>(
    () => filePaths[0] ?? "app/page.tsx"
  );
  const [explorerOpen, setExplorerOpen] = React.useState(true);

  React.useEffect(() => {
    if (!files[selectedPath] && filePaths.length > 0) {
      setSelectedPath(filePaths[0]);
    }
  }, [files, selectedPath, filePaths]);

  const activeContent = files[selectedPath] ?? "";

  const handleCodeChange = (nextValue: string) => {
    onFilesChange({ ...files, [selectedPath]: nextValue }, [selectedPath]);
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#0a0a0c] text-white">
      {/* Collapsible File Explorer */}
      {explorerOpen ? (
        <div className="flex w-56 shrink-0 flex-col border-r border-white/10 bg-[#0d0d10]">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-white/50">
              Files ({filePaths.length})
            </span>
            <button
              onClick={() => setExplorerOpen(false)}
              className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
              title="Collapse explorer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5">
            {filePaths.map((p) => {
              const active = p === selectedPath;
              return (
                <button
                  key={p}
                  onClick={() => setSelectedPath(p)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-mono text-[11px] transition-colors ${
                    active
                      ? "bg-teal-400/15 text-teal-300"
                      : "text-white/70 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{p}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center border-r border-white/10 bg-[#0d0d10] p-1.5">
          <button
            onClick={() => setExplorerOpen(true)}
            className="rounded p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
            title="Expand explorer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Code Editor */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0f0f12] px-3 py-2">
          <div className="flex items-center gap-2 font-mono text-xs text-white/80">
            <Code2 className="h-3.5 w-3.5 text-teal-400" />
            <span>{selectedPath}</span>
          </div>
          <span className="font-mono text-[10px] text-white/40">
            {activeContent.split("\n").length} lines
          </span>
        </div>
        <textarea
          value={activeContent}
          onChange={(e) => handleCodeChange(e.target.value)}
          spellCheck={false}
          className="flex-1 resize-none bg-[#0a0a0c] p-4 font-mono text-xs leading-relaxed text-white/90 focus:outline-none"
        />
      </div>

      {/* AI Agent Panel */}
      <div className="w-80 shrink-0">
        <AgentPanel
          files={files}
          onFilesUpdated={(updated, modified) => onFilesChange(updated, modified)}
        />
      </div>
    </div>
  );
}
