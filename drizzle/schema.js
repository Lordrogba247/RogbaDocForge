import { integer, pgEnum, pgTable, serial, text, timestamp, varchar } from "drizzle-orm/pg-core";

// Supabase Postgres schema. Table and column names keep their original
// camelCase spelling (quoted identifiers in Postgres) so app code stays
// unchanged after the MySQL migration.
export const roleEnum = pgEnum("role", ["user", "admin"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: roleEnum("role").default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull()
});

export const conversions = pgTable("conversions", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  format: varchar("format", { length: 16 }).notNull(),
  text: text("text").notNull(),
  fileName: varchar("fileName", { length: 256 }).notNull(),
  fileUrl: text("fileUrl").notNull(),
  fileKey: text("fileKey").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});

// Brand kit per user: logo url, colors, fonts.
export const brandKits = pgTable("brandKits", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull().unique(),
  logoUrl: text("logoUrl"),
  primaryColor: varchar("primaryColor", { length: 16 }).default("#6d28d9"),
  headingColor: varchar("headingColor", { length: 16 }).default("#1e1b4b"),
  font: varchar("font", { length: 64 }).default("Calibri"),
  watermark: varchar("watermark", { length: 128 }).default(""),
  signatureName: varchar("signatureName", { length: 128 }).default(""),
  signatureTitle: varchar("signatureTitle", { length: 128 }).default(""),
  updatedAt: timestamp("updatedAt").defaultNow().$onUpdate(() => new Date()).notNull()
});

// Saved custom templates: user-owned format presets.
export const customTemplates = pgTable("customTemplates", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  optionsJson: text("optionsJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});

// Document versions: snapshots of editor text per user doc slot.
export const docVersions = pgTable("docVersions", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull(),
  docKey: varchar("docKey", { length: 128 }).notNull().default("main"),
  text: text("text").notNull(),
  label: varchar("label", { length: 128 }).default(""),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});
