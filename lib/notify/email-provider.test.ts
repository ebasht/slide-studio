import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createEmailProvider } from "./email-provider.ts";

const previousProvider = process.env.EMAIL_PROVIDER;
const previousEnabled = process.env.EMAIL_ENABLED;

afterEach(() => {
  if (previousProvider === undefined) delete process.env.EMAIL_PROVIDER;
  else process.env.EMAIL_PROVIDER = previousProvider;
  if (previousEnabled === undefined) delete process.env.EMAIL_ENABLED;
  else process.env.EMAIL_ENABLED = previousEnabled;
});

test("createEmailProvider rejects an unknown provider", () => {
  process.env.EMAIL_ENABLED = "true";
  process.env.EMAIL_PROVIDER = "smtp";
  assert.throws(() => createEmailProvider(), /EMAIL_PROVIDER|provider/i);
});
