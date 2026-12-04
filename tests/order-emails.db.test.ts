// Order email actions against the real database.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let cookieValue: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "kaizen_session" && cookieValue ? { name, value: cookieValue } : undefined),
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));
class Redirect extends Error {
  constructor(public to: string) {
    super(`redirect ${to}`);
  }
}
class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new NotFound("not found");
  },
}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));

const { prisma } = await import("@/lib/db");
const { signSession } = await import("@/lib/auth/token");
const actions = await import("@/app/(app)/order-emails/actions");
const { loadLastOrder } = await import("@/lib/order-email-data");

const tag = `test-oe-${Date.now()}`;
const ids = { A: "", B: "", admin: "", emp: "", milk: "", oat: "", itemB: "" };
let pinSeq = Math.floor(Math.random() * 900000) + 5000000;
const as = async (userId: string, cafeId: string) => {
  cookieValue = await signSession({ userId, cafeId });
};
async function run<T>(fn: () => Promise<T>) {
  try {
    return { result: await fn(), redirect: null as string | null, notFound: false };
  } catch (e) {
    if (e instanceof Redirect) return { result: undefined, redirect: e.to, notFound: false };
    if (e instanceof NotFound) return { result: undefined, redirect: null, notFound: true };
    throw e;
  }
}
const form = (o: Partial<Record<"name" | "subject" | "body", string>> & { to?: string[]; cc?: string[]; items?: unknown[] } = {}) => {
  const f = new FormData();
  f.set("name", o.name ?? "Milk – Straus");
  f.set("to", JSON.stringify(o.to ?? ["orders@straus.test"]));
  f.set("cc", JSON.stringify(o.cc ?? []));
  f.set("subject", o.subject ?? "{cafe} milk – {date}");
  f.set("body", o.body ?? "Hi,\n\n{items}\n\n{sender}");
  f.set("items", JSON.stringify(o.items ?? [{ itemId: ids.milk, supplierUnit: "cases", unitsPer: 4 }, { itemId: ids.oat, supplierUnit: null, unitsPer: null }]));
  return f;
};

beforeAll(async () => {
  const [a, b] = await Promise.all(["A", "B"].map((n) => prisma.cafe.create({ data: { name: `${tag}-${n}` } })));
  Object.assign(ids, { A: a.id, B: b.id });
  ids.admin = (await prisma.user.create({ data: { firstName: `${tag}-admin`, lastName: "T", pin: String(pinSeq++), cafes: { create: { cafeId: a.id, role: "ADMIN" } } } })).id;
  ids.emp = (await prisma.user.create({ data: { firstName: `${tag}-emp`, lastName: "T", pin: String(pinSeq++), cafes: { create: { cafeId: a.id, role: "EMPLOYEE" } } } })).id;
  const sa = await prisma.section.create({ data: { cafeId: a.id, name: "Dairy" } });
  const sb = await prisma.section.create({ data: { cafeId: b.id, name: "Dairy" } });
  ids.milk = (await prisma.item.create({ data: { sectionId: sa.id, name: "Whole milk", unit: "gallons" } })).id;
  ids.oat = (await prisma.item.create({ data: { sectionId: sa.id, name: "Oat milk", unit: "cartons" } })).id;
  ids.itemB = (await prisma.item.create({ data: { sectionId: sb.id, name: "B milk", unit: "gallons" } })).id;
});

afterAll(async () => {
  const cafeIds = [ids.A, ids.B];
  await prisma.orderEmail.deleteMany({ where: { cafeId: { in: cafeIds } } });
  await prisma.submission.deleteMany({ where: { cafeId: { in: cafeIds } } });
  await prisma.item.deleteMany({ where: { section: { cafeId: { in: cafeIds } } } });
  await prisma.section.deleteMany({ where: { cafeId: { in: cafeIds } } });
  await prisma.userCafe.deleteMany({ where: { cafeId: { in: cafeIds } } });
  await prisma.user.deleteMany({ where: { firstName: { startsWith: tag } } });
  await prisma.cafe.deleteMany({ where: { id: { in: cafeIds } } });
  await prisma.$disconnect();
});

describe("order emails (admins)", () => {
  let id = "";
  it("creates an email with recipients, items and supplier units", async () => {
    await as(ids.admin, ids.A);
    const r = await run(() => actions.createOrderEmail({}, form({ cc: ["Boss@Kaizen.test"] })));
    expect(r.redirect).toBe("/order-emails");
    const e = await prisma.orderEmail.findFirstOrThrow({ where: { cafeId: ids.A }, include: { items: { orderBy: { sortOrder: "asc" } } } });
    id = e.id;
    expect(e.cc).toEqual(["boss@kaizen.test"]);
    expect(e.items.map((i) => [i.itemId, i.supplierUnit, i.unitsPer === null ? null : Number(i.unitsPer)])).toEqual([
      [ids.milk, "cases", 4],
      [ids.oat, null, null],
    ]);
  });

  it("edits it, replacing the items", async () => {
    const r = await run(() => actions.updateOrderEmail(id, {}, form({ name: "Milk – new", items: [{ itemId: ids.oat, supplierUnit: null, unitsPer: null }] })));
    expect(r.redirect).toBe("/order-emails");
    const e = await prisma.orderEmail.findUniqueOrThrow({ where: { id }, include: { items: true } });
    expect(e.name).toBe("Milk – new");
    expect(e.items.map((i) => i.itemId)).toEqual([ids.oat]);
  });

  it("rejects bad input and items from another cafe", async () => {
    let r = await run(() => actions.createOrderEmail({}, form({ to: ["not-an-email"] })));
    expect(r.result?.fieldErrors?.to).toBeTruthy();
    r = await run(() => actions.createOrderEmail({}, form({ items: [] })));
    expect(r.result?.fieldErrors?.items).toBeTruthy();
    r = await run(() => actions.createOrderEmail({}, form({ items: [{ itemId: ids.milk, supplierUnit: "cases", unitsPer: null }] })));
    expect(r.result?.fieldErrors?.["items.0"]).toBeTruthy();
    r = await run(() => actions.createOrderEmail({}, form({ items: [{ itemId: ids.itemB, supplierUnit: null, unitsPer: null }] })));
    expect(r.result?.fieldErrors?.items).toMatch(/isn't at this cafe/);
    expect(await prisma.orderEmail.count({ where: { cafeId: ids.A } })).toBe(1);
  });

  it("can't touch another cafe's email", async () => {
    const other = await prisma.orderEmail.create({ data: { cafeId: ids.B, name: "B", to: ["x@y.test"], subject: "s", body: "b" } });
    expect((await run(() => actions.updateOrderEmail(other.id, {}, form()))).notFound).toBe(true);
    expect((await run(() => actions.deleteOrderEmail(other.id))).notFound).toBe(true);
    expect(await prisma.orderEmail.findUnique({ where: { id: other.id } })).not.toBeNull();
  });

  it("employees can't manage order emails", async () => {
    await as(ids.emp, ids.A);
    expect((await run(() => actions.createOrderEmail({}, form()))).redirect).toBe("/inventory");
    expect((await run(() => actions.deleteOrderEmail(id))).redirect).toBe("/inventory");
    await as(ids.admin, ids.A);
  });

  it("deletes it", async () => {
    expect((await run(() => actions.deleteOrderEmail(id))).redirect).toBe("/order-emails");
    expect(await prisma.orderEmail.findUnique({ where: { id } })).toBeNull();
  });
});

describe("last order (when nothing to order today)", () => {
  const sub = (date: string, at: string, lines: [string, number][]) =>
    prisma.submission.create({
      data: {
        cafeId: ids.A,
        userId: ids.admin,
        businessDate: new Date(date),
        submittedAt: new Date(at),
        lines: { create: lines.map(([itemId, n]) => ({ itemId, currentCount: 0, autoOrder: n, finalOrder: n })) },
      },
    });

  it("finds the most recent earlier day with something to order, with that day's final amounts", async () => {
    expect(await loadLastOrder(ids.A, [ids.milk, ids.oat], "2026-11-10")).toBeNull();
    await sub("2026-11-01", "2026-11-01T17:00:00Z", [[ids.milk, 4], [ids.oat, 1]]);
    await sub("2026-11-03", "2026-11-03T17:00:00Z", [[ids.milk, 6]]);
    // Nov 5: ordered, then a later count the same day brought it back to 0.
    await sub("2026-11-05", "2026-11-05T17:00:00Z", [[ids.milk, 2]]);
    await sub("2026-11-05", "2026-11-05T19:00:00Z", [[ids.milk, 0]]);
    expect(await loadLastOrder(ids.A, [ids.milk, ids.oat], "2026-11-10")).toEqual({ date: "2026-11-03", amounts: { [ids.milk]: 6 } });
    // Only days before the given date count.
    expect(await loadLastOrder(ids.A, [ids.milk, ids.oat], "2026-11-03")).toEqual({ date: "2026-11-01", amounts: { [ids.milk]: 4, [ids.oat]: 1 } });
    // Only this email's items.
    expect(await loadLastOrder(ids.A, [ids.oat], "2026-11-10")).toEqual({ date: "2026-11-01", amounts: { [ids.oat]: 1 } });
  });
});
