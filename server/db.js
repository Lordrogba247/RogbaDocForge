import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { users } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db = null;
let _pool = null;

// Idempotent DDL mirroring drizzle/schema.js and supabase/schema.sql.
// Quoted camelCase identifiers preserve the original table/column names.
export const SCHEMA_STATEMENTS = [
  `DO $$ BEGIN
     CREATE TYPE "role" AS ENUM ('user', 'admin');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `CREATE TABLE IF NOT EXISTS "users" (
     "id" serial PRIMARY KEY,
     "openId" varchar(64) NOT NULL UNIQUE,
     "name" text,
     "email" varchar(320),
     "loginMethod" varchar(64),
     "role" "role" NOT NULL DEFAULT 'user',
     "createdAt" timestamp NOT NULL DEFAULT now(),
     "updatedAt" timestamp NOT NULL DEFAULT now(),
     "lastSignedIn" timestamp NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS "conversions" (
     "id" serial PRIMARY KEY,
     "userId" integer NOT NULL,
     "format" varchar(16) NOT NULL,
     "text" text NOT NULL,
     "fileName" varchar(256) NOT NULL,
     "fileUrl" text NOT NULL,
     "fileKey" text NOT NULL,
     "createdAt" timestamp NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS "brandKits" (
     "id" serial PRIMARY KEY,
     "userId" integer NOT NULL UNIQUE,
     "logoUrl" text,
     "primaryColor" varchar(16) DEFAULT '#6d28d9',
     "headingColor" varchar(16) DEFAULT '#1e1b4b',
     "font" varchar(64) DEFAULT 'Calibri',
     "watermark" varchar(128) DEFAULT '',
     "signatureName" varchar(128) DEFAULT '',
     "signatureTitle" varchar(128) DEFAULT '',
     "updatedAt" timestamp NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS "customTemplates" (
     "id" serial PRIMARY KEY,
     "userId" integer NOT NULL,
     "name" varchar(128) NOT NULL,
     "optionsJson" text NOT NULL,
     "createdAt" timestamp NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS "docVersions" (
     "id" serial PRIMARY KEY,
     "userId" integer NOT NULL,
     "docKey" varchar(128) NOT NULL DEFAULT 'main',
     "text" text NOT NULL,
     "label" varchar(128) DEFAULT '',
     "createdAt" timestamp NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS "conversions_userId_idx" ON "conversions" ("userId")`,
  `CREATE INDEX IF NOT EXISTS "customTemplates_userId_idx" ON "customTemplates" ("userId")`,
  `CREATE INDEX IF NOT EXISTS "docVersions_userId_docKey_idx" ON "docVersions" ("userId", "docKey")`
];

/**
 * Build a node-postgres pool config from DATABASE_URL.
 * Returns null for missing/invalid/non-Postgres URLs (e.g. an old
 * mysql:// string) so callers keep the dbUnavailable fallback instead
 * of crashing. SSL: Supabase hosts and explicit sslmode=require/prefer
 * get TLS; localhost stays plain unless sslmode demands it. The
 * sslmode param is stripped because pg treats sslmode=require as
 * verify-full, which fails against Supabase's pooler certificate.
 */
export function buildPgPoolConfig(databaseUrl, nodeEnv = process.env.NODE_ENV) {
  if (!databaseUrl || typeof databaseUrl !== "string") return null;
  let url;
  try {
    url = new URL(databaseUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return null;

  const sslmode = (url.searchParams.get("sslmode") || "").toLowerCase();
  url.searchParams.delete("sslmode");
  const host = url.hostname.toLowerCase();
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const isSupabase = host.endsWith(".supabase.co") || host.endsWith(".supabase.com") || host.includes("pooler.supabase");
  const wantsSsl = sslmode !== "disable" && (
    ["require", "prefer", "verify-ca", "verify-full"].includes(sslmode) ||
    isSupabase ||
    (nodeEnv === "production" && !isLocal)
  );

  return {
    connectionString: url.toString(),
    ...(wantsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  };
}

function getPool() {
  if (_pool) return _pool;
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  const config = buildPgPoolConfig(raw);
  if (!config) {
    console.warn("[Database] DATABASE_URL is not a Postgres connection string (expected postgresql://... from Supabase). History is disabled until it is replaced; see SUPABASE_SETUP.md.");
    return null;
  }
  _pool = new pg.Pool(config);
  _pool.on("error", (error) => {
    console.error("[Database] Postgres pool error:", error.message);
  });
  return _pool;
}

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db) {
    const pool = getPool();
    if (pool) {
      try {
        _db = drizzle(pool);
      } catch (error) {
        console.warn("[Database] Failed to connect:", error);
        _db = null;
      }
    }
  }
  return _db;
}

// Create tables if missing. Safe to run on every boot and from
// `npm run db:setup`. Never throws: a dead database must not stop the
// app from serving (login fallback handles the rest).
export async function ensureDatabaseTables() {
  if (!process.env.DATABASE_URL) {
    console.warn("[Database] Skipping table creation — DATABASE_URL not set");
    return false;
  }
  const pool = getPool();
  if (!pool) return false;
  try {
    for (const statement of SCHEMA_STATEMENTS) {
      await pool.query(statement);
    }
    console.log("[Database] Postgres tables ensured (users, conversions, brandKits, customTemplates, docVersions)");
    return true;
  } catch (error) {
    console.error("[Database] Failed to connect to Postgres / create tables:", error.message);
    return false;
  }
}

export async function upsertUser(user) {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }
  try {
    const values = {
      openId: user.openId
    };
    const updateSet = {};
    const textFields = ["name", "email", "loginMethod"];
    const assignNullable = field => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }
    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }
    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }
    updateSet.updatedAt = new Date();
    await db.insert(users).values(values).onConflictDoUpdate({
      target: users.openId,
      set: updateSet
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}
export async function getUserByOpenId(openId) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}
