-- RogbaDocForge / RogbaDox tables for Supabase Postgres.
-- Run this once in Supabase Dashboard > SQL Editor > New query > Run.
-- It is idempotent: running it again does not delete or duplicate data.
-- (The server also runs the same statements on boot, and
-- `npm run db:setup` applies them from your machine.)

do $$ begin
  create type "role" as enum ('user', 'admin');
exception when duplicate_object then null;
end $$;

create table if not exists "users" (
  "id" serial primary key,
  "openId" varchar(64) not null unique,
  "name" text,
  "email" varchar(320),
  "loginMethod" varchar(64),
  "role" "role" not null default 'user',
  "createdAt" timestamp not null default now(),
  "updatedAt" timestamp not null default now(),
  "lastSignedIn" timestamp not null default now()
);

create table if not exists "conversions" (
  "id" serial primary key,
  "userId" integer not null,
  "format" varchar(16) not null,
  "text" text not null,
  "fileName" varchar(256) not null,
  "fileUrl" text not null,
  "fileKey" text not null,
  "createdAt" timestamp not null default now()
);

create table if not exists "brandKits" (
  "id" serial primary key,
  "userId" integer not null unique,
  "logoUrl" text,
  "primaryColor" varchar(16) default '#6d28d9',
  "headingColor" varchar(16) default '#1e1b4b',
  "font" varchar(64) default 'Calibri',
  "watermark" varchar(128) default '',
  "signatureName" varchar(128) default '',
  "signatureTitle" varchar(128) default '',
  "updatedAt" timestamp not null default now()
);

create table if not exists "customTemplates" (
  "id" serial primary key,
  "userId" integer not null,
  "name" varchar(128) not null,
  "optionsJson" text not null,
  "createdAt" timestamp not null default now()
);

create table if not exists "docVersions" (
  "id" serial primary key,
  "userId" integer not null,
  "docKey" varchar(128) not null default 'main',
  "text" text not null,
  "label" varchar(128) default '',
  "createdAt" timestamp not null default now()
);

create index if not exists "conversions_userId_idx" on "conversions" ("userId");
create index if not exists "customTemplates_userId_idx" on "customTemplates" ("userId");
create index if not exists "docVersions_userId_docKey_idx" on "docVersions" ("userId", "docKey");
