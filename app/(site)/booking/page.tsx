import { redirect } from "next/navigation";

function parseSessionId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export default async function BookingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const sessionId = parseSessionId(params.session);
  redirect(sessionId ? `/?book=1&session=${sessionId}` : "/?book=1");
}
