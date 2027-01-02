import { ensureDb } from "@/lib/db";

export type SchoolInboxLink = {
  staffMessageId: number;
  clientId: string;
  clientAccessHash: string | null;
  schoolMessageId: number | null;
};

export async function schoolInboxMessagePublished(schoolMessageId: number) {
  const db = await ensureDb();
  const result = await db.query("SELECT 1 FROM school_inbox_messages WHERE school_message_id = $1", [
    schoolMessageId,
  ]);
  return (result.rowCount ?? 0) > 0;
}

export async function saveSchoolInboxLink(link: SchoolInboxLink) {
  const db = await ensureDb();
  await db.query(
    `INSERT INTO school_inbox_messages (
       staff_message_id, client_id, client_access_hash, school_message_id
     ) VALUES ($1, $2, $3, $4)
     ON CONFLICT (staff_message_id) DO NOTHING`,
    [link.staffMessageId, link.clientId, link.clientAccessHash, link.schoolMessageId],
  );
}

export async function loadSchoolInboxLink(staffMessageId: number) {
  const db = await ensureDb();
  const result = await db.query<{
    staff_message_id: number;
    client_id: string;
    client_access_hash: string | null;
    school_message_id: number | null;
  }>(
    `SELECT staff_message_id, client_id, client_access_hash, school_message_id
     FROM school_inbox_messages
     WHERE staff_message_id = $1`,
    [staffMessageId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    staffMessageId: row.staff_message_id,
    clientId: row.client_id,
    clientAccessHash: row.client_access_hash,
    schoolMessageId: row.school_message_id,
  };
}
