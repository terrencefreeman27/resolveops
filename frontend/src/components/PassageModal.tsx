import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Passage } from "../api";
import { Markdown } from "./Markdown";
import { Disclosure, IconButton, Tag } from "./ui";

/** The exact passage a proposal cites, in a right-hand sheet, with the full document one click away. */
export function PassageModal({ passage, onClose }: { passage: Passage; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const status = passage.active ? "Current version"
    : passage.document_status === "deleted" ? "Document deleted; showing the cited version"
    : passage.current_version && passage.current_version !== passage.version ? `Superseded by v${passage.current_version}; showing the cited v${passage.version}`
    : `Not active (${passage.version_status})`;
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="passage-title" data-testid="passage-modal"
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className="anim-sheet m-0 ml-auto h-[100dvh] max-h-[100dvh] w-[min(36rem,100vw)] max-w-none bg-surface p-0 shadow-sheet">
      <div className="flex h-full flex-col">
        <header className="flex items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2 id="passage-title" className="text-lg font-semibold leading-snug text-fg [overflow-wrap:anywhere]">{passage.section}</h2>
            <p className="mt-0.5 text-ui text-fg-muted [overflow-wrap:anywhere]">{passage.doc_title}, version {passage.version}</p>
            <div className="mt-2" data-testid="passage-version-status"><Tag tone={passage.active ? "ok" : "warn"}>{status}</Tag></div>
          </div>
          <IconButton icon={X} label="Close passage" onClick={() => ref.current?.close()} />
        </header>
        <div className="pane-scroll min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-fg">
          <blockquote className="rounded-lg bg-accent-soft px-4 py-3.5 ring-1 ring-inset ring-accent-line" data-testid="passage-text"><Markdown text={passage.text} /></blockquote>
          <Disclosure title="Read the full document">
            <div className="px-1 pt-1 text-fg-muted"><Markdown text={passage.document_content} /></div>
          </Disclosure>
        </div>
      </div>
    </dialog>
  );
}
