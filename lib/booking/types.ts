export type Venue = "dmitrov" | "dzerzhinsky";
export type SessionStatus = "open" | "cancelled";
export type BookingStatus = "pending" | "confirmed" | "rejected" | "cancelled";
export type CarMode = "own" | "rental";
export type BookingSource = "site" | "admin";

export type SessionSlot = {
  id: number;
  venue: Venue;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  status: SessionStatus;
};
