"use server";

// Order emails (admins of the selected cafe; managers are admins everywhere).
// Every lookup is scoped to the selected cafe: an email or item from another
// cafe is treated as not found.
import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/dal";
import { orderEmailSchema, type OrderEmailInput } from "@/lib/order-email";
import type { FormState } from "@/lib/admin/validation";

function parse(fd: FormData): { data: OrderEmailInput } | { state: FormState } {
  let raw: unknown;
  try {
    raw = {
      name: String(fd.get("name") ?? ""),
      to: JSON.parse(String(fd.get("to") ?? "[]")),
      cc: JSON.parse(String(fd.get("cc") ?? "[]")),
      subject: String(fd.get("subject") ?? ""),
      body: String(fd.get("body") ?? ""),
      items: JSON.parse(String(fd.get("items") ?? "[]")),
    };
  } catch {
    return { state: { error: "The form couldn't be read. Try again." } };
  }
  const r = orderEmailSchema.safeParse(raw);
  if (r.success) return { data: r.data };
  const fieldErrors: Record<string, string> = {};
  for (const i of r.error.issues) {
    const key = i.path[0] === "items" && i.path.length > 2 ? `items.${String(i.path[1])}` : String(i.path[0]);
    fieldErrors[key] ??= i.message;
  }
  return { state: { fieldErrors } };
}

async function checkItems(cafeId: string, items: OrderEmailInput["items"]): Promise<FormState | null> {
  const ids = [...new Set(items.map((i) => i.itemId))];
  if (ids.length !== items.length) return { fieldErrors: { items: "An item is listed twice." } };
  const found = await prisma.item.count({ where: { id: { in: ids }, section: { cafeId } } });
  return found === ids.length ? null : { fieldErrors: { items: "One of those items isn't at this cafe anymore. Refresh and try again." } };
}

const itemRows = (items: OrderEmailInput["items"]) =>
  items.map((i, sortOrder) => ({ itemId: i.itemId, sortOrder, supplierUnit: i.supplierUnit, unitsPer: i.unitsPer }));

export async function createOrderEmail(_prev: FormState, fd: FormData): Promise<FormState> {
  const { current } = await requireAdmin();
  const p = parse(fd);
  if ("state" in p) return p.state;
  const bad = await checkItems(current.cafeId, p.data.items);
  if (bad) return bad;
  const last = await prisma.orderEmail.aggregate({ where: { cafeId: current.cafeId }, _max: { sortOrder: true } });
  await prisma.orderEmail.create({
    data: {
      cafeId: current.cafeId,
      name: p.data.name,
      to: p.data.to,
      cc: p.data.cc,
      subject: p.data.subject,
      body: p.data.body,
      sortOrder: (last._max.sortOrder ?? -1) + 1,
      items: { create: itemRows(p.data.items) },
    },
  });
  redirect("/order-emails");
}

export async function updateOrderEmail(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const { current } = await requireAdmin();
  const email = await prisma.orderEmail.findFirst({ where: { id, cafeId: current.cafeId } });
  if (!email) notFound();
  const p = parse(fd);
  if ("state" in p) return p.state;
  const bad = await checkItems(current.cafeId, p.data.items);
  if (bad) return bad;
  await prisma.$transaction([
    prisma.orderEmailItem.deleteMany({ where: { orderEmailId: id } }),
    prisma.orderEmail.update({
      where: { id },
      data: {
        name: p.data.name,
        to: p.data.to,
        cc: p.data.cc,
        subject: p.data.subject,
        body: p.data.body,
        items: { create: itemRows(p.data.items) },
      },
    }),
  ]);
  redirect("/order-emails");
}

export async function deleteOrderEmail(id: string): Promise<FormState> {
  const { current } = await requireAdmin();
  const r = await prisma.orderEmail.deleteMany({ where: { id, cafeId: current.cafeId } });
  if (r.count === 0) notFound();
  refresh();
  redirect("/order-emails");
}
