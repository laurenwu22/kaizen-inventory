// Order email data for the selected cafe.
import "server-only";
import { prisma } from "@/lib/db";
import { byPosition } from "@/lib/quantity";
import { loadLatestEntries } from "@/lib/combined-data";
import { dateOnly, dateOnlyString } from "@/lib/time";
import type { PickableSection } from "@/components/order-emails/order-email-form";

/** Today's order per item (latest submission wins), in our units. */
export async function loadTodayAmounts(cafeId: string, ymd: string): Promise<Record<string, number>> {
  const entries = await loadLatestEntries(cafeId, ymd);
  return Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, e.finalOrder]));
}

/** Active sections and items, in admin order, for the item picker. */
export async function loadPickableSections(cafeId: string): Promise<PickableSection[]> {
  const sections = await prisma.section.findMany({
    where: { cafeId, active: true },
    include: { items: { where: { active: true }, select: { id: true, name: true, unit: true, sortOrder: true } } },
  });
  return sections
    .sort(byPosition)
    .map((s) => ({ id: s.id, name: s.name, items: s.items.sort(byPosition).map(({ id, name, unit }) => ({ id, name, unit })) }))
    .filter((s) => s.items.length > 0);
}

export async function loadOrderEmails(cafeId: string) {
  return prisma.orderEmail.findMany({
    where: { cafeId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        include: { item: { select: { name: true, unit: true } } },
      },
    },
  });
}

/**
 * The most recent earlier day (before `beforeYmd`) when any of these items had
 * something to order, with that day's amounts (latest submission wins), or
 * null if they've never been ordered. Used when there's nothing to order today.
 */
export async function loadLastOrder(
  cafeId: string,
  itemIds: string[],
  beforeYmd: string,
): Promise<{ date: string; amounts: Record<string, number> } | null> {
  if (itemIds.length === 0) return null;
  const days = await prisma.submission.findMany({
    where: {
      cafeId,
      businessDate: { lt: dateOnly(beforeYmd) },
      lines: { some: { itemId: { in: itemIds }, finalOrder: { gt: 0 } } },
    },
    distinct: ["businessDate"],
    orderBy: { businessDate: "desc" },
    select: { businessDate: true },
    take: 5,
  });
  // A later count the same day can bring an item back to 0, so check the
  // day's final amounts and fall back to the day before if they're all 0.
  for (const d of days) {
    const date = dateOnlyString(d.businessDate);
    const entries = await loadLatestEntries(cafeId, date);
    const amounts = Object.fromEntries(itemIds.flatMap((id) => ((entries[id]?.finalOrder ?? 0) > 0 ? [[id, entries[id].finalOrder]] : [])));
    if (Object.keys(amounts).length > 0) return { date, amounts };
  }
  return null;
}
