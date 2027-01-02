import assert from "node:assert/strict";
import { test } from "node:test";
import { loadProgramAttachment } from "./program-attachment.ts";

test("loadProgramAttachment reads the January program document", () => {
  const attachment = loadProgramAttachment();
  assert.equal(attachment.filename, "program_january27.docx");
  assert.equal(
    attachment.contentType,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(attachment.content.byteLength > 0, true);
  assert.equal(attachment.content[0], 0x50);
  assert.equal(attachment.content[1], 0x4b);
});
