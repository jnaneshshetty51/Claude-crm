-- CreateTable
CREATE TABLE "Role" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "dashboard" TEXT NOT NULL DEFAULT 'REP',
    "capabilities" TEXT[],
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("key")
);

-- Ship the six default roles (before the foreign key, so existing users keep valid roles)
INSERT INTO "Role" ("key","name","description","dashboard","capabilities","isSystem","updatedAt") VALUES ('ADMIN', 'Admin', 'Runs the system: people, access, settings, audit. Full control — this role can''t be edited.', 'ADMIN', ARRAY['viewLeads','seeAllLeads','editLeads','workLeads','ownLeads','assignLeads','importLeads','exportLeads','recordPayments','seePayments','verifyPayments','manage','seeReports','seeTeam','admin']::TEXT[], true, CURRENT_TIMESTAMP);
INSERT INTO "Role" ("key","name","description","dashboard","capabilities","isSystem","updatedAt") VALUES ('MANAGER', 'Sales Manager', 'Owns team results: targets, reports, payments, reassigning leads.', 'MANAGER', ARRAY['viewLeads','seeAllLeads','editLeads','workLeads','ownLeads','assignLeads','importLeads','exportLeads','callQueue','recordPayments','seePayments','verifyPayments','manage','seeReports','seeTeam']::TEXT[], true, CURRENT_TIMESTAMP);
INSERT INTO "Role" ("key","name","description","dashboard","capabilities","isSystem","updatedAt") VALUES ('LEAD_OPS', 'Lead Manager', 'Collects and imports leads and hands them out to the team.', 'LEAD_OPS', ARRAY['viewLeads','seeAllLeads','editLeads','assignLeads','importLeads','exportLeads']::TEXT[], true, CURRENT_TIMESTAMP);
INSERT INTO "Role" ("key","name","description","dashboard","capabilities","isSystem","updatedAt") VALUES ('REP', 'Sales Rep', 'Calls leads, qualifies them and books meetings.', 'REP', ARRAY['viewLeads','editLeads','workLeads','ownLeads','receiveLeads','callQueue','recordPayments']::TEXT[], true, CURRENT_TIMESTAMP);
INSERT INTO "Role" ("key","name","description","dashboard","capabilities","isSystem","updatedAt") VALUES ('ONBOARDING', 'Onboarding Specialist', 'Takes meetings and onboarding calls; follows through to payment.', 'ONBOARDING', ARRAY['viewLeads','editLeads','workLeads','ownLeads','recordPayments']::TEXT[], true, CURRENT_TIMESTAMP);
INSERT INTO "Role" ("key","name","description","dashboard","capabilities","isSystem","updatedAt") VALUES ('FINANCE', 'Finance', 'Verifies that money has actually been received.', 'FINANCE', ARRAY['seePayments','verifyPayments']::TEXT[], true, CURRENT_TIMESTAMP);

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_role_fkey" FOREIGN KEY ("role") REFERENCES "Role"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
