import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/dal";
import { buildEmail, supplierAmount } from "@/lib/order-email";
import { loadLastOrder, loadOrderEmails, loadTodayAmounts } from "@/lib/order-email-data";
import { formatQty } from "@/lib/quantity";
import { formatYmd, laDateString } from "@/lib/time";
import { ContentSpinner, LinkSpinner } from "@/components/spinner";
import { ui } from "@/components/ui";

// Order emails (admins): each set-up email with today's amounts and a Send
// email button that opens the mail app with everything filled in.

async function OrderEmails() {
  const { current, user } = await requireAdmin();
  const today = laDateString();
  const [emails, amounts] = await Promise.all([loadOrderEmails(current.cafeId), loadTodayAmounts(current.cafeId, today)]);
  const vars = { date: formatYmd(today), cafe: current.cafeName, sender: user.fullName };
  // Nothing to order today for an email: offer its last order instead.
  const lastOrders = await Promise.all(
    emails.map((e) =>
      e.items.some((i) => (amounts[i.itemId] ?? 0) > 0)
        ? null
        : loadLastOrder(current.cafeId, e.items.map((i) => i.itemId), today),
    ),
  );

  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Order emails</h1>
        <Link href="/order-emails/new" className={`${ui.primary} gap-2 whitespace-nowrap`}>
          + New
          <LinkSpinner className="text-white" />
        </Link>
      </div>

      {emails.length === 0 ? (
        <div className={`${ui.card} p-5 text-ink/70`}>
          <p className="font-semibold text-ink">No order emails yet</p>
          <p className="mt-1">
            Set up an email to a supplier once, for example your milk order. Then each day, Send email opens your mail app
            with the supplier&apos;s address, subject, message and today&apos;s amounts filled in.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {emails.map((e, idx) => {
            const last = lastOrders[idx];
            const source = last?.amounts ?? amounts;
            const lines = e.items.map((i) => ({
              name: i.item.name,
              unit: i.item.unit,
              amount: source[i.itemId] ?? 0,
              supplierUnit: i.supplierUnit,
              unitsPer: i.unitsPer === null ? null : Number(i.unitsPer),
            }));
            const built = buildEmail(e, lines, vars);
            return (
              <li key={e.id} className={`${ui.card} p-4 sm:p-5`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold break-words">{e.name}</h2>
                    <p className="text-sm break-words text-ink/55">
                      to {e.to.join(", ")}
                      {e.cc.length > 0 && ` · cc ${e.cc.join(", ")}`}
                    </p>
                  </div>
                  <Link href={`/order-emails/${e.id}`} className={`${ui.secondary} shrink-0 gap-2`}>
                    Edit
                    <LinkSpinner />
                  </Link>
                </div>

                {last && (
                  <p className="mt-3 rounded-xl bg-cream/70 px-3 py-2 text-sm text-ink/70">
                    Nothing to order today. Showing the last order, from <span className="font-semibold">{formatYmd(last.date)}</span>.
                  </p>
                )}

                <ul className="mt-3 divide-y divide-ink/10 border-y border-ink/10 text-sm">
                  {lines.map((l, k) => {
                    const s = supplierAmount(l);
                    return (
                      <li key={k} className="flex items-baseline justify-between gap-3 py-2">
                        <span className={`min-w-0 break-words ${l.amount > 0 ? "" : "text-ink/45"}`}>{l.name}</span>
                        <span className={`shrink-0 tabular-nums ${l.amount > 0 ? "font-semibold" : "text-ink/45"}`}>
                          {l.amount > 0 ? `${formatQty(s.amount)} ${s.unit}` : last ? "none" : "nothing today"}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {built.hasItems ? (
                    <a href={built.href} className={`${ui.primary} gap-2`}>
                      <MailIcon />
                      {last ? "Send last order" : "Send email"}
                    </a>
                  ) : (
                    <>
                      <span className={`${ui.primary} cursor-not-allowed gap-2 opacity-40`} aria-disabled="true">
                        <MailIcon />
                        Send email
                      </span>
                      <span className="text-sm text-ink/55">Nothing to order today, and nothing ordered before.</span>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-sm text-ink/55">
        Send email opens your phone or computer&apos;s mail app with everything filled in, so you can check it and press
        send. Amounts come from today&apos;s submitted counts. If there&apos;s nothing to order today, the last order is
        shown instead.
      </p>
    </>
  );
}

function MailIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="2" />
      <path d="M4 7l8 6 8-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function OrderEmailsPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 pt-5 pb-16">
      <Suspense fallback={<ContentSpinner />}>
        <OrderEmails />
      </Suspense>
    </section>
  );
}
