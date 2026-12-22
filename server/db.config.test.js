import { describe, expect, it } from "vitest";
import fs from "fs";
import { buildPgPoolConfig, SCHEMA_STATEMENTS } from "./db.js";

describe("buildPgPoolConfig", () => {
  it("rejects missing, invalid and old MySQL URLs", () => {
    expect(buildPgPoolConfig("")).toBeNull();
    expect(buildPgPoolConfig(undefined)).toBeNull();
    expect(buildPgPoolConfig("not a url")).toBeNull();
    expect(buildPgPoolConfig("mysql://user:pass@host:3306/db")).toBeNull();
  });

  it("enables SSL for Supabase pooler and strips sslmode", () => {
    const config = buildPgPoolConfig(
      "postgresql://postgres.ref:secret@aws-0-eu-west-2.pooler.supabase.com:6543/postgres?sslmode=require",
      "development"
    );
    expect(config.ssl).toEqual({ rejectUnauthorized: false });
    expect(config.connectionString).not.toContain("sslmode");
    expect(config.connectionString).toContain("pooler.supabase.com:6543");
  });

  it("keeps local Postgres plain in development", () => {
    const config = buildPgPoolConfig("postgres://user:pass@localhost:5432/rogbadox", "development");
    expect(config.ssl).toBeUndefined();
  });

  it("honours sslmode=disable and production SSL for remote hosts", () => {
    expect(buildPgPoolConfig("postgresql://u:p@db.example.com:5432/db?sslmode=disable", "production").ssl).toBeUndefined();
    expect(buildPgPoolConfig("postgresql://u:p@db.example.com:5432/db", "production").ssl).toEqual({ rejectUnauthorized: false });
  });
});

describe("schema statements", () => {
  it("creates all five tables idempotently", () => {
    const joined = SCHEMA_STATEMENTS.join("\n");
    for (const table of ["users", "conversions", "brandKits", "customTemplates", "docVersions"]) {
      expect(joined).toContain(`CREATE TABLE IF NOT EXISTS "${table}"`);
    }
  });

  it("matches supabase/schema.sql tables", () => {
    const sql = fs.readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8").toLowerCase();
    for (const table of ["users", "conversions", "brandkits", "customtemplates", "docversions"]) {
      expect(sql).toContain(`create table if not exists "${table}"`);
    }
  });
});
