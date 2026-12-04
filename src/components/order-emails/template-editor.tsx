"use client";

// A text box where placeholders like {items} show as boxed chips ("Item list")
// that are inserted with buttons and removed with their × (or Backspace). The
// value is plain text with {tokens}; the box is a contentEditable div that's
// only written from `value` when it first mounts, so the caret never jumps.
//
// Browsers can't put the caret right next to a non-editable chip, so each
// chip has an invisible zero-width space on both sides to land on. Those are
// stripped when reading the value back.
import { useEffect, useRef } from "react";
import { TOKENS, type Token } from "@/lib/order-email";

const ZWSP = "\u200B";
const CHIP =
  "mx-0.5 inline-flex items-center gap-0.5 rounded-md bg-gold/15 py-px pl-1.5 text-[0.9em] font-semibold text-[#6b5830] ring-1 ring-gold/50 select-none whitespace-nowrap align-baseline";
const CHIP_X =
  "ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded text-base leading-none text-[#6b5830]/70 hover:bg-gold/25 active:bg-gold/30";

type OnRemove = (el: HTMLElement) => void;

function chip(token: Token, onRemove: OnRemove): HTMLSpanElement {
  const el = document.createElement("span");
  el.contentEditable = "false";
  el.dataset.token = token;
  el.className = CHIP;
  el.append(document.createTextNode(TOKENS[token]));
  const x = document.createElement("button");
  x.type = "button";
  x.tabIndex = -1;
  x.className = CHIP_X;
  x.textContent = "×";
  x.setAttribute("aria-label", `Remove ${TOKENS[token]}`);
  x.addEventListener("mousedown", (e) => e.preventDefault());
  x.addEventListener("click", (e) => {
    e.preventDefault();
    onRemove(el);
  });
  el.append(x);
  return el;
}

/** A chip with landing spots for the caret on both sides. */
function chipWithSpacers(token: Token, onRemove: OnRemove): DocumentFragment {
  const f = document.createDocumentFragment();
  f.append(document.createTextNode(ZWSP), chip(token, onRemove), document.createTextNode(ZWSP));
  return f;
}

const isChip = (n: Node | null | undefined): n is HTMLElement => n instanceof HTMLElement && !!n.dataset.token;

/** Text with {tokens} -> DOM nodes (text, <br>, chips). */
function render(root: HTMLElement, value: string, onRemove: OnRemove) {
  root.replaceChildren();
  for (const part of value.split(/(\{(?:items|date|cafe|sender)\})/)) {
    const m = part.match(/^\{(items|date|cafe|sender)\}$/);
    if (m) root.append(chipWithSpacers(m[1] as Token, onRemove));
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
      if (n.nodeType === Node.TEXT_NODE) out += (n.textContent ?? "").replace(/\u00a0/g, " ").replaceAll(ZWSP, "");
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

  const emit = () => ref.current && onChange(serialize(ref.current));

  const removeChip: OnRemove = (el) => {
    el.remove();
    ref.current?.focus();
    emit();
  };

  useEffect(() => {
    if (ref.current) render(ref.current, value, removeChip);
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


  /** Backspace right after a chip (past its invisible spacer) removes the chip. */
  function removeChipBeforeCaret(): boolean {
    const sel = document.getSelection();
    if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
    const { startContainer: c, startOffset: o } = sel.getRangeAt(0);
    let before: Node | null = null;
    if (c.nodeType === Node.TEXT_NODE) {
      if ((c.textContent ?? "").slice(0, o).replaceAll(ZWSP, "") !== "") return false;
      before = c.previousSibling;
    } else before = c.childNodes[o - 1] ?? null;
    while (before && before.nodeType === Node.TEXT_NODE && (before.textContent ?? "").replaceAll(ZWSP, "") === "") {
      before = before.previousSibling;
    }
    if (!isChip(before)) return false;
    removeChip(before);
    return true;
  }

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
          if (e.key === "Backspace" && removeChipBeforeCaret()) {
            e.preventDefault();
            return;
          }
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
            onClick={() => insert(chipWithSpacers(t, removeChip))}
            className="inline-flex h-9 items-center rounded-full bg-gold/10 px-3 text-sm font-semibold text-[#6b5830] ring-1 ring-gold/40 active:bg-gold/20"
          >
            + {TOKENS[t]}
          </button>
        ))}
      </div>
    </div>
  );
}
