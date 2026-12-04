import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/dal";
import { DEFAULT_BODY, DEFAULT_SUBJECT } from "@/lib/order-email";
import { loadPickableSections, loadTodayAmounts } from "@/lib/order-email-data";
import { formatYmd, laDateString } from "@/lib/time";
import { BackLink, Card } from "@/components/admin/admin-chrome";
import { OrderEmailForm } from "@/components/order-emails/order-email-form";
import { ContentSpinner } from "@/components/spinner";
import { createOrderEmail } from "../actions";

async function NewOrderEmail() {
  const { current, user } = await requireAdmin();
  const today = laDateString();
  const [sections, amounts] = await Promise.all([loadPickableSections(current.cafeId), loadTodayAmounts(current.cafeId, today)]);
  return (
    <>
      <BackLink href="/order-emails">Order emails</BackLink>
      <h1 className="mb-5 text-2xl font-bold tracking-tight">New order email</h1>
      <Card>
        <OrderEmailForm
          action={createOrderEmail}
          sections={sections}
          initial={{ name: "", to: [], cc: [], subject: DEFAULT_SUBJECT, body: DEFAULT_BODY, items: [] }}
          todayAmounts={amounts}
          preview={{ date: formatYmd(today), cafe: current.cafeName, sender: user.fullName }}
          submitLabel="Save order email"
        />
      </Card>
    </>
  );
}

export default function NewOrderEmailPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 pt-5 pb-16">
      <Suspense fallback={<ContentSpinner />}>
        <NewOrderEmail />
      </Suspense>
    </section>
  );
}
