CREATE TABLE guest_booking_links (
  tokenHash TEXT PRIMARY KEY NOT NULL,
  booking INTEGER NOT NULL UNIQUE REFERENCES bookings ON DELETE CASCADE
);
ALTER TABLE booking_emails ADD COLUMN dueAt INTEGER;
CREATE INDEX booking_emails_due_at ON booking_emails(finished, dueAt, nextAttempt) WHERE dueAt IS NOT NULL;
PRAGMA user_version = 1;
