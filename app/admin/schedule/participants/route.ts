import { getAdminSession } from "@/lib/auth";
import { listBookings } from "@/lib/booking/bookings";
import {
  buildParticipantsDocx,
  participantRows,
  participantsFileName,
} from "@/lib/booking/participants-docx";

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return new Response("Нужна авторизация", { status: 401 });
  }

  const sessionId = Number(new URL(request.url).searchParams.get("session"));
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return new Response("Занятие не найдено", { status: 404 });
  }

  const bookings = await listBookings({ sessionIds: [sessionId] });
  const rows = participantRows(bookings);
  const first = bookings[0];
  if (!first || rows.length === 0) {
    return new Response("Участников нет", { status: 404 });
  }

  const file = buildParticipantsDocx(
    {
      date: first.date,
      startTime: first.startTime,
      endTime: first.endTime,
      venue: first.venue,
    },
    rows,
  );

  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${participantsFileName({
        id: sessionId,
        date: first.date,
        venue: first.venue,
      })}"`,
    },
  });
}
