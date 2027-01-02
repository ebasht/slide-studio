import "server-only";
import { readEmailConfig } from "@/lib/notify/email-config";
import { PostboxEmailProvider } from "@/lib/notify/postbox-email-provider";

export type EmailAttachment = {
  filename: string;
  contentType: string;
  content: Uint8Array;
};

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: EmailAttachment[];
};

export type EmailSendResult = {
  messageId: string;
};

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export function createEmailProvider(): EmailProvider {
  const config = readEmailConfig();
  if (!config.enabled) {
    throw new Error("Email is disabled");
  }
  if (config.provider !== "postbox") {
    throw new Error(`Unsupported EMAIL_PROVIDER: ${config.provider}`);
  }
  if (!config.ready) {
    throw new Error(config.error || "Email is not configured");
  }
  return new PostboxEmailProvider(config);
}
