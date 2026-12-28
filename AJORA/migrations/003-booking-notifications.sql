ALTER TABLE businesses ADD COLUMN address TEXT NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN notificationEmail TEXT;
ALTER TABLE booking_emails ADD COLUMN kind TEXT NOT NULL DEFAULT 'legacy-client';
CREATE UNIQUE INDEX booking_email_kind ON booking_emails(booking, kind) WHERE kind <> 'legacy-client';
PRAGMA user_version = 3;
