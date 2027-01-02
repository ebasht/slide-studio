import assert from "node:assert/strict";
import { test } from "node:test";
import { schoolInboxAuthorLine, schoolInboxStaffText } from "./school-inbox-format.ts";

test("author line joins name, nick, and phone when they are visible", () => {
  assert.equal(
    schoolInboxAuthorLine({
      firstName: "Иван",
      lastName: "Петров",
      username: "ivan",
      phone: "79161234567",
    }),
    "Иван Петров · @ivan · +7 (916) 123-45-67",
  );
  assert.equal(schoolInboxAuthorLine({ firstName: "Анна" }), "Анна");
  assert.equal(schoolInboxAuthorLine({}), "Клиент");
});

test("staff text keeps the author line and the client text", () => {
  assert.equal(schoolInboxStaffText("Анна", "Когда занятие?"), "Анна\nКогда занятие?");
  assert.equal(schoolInboxStaffText("Анна", "  "), "Анна");
  assert.equal(schoolInboxStaffText("Анна"), "Анна");
});
