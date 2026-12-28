import { Suspense } from "react";
import { redirect } from "next/navigation";

function parseSessionId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function BookingRedirect({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const sessionId = parseSessionId(params.session);
  redirect(sessionId ? `/?book=1&session=${sessionId}` : "/?book=1");
  return null;
}

export default function BookingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense fallback={<p>Открываем запись…</p>}>
      <BookingRedirect searchParams={searchParams} />
    </Suspense>
  );
}
