import { Fragment, type ReactNode } from "react";

// Just enough Markdown to read the seeded and imported policy documents: headings, paragraphs, lists, tables,
// bold, emphasis and inline code. Text is rendered as React nodes, never as HTML. Policy markers
// (<!-- policy ... -->) are machine-readable annotations, not document text, so they are left out.

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/).map((part, i) =>
    part.startsWith("**") ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>
    : part.startsWith("`") ? <code key={i} className="rounded bg-sunken px-1 font-sans">{part.slice(1, -1)}</code>
    : part.length > 2 && part.startsWith("*") ? <em key={i}>{part.slice(1, -1)}</em>
    : <Fragment key={i}>{part}</Fragment>);
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function Table({ rows }: { rows: string[] }) {
  const [head, , ...body] = rows;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
      <table className="w-full text-left text-ui">
        <thead><tr>{cells(head).map((c, i) => <th key={i} className="border-b border-line-strong px-2 py-1.5 font-semibold">{inline(c)}</th>)}</tr></thead>
        <tbody>{body.map((r, i) => <tr key={i}>{cells(r).map((c, j) => <td key={j} className="border-b border-line px-2 py-1.5 align-top">{inline(c)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function List({ lines }: { lines: string[] }) {
  const items: string[] = [];
  for (const l of lines) {
    if (/^(-|\d+\.)\s/.test(l)) items.push(l.replace(/^(-|\d+\.)\s+/, ""));
    else items[items.length - 1] += ` ${l.trim()}`; // continuation of a hard-wrapped item
  }
  const Tag = /^\d/.test(lines[0]) ? "ol" : "ul";
  return <Tag className={`space-y-1 pl-5 ${Tag === "ol" ? "list-decimal" : "list-disc"}`}>{items.map((t, i) => <li key={i}>{inline(t)}</li>)}</Tag>;
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/<!--[\s\S]*?-->/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (b.startsWith("#")) return <p key={i} className={`font-semibold text-fg ${b.startsWith("##") ? "pt-2 text-sm" : "text-md"}`}>{inline(b.replace(/^#+\s*/, ""))}</p>;
        if (lines.length > 2 && lines.every((l) => l.trim().startsWith("|"))) return <Table key={i} rows={lines} />;
        if (/^(-|\d+\.)\s/.test(b)) return <List key={i} lines={lines} />;
        return <p key={i}>{inline(lines.join(" "))}</p>;
      })}
    </div>
  );
}
