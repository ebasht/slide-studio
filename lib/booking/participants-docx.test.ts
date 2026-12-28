import assert from "node:assert/strict";
import { test } from "node:test";
import type { AdminBooking } from "./bookings.ts";
import { buildParticipantsDocx, participantRows, participantsDocumentXml } from "./participants-docx.ts";

function booking(partial: Partial<AdminBooking> & Pick<AdminBooking, "fullName" | "status" | "carMode">): AdminBooking {
  return {
    id: 1,
    source: "site",
    comment: null,
    rejectReason: null,
    cancelReason: null,
    ownMake: null,
    ownModel: null,
    ownPlate: null,
    fleetCarId: null,
    fleetCarName: null,
    fleetCarPlate: null,
    studentId: 1,
    phone: "+79000000000",
    email: "a@b.c",
    telegramNick: "nick",
    sessionId: 1,
    venue: "dmitrov",
    date: "2026-12-28",
    startTime: "10:00",
    endTime: "15:00",
    sessionStatus: "open",
    events: [],
    failedNotifications: [],
    ...partial,
  };
}

test("participantRows keeps occupying bookings and car fields", () => {
  const rows = participantRows([
    booking({
      fullName: "Яна Янина",
      status: "confirmed",
      carMode: "own",
      ownMake: "Porsche",
      ownModel: "Cayman",
      ownPlate: "А111АА777",
    }),
    booking({
      fullName: "Иван Иванов",
      status: "pending",
      carMode: "rental",
      fleetCarName: "Toyota GT86",
      fleetCarPlate: "Е867ВМ777",
    }),
    booking({
      fullName: "Отклонённый",
      status: "rejected",
      carMode: "own",
      ownMake: "ВАЗ",
      ownPlate: "В222ВВ777",
    }),
  ]);

  assert.deepEqual(rows, [
    { fullName: "Иван Иванов", car: "Toyota GT86", plate: "Е867ВМ777" },
    { fullName: "Яна Янина", car: "Porsche Cayman", plate: "А111АА777" },
  ]);
});

test("participants docx contains the session title and participant cells", () => {
  const session = {
    date: "2026-12-28",
    startTime: "10:00",
    endTime: "15:00",
    venue: "dmitrov" as const,
  };
  const rows = [{ fullName: "Иван Иванов", car: "ВАЗ 2107", plate: "А111АА777" }];
  const xml = participantsDocumentXml(session, rows);
  assert.match(xml, /Иван Иванов/);
  assert.match(xml, /ВАЗ 2107/);
  assert.match(xml, /А111АА777/);
  assert.match(xml, /Марка и модель/);
  assert.match(xml, /<w:tblGrid>/);
  assert.match(xml, /w:tblLayout w:type="fixed"/);

  const file = buildParticipantsDocx(session, rows);
  assert.equal(file[0], 0x50);
  assert.equal(file[1], 0x4b);
  const text = new TextDecoder().decode(file);
  assert.match(text, /word\/document.xml/);
  assert.match(text, /Иван Иванов/);
});
