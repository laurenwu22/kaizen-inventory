"use client";

// A text box where placeholders like {items} show as boxed chips ("Item list")
// that can be inserted with buttons and deleted like a single character. The
// value is plain text with {tokens}; the box is a contentEditable div that's
// only written from `value` when it first mounts, so the caret never jumps.
import { useEffect, useRef } from "react";
import { TOKENS, type Token } from "@/lib/order-email";

const CHIP =
  "mx-0.5 inline-block rounded-md bg-gold/15 px-1.5 py-px text-[0.9em] font-semibold text-[#6b5830] ring-1 ring-gold/50 select-none whitespace-nowrap";

function chip(token: Token): HTMLSpanElement {
  const el = document.createElement("span");
  el.contentEditable = "false";
  el.dataset.token = token;
  el.className = CHIP;
  el.textContent = TOKENS[token];
  return el;
}

/** Text with {tokens} -> DOM nodes (text, <br>, chips). */
function render(root: HTMLElement, value: string) {
  root.replaceChildren();
  for (const part of value.split(/(\{(?:items|date|cafe|sender)\})/)) {
    const m = part.match(/^\{(items|date|cafe|sender)\}$/);
    if (m) root.append(chip(m[1] as Token));
    else
      part.split("\n").forEach((line, i) => {
        if (i > 0) root.append(document.createElement("br"));
        if (line) root.append(document.createTextNode(line));
      });
  }
  // A trailing <br> only shows a new line if something follows it.
  if (root.lastChild?.nodeName === "BR") root.append(document.createElement("br"));
}

/** DOM -> text with {tokens}. Handles the <div>/<br> different browsers insert. */
function serialize(root: HTMLElement): string {
  let out = "";
  const walk = (node: Node) => {
    for (const n of Array.from(node.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE) out += (n.textContent ?? "").replace(/ /g, " ");
      else if (n instanceof HTMLElement) {
        if (n.dataset.token) out += `{${n.dataset.token}}`;
        else if (n.nodeName === "BR") out += "\n";
        else if (n.nodeName === "DIV" || n.nodeName === "P") {
          if (out && !out.endsWith("\n")) out += "\n";
          walk(n);
        } else walk(n);
      }
    }
  };
  walk(root);
  // Trailing line breaks (including the extra <br> browsers need to show a
  // final empty line) don't matter in an email.
  return out.replace(/\n+$/, "");
}

export function TemplateEditor({
  id,
  value,
  onChange,
  tokens,
  singleLine = false,
  label,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  tokens: Token[];
  singleLine?: boolean;
  label: string;
  invalid?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastRange = useRef<Range | null>(null);

  useEffect(() => {
    if (ref.current) render(ref.current, value);
    // Only on mount: later edits come from the box itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember where the caret was, so a chip button inserts there even though
  // tapping the button moves focus away.
  useEffect(() => {
    const onSel = () => {
      const sel = document.getSelection();
      if (sel && sel.rangeCount && ref.current?.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        lastRange.current = sel.getRangeAt(0).cloneRange();
      }
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  const emit = () => ref.current && onChange(serialize(ref.current));

  function insert(node: Node) {
    const root = ref.current!;
    root.focus();
    const sel = document.getSelection()!;
    let range = lastRange.current;
    if (!range || !root.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
    }
    // A fragment is empty once inserted, so remember its last node first.
    const end = node instanceof DocumentFragment ? node.lastChild : node;
    range.deleteContents();
    range.insertNode(node);
    if (end) range.setStartAfter(end);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    lastRange.current = range.cloneRange();
    emit();
  }

  return (
    <div>
      <div
        ref={ref}
        id={id}
        role="textbox"
        aria-label={label}
        aria-multiline={!singleLine}
        aria-invalid={invalid || undefined}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        onBlur={emit}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (singleLine) return;
          insert(document.createElement("br"));
          // A <br> at the very end needs a second one to show the new line.
          const root = ref.current!;
          if (root.lastChild?.nodeName === "BR" && root.lastChild.previousSibling?.nodeName !== "BR") {
            root.append(document.createElement("br"));
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData("text/plain");
          const lines = singleLine ? [text.replace(/\s*\n\s*/g, " ")] : text.split(/\r?\n/);
          const frag = document.createDocumentFragment();
          lines.forEach((l, i) => {
            if (i > 0) frag.append(document.createElement("br"));
            frag.append(document.createTextNode(l));
          });
          if (frag.lastChild) insert(frag);
        }}
        className={`w-full rounded-xl bg-white px-3 py-3 text-base leading-relaxed text-ink ring-1 outline-none focus:ring-2 focus:ring-gold ${
          singleLine ? "min-h-12 overflow-x-auto whitespace-nowrap" : "min-h-48 whitespace-pre-wrap"
        } ${invalid ? "ring-red-500" : "ring-ink/20"}`}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink/55">Insert:</span>
        {tokens.map((t) => (
          <button
            key={t}
            type="button"
            onMouseDown={(e) => e.preventDefault() /* keep the caret in the box */}
            onClick={() => insert(chip(t))}
            className="inline-flex h-9 items-center rounded-full bg-gold/10 px-3 text-sm font-semibold text-[#6b5830] ring-1 ring-gold/40 active:bg-gold/20"
          >
            + {TOKENS[t]}
          </button>
        ))}
      </div>
    </div>
  );
}
