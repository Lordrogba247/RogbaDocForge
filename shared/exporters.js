import { cleanupParagraphs, detectHeadings } from "./smartFormat.js";

function esc(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function inlineMd(s) {
  let t = esc(s);
  t = t.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/\*(.+?)\*/g, "<em>$1</em>");
  t = t.replace(/__(.+?)__/g, "<u>$1</u>");
  return t;
}
export function buildHtmlDocument(rawText, opts = {}) {
  const title = opts.title || "Document";
  const cleaned = cleanupParagraphs(rawText || "");
  const lines = cleaned.split("\n");
  const detected = opts.autoHeadings === false
    ? lines.map((l) => ({ line: l, level: 0, text: l }))
    : detectHeadings(lines);
  const tocOn = !!opts.toc;
  let tableCount = 0;
  const accent = opts.brandAccent || "#6d28d9";
  const headingColor = opts.headingColor || "#000000";
  const font = opts.font || "Arial,Helvetica,sans-serif";
  const dir = opts.rtl ? "rtl" : "ltr";
  const alignCss = opts.align === "justify" ? "justify" : opts.align === "center" ? "center" : opts.align === "right" ? "right" : (opts.rtl ? "right" : "left");
  const body = [];
  if (opts.cover) {
    body.push("<div class='cover'><div class='bar'></div>");
    body.push("<h1>" + esc(title) + "</h1>");
    if (opts.coverName) body.push("<p class='cname'>" + esc(opts.coverName) + "</p>");
    if (opts.coverDate) body.push("<p class='cdate'>" + esc(opts.coverDate) + "</p>");
    body.push("</div>");
  } else {
    body.push("<h1 class='doctitle'>" + esc(title) + "</h1>");
  }
  if (tocOn) {
    body.push("<h2>Table of Contents</h2><ul>");
    detected.filter((d) => d.level > 0).forEach((d) => {
      body.push("<li style='margin-left:" + ((d.level - 1) * 18) + "px'>" + inlineMd((d.text || d.line).trim()) + "</li>");
    });
    body.push("</ul>");
  }
  const isTableRow = (t) => t.split("|").length >= 3 && !/^[|\s:\-]+$/.test(t);
  for (let i = 0; i < detected.length; i++) {
    const d = detected[i];
    const line = ((d.text || d.line) || "").trim();
    if (!line) continue;
    if (d.level === 1) { body.push("<h2>" + inlineMd(line) + "</h2>"); continue; }
    if (d.level === 2) { body.push("<h3>" + inlineMd(line) + "</h3>"); continue; }
    if (d.level === 3) { body.push("<h4>" + inlineMd(line) + "</h4>"); continue; }
    if (isTableRow(line)) {
      const rows = [line.split("|").map((c) => c.trim()).filter((c, idx, a) => !(c === "" && (idx === 0 || idx === a.length - 1)))];
      while (i + 1 < detected.length) {
        const nxt = ((detected[i + 1].text || detected[i + 1].line) || "").trim();
        if (detected[i + 1].level === 0 && (isTableRow(nxt) || /^[|\s:\-]+$/.test(nxt))) {
          if (isTableRow(nxt)) rows.push(nxt.split("|").map((c) => c.trim()).filter((c, idx, a) => !(c === "" && (idx === 0 || idx === a.length - 1))));
          i++;
        } else break;
      }
      if (rows.length >= 1) {
        tableCount++;
        const head = rows[0].map((c) => "<th>" + inlineMd(c) + "</th>").join("");
        const rowsHtml = rows.slice(1).map((r) => "<tr>" + r.map((c) => "<td>" + inlineMd(c) + "</td>").join("") + "</tr>").join("");
        body.push("<table class='tbl'><thead><tr>" + head + "</tr></thead><tbody>" + rowsHtml + "</tbody></table><p class='cap'>Table " + tableCount + "</p>");
        continue;
      }
      body.push("<p>" + inlineMd(line) + "</p>");
      continue;
    }
    if (/^[-*\u2022]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      const ordered = /^\d+[.)]\s+/.test(line);
      const items = [line.replace(ordered ? /^\d+[.)]\s+/ : /^[-*\u2022]\s+/, "")];
      while (i + 1 < detected.length) {
        const nxt = ((detected[i + 1].text || detected[i + 1].line) || "").trim();
        const re = ordered ? /^\d+[.)]\s+/ : /^[-*\u2022]\s+/;
        if (detected[i + 1].level === 0 && re.test(nxt)) { items.push(nxt.replace(re, "")); i++; }
        else break;
      }
      const tag = ordered ? "ol" : "ul";
      body.push("<" + tag + ">" + items.map((t) => "<li>" + inlineMd(t) + "</li>").join("") + "</" + tag + ">");
      continue;
    }
    body.push("<p>" + inlineMd(line) + "</p>");
  }
  (opts.images || []).forEach((im, i) => {
    if (!im.dataUrl) return;
    body.push("<div style='text-align:" + (im.align || "center") + "'><img src='" + im.dataUrl + "' style='max-width:100%'/><p class='cap'>Figure " + (i + 1) + ": " + esc(im.caption || "") + "</p></div>");
  });
  if (opts.watermark) body.push("<p class='watermark'>" + esc(opts.watermark) + "</p>");
  if (opts.signatureName) body.push("<div class='sig'>________________________________<br/><strong>" + esc(opts.signatureName) + "</strong><br/>" + esc(opts.signatureTitle || "") + "</div>");
  const css = "body{font-family:" + font + ";max-width:800px;margin:24px auto;padding:0 16px;line-height:1.6;color:#222;text-align:" + alignCss + "}"
    + ".doctitle{text-align:center;border-bottom:3px solid " + accent + ";padding-bottom:10px;color:" + headingColor + "}"
    + "h2{color:" + headingColor + "}h3{color:#333}.cover{text-align:center;padding:80px 0;border-bottom:3px solid " + accent + "}"
    + ".bar{width:40%;height:6px;background:" + accent + ";margin:0 auto 16px;border-radius:3px}"
    + ".tbl{border-collapse:collapse;width:100%;margin:8px 0}.tbl td,.tbl th{border:1px solid #999;padding:5px 8px;text-align:left}.tbl th{background:" + accent + ";color:#fff}"
    + ".cap{font-style:italic;font-size:12px;color:#555;text-align:center}.watermark{text-align:center;color:#999;font-weight:bold}.sig{margin-top:24px}";
  const head = opts.header ? "<header style='text-align:center;color:#666;font-size:12px'>" + esc(opts.header) + "</header>" : "";
  const foot = (opts.footer || opts.pageNumbers) ? "<footer style='text-align:center;color:#666;font-size:12px'>" + esc(opts.footer || "") + "</footer>" : "";
  return "<!DOCTYPE html><html dir='" + dir + "'><head><meta charset='utf-8'><title>" + esc(title) + "</title><style>" + css + "</style></head><body>" + head + body.join("\n") + foot + "</body></html>";
}
export function buildMarkdownDocument(rawText, opts = {}) {
  const title = opts.title || "Document";
  const cleaned = cleanupParagraphs(rawText || "");
  const lines = cleaned.split("\n");
  const detected = opts.autoHeadings === false
    ? lines.map((l) => ({ line: l, level: 0, text: l }))
    : detectHeadings(lines);
  const out = [];
  if (opts.cover) {
    out.push("# " + title);
    if (opts.coverName) out.push("\n*" + opts.coverName + "*");
    if (opts.coverDate) out.push("\n*" + opts.coverDate + "*");
    out.push("\n---\n");
  } else {
    out.push("# " + title + "\n");
  }
  if (opts.toc) {
    out.push("## Table of Contents\n");
    detected.filter((d) => d.level > 0).forEach((d) => {
      const pad = "  ".repeat(d.level - 1);
      out.push(pad + "- " + (d.text || d.line).trim());
    });
    out.push("");
  }
  let prevWasTableRow = false;
  detected.forEach((d, idx) => {
    const line = ((d.text || d.line) || "").trim();
    if (!line) { out.push(""); prevWasTableRow = false; return; }
    const isRow = d.level === 0 && line.split("|").length >= 3 && !/^[|\s:\-]+$/.test(line);
    if (d.level === 1) out.push("\n## " + line.replace(/^#{1,3}\s+/, ""));
    else if (d.level === 2) out.push("\n### " + line.replace(/^#{1,3}\s+/, ""));
    else if (d.level === 3) out.push("\n#### " + line.replace(/^#{1,3}\s+/, ""));
    else {
      out.push(line);
      if (isRow && !prevWasTableRow) {
        const next = detected[idx + 1] ? ((detected[idx + 1].text || detected[idx + 1].line) || "").trim() : "";
        const nextIsRow = next.split("|").length >= 3 && !/^[|\s:\-]+$/.test(next);
        const nextIsSep = /^[|\s:\-]+$/.test(next) && next.includes("-");
        if (nextIsRow && !nextIsSep) {
          const cols = line.split("|").map((c) => c.trim()).filter(Boolean).length;
          out.push("| " + Array(cols).fill("---").join(" | ") + " |");
        }
      }
    }
    prevWasTableRow = isRow;
  });
  return out.join("\n");
}
