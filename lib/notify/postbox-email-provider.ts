import "server-only";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import type { EmailConfig } from "@/lib/notify/email-config";
import type { EmailMessage, EmailProvider, EmailSendResult } from "@/lib/notify/email-provider";

type ReadyEmailConfig = Extract<EmailConfig, { enabled: true }>;

type PostboxClient = {
  send: (command: SendEmailCommand) => Promise<{ MessageId?: string }>;
};

export class PostboxEmailProvider implements EmailProvider {
  private readonly config: ReadyEmailConfig;
  private readonly client: PostboxClient;

  constructor(config: ReadyEmailConfig, client?: PostboxClient) {
    this.config = config;
    this.client =
      client ??
      new SESv2Client({
        region: config.region,
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const attachments = message.attachments?.length
      ? message.attachments.map((attachment) => ({
          FileName: attachment.filename,
          RawContent: attachment.content,
          ContentType: attachment.contentType,
          ContentDisposition: "ATTACHMENT" as const,
        }))
      : undefined;

    const command = new SendEmailCommand({
      FromEmailAddress: this.config.fromAddress,
      Destination: {
        ToAddresses: [message.to],
      },
      ReplyToAddresses: this.config.replyTo ? [this.config.replyTo] : undefined,
      Content: {
        Simple: {
          Subject: {
            Charset: "UTF-8",
            Data: message.subject,
          },
          Body: {
            Text: {
              Charset: "UTF-8",
              Data: message.text,
            },
            Html: {
              Charset: "UTF-8",
              Data: message.html,
            },
          },
          ...(attachments ? { Attachments: attachments } : {}),
        },
      },
    });

    const result = await this.client.send(command);
    const messageId = result.MessageId?.trim() ?? "";
    if (!messageId) {
      throw new Error("Postbox did not return MessageId");
    }
    return { messageId };
  }
}
