import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STUDENT_TELEGRAM_NOT_FOUND,
  deliverSchoolTelegram,
  type SchoolTelegramClient,
} from "./telegram-school.ts";

type Sent = { peer: unknown; message: string };

function fakeClient(options?: {
  nickError?: Error;
  phoneUser?: { id: number } | null;
  phoneError?: Error;
}): { client: SchoolTelegramClient; sent: Sent[]; lookups: string[] } {
  const sent: Sent[] = [];
  const lookups: string[] = [];
  return {
    sent,
    lookups,
    client: {
      async getEntity(nick: string) {
        lookups.push(`nick:${nick}`);
        if (options?.nickError) throw options.nickError;
        return { id: 11, username: nick };
      },
      async invoke(request: { className?: string; phone?: string }) {
        lookups.push(`phone:${request.phone ?? ""}`);
        if (options?.phoneError) throw options.phoneError;
        if (!options?.phoneUser) {
          const error = new Error("PHONE_NOT_OCCUPIED") as Error & { errorMessage?: string };
          error.errorMessage = "PHONE_NOT_OCCUPIED";
          throw error;
        }
        return { users: [options.phoneUser] };
      },
      async sendMessage(peer: unknown, input: { message: string }) {
        sent.push({ peer, message: input.message });
      },
    },
  };
}

test("deliverSchoolTelegram sends by nick when the nick is found", async () => {
  const fake = fakeClient();
  await deliverSchoolTelegram(fake.client, {
    nick: "@slide_user",
    phone: "+79001234567",
    message: "Заявка принята",
  });
  assert.deepEqual(fake.lookups, ["nick:slide_user"]);
  assert.equal(fake.sent.length, 1);
  assert.deepEqual(fake.sent[0]?.peer, { id: 11, username: "slide_user" });
  assert.equal(fake.sent[0]?.message, "Заявка принята");
});

test("deliverSchoolTelegram finds the student by phone when the nick is missing", async () => {
  const nickError = new Error("Could not find the input entity for \"missing_nick\"");
  const fake = fakeClient({
    nickError,
    phoneUser: { id: 22 },
  });
  await deliverSchoolTelegram(fake.client, {
    nick: "missing_nick",
    phone: "+7 (900) 123-45-67",
    message: "Заявка одобрена",
  });
  assert.deepEqual(fake.lookups, ["nick:missing_nick", "phone:79001234567"]);
  assert.equal(fake.sent.length, 1);
  assert.deepEqual(fake.sent[0]?.peer, { id: 22 });
});

test("deliverSchoolTelegram finds the student by phone when the nick is empty", async () => {
  const fake = fakeClient({ phoneUser: { id: 33 } });
  await deliverSchoolTelegram(fake.client, {
    nick: "",
    phone: "89001234567",
    message: "Запись отменена",
  });
  assert.deepEqual(fake.lookups, ["phone:79001234567"]);
  assert.deepEqual(fake.sent[0]?.peer, { id: 33 });
});

test("deliverSchoolTelegram reports not found when nick and phone both miss", async () => {
  const nickError = Object.assign(new Error("USERNAME_NOT_OCCUPIED"), {
    errorMessage: "USERNAME_NOT_OCCUPIED",
  });
  const fake = fakeClient({ nickError, phoneUser: null });
  await assert.rejects(
    () =>
      deliverSchoolTelegram(fake.client, {
        nick: "missing_nick",
        phone: "+79001234567",
        message: "Заявка принята",
      }),
    (error: unknown) => error instanceof Error && error.message === STUDENT_TELEGRAM_NOT_FOUND,
  );
  assert.equal(fake.sent.length, 0);
});
