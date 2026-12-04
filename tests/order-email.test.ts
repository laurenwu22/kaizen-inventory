import { describe, expect, it } from "vitest";
import { buildEmail, itemListText, mailtoLink, orderEmailSchema, supplierAmount } from "@/lib/order-email";

const milk = { name: "Whole milk", unit: "gallons", amount: 6, supplierUnit: "cases", unitsPer: 4 };
const oat = { name: "Oat milk", unit: "cartons", amount: 2, supplierUnit: null, unitsPer: null };
const cream = { name: "Heavy cream", unit: "quarts", amount: 0, supplierUnit: null, unitsPer: null };

describe("supplier units", () => {
  it("converts and always rounds up", () => {
    expect(supplierAmount(milk)).toEqual({ amount: 2, unit: "cases" }); // 6 / 4 = 1.5 -> 2
    expect(supplierAmount({ ...milk, amount: 8 })).toEqual({ amount: 2, unit: "cases" });
    expect(supplierAmount({ ...milk, amount: 0.3, unitsPer: 0.1 })).toEqual({ amount: 3, unit: "cases" });
    expect(supplierAmount(oat)).toEqual({ amount: 2, unit: "cartons" });
  });
});

describe("the email", () => {
  it("lists only items with something to order", () => {
    expect(itemListText([milk, oat, cream])).toBe("• Whole milk – 2 cases\n• Oat milk – 2 cartons");
  });

  it("fills placeholders in the subject and message", () => {
    const e = buildEmail(
      { to: ["orders@straus.com"], cc: ["boss@kaizen.com"], subject: "{cafe} milk – {date}", body: "Hi,\n\n{items}\n\nThanks,\n{sender}" },
      [milk, oat, cream],
      { date: "Fri, Dec 4, 2026", cafe: "Luma", sender: "Ana Lopez" },
    );
    expect(e.subject).toBe("Luma milk – Fri, Dec 4, 2026");
    expect(e.body).toBe("Hi,\n\n• Whole milk – 2 cases\n• Oat milk – 2 cartons\n\nThanks,\nAna Lopez");
    expect(e.hasItems).toBe(true);
    expect(e.href.startsWith("mailto:orders%40straus.com?cc=boss%40kaizen.com&subject=Luma%20milk")).toBe(true);
    expect(e.href).toContain("%E2%80%A2%20Whole%20milk%20%E2%80%93%202%20cases%0D%0A%E2%80%A2%20Oat%20milk");
  });

  it("knows when there's nothing to order", () => {
    expect(buildEmail({ to: ["a@b.co"], cc: [], subject: "x", body: "{items}" }, [cream], { date: "", cafe: "", sender: "" }).hasItems).toBe(false);
  });

  it("joins several recipients", () => {
    expect(mailtoLink({ to: ["a@b.co", "c@d.co"], cc: [], subject: "s", body: "b" })).toBe("mailto:a%40b.co,c%40d.co?subject=s&body=b");
  });
});

describe("validation", () => {
  const ok = { name: "Milk", to: ["Orders@Straus.com"], cc: [], subject: "s", body: "b", items: [{ itemId: "i1", supplierUnit: null, unitsPer: null }] };
  it("accepts a valid email and lowercases addresses", () => {
    expect(orderEmailSchema.parse(ok).to).toEqual(["orders@straus.com"]);
  });
  it("rejects bad addresses, no recipients, no items, and half-set supplier units", () => {
    expect(orderEmailSchema.safeParse({ ...ok, to: ["nope"] }).success).toBe(false);
    expect(orderEmailSchema.safeParse({ ...ok, to: [] }).success).toBe(false);
    expect(orderEmailSchema.safeParse({ ...ok, items: [] }).success).toBe(false);
    expect(orderEmailSchema.safeParse({ ...ok, items: [{ itemId: "i1", supplierUnit: "cases", unitsPer: null }] }).success).toBe(false);
    expect(orderEmailSchema.parse({ ...ok, items: [{ itemId: "i1", supplierUnit: "", unitsPer: 4 }] }).items[0]).toEqual({ itemId: "i1", supplierUnit: null, unitsPer: null });
  });
});
