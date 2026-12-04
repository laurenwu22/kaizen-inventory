import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { prisma } from "@/lib/db";
import { loadPickableSections, loadTodayAmounts } from "@/lib/order-email-data";
import { formatYmd, laDateString } from "@/lib/time";
import { BackLink, Card } from "@/components/admin/admin-chrome";
import { DeleteButton } from "@/components/admin/delete-button";
import { OrderEmailForm } from "@/components/order-emails/order-email-form";
import { ContentSpinner } from "@/components/spinner";
import { deleteOrderEmail, updateOrderEmail } from "../actions";

async function EditOrderEmail({ params }: { params: Promise<{ id: string }> }) {
  const { current, user } = await requireAdmin();
  const { id } = await params;
  const email = await prisma.orderEmail.findFirst({
    where: { id, cafeId: current.cafeId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!email) notFound();
  const today = laDateString();
  const [sections, amounts] = await Promise.all([loadPickableSections(current.cafeId), loadTodayAmounts(current.cafeId, today)]);
  return (
    <>
      <BackLink href="/order-emails">Order emails</BackLink>
      <h1 className="mb-5 text-2xl font-bold tracking-tight break-words">{email.name}</h1>
      <Card>
        <OrderEmailForm
          action={updateOrderEmail.bind(null, email.id)}
          sections={sections}
          initial={{
            name: email.name,
            to: email.to,
            cc: email.cc,
            subject: email.subject,
            body: email.body,
            items: email.items.map((i) => ({ itemId: i.itemId, supplierUnit: i.supplierUnit, unitsPer: i.unitsPer === null ? null : Number(i.unitsPer) })),
          }}
          todayAmounts={amounts}
          preview={{ date: formatYmd(today), cafe: current.cafeName, sender: user.fullName }}
          submitLabel="Save changes"
        />
      </Card>
      <div className="mt-6">
        <DeleteButton action={deleteOrderEmail.bind(null, email.id)} name={email.name} label="Delete order email" />
      </div>
    </>
  );
}

export default function EditOrderEmailPage(props: PageProps<"/order-emails/[id]">) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 pt-5 pb-16">
      <Suspense fallback={<ContentSpinner />}>
        <EditOrderEmail params={props.params} />
      </Suspense>
    </section>
  );
}
