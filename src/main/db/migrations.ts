import type { DatabaseSync } from 'node:sqlite'

/**
 * Each entry is one migration. Never edit or reorder an entry once it has shipped:
 * add a new one at the end. The database's `user_version` records how many have run.
 */
export const migrations: string[] = [
  // 1: app settings
  `CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`,

  // 2: all tables from REQUIREMENTS section 8
  `CREATE TABLE companies (
    id                INTEGER PRIMARY KEY,
    name              TEXT NOT NULL DEFAULT '',
    phone             TEXT NOT NULL DEFAULT '',
    address           TEXT NOT NULL DEFAULT '',
    grievance_name    TEXT NOT NULL DEFAULT '',
    grievance_phone   TEXT NOT NULL DEFAULT '',
    grievance_email   TEXT NOT NULL DEFAULT '',
    grievance_address TEXT NOT NULL DEFAULT ''
  );
  INSERT INTO companies (id) VALUES (1);

  CREATE TABLE customers (
    id         INTEGER PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    name       TEXT NOT NULL,
    mobile     TEXT NOT NULL,
    alt_mobile TEXT,
    address    TEXT NOT NULL DEFAULT '',
    notes      TEXT NOT NULL DEFAULT '',
    paused     INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX customers_mobile ON customers(mobile);

  CREATE TABLE agreements (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    customer_id     INTEGER NOT NULL REFERENCES customers(id),
    agreement_no    TEXT,
    asset_type      TEXT NOT NULL,
    vehicle_no      TEXT,
    principal_paise INTEGER,
    emi_paise       INTEGER NOT NULL CHECK (emi_paise > 0),
    tenure_months   INTEGER,
    start_date      TEXT NOT NULL,
    end_date        TEXT,
    due_day         INTEGER,
    first_due_date  TEXT,
    needs_check     INTEGER NOT NULL DEFAULT 0,
    check_reason    TEXT,
    dues_checked    INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    source          TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'import')),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX agreements_customer ON agreements(customer_id);
  CREATE INDEX agreements_no ON agreements(agreement_no);
  CREATE INDEX agreements_vehicle ON agreements(vehicle_no);

  CREATE TABLE installments (
    id           INTEGER PRIMARY KEY,
    agreement_id INTEGER NOT NULL REFERENCES agreements(id),
    seq          INTEGER NOT NULL,
    due_date     TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    UNIQUE (agreement_id, seq)
  );
  CREATE INDEX installments_due ON installments(due_date);

  CREATE TABLE payments (
    id             INTEGER PRIMARY KEY,
    installment_id INTEGER NOT NULL REFERENCES installments(id),
    amount_paise   INTEGER NOT NULL,
    received_on    TEXT,
    source         TEXT NOT NULL CHECK (source IN ('staff', 'import', 'assumed')),
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    undone_at      TEXT,
    undo_reason    TEXT
  );
  CREATE UNIQUE INDEX payments_one_active ON payments(installment_id) WHERE undone_at IS NULL;
  CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments
    BEGIN SELECT RAISE(ABORT, 'Payments cannot be deleted. Undo them with a reason.'); END;

  CREATE TABLE reminder_settings (
    company_id    INTEGER PRIMARY KEY REFERENCES companies(id),
    before_days   INTEGER NOT NULL DEFAULT 5 CHECK (before_days BETWEEN 1 AND 15),
    before_repeat TEXT NOT NULL DEFAULT 'once' CHECK (before_repeat IN ('once', 'daily')),
    on_due_date   INTEGER NOT NULL DEFAULT 1,
    after_enabled INTEGER NOT NULL DEFAULT 1,
    after_days    TEXT NOT NULL DEFAULT '3,7',
    send_time     TEXT NOT NULL DEFAULT '10:00',
    channels      TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channels IN ('whatsapp', 'sms', 'both'))
  );
  INSERT INTO reminder_settings (company_id) VALUES (1);

  CREATE TABLE senders (
    id           INTEGER PRIMARY KEY,
    company_id   INTEGER NOT NULL REFERENCES companies(id),
    channel      TEXT NOT NULL,
    provider     TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    sender_id    TEXT NOT NULL DEFAULT '',
    active       INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE templates (
    id                   INTEGER PRIMARY KEY,
    company_id           INTEGER NOT NULL REFERENCES companies(id),
    kind                 TEXT NOT NULL,
    channel              TEXT NOT NULL,
    body                 TEXT NOT NULL,
    variable_order       TEXT NOT NULL DEFAULT '',
    provider_template_id TEXT NOT NULL DEFAULT '',
    approved             INTEGER NOT NULL DEFAULT 0,
    UNIQUE (company_id, kind, channel)
  );

  CREATE TABLE messages (
    id                  INTEGER PRIMARY KEY,
    agreement_id        INTEGER REFERENCES agreements(id),
    kind                TEXT NOT NULL CHECK (kind IN ('upcoming', 'due_today', 'overdue', 'test')),
    channel             TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'call')),
    sender_id           TEXT,
    recipient_name      TEXT NOT NULL,
    mobile              TEXT NOT NULL,
    body                TEXT NOT NULL,
    variables           TEXT NOT NULL DEFAULT '{}',
    status              TEXT NOT NULL CHECK (status IN ('queued', 'sending', 'sent', 'delivered', 'read',
                          'failed', 'cancelled', 'simulated', 'check_needed')),
    for_date            TEXT NOT NULL,
    sent_at             TEXT,
    provider_message_id TEXT,
    error               TEXT,
    attempts            INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX messages_for_date ON messages(for_date);
  CREATE INDEX messages_status ON messages(status);
  CREATE INDEX messages_agreement ON messages(agreement_id);
  CREATE TRIGGER messages_no_delete BEFORE DELETE ON messages
    BEGIN SELECT RAISE(ABORT, 'Message log entries cannot be deleted.'); END;

  CREATE TABLE reminder_marks (
    id             INTEGER PRIMARY KEY,
    installment_id INTEGER NOT NULL REFERENCES installments(id),
    kind           TEXT NOT NULL,
    occurrence     TEXT NOT NULL,
    channel        TEXT NOT NULL,
    message_id     INTEGER NOT NULL REFERENCES messages(id),
    UNIQUE (installment_id, kind, occurrence, channel)
  );
  CREATE INDEX reminder_marks_message ON reminder_marks(message_id);

  CREATE TABLE test_numbers (
    id     INTEGER PRIMARY KEY,
    name   TEXT NOT NULL,
    mobile TEXT NOT NULL UNIQUE
  );

  CREATE TABLE import_batches (
    id         INTEGER PRIMARY KEY,
    file_name  TEXT NOT NULL,
    summary    TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE import_mappings (
    id         INTEGER PRIMARY KEY,
    signature  TEXT NOT NULL UNIQUE,
    mapping    TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE audit_log (
    id      INTEGER PRIMARY KEY,
    at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    action  TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT ''
  );`,

  // 3: draft message wording (REQUIREMENTS section 7). Overdue has no WhatsApp template on purpose.
  `INSERT INTO templates (company_id, kind, channel, body, variable_order) VALUES
    (1, 'upcoming', 'whatsapp', 'Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due on {due_date}. Please ignore this if already paid. {company_name} {company_phone}', 'customer_name,emi_amount,asset,due_date,company_name,company_phone'),
    (1, 'upcoming', 'sms', 'Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due on {due_date}. Please ignore this if already paid. {company_name} {company_phone}', 'customer_name,emi_amount,asset,due_date,company_name,company_phone'),
    (1, 'due_today', 'whatsapp', 'Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due today, {due_date}. Please ignore this if already paid. {company_name} {company_phone}', 'customer_name,emi_amount,asset,due_date,company_name,company_phone'),
    (1, 'due_today', 'sms', 'Dear {customer_name}, your EMI of Rs {emi_amount} for {asset} is due today, {due_date}. Please ignore this if already paid. {company_name} {company_phone}', 'customer_name,emi_amount,asset,due_date,company_name,company_phone'),
    (1, 'overdue', 'sms', 'Dear {customer_name}, Rs {overdue_amount} for {asset} has not been received as per our records. Please pay or call us on {company_phone}. {company_name} {grievance_contact}', 'customer_name,overdue_amount,asset,company_phone,company_name,grievance_contact');
  CREATE INDEX payments_installment ON payments(installment_id);`,

  // 4: every EMI a message is about, as a JSON list. An overdue message covers EMIs that have no
  // mark yet, so marks alone cannot tell which messages a tick must stop.
  `ALTER TABLE messages ADD COLUMN installment_ids TEXT NOT NULL DEFAULT '[]';`,

  // 5: how many times the provider was asked for this message's result (N4).
  `ALTER TABLE messages ADD COLUMN status_checks INTEGER NOT NULL DEFAULT 0;`
]

export function migrate(db: DatabaseSync): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let i = row.user_version; i < migrations.length; i++) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(migrations[i])
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw new Error(`Database update ${i + 1} failed: ${(e as Error).message}`, { cause: e })
    }
  }
}
