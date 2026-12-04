"use client";

// Order email editor: name (app only), To/CC addresses, items (each optionally
// in supplier units), subject and message with placeholder chips, and a live
// preview of the email with today's amounts.
import { useActionState, useState } from "react";
import type { FormState } from "@/lib/admin/validation";
import { buildEmail, supplierAmount, type EmailLine } from "@/lib/order-email";
import { formatQty } from "@/lib/quantity";
import { SearchInput } from "@/components/search-input";
import { ui } from "@/components/ui";
import { FieldError, FormError, SubmitButton } from "@/components/admin/form-bits";
import { TemplateEditor } from "./template-editor";

export type PickableSection = { id: string; name: string; items: { id: string; name: string; unit: string }[] };
type Chosen = { itemId: string; supplierUnit: string | null; unitsPer: number | null; open: boolean; unitsPerText: string };
export type OrderEmailInitial = {
  name: string;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  items: { itemId: string; supplierUnit: string | null; unitsPer: number | null }[];
};

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export function OrderEmailForm({
  action,
  sections,
  initial,
  todayAmounts,
  preview,
  submitLabel,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  sections: PickableSection[];
  initial: OrderEmailInitial;
  todayAmounts: Record<string, number>;
  preview: { date: string; cafe: string; sender: string };
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const [name, setName] = useState(initial.name);
  const [to, setTo] = useState(initial.to);
  const [cc, setCc] = useState(initial.cc);
  const [showCc, setShowCc] = useState(initial.cc.length > 0);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [chosen, setChosen] = useState<Chosen[]>(
    initial.items.map((i) => ({ ...i, open: !!i.supplierUnit, unitsPerText: i.unitsPer ? String(i.unitsPer) : "" })),
  );

  const itemById = new Map(sections.flatMap((s) => s.items.map((i) => [i.id, i] as const)));
  const update = (itemId: string, patch: Partial<Chosen>) =>
    setChosen((cs) => cs.map((c) => (c.itemId === itemId ? { ...c, ...patch } : c)));
  const payloadItems = chosen.map((c) => {
    const n = Number(c.unitsPerText);
    const unit = c.open && c.supplierUnit?.trim() ? c.supplierUnit.trim() : null;
    return { itemId: c.itemId, supplierUnit: unit, unitsPer: unit ? (c.unitsPerText.trim() && Number.isFinite(n) ? n : null) : null };
  });

  // Preview with today's amounts, or example amounts if nothing's ordered yet.
  const anyToday = chosen.some((c) => (todayAmounts[c.itemId] ?? 0) > 0);
  const lines: EmailLine[] = payloadItems.flatMap((p) => {
    const it = itemById.get(p.itemId);
    if (!it) return [];
    return [{ name: it.name, unit: it.unit, amount: anyToday ? (todayAmounts[p.itemId] ?? 0) : 3, supplierUnit: p.supplierUnit, unitsPer: p.unitsPer }];
  });
  const shown = buildEmail({ to, cc, subject, body }, lines, preview);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <div>
        <label className={ui.label} htmlFor="oe-name">
          Name
        </label>
        <input id="oe-name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Milk – Straus Dairy" className={ui.input} autoComplete="off" />
        <p className="mt-1.5 text-sm text-ink/55">Only shown in the app, not in the email.</p>
        <FieldError state={state} name="name" />
      </div>

      <div>
        <AddressField id="oe-to" label="To" value={to} onChange={setTo} />
        <FieldError state={state} name="to" />
        {showCc ? (
          <div className="mt-4">
            <AddressField id="oe-cc" label="CC" value={cc} onChange={setCc} />
            <FieldError state={state} name="cc" />
          </div>
        ) : (
          <button type="button" onClick={() => setShowCc(true)} className="mt-2 h-9 text-sm font-semibold text-[#7a6535]">
            + Add CC
          </button>
        )}
      </div>

      <div>
        <span className={ui.label}>Items</span>
        <p className="mb-3 text-sm text-ink/55">Today&apos;s order amounts for these items fill in the item list. Items with nothing to order are left out.</p>
        <ul className="flex flex-col gap-2">
          {chosen.map((c, idx) => {
            const it = itemById.get(c.itemId);
            if (!it) return null;
            const today = todayAmounts[c.itemId] ?? 0;
            const conv = payloadItems[idx];
            return (
              <li key={c.itemId} className="rounded-2xl bg-white p-3 ring-1 ring-ink/15">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{it.name}</p>
                    <p className="text-sm text-ink/55">
                      Counted in {it.unit}
                      {today > 0 && (
                        <>
                          {" "}
                          · today: {formatQty(today)} {it.unit}
                          {conv.supplierUnit && conv.unitsPer
                            ? ` → ${formatQty(supplierAmount({ name: "", unit: it.unit, amount: today, supplierUnit: conv.supplierUnit, unitsPer: conv.unitsPer }).amount)} ${conv.supplierUnit}`
                            : ""}
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChosen((cs) => cs.filter((x) => x.itemId !== c.itemId))}
                    aria-label={`Remove ${it.name}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink/50 active:bg-cream"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
                {!c.open ? (
                  <button
                    type="button"
                    onClick={() => update(c.itemId, { open: true })}
                    className="mt-2 inline-flex h-9 items-center rounded-full px-3 text-sm font-semibold text-ink/70 ring-1 ring-ink/20 active:bg-cream"
                  >
                    Supplier units
                  </button>
                ) : (
                  <div className="mt-3 rounded-xl bg-cream/60 p-3">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-1 block text-sm font-semibold text-ink/70">Supplier unit</span>
                        <input
                          value={c.supplierUnit ?? ""}
                          onChange={(e) => update(c.itemId, { supplierUnit: e.target.value })}
                          placeholder="cases"
                          className="h-11 w-full rounded-lg bg-white px-3 text-base ring-1 ring-ink/20 outline-none focus:ring-2 focus:ring-gold"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-sm font-semibold text-ink/70 first-letter:uppercase">{it.unit} in one</span>
                        <input
                          value={c.unitsPerText}
                          onChange={(e) => update(c.itemId, { unitsPerText: e.target.value })}
                          inputMode="decimal"
                          placeholder="4"
                          className="h-11 w-full rounded-lg bg-white px-3 text-base ring-1 ring-ink/20 outline-none focus:ring-2 focus:ring-gold"
                        />
                      </label>
                    </div>
                    <p className="mt-2 text-sm text-ink/55">Amounts round up to whole {c.supplierUnit?.trim() || "supplier units"}.</p>
                    <FieldError state={state} name={`items.${idx}`} />
                    <button
                      type="button"
                      onClick={() => update(c.itemId, { open: false, supplierUnit: null, unitsPerText: "" })}
                      className="mt-1 h-9 text-sm font-semibold text-ink/55"
                    >
                      Revert to original
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <ItemPicker
          sections={sections}
          exclude={new Set(chosen.map((c) => c.itemId))}
          onAdd={(ids) => setChosen((cs) => [...cs, ...ids.map((itemId) => ({ itemId, supplierUnit: null, unitsPer: null, open: false, unitsPerText: "" }))])}
        />
        <FieldError state={state} name="items" />
      </div>

      <div>
        <label className={ui.label} htmlFor="oe-subject">
          Subject
        </label>
        <TemplateEditor id="oe-subject" label="Subject" value={subject} onChange={setSubject} tokens={["date"]} singleLine invalid={!!state.fieldErrors?.subject} />
        <FieldError state={state} name="subject" />
      </div>

      <div>
        <label className={ui.label} htmlFor="oe-body">
          Message
        </label>
        <TemplateEditor id="oe-body" label="Message" value={body} onChange={setBody} tokens={["items", "date", "sender"]} invalid={!!state.fieldErrors?.body} />
        {!body.includes("{items}") && <p className="mt-1.5 text-sm font-medium text-[#7a6535]">Tip: add the Item list so the amounts go in the email.</p>}
        <FieldError state={state} name="body" />
      </div>

      <div>
        <span className={ui.label}>Preview{anyToday ? " with today's amounts" : " (example amounts)"}</span>
        <div className="rounded-2xl bg-cream/60 p-4 text-sm ring-1 ring-ink/10">
          <p className="text-ink/55">
            To: <span className="text-ink">{to.join(", ") || "—"}</span>
            {cc.length > 0 && (
              <>
                <br />
                CC: <span className="text-ink">{cc.join(", ")}</span>
              </>
            )}
          </p>
          <p className="mt-1 font-semibold">{shown.subject || "(no subject)"}</p>
          <p className="mt-3 break-words whitespace-pre-wrap">{shown.body}</p>
        </div>
      </div>

      <input type="hidden" name="to" value={JSON.stringify(to)} />
      <input type="hidden" name="cc" value={JSON.stringify(showCc ? cc : [])} />
      <input type="hidden" name="subject" value={subject} />
      <input type="hidden" name="body" value={body} />
      <input type="hidden" name="items" value={JSON.stringify(payloadItems)} />
      <FormError state={state} />
      <div className="flex items-center gap-3 border-t border-ink/10 pt-5">
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

/** Email addresses as removable chips. Enter, comma, space or leaving the box adds one. */
function AddressField({ id, label, value, onChange }: { id: string; label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    const parts = text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (parts.length === 0) return;
    const bad = parts.find((p) => !looksLikeEmail(p));
    if (bad) {
      setError(`"${bad}" isn't a valid email address`);
      return;
    }
    onChange([...value, ...parts.filter((p) => !value.includes(p))]);
    setText("");
    setError("");
  };
  return (
    <div>
      <label className={ui.label} htmlFor={id}>
        {label}
      </label>
      <div className="flex min-h-12 flex-wrap items-center gap-1.5 rounded-xl bg-white px-2 py-1.5 ring-1 ring-ink/20 focus-within:ring-2 focus-within:ring-gold">
        {value.map((v) => (
          <span key={v} className="inline-flex max-w-full items-center gap-1 rounded-full bg-cream py-1 pr-1 pl-3 text-sm font-medium">
            <span className="break-all">{v}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== v))}
              aria-label={`Remove ${v}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink/55 active:bg-sand"
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === " " || e.key === ";") {
              e.preventDefault();
              add();
            } else if (e.key === "Backspace" && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={add}
          placeholder={value.length ? "Add another" : "name@supplier.com"}
          className="h-9 min-w-40 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-ink/35"
        />
      </div>
      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}

/**
 * "+ Add items": a checklist grouped by section (items already on the email
 * are left out), with select-all per section and a search box for long lists.
 */
function ItemPicker({ sections, exclude, onAdd }: { sections: PickableSection[]; exclude: Set<string>; onAdd: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const groups = sections.map((s) => ({ ...s, items: s.items.filter((i) => !exclude.has(i.id)) })).filter((s) => s.items.length > 0);
  if (groups.length === 0) return <p className="mt-2 text-sm text-ink/55">Every item at this cafe is on this email.</p>;

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const q = query.trim().toLowerCase();
  const shown = q
    ? groups.map((g) => ({ ...g, items: g.items.filter((i) => i.name.toLowerCase().includes(q)) })).filter((g) => g.items.length > 0)
    : groups;
  const toggle = (ids: string[], on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const close = () => {
    setOpen(false);
    setPicked(new Set());
    setQuery("");
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ui.secondary} mt-3`}>
        + Add items
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-2xl bg-white ring-1 ring-ink/20">
      <div className="border-b border-ink/10 p-3">
        <p className="font-semibold">Add items</p>
        {total > 10 && (
          <div className="mt-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search items" label="Search items to add" />
          </div>
        )}
      </div>
      <div className="max-h-96 overflow-y-auto px-3 py-2">
        {shown.length === 0 && <p className="py-3 text-sm text-ink/55">No items match “{query}”.</p>}
        {shown.map((g) => {
          const ids = g.items.map((i) => i.id);
          const all = ids.every((id) => picked.has(id));
          return (
            <fieldset key={g.id} className="py-2">
              <label className="flex min-h-10 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={all}
                  onChange={(e) => toggle(ids, e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-[#23211e]"
                />
                <span className="text-xs font-semibold tracking-[0.12em] text-ink/55 uppercase">{g.name}</span>
              </label>
              <ul>
                {g.items.map((i) => (
                  <li key={i.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg pl-8 active:bg-cream">
                      <input
                        type="checkbox"
                        checked={picked.has(i.id)}
                        onChange={(e) => toggle([i.id], e.target.checked)}
                        className="h-5 w-5 shrink-0 accent-[#23211e]"
                      />
                      <span className="min-w-0 break-words">
                        {i.name} <span className="text-sm text-ink/50">({i.unit})</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          );
        })}
      </div>
      <div className="flex items-center gap-2 border-t border-ink/10 p-3">
        <button
          type="button"
          disabled={picked.size === 0}
          onClick={() => {
            // Keep the cafe's order (section, then item), not the tap order.
            onAdd(groups.flatMap((g) => g.items.map((i) => i.id)).filter((id) => picked.has(id)));
            close();
          }}
          className={ui.primary}
        >
          {picked.size === 0 ? "Add items" : `Add ${picked.size} ${picked.size === 1 ? "item" : "items"}`}
        </button>
        <button type="button" onClick={close} className="h-12 px-3 text-sm font-semibold text-ink/60">
          Cancel
        </button>
      </div>
    </div>
  );
}
