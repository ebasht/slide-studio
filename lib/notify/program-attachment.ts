import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EmailAttachment } from "@/lib/notify/email-provider";

export const PROGRAM_ATTACHMENT_FILENAME = "program_january27.docx";
export const PROGRAM_ATTACHMENT_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function loadProgramAttachment(): EmailAttachment {
  const content = readFileSync(join(process.cwd(), "content", PROGRAM_ATTACHMENT_FILENAME));
  if (content.byteLength === 0) {
    throw new Error("Program attachment is empty");
  }
  return {
    filename: PROGRAM_ATTACHMENT_FILENAME,
    contentType: PROGRAM_ATTACHMENT_CONTENT_TYPE,
    content,
  };
}
