-- Ids from the old Appwrite app, so the import can be re-run without duplicates.
ALTER TABLE "users" ADD COLUMN "legacy_id" TEXT;
ALTER TABLE "posts" ADD COLUMN "legacy_id" TEXT;

CREATE UNIQUE INDEX "users_legacy_id_key" ON "users"("legacy_id");
CREATE UNIQUE INDEX "posts_legacy_id_key" ON "posts"("legacy_id");
