import assert from "node:assert/strict";
import { test } from "node:test";
import { schoolInboxStaffText } from "./school-inbox-format.ts";

test("staff text labels the client and keeps the message on its own line", () => {
  assert.equal(
    schoolInboxStaffText(
      {
        firstName: "Мой Номер Корпоративный Qiwi",
        username: "test_sli_app",
        phone: "79853838291",
      },
      "тест",
    ),
    [
      "Сообщение клиента",
      "Имя: Мой Номер Корпоративный Qiwi",
      "Ник: @test_sli_app",
      "Телефон: +7 (985) 383-82-91",
      "",
      "тест",
    ].join("\n"),
  );
});

test("staff text omits missing nick and phone and falls back to Клиент", () => {
  assert.equal(
    schoolInboxStaffText({ firstName: "Анна" }, "Когда занятие?"),
    ["Сообщение клиента", "Имя: Анна", "", "Когда занятие?"].join("\n"),
  );
  assert.equal(schoolInboxStaffText({}, "  "), ["Сообщение клиента", "Имя: Клиент"].join("\n"));
  assert.equal(schoolInboxStaffText({}), ["Сообщение клиента", "Имя: Клиент"].join("\n"));
});
