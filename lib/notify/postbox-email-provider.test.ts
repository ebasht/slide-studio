import assert from "node:assert/strict";
import { test } from "node:test";
import { SendEmailCommand } from "@aws-sdk/client-sesv2";
import { PostboxEmailProvider } from "./postbox-email-provider.ts";

test("PostboxEmailProvider sends UTF-8 text, HTML and Reply-To", async () => {
  const sent: SendEmailCommand[] = [];
  const provider = new PostboxEmailProvider(
    {
      enabled: true,
      ready: true,
      provider: "postbox",
      endpoint: "https://postbox.cloud.yandex.net",
      region: "ru-central1",
      accessKeyId: "key-id",
      secretAccessKey: "secret",
      fromAddress: "Slide Studio <notifications@slide-studio.ru>",
      replyTo: "bashtan.e.a@gmail.com",
      admin: "bashtan.e.a@gmail.com",
    },
    {
      send: async (command) => {
        sent.push(command);
        return { MessageId: "msg-1" };
      },
    },
  );

  const result = await provider.send({
    to: "ivan@example.com",
    subject: "Заявка принята",
    text: "Текст",
    html: "<p>Текст</p>",
  });

  assert.equal(result.messageId, "msg-1");
  assert.equal(sent.length, 1);
  const input = sent[0]?.input;
  assert.equal(input?.FromEmailAddress, "Slide Studio <notifications@slide-studio.ru>");
  assert.deepEqual(input?.Destination?.ToAddresses, ["ivan@example.com"]);
  assert.deepEqual(input?.ReplyToAddresses, ["bashtan.e.a@gmail.com"]);
  assert.equal(input?.Content?.Simple?.Subject?.Charset, "UTF-8");
  assert.equal(input?.Content?.Simple?.Subject?.Data, "Заявка принята");
  assert.equal(input?.Content?.Simple?.Body?.Text?.Data, "Текст");
  assert.equal(input?.Content?.Simple?.Body?.Html?.Data, "<p>Текст</p>");
  assert.equal(input?.Content?.Simple?.Body?.Text?.Charset, "UTF-8");
  assert.equal(input?.Content?.Simple?.Body?.Html?.Charset, "UTF-8");
});

test("PostboxEmailProvider fails when MessageId is empty", async () => {
  const provider = new PostboxEmailProvider(
    {
      enabled: true,
      ready: true,
      provider: "postbox",
      endpoint: "https://postbox.cloud.yandex.net",
      region: "ru-central1",
      accessKeyId: "key-id",
      secretAccessKey: "secret",
      fromAddress: "Slide Studio <notifications@slide-studio.ru>",
      replyTo: "bashtan.e.a@gmail.com",
      admin: "bashtan.e.a@gmail.com",
    },
    {
      send: async () => ({}),
    },
  );

  await assert.rejects(
    () =>
      provider.send({
        to: "ivan@example.com",
        subject: "Заявка принята",
        text: "Текст",
        html: "<p>Текст</p>",
      }),
    /MessageId/,
  );
});
