import assert from "node:assert/strict";
import { test } from "node:test";
import { adminReceivedEmail, studentBookingEmail } from "./email-templates.ts";

const booking = {
  id: 42,
  fullName: "Иван <Иванов>",
  phone: "+7 (912) 222-33-44",
  email: "ivan@example.com",
  telegramNick: "slide_user",
  comment: "Нужен шлем & перчатки",
  rejectReason: "Нет мест & нет машины",
  cancelReason: "Ученик не сможет & приедет позже",
  carLabel: "ВАЗ <2107> & А111АА777",
  sessionLabel: "1 октября · 21:00–23:00 · Дзержинский",
  occupyingCount: 2,
  capacity: 3,
  visitCount: 1,
  adminUrl: "https://ss.example/admin/bookings?id=42",
};

test("student received email asks to wait for school confirmation", () => {
  const mail = studentBookingEmail(booking, "received");
  assert.equal(mail.subject, "Заявка принята");
  assert.match(mail.text, /Заявка #42/);
  assert.match(mail.text, /Дождитесь подтверждения от школы/);
  assert.match(mail.text, /Ознакомьтесь с программой и ценами во вложении/);
  assert.match(mail.html, /Заявка #42/);
  assert.match(mail.html, /Ознакомьтесь с программой и ценами во вложении/);
  assert.match(mail.html, /ВАЗ &lt;2107&gt; &amp; А111АА777/);
  assert.doesNotMatch(mail.html, /ВАЗ <2107>/);
});

test("student approved email uses the event subject", () => {
  const mail = studentBookingEmail(booking, "approved");
  assert.equal(mail.subject, "Заявка одобрена");
  assert.match(mail.text, /ВАЗ <2107> & А111АА777/);
  assert.doesNotMatch(mail.text, /Дождитесь подтверждения от школы/);
  assert.doesNotMatch(mail.text, /Ознакомьтесь с программой и ценами во вложении/);
});

test("student rejected email includes the reject reason", () => {
  const mail = studentBookingEmail(booking, "rejected");
  assert.equal(mail.subject, "Заявка отклонена");
  assert.match(mail.text, /Причина: Нет мест & нет машины/);
  assert.match(mail.html, /Причина: Нет мест &amp; нет машины/);
  assert.doesNotMatch(mail.html, /Нет мест & нет машины/);
});

test("student cancelled email includes the cancel reason", () => {
  const mail = studentBookingEmail(booking, "cancelled");
  assert.equal(mail.subject, "Запись отменена");
  assert.match(mail.text, /Причина: Ученик не сможет & приедет позже/);
  assert.match(mail.html, /Причина: Ученик не сможет &amp; приедет позже/);
  assert.doesNotMatch(mail.html, /Ученик не сможет & приедет позже/);
});

test("student session cancelled email says the session itself is cancelled", () => {
  const mail = studentBookingEmail({ ...booking, cancelReason: null }, "session_cancelled");
  assert.equal(mail.subject, "Занятие отменено");
  assert.match(mail.text, /Занятие: 1 октября · 21:00–23:00 · Дзержинский/);
  assert.match(mail.text, /Школа отменила это занятие\. Ваша запись на него снята\./);
  assert.doesNotMatch(mail.text, /Причина:/);
});

test("admin received email includes booking contacts and admin link", () => {
  const mail = adminReceivedEmail(booking);
  assert.equal(mail.subject, "Новая заявка #42");
  assert.match(mail.text, /ФИО: Иван <Иванов>/);
  assert.match(mail.text, /Почта: ivan@example.com/);
  assert.match(mail.text, /Комментарий: Нужен шлем & перчатки/);
  assert.match(mail.text, /Мест занято: 2 из 3/);
  assert.match(mail.text, /Посетил занятий: 1/);
  assert.match(mail.text, /https:\/\/ss.example\/admin\/bookings\?id=42/);
  assert.match(mail.html, /Нужен шлем &amp; перчатки/);
});
