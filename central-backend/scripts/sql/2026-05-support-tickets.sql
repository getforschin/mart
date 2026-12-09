-- Support tickets + threaded messages
-- Safe to re-run (IF NOT EXISTS).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'support_tickets_category_enum') THEN
    CREATE TYPE support_tickets_category_enum AS ENUM (
      'SUGGESTION', 'BUG', 'FEATURE', 'COMPLAINT', 'OTHER'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'support_tickets_priority_enum') THEN
    CREATE TYPE support_tickets_priority_enum AS ENUM (
      'LOW', 'NORMAL', 'HIGH', 'URGENT'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'support_tickets_status_enum') THEN
    CREATE TYPE support_tickets_status_enum AS ENUM (
      'OPEN', 'IN_PROGRESS', 'WAITING_ON_CLIENT', 'RESOLVED', 'CLOSED'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL,
  category support_tickets_category_enum NOT NULL,
  priority support_tickets_priority_enum NOT NULL DEFAULT 'NORMAL',
  status support_tickets_status_enum NOT NULL DEFAULT 'OPEN',
  subject varchar(200) NOT NULL,
  "createdByUserId" uuid NOT NULL,
  "createdByName" varchar(255) NOT NULL,
  "createdByRole" varchar(64) NOT NULL,
  "assigneeUserId" uuid NULL,
  "assigneeName" varchar(255) NULL,
  "closedAt" timestamptz NULL,
  "closedByUserId" uuid NULL,
  "closeNote" text NULL,
  "lastActivityAt" timestamptz NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant_id ON support_tickets ("tenantId");
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets ("tenantId", status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_created_by ON support_tickets ("tenantId", "createdByUserId");
CREATE INDEX IF NOT EXISTS idx_support_tickets_created_at ON support_tickets ("createdAt");

CREATE TABLE IF NOT EXISTS support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "ticketId" uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  "authorUserId" uuid NOT NULL,
  "authorName" varchar(255) NOT NULL,
  "authorRole" varchar(64) NOT NULL,
  body text NOT NULL,
  "isInternal" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_id ON support_ticket_messages ("ticketId");
CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_created_at ON support_ticket_messages ("createdAt");
