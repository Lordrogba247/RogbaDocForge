// Storage helpers backed by Supabase Storage (a public bucket named
// "conversions"). Replaces the old Manus-only "Forge" storage backend,
// which only worked inside Manus's own hosting.

import { createClient } from "@supabase/supabase-js";
import { ENV } from "./_core/env";

const BUCKET = "conversions";

let _supabaseAdmin = null;
export const isStorageConfigured = Boolean(ENV.supabaseUrl && ENV.supabaseServiceRoleKey);
function getSupabaseAdmin() {
  if (_supabaseAdmin) return _supabaseAdmin;
  if (!isStorageConfigured) return null;
  // The service role key bypasses Row Level Security, so this client must
  // only ever be used on the server — never sent to the browser.
  _supabaseAdmin = createClient(ENV.supabaseUrl, ENV.supabaseServiceRoleKey);
  return _supabaseAdmin;
}

function normalizeKey(relKey) {
  return relKey.replace(/^\/+/, "");
}

// Download names use spaces ("What Do I Say by TFA.pptx"), so storage
// keys do too. Keys are fine with spaces; URLs must percent-encode them.
function encodeUrlSpaces(url) {
  return (url || "").replace(/ /g, "%20");
}

/**
 * Upload a file's contents and return its key + a public URL.
 * @example
 * const { url } = await storagePut("conversions/123/file.docx", buffer, "application/...");
 */
export async function storagePut(relKey, data, contentType = "application/octet-stream") {
  const supabase = getSupabaseAdmin();
  const key = normalizeKey(relKey);
  if (!supabase) {
    // Storage is not configured (no SUPABASE_SERVICE_ROLE_KEY). Instead of
    // failing the whole conversion after the file was generated, return the
    // file inline as a data URL so the user can still download it. History
    // saving is skipped for inline files (see conversion router), because a
    // data URL is not a durable link.
    console.warn("[Storage] SUPABASE_SERVICE_ROLE_KEY not set. Returning file inline; it will not be saved to history.");
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    return { key, url: `data:${contentType};base64,${buf.toString("base64")}`, inline: true };
  }
  const { error } = await supabase.storage.from(BUCKET).upload(key, data, {
    contentType,
    upsert: true
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  const { data: publicUrlData } = supabase.storage.from(BUCKET).getPublicUrl(key);
  // Supabase honours ?download=<name> with a Content-Disposition header, so
  // the browser saves the clean document name instead of the storage path.
  const downloadName = key.split("/").pop();
  const url = downloadName
    ? `${encodeUrlSpaces(publicUrlData.publicUrl)}?download=${encodeURIComponent(downloadName)}`
    : encodeUrlSpaces(publicUrlData.publicUrl);
  return {
    key,
    url,
    inline: false
  };
}

export async function storageGet(relKey) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Storage config missing: set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  const key = normalizeKey(relKey);
  const { data: publicUrlData } = supabase.storage.from(BUCKET).getPublicUrl(key);
  return {
    key,
    url: encodeUrlSpaces(publicUrlData.publicUrl)
  };
}

export async function storageGetSignedUrl(relKey) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Storage config missing: set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  const key = normalizeKey(relKey);
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(key, 60 * 60);
  if (error) {
    throw new Error(`Storage signed URL failed: ${error.message}`);
  }
  return encodeUrlSpaces(data.signedUrl);
}
