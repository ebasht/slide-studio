import { Api, TelegramClient, sessions } from "telegram";
import { NewMessage, type NewMessageEvent } from "telegram/events/index.js";
import { ensureDb } from "@/lib/db";
import { readSchoolInboxConfig, schoolInboxEnabled } from "@/lib/notify/school-inbox-config";
import {
  relaySchoolInboxMessage,
  type IncomingSchoolMessage,
  type SchoolInboxAttachment,
  type SchoolInboxAttachmentKind,
  type StaffInboxClient,
  type StaffInboxDelivery,
} from "@/lib/notify/school-inbox";
import {
  downloadStaffFile,
  sendStaffChatAttachment,
  sendStaffChatMessage,
} from "@/lib/notify/telegram-staff";
import { notifyTimeoutMs, withNotifyTimeout } from "@/lib/notify/timeout";

const { StringSession } = sessions;
const LISTEN_SINCE_PREFIX = "school_inbox_listen_since:";
const RECONNECT_MS = 5_000;

type SharedSchoolClient = {
  client: TelegramClient;
  ready: Promise<TelegramClient>;
};

const globalForSchool = globalThis as typeof globalThis & {
  ssSchoolClient?: SharedSchoolClient;
  ssSchoolInboxStarted?: boolean;
  ssSchoolInboxStopped?: boolean;
};

function schoolCredentials() {
  const apiId = Number(process.env.TELEGRAM_SCHOOL_API_ID);
  const apiHash = process.env.TELEGRAM_SCHOOL_API_HASH?.trim();
  const session = process.env.TELEGRAM_SCHOOL_SESSION?.trim();
  if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash || !session) {
    throw new Error("School Telegram is not configured");
  }
  return { apiId, apiHash, session };
}

function createSchoolClient() {
  const { apiId, apiHash, session } = schoolCredentials();
  return new TelegramClient(new StringSession(session), apiId, apiHash, {
    connectionRetries: 5,
  });
}

export async function getSharedSchoolClient() {
  if (globalForSchool.ssSchoolClient) {
    return globalForSchool.ssSchoolClient.ready;
  }
  const client = createSchoolClient();
  const ready = withNotifyTimeout(client.connect(), "School Telegram connect").then(() => client);
  globalForSchool.ssSchoolClient = { client, ready };
  try {
    return await ready;
  } catch (error) {
    globalForSchool.ssSchoolClient = undefined;
    throw error;
  }
}

export async function withSchoolTelegramClient<T>(work: (client: TelegramClient) => Promise<T>) {
  if (schoolInboxEnabled() && !process.env.NODE_TEST_CONTEXT) {
    const client = await getSharedSchoolClient();
    return work(client);
  }

  const timeoutMs = notifyTimeoutMs();
  const { apiId, apiHash, session } = schoolCredentials();
  const client = new TelegramClient(new StringSession(session), apiId, apiHash, {
    connectionRetries: 1,
    timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
  });
  try {
    await withNotifyTimeout(client.connect(), "School Telegram connect");
    return await work(client);
  } finally {
    try {
      await withNotifyTimeout(client.destroy(), "School Telegram disconnect");
    } catch {
      // Disconnect must not hide the original send error or hang the caller.
    }
  }
}

function attachmentKind(message: Api.Message): SchoolInboxAttachmentKind | null {
  if (message.photo) return "photo";
  if (message.voice) return "voice";
  if (message.videoNote) return "video_note";
  if (message.video) return "video";
  if (message.gif) return "animation";
  if (message.sticker) return "sticker";
  if (message.audio) return "audio";
  if (message.document) return "document";
  return null;
}

function attachmentFilename(message: Api.Message, kind: SchoolInboxAttachmentKind) {
  const named = message.file?.name;
  if (named) return named;
  if (kind === "photo") return "photo.jpg";
  if (kind === "voice") return "voice.ogg";
  if (kind === "video" || kind === "video_note" || kind === "animation") return "video.mp4";
  if (kind === "sticker") return "sticker.webp";
  if (kind === "audio") return "audio.mp3";
  return "file";
}

function extraIncomingText(message: Api.Message) {
  if (message.contact) {
    const contact = message.contact;
    return [contact.firstName, contact.lastName, contact.phoneNumber].filter(Boolean).join(" ");
  }
  if (message.geo && "lat" in message.geo && "long" in message.geo) {
    return `Геолокация: ${message.geo.lat}, ${message.geo.long}`;
  }
  if (message.venue) {
    return [message.venue.title, message.venue.address].filter(Boolean).join(", ");
  }
  return "";
}

async function downloadIncomingAttachment(
  client: TelegramClient,
  message: Api.Message,
): Promise<SchoolInboxAttachment | null> {
  const kind = attachmentKind(message);
  if (!kind) return null;
  const downloaded = await client.downloadMedia(message, {});
  if (!downloaded || typeof downloaded === "string") return null;
  return {
    kind,
    bytes: downloaded,
    filename: attachmentFilename(message, kind),
    mimeType: message.file?.mimeType,
  };
}

function senderFields(sender: unknown) {
  if (!sender || typeof sender !== "object") {
    return { id: "", accessHash: null, firstName: null, lastName: null, username: null, phone: null };
  }
  const user = sender as {
    id?: { toString(): string } | string | number;
    accessHash?: { toString(): string } | string | number;
    firstName?: string;
    lastName?: string;
    username?: string;
    phone?: string;
  };
  return {
    id: user.id != null ? String(user.id) : "",
    accessHash: user.accessHash != null ? String(user.accessHash) : null,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    username: user.username ?? null,
    phone: user.phone ?? null,
  };
}

async function toIncomingMessage(
  client: TelegramClient,
  message: Api.Message,
  isPrivate: boolean,
): Promise<IncomingSchoolMessage | null> {
  const sender = senderFields(await message.getSender());
  if (!sender.id) return null;
  let attachment: SchoolInboxAttachment | null = null;
  try {
    attachment = await downloadIncomingAttachment(client, message);
  } catch (error) {
    console.error(
      "School inbox attachment download failed:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
  const extra = extraIncomingText(message);
  const text = [message.message, extra].filter(Boolean).join("\n");
  return {
    id: message.id,
    isPrivate,
    out: Boolean(message.out),
    text,
    sender,
    attachment,
  };
}

async function staffRelay() {
  return {
    async sendText(chatId: string, text: string, options?: { replyButton?: boolean }) {
      const result = await sendStaffChatMessage({
        chatId,
        text,
        replyButton: options?.replyButton,
      });
      if (!result?.message_id) throw new Error("Staff Telegram did not return message_id");
      return { messageId: result.message_id };
    },
    async sendAttachment(
      chatId: string,
      attachment: SchoolInboxAttachment,
      _caption?: string,
      options?: { replyButton?: boolean },
    ) {
      const result = await sendStaffChatAttachment({
        chatId,
        kind: attachment.kind,
        bytes: attachment.bytes,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        replyButton: options?.replyButton,
      });
      if (!result?.message_id) throw new Error("Staff Telegram did not return message_id");
      return { messageId: result.message_id };
    },
  };
}

async function relayGramMessage(client: TelegramClient, message: Api.Message, isPrivate: boolean) {
  const incoming = await toIncomingMessage(client, message, isPrivate);
  if (!incoming) return;
  await relaySchoolInboxMessage(incoming, await staffRelay());
}

async function loadListenSince() {
  const db = await ensureDb();
  const result = await db.query<{ key: string }>(
    "SELECT key FROM app_meta WHERE key LIKE $1 ORDER BY key DESC LIMIT 1",
    [`${LISTEN_SINCE_PREFIX}%`],
  );
  const key = result.rows[0]?.key;
  if (!key) return null;
  const value = Number(key.slice(LISTEN_SINCE_PREFIX.length));
  return Number.isFinite(value) ? value : null;
}

async function saveListenSince(unixSeconds: number) {
  const db = await ensureDb();
  await db.query("DELETE FROM app_meta WHERE key LIKE $1", [`${LISTEN_SINCE_PREFIX}%`]);
  await db.query("INSERT INTO app_meta (key) VALUES ($1)", [`${LISTEN_SINCE_PREFIX}${unixSeconds}`]);
}

async function catchUpMissedMessages(client: TelegramClient) {
  const since = await loadListenSince();
  const now = Math.floor(Date.now() / 1000);
  if (since == null) {
    await saveListenSince(now);
    return;
  }

  const dialogs = await client.getDialogs({});
  for (const dialog of dialogs) {
    if (!dialog.isUser || !dialog.entity) continue;
    const messages = await client.getMessages(dialog.entity, { limit: 50 });
    const missed = [...messages]
      .filter((message) => !message.out && message.date >= since)
      .sort((left, right) => left.id - right.id);
    for (const message of missed) {
      await relayGramMessage(client, message, true);
    }
  }
  await saveListenSince(now);
}

async function resolveClientPeer(client: TelegramClient, peer: StaffInboxClient) {
  try {
    return await client.getEntity(peer.id);
  } catch (error) {
    if (!peer.accessHash) throw error;
    return new Api.InputPeerUser({
      userId: peer.id as unknown as Api.long,
      accessHash: peer.accessHash as unknown as Api.long,
    });
  }
}

export function createDefaultStaffInboxDelivery(): StaffInboxDelivery {
  return {
    async sendText(clientPeer, text) {
      await withSchoolTelegramClient(async (client) => {
        const peer = await resolveClientPeer(client, clientPeer);
        await client.sendMessage(peer, { message: text });
      });
    },
    async sendAttachment(clientPeer, attachment, caption) {
      await withSchoolTelegramClient(async (client) => {
        const peer = await resolveClientPeer(client, clientPeer);
        const file = Object.assign(Buffer.from(attachment.bytes), { name: attachment.filename });
        await client.sendFile(peer, {
          file,
          caption,
          forceDocument: attachment.kind === "document",
          voiceNote: attachment.kind === "voice",
          videoNote: attachment.kind === "video_note",
        });
      });
    },
    downloadStaffFile,
    async notifyStaff(text, replyToMessageId) {
      const chatId = process.env.TELEGRAM_STAFF_CHAT_ID?.trim();
      if (!chatId) return;
      await sendStaffChatMessage({ chatId, text, replyToMessageId });
    },
  };
}

async function listenOnce() {
  const client = await getSharedSchoolClient();
  client.addEventHandler(async (event: NewMessageEvent) => {
    try {
      await relayGramMessage(client, event.message, Boolean(event.isPrivate));
    } catch (error) {
      console.error(
        "School inbox handler failed:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }, new NewMessage({ incoming: true }));
  await catchUpMissedMessages(client);
}

async function keepSchoolInboxAlive() {
  while (!globalForSchool.ssSchoolInboxStopped) {
    try {
      const shared = globalForSchool.ssSchoolClient;
      if (!shared || shared.client.disconnected) {
        if (shared) {
          try {
            await shared.client.destroy();
          } catch {
            // Recreate the client after a dropped connection.
          }
          globalForSchool.ssSchoolClient = undefined;
        }
        await listenOnce();
      }
    } catch (error) {
      console.error(
        "School inbox connection failed:",
        error instanceof Error ? error.message : "unknown error",
      );
      globalForSchool.ssSchoolClient = undefined;
    }
    await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
  }
}

export function startSchoolInbox() {
  if (globalForSchool.ssSchoolInboxStarted) return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.NODE_TEST_CONTEXT) return;

  const config = readSchoolInboxConfig();
  if (!config.enabled) {
    if (config.error) console.warn(`School inbox is off: ${config.error}`);
    return;
  }

  globalForSchool.ssSchoolInboxStarted = true;
  globalForSchool.ssSchoolInboxStopped = false;
  void keepSchoolInboxAlive();
}

export function stopSchoolInbox() {
  globalForSchool.ssSchoolInboxStopped = true;
  globalForSchool.ssSchoolInboxStarted = false;
  const shared = globalForSchool.ssSchoolClient;
  globalForSchool.ssSchoolClient = undefined;
  void shared?.client.destroy();
}
