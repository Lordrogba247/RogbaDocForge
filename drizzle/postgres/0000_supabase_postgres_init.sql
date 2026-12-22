CREATE TYPE "public"."role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TABLE "brandKits" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"logoUrl" text,
	"primaryColor" varchar(16) DEFAULT '#6d28d9',
	"headingColor" varchar(16) DEFAULT '#1e1b4b',
	"font" varchar(64) DEFAULT 'Calibri',
	"watermark" varchar(128) DEFAULT '',
	"signatureName" varchar(128) DEFAULT '',
	"signatureTitle" varchar(128) DEFAULT '',
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "brandKits_userId_unique" UNIQUE("userId")
);
--> statement-breakpoint
CREATE TABLE "conversions" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"format" varchar(16) NOT NULL,
	"text" text NOT NULL,
	"fileName" varchar(256) NOT NULL,
	"fileUrl" text NOT NULL,
	"fileKey" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customTemplates" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"name" varchar(128) NOT NULL,
	"optionsJson" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "docVersions" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"docKey" varchar(128) DEFAULT 'main' NOT NULL,
	"text" text NOT NULL,
	"label" varchar(128) DEFAULT '',
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"openId" varchar(64) NOT NULL,
	"name" text,
	"email" varchar(320),
	"loginMethod" varchar(64),
	"role" "role" DEFAULT 'user' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_openId_unique" UNIQUE("openId")
);
