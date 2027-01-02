export const BOOKING_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  venue TEXT NOT NULL CHECK (venue IN ('dmitrov', 'dzerzhinsky')),
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity >= 0),
  status TEXT NOT NULL CHECK (status IN ('open', 'cancelled')) DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  telegram_nick TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fleet_cars (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  gearbox TEXT NOT NULL,
  image TEXT NOT NULL,
  rentable BOOLEAN NOT NULL DEFAULT TRUE,
  plate TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected', 'cancelled')),
  car_mode TEXT NOT NULL CHECK (car_mode IN ('own', 'rental')),
  own_make TEXT,
  own_model TEXT,
  own_plate TEXT,
  fleet_car_id INTEGER REFERENCES fleet_cars(id),
  comment TEXT,
  reject_reason TEXT,
  cancel_reason TEXT,
  source TEXT NOT NULL CHECK (source IN ('site', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS booking_events (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  kind TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS notification_log (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER REFERENCES bookings(id),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'email_admin', 'telegram_student', 'telegram_staff')),
  event TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- No longer used: seats are taken on approval. Kept while older deployments still query it.
CREATE TABLE IF NOT EXISTS seat_holds (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS seat_holds_session_expires_idx
  ON seat_holds (session_id, expires_at);

CREATE TABLE IF NOT EXISTS staff_reject_prompts (
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  staff_message_id INTEGER NOT NULL,
  staff_message_text TEXT,
  action TEXT NOT NULL DEFAULT 'reject',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS booking_rate_events (
  id SERIAL PRIMARY KEY,
  ip TEXT NOT NULL,
  client_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('submit', 'submit_ok', 'hold')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS booking_rate_events_ip_kind_created_idx
  ON booking_rate_events (ip, kind, created_at);

CREATE INDEX IF NOT EXISTS booking_rate_events_client_kind_created_idx
  ON booking_rate_events (client_id, kind, created_at);

CREATE TABLE IF NOT EXISTS school_inbox_messages (
  staff_message_id INTEGER PRIMARY KEY,
  client_id TEXT NOT NULL,
  client_access_hash TEXT,
  school_message_id INTEGER UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;
