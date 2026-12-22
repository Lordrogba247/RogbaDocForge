// Apply supabase/schema.sql statements to DATABASE_URL.
// Usage: npm run db:setup   (reads .env via dotenv)
import "dotenv/config";
import { ensureDatabaseTables } from "../server/db.js";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Add your Supabase Postgres connection string to .env first (see SUPABASE_SETUP.md).");
  process.exit(1);
}

const ok = await ensureDatabaseTables();
if (!ok) {
  console.error("Could not apply schema. Check DATABASE_URL (Supabase pooler string, password filled in) and that the project is not paused.");
  process.exit(1);
}
console.log("Schema applied. Tables: users, conversions, brandKits, customTemplates, docVersions");
process.exit(0);
