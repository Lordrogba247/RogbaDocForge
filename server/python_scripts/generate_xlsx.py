#!/usr/bin/env python3
"""Generate an Excel (.xlsx) spreadsheet from text input.

Parsing order matters: pipe tables first (our templates + markdown),
then tab, then CSV. The old version ran CSV first, so a pipe table
containing commas was mangled into comma columns. Empty cells are
kept (column alignment), markdown separator rows are dropped, numbers
and =formulas are written as real typed cells, column widths are
capped, header row is frozen + filterable.
"""
import sys, os, csv, io, re

SEPARATOR_RE = re.compile(r'^[\|\s:\-]+$')
NUMBER_RE = re.compile(r'^-?\d{1,3}(,\d{3})*(\.\d+)?$|^-?\d+(\.\d+)?$')
MONEY_RE = re.compile(r'^[₦$£€]\s?(-?[\d,]+(?:\.\d+)?)$')
PERCENT_RE = re.compile(r'^(-?\d+(?:\.\d+)?)%$')


def split_pipe(line):
    cells = [c.strip() for c in line.strip().strip('|').split('|')]
    return cells


def detect_and_parse(text):
    lines = [l.strip() for l in text.strip().split('\n') if l.strip()]
    if not lines:
        return []
    # 1. Pipe table (majority of lines contain |)
    pipe_lines = [l for l in lines if '|' in l]
    if len(pipe_lines) >= 2 and len(pipe_lines) >= len(lines) * 0.6:
        rows = [split_pipe(l) for l in pipe_lines if not SEPARATOR_RE.match(l)]
        if len(rows) >= 1 and max(len(r) for r in rows) >= 2:
            return rows
    # 2. Tab-separated
    if all('\t' in l for l in lines):
        rows = [[c.strip() for c in l.split('\t')] for l in lines]
        if len(rows[0]) >= 2:
            return rows
    # 3. CSV (quoted fields handled by csv module)
    if all(',' in l for l in lines) and len(lines) >= 2:
        try:
            rows = [[c.strip() for c in row] for row in csv.reader(io.StringIO(text)) if row]
            if len(rows) >= 2 and len(rows[0]) >= 2:
                return rows
        except Exception:
            pass
    # 4. Multi-space aligned columns
    if len(lines) >= 3:
        rows = [re.split(r'\s{2,}', l) for l in lines]
        if len(rows[0]) >= 2 and len(set(len(r) for r in rows)) == 1:
            return rows
    return [[l] for l in lines]


def typed_value(raw):
    """Return (value, number_format) with numbers/formulas typed."""
    v = (raw or '').strip()
    if v.startswith('=') and len(v) > 1:
        return v, None
    m = MONEY_RE.match(v)
    if m:
        return float(m.group(1).replace(',', '')), '#,##0.00'
    m = PERCENT_RE.match(v)
    if m:
        return float(m.group(1)) / 100.0, '0.0%'
    if NUMBER_RE.match(v):
        num = float(v.replace(',', ''))
        return (int(num) if num == int(num) and '.' not in v else num), '#,##0.##'
    return v, None


def main():
    import openpyxl
    from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
    from openpyxl.utils import get_column_letter

    if len(sys.argv) < 3:
        print("Usage: python3 generate_xlsx.py <input_text_file> <output_path> [title]", file=sys.stderr)
        sys.exit(1)
    text_file, output_path = sys.argv[1], sys.argv[2]
    title = sys.argv[3] if len(sys.argv) > 3 else "Spreadsheet"
    with open(text_file, 'r', encoding='utf-8') as f:
        text = f.read()

    rows = detect_and_parse(text)
    wb = openpyxl.Workbook()
    ws = wb.active
    sheet = re.sub(r'[\[\]:*?/\\]', ' ', title or 'Data').strip()[:31] or 'Data'
    ws.title = sheet

    header_font = Font(name='Calibri', size=12, bold=True, color='FFFFFF')
    header_fill = PatternFill(start_color='1E1B4B', end_color='1E1B4B', fill_type='solid')
    header_align = Alignment(horizontal='center', vertical='center', wrap_text=True)
    cell_font = Font(name='Calibri', size=11)
    total_font = Font(name='Calibri', size=11, bold=True)
    cell_align = Alignment(vertical='center', wrap_text=True)
    num_align = Alignment(vertical='center', horizontal='right')
    thin = Side(style='thin', color='D1D5DB')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    stripe = PatternFill(start_color='F5F3FF', end_color='F5F3FF', fill_type='solid')

    if not rows:
        ws.cell(row=1, column=1, value=text)
        wb.save(output_path)
        print(output_path)
        return

    cols = max(len(r) for r in rows)
    is_table = cols >= 2 and len(rows) >= 2
    for ri, row in enumerate(rows, 1):
        is_total = ri > 1 and bool(row) and re.match(r'^(total|grand total|sum)\b', row[0].strip(), re.I)
        for ci in range(1, cols + 1):
            raw = row[ci - 1] if ci - 1 < len(row) else ''
            cell = ws.cell(row=ri, column=ci)
            cell.border = border
            if ri == 1 and is_table:
                cell.value = raw
                cell.font = header_font
                cell.fill = header_fill
                cell.alignment = header_align
            else:
                value, fmt = typed_value(raw)
                cell.value = value
                if fmt:
                    cell.number_format = fmt
                cell.font = total_font if is_total else cell_font
                cell.alignment = num_align if isinstance(value, (int, float)) or (isinstance(value, str) and value.startswith('=')) else cell_align
                if ri % 2 == 0 and not is_total:
                    cell.fill = stripe
        # Row height grows with wrapped content, capped.
        longest = max((len(str(c)) for c in row), default=0)
        ws.row_dimensions[ri].height = 30 if longest > 60 else (22 if ri == 1 and is_table else 18)

    for ci in range(1, cols + 1):
        widths = [len(str(rows[r][ci - 1])) for r in range(len(rows)) if ci - 1 < len(rows[r])]
        width = max(widths) if widths else 12
        ws.column_dimensions[get_column_letter(ci)].width = min(max(width + 2, 12), 42)

    if is_table:
        ws.freeze_panes = 'A2'
        ws.auto_filter.ref = f"A1:{get_column_letter(cols)}{len(rows)}"
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.page_setup.orientation = 'landscape' if cols > 5 else 'portrait'
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.print_title_rows = '1:1'

    wb.save(output_path)
    print(output_path)


if __name__ == '__main__':
    try:
        main()
    except ImportError as e:
        print(f"Error importing dependencies: {e}", file=sys.stderr); sys.exit(1)
    except Exception as e:
        print(f"Error generating Excel: {e}", file=sys.stderr); sys.exit(1)
