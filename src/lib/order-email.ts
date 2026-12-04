// Order emails: templates, supplier units, and the mailto: link that opens
// the person's mail app. Pure, so it's shared by the editor preview, the
// Order emails page, and tests.
import { z } from "zod";
import { formatQty } from "./quantity";

/** Placeholders an admin can drop into the subject or message. */
export const TOKENS = {
  items: "Item list",
  date: "Date",
  cafe: "Cafe",
  sender: "Your name",
} as const;
export type Token = keyof typeof TOKENS;
export const TOKEN_RE = /\{(items|date|cafe|sender)\}/g;

export const DEFAULT_SUBJECT = "{cafe} order – {date}";
export const DEFAULT_BODY = "Hi,\n\nPlease send the following for {cafe}:\n\n{items}\n\nThank you,\n{sender}";

export type EmailLine = {
  name: string;
  /** Our unit, e.g. "gallons". */
  unit: string;
  /** Today's order in our units. */
  amount: number;
  supplierUnit: string | null;
  /** Our units per supplier unit, e.g. 4 gallons per case. */
  unitsPer: number | null;
};

/** The amount and unit as the supplier wants it. Supplier units always round up. */
export function supplierAmount(l: EmailLine): { amount: number; unit: string } {
  if (l.supplierUnit && l.unitsPer && l.unitsPer > 0) {
    // Tolerate float noise (e.g. 0.30000000000000004) before rounding up.
    return { amount: Math.ceil(Number((l.amount / l.unitsPer).toFixed(6))), unit: l.supplierUnit };
  }
  return { amount: l.amount, unit: l.unit };
}

/** One line per item with something to order, e.g. "Whole milk – 2 cases". */
export function itemListText(lines: EmailLine[]): string {
  return lines
    .filter((l) => l.amount > 0)
    .map((l) => {
      const s = supplierAmount(l);
      return `${l.name} – ${formatQty(s.amount)} ${s.unit}`.trim();
    })
    .join("\n");
}

export function fillTemplate(template: string, vars: Record<Token, string>): string {
  return template.replace(TOKEN_RE, (_, t: Token) => vars[t]);
}

/** A mailto: link. Mail apps expect CRLF line breaks and %20 for spaces. */
export function mailtoLink(e: { to: string[]; cc: string[]; subject: string; body: string }): string {
  const params = [
    e.cc.length ? `cc=${encodeURIComponent(e.cc.join(","))}` : "",
    `subject=${encodeURIComponent(e.subject)}`,
    `body=${encodeURIComponent(e.body.replace(/\r?\n/g, "\r\n"))}`,
  ].filter(Boolean);
  return `mailto:${e.to.map(encodeURIComponent).join(",")}?${params.join("&")}`;
}

/** Everything needed to open one order email. */
export function buildEmail(
  email: { to: string[]; cc: string[]; subject: string; body: string },
  lines: EmailLine[],
  vars: { date: string; cafe: string; sender: string },
) {
  const all = { ...vars, items: itemListText(lines) };
  const subject = fillTemplate(email.subject, { ...all, items: "" }).replace(/\s+/g, " ").trim();
  const body = fillTemplate(email.body, all);
  return { subject, body, href: mailtoLink({ to: email.to, cc: email.cc, subject, body }), hasItems: all.items !== "" };
}

// ---------------------------------------------------------------- Validation

const emailAddress = z.string().trim().toLowerCase().email("Not a valid email address");

export const orderEmailSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60, "Name must be 60 characters or fewer"),
  to: z.array(emailAddress).min(1, "Add at least one email address").max(10, "Up to 10 addresses"),
  cc: z.array(emailAddress).max(10, "Up to 10 addresses"),
  subject: z.string().trim().min(1, "Subject is required").max(200, "Subject must be 200 characters or fewer"),
  body: z.string().max(5000, "Message must be 5,000 characters or fewer").refine((b) => b.trim().length > 0, "Message is required"),
  items: z
    .array(
      z
        .object({
          itemId: z.string().min(1).max(64),
          supplierUnit: z.string().trim().max(30).nullable(),
          unitsPer: z.number().finite().positive("Must be more than 0").max(100000).nullable(),
        })
        .refine((i) => (i.supplierUnit ? i.unitsPer !== null : true), { message: "Enter how many are in one", path: ["unitsPer"] })
        .transform((i) => (i.supplierUnit ? i : { ...i, supplierUnit: null, unitsPer: null })),
    )
    .min(1, "Add at least one item")
    .max(200),
});
export type OrderEmailInput = z.infer<typeof orderEmailSchema>;
