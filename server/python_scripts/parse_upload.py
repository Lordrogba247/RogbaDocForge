#!/usr/bin/env python3
"""Parse uploaded .txt/.md/.html/.csv/.docx/.pdf into plain text."""
import sys, os, re, html as htmlmod
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from text_repair import repair_split_words

def parse_txt(path):
    for enc in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            with open(path, 'r', encoding=enc) as f:
                return f.read()
        except Exception:
            continue
    return ""

def parse_html(path):
    raw = parse_txt(path)
    raw = re.sub(r'<(script|style)[^>]*>.*?</\1>', '\n', raw, flags=re.S | re.I)
    raw = re.sub(r'<br\s*/?>', '\n', raw, flags=re.I)
    raw = re.sub(r'</(p|div|h[1-6]|li|tr|ul|ol)>', '\n', raw, flags=re.I)
    raw = re.sub(r'<li[^>]*>', '- ', raw, flags=re.I)
    raw = re.sub(r'<h([1-6])[^>]*>', lambda m: '#' * int(m.group(1)) + ' ', raw, flags=re.I)
    raw = re.sub(r'<[^>]+>', '', raw)
    return htmlmod.unescape(raw)

def parse_csv(path):
    try:
        import csv
        out = []
        with open(path, 'r', encoding='utf-8-sig', newline='') as f:
            for row in csv.reader(f):
                out.append(' | '.join(c.strip() for c in row))
        return '\n'.join(out)
    except Exception:
        return parse_txt(path)

def parse_docx(path):
    try:
        from docx import Document
        doc = Document(path)
        parts = []
        for p in doc.paragraphs:
            t = (p.text or '').strip()
            if not t:
                continue
            style = (p.style.name or '').lower()
            # PDF->Word round-trips bake page numbers into paragraph
            # starts: "12 SECTION ONE", "15 04. When you need...",
            # "13 When the favour requires...". Strip them so DOCX
            # structure matches the original document.
            if 'heading' in style:
                t = re.sub(r'^\d{1,3}\s+(?=[A-Z])', '', t)
            elif re.match(r'^\d{1,3}\s+\d{1,2}\.\s', t):
                t = re.sub(r'^\d{1,3}\s+', '', t)
            elif len(t) > 80 and re.match(r'^\d{1,3}\s+[A-Z✓☐□]', t):
                t = re.sub(r'^\d{1,3}\s+', '', t)
            if 'heading 1' in style:
                parts.append('# ' + t)
            elif 'heading 2' in style:
                parts.append('## ' + t)
            elif 'heading 3' in style:
                parts.append('### ' + t)
            elif 'list bullet' in style:
                parts.append('- ' + t)
            elif 'list number' in style:
                parts.append('1. ' + t)
            else:
                parts.append(t)
        for tbl in doc.tables:
            for row in tbl.rows:
                parts.append(' | '.join(c.text.strip() for c in row.cells))
        return repair_split_words('\n'.join(parts))
    except ImportError as e:
        print("need python-docx: " + str(e), file=sys.stderr)
        sys.exit(2)
    except Exception as e:
        print("docx parse failed: " + str(e), file=sys.stderr)
        sys.exit(1)

DOT_LEADER_RE = re.compile(r"\.{4,}\s*\d*\s*$")
PAGE_NUM_RE = re.compile(r"^\d{1,4}$")

def _is_heading_line(line):
    if len(line) > 90:
        return False
    letters = [c for c in line if c.isalpha()]
    if len(letters) >= 3 and line == line.upper():
        return True
    return bool(re.match(r"^(chapter|section|part)\s+\w+", line, re.I) or re.match(r"^\d{1,2}\.\s+[A-Z]", line))

def clean_pdf_pages(pages):
    """Turn raw per-page PDF text into clean document text.

    Real manuscripts (e.g. a 79-page toolkit) otherwise convert badly:
    standalone page numbers become headings, contents dot-leader lines
    become duplicate sections, and every wrapped line becomes its own
    paragraph. Strip page numbers and dot leaders, rejoin wrapped lines
    into paragraphs, keep heading lines separate.
    """
    out = []
    for page in pages:
        lines = [ln.strip() for ln in (page or "").splitlines()]
        # Drop standalone page numbers at page edges (and anywhere a lone
        # number sits between blank lines).
        cleaned = []
        for i, ln in enumerate(lines):
            if PAGE_NUM_RE.match(ln):
                prev = lines[i - 1] if i else ""
                nxt = lines[i + 1] if i + 1 < len(lines) else ""
                if not prev or not nxt:
                    continue
            if DOT_LEADER_RE.search(ln):
                continue  # contents entry; TOC is regenerated downstream
            cleaned.append(ln)
        buf = ""
        def flush():
            nonlocal buf
            if buf.strip():
                out.append(buf.strip())
            buf = ""
        for ln in cleaned:
            if not ln:
                flush()
                continue
            if _is_heading_line(ln):
                flush()
                out.append(ln)
                continue
            if not buf:
                buf = ln
            elif buf.endswith("-") and ln[:1].islower():
                buf = buf[:-1] + ln  # de-hyphenate wrapped word
            elif buf[-1] in ".!?:;\"\u201d)":
                # Previous line ended a sentence; a new capitalised line is
                # usually a new paragraph in these manuscripts, but only
                # break when the buffer is already substantial.
                if len(buf) > 240 and ln[:1].isupper():
                    flush()
                    buf = ln
                else:
                    buf += " " + ln
            else:
                buf += " " + ln
        flush()
    return "\n".join(out)

def parse_pdf(path):
    try:
        from pypdf import PdfReader
    except ImportError:
        try:
            from PyPDF2 import PdfReader
        except ImportError as e:
            print("need pypdf: " + str(e), file=sys.stderr)
            sys.exit(2)
    try:
        r = PdfReader(path)
        return repair_split_words(clean_pdf_pages([(pg.extract_text() or "") for pg in r.pages]))
    except Exception as e:
        print("pdf parse failed: " + str(e), file=sys.stderr)
        sys.exit(1)

def _main():
    if len(sys.argv) < 3:
        print("Usage: parse_upload.py <input_path> <ext>", file=sys.stderr)
        sys.exit(1)
    inp, ext = sys.argv[1], sys.argv[2].lower().lstrip('.')
    if ext == 'txt' or ext == 'md' or ext == 'markdown':
        print(parse_txt(inp))
    elif ext == 'html' or ext == 'htm':
        print(parse_html(inp))
    elif ext == 'csv':
        print(parse_csv(inp))
    elif ext == 'docx':
        print(parse_docx(inp))
    elif ext == 'pdf':
        print(parse_pdf(inp))
    else:
        print("unsupported type: " + ext, file=sys.stderr)
        sys.exit(3)

if __name__ == '__main__':
    _main()
