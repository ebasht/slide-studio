import { readSchoolInboxConfig } from "@/lib/notify/school-inbox-config";
import { schoolInboxStaffText } from "@/lib/notify/school-inbox-format";
import {
  loadSchoolInboxLink,
  saveSchoolInboxLink,
  schoolInboxMessagePublished,
} from "@/lib/notify/school-inbox-store";

export type SchoolInboxAttachmentKind =
  | "photo"
  | "document"
  | "voice"
  | "video"
  | "video_note"
  | "audio"
  | "sticker"
  | "animation";

export type SchoolInboxAttachment = {
  kind: SchoolInboxAttachmentKind;
  bytes: Buffer;
  filename: string;
  mimeType?: string;
};

export type IncomingSchoolMessage = {
  id: number;
  isPrivate: boolean;
  out: boolean;
  text?: string | null;
  sender: {
    id: string;
    accessHash?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    username?: string | null;
    phone?: string | null;
  };
  attachment?: SchoolInboxAttachment | null;
};

export type SchoolInboxRelay = {
  sendText(
    chatId: string,
    text: string,
    options?: { replyButton?: boolean },
  ): Promise<{ messageId: number }>;
  sendAttachment(
    chatId: string,
    attachment: SchoolInboxAttachment,
    caption?: string,
    options?: { replyButton?: boolean },
  ): Promise<{ messageId: number }>;
};

export type StaffInboxClient = {
  id: string;
  accessHash: string | null;
};

export type StaffInboxReply = {
  chatId: string;
  messageId: number;
  replyToMessageId?: number | null;
  text?: string | null;
  caption?: string | null;
  attachment?: {
    kind: SchoolInboxAttachmentKind;
    fileId: string;
    filename?: string;
    mimeType?: string;
  } | null;
};

export type StaffInboxDelivery = {
  sendText(client: StaffInboxClient, text: string): Promise<void>;
  sendAttachment(
    client: StaffInboxClient,
    attachment: SchoolInboxAttachment,
    caption?: string,
  ): Promise<void>;
  downloadStaffFile(fileId: string): Promise<{ bytes: Buffer; filename: string; mimeType?: string }>;
  notifyStaff(text: string, replyToMessageId: number): Promise<void>;
};

async function rememberStaffMessage(
  staffMessageId: number,
  message: IncomingSchoolMessage,
  schoolMessageId: number | null,
) {
  await saveSchoolInboxLink({
    staffMessageId,
    clientId: message.sender.id,
    clientAccessHash: message.sender.accessHash ?? null,
    schoolMessageId,
  });
}

export async function relaySchoolInboxMessage(
  message: IncomingSchoolMessage,
  relay: SchoolInboxRelay,
) {
  const config = readSchoolInboxConfig();
  if (!config.enabled) return;
  if (!message.isPrivate || message.out) return;
  if (await schoolInboxMessagePublished(message.id)) return;

  const text = schoolInboxStaffText(message.sender, message.text);
  try {
    const posted = await relay.sendText(config.chatId, text, { replyButton: true });
    await rememberStaffMessage(posted.messageId, message, message.id);
    if (message.attachment) {
      const file = await relay.sendAttachment(config.chatId, message.attachment, undefined, {
        replyButton: true,
      });
      await rememberStaffMessage(file.messageId, message, null);
    }
  } catch (error) {
    console.error(
      "School inbox publish failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}

const globalForInbox = globalThis as typeof globalThis & {
  ssStaffInboxDelivery?: StaffInboxDelivery;
};

export function setStaffInboxDelivery(delivery: StaffInboxDelivery | undefined) {
  globalForInbox.ssStaffInboxDelivery = delivery;
}

export function staffInboxDelivery() {
  return globalForInbox.ssStaffInboxDelivery;
}

export async function deliverStaffInboxReply(reply: StaffInboxReply, delivery: StaffInboxDelivery) {
  const config = readSchoolInboxConfig();
  if (!config.enabled) return false;
  if (reply.chatId !== config.chatId) return false;
  if (reply.replyToMessageId == null) return false;

  const link = await loadSchoolInboxLink(reply.replyToMessageId);
  if (!link) return false;

  const client = { id: link.clientId, accessHash: link.clientAccessHash };
  const text = String(reply.text ?? reply.caption ?? "").trim();

  try {
    if (reply.attachment) {
      const file = await delivery.downloadStaffFile(reply.attachment.fileId);
      await delivery.sendAttachment(
        client,
        {
          kind: reply.attachment.kind,
          bytes: file.bytes,
          filename: reply.attachment.filename || file.filename,
          mimeType: reply.attachment.mimeType || file.mimeType,
        },
        text || undefined,
      );
    } else if (text) {
      await delivery.sendText(client, text);
    } else {
      await delivery.notifyStaff("Нечего отправить клиенту", reply.messageId);
    }
  } catch (error) {
    console.error(
      "School inbox reply failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    try {
      await delivery.notifyStaff("Не удалось отправить ответ клиенту", reply.messageId);
    } catch {
      // Staff notice must not hide the original delivery error.
    }
  }
  return true;
}
