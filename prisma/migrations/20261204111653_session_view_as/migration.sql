-- Demo-only view-as: the person a demo manager is viewing as. NULL = normal.
ALTER TABLE "session" ADD COLUMN "view_as" TEXT;
