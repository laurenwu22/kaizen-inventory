// Order email data for the selected cafe.
import "server-only";
import { prisma } from "@/lib/db";
import { byPosition } from "@/lib/quantity";
import { loadLatestEntries } from "@/lib/combined-data";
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
