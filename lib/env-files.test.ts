import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fillBlankEnvFromFiles } from "./env-files.ts";

test("blank process env is filled from .env and a set value stays", () => {
  const dir = mkdtempSync(join(tmpdir(), "ss-env-"));
  writeFileSync(
    join(dir, ".env"),
    ["TELEGRAM_SCHOOL_API_ID=12345", "TELEGRAM_SCHOOL_API_HASH=from-file", "TELEGRAM_STAFF_CHAT_ID=keep-file"].join(
      "\n",
    ),
  );
  writeFileSync(join(dir, ".env.local"), "TELEGRAM_SCHOOL_API_HASH=from-local\n");

  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "development",
    TELEGRAM_SCHOOL_API_ID: "",
    TELEGRAM_STAFF_CHAT_ID: "already-set",
  };

  fillBlankEnvFromFiles(dir, env);

  assert.equal(env.TELEGRAM_SCHOOL_API_ID, "12345");
  assert.equal(env.TELEGRAM_SCHOOL_API_HASH, "from-local");
  assert.equal(env.TELEGRAM_STAFF_CHAT_ID, "already-set");
});
