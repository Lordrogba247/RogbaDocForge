#!/usr/bin/env python3
"""Generate a polished PowerPoint deck from text / long documents.

Benchmarked against high-quality AI-made decks: neat/subtle design,
tinted row cards with icon badges, short clean titles, fuller sentences
with short citations, chapter dividers, outline, aim slide, full
paginated references, and a user-controlled depth:
  concise    - fewer, shorter bullets, tiny sections merged
  standard   - balanced deck, full references
  expatiated - more detail: more bullets, dense sections split,
               subsections promoted, full references
A free-text instruction ("expatiate and add more details", "keep it
brief", "no icons"...) is also honoured.
"""
import sys, os, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from text_repair import repair_split_words

DEPTHS = {
    'concise':    dict(bullets_per_slide=4, bullet_chars=150, slide_chars=560,
                       section_budget=4, per_paragraph=1, refs_per_slide=0,
                       dividers=True, merge_tiny=2),
    'standard':   dict(bullets_per_slide=5, bullet_chars=200, slide_chars=900,
                       section_budget=5, per_paragraph=1, refs_per_slide=7,
                       dividers=True, merge_tiny=1),
    'expatiated': dict(bullets_per_slide=5, bullet_chars=240, slide_chars=1050,
                       section_budget=6, per_paragraph=2, refs_per_slide=7,
                       dividers=True, merge_tiny=1),
}
CFG = dict(DEPTHS['standard'])
SHOW_ICONS = True

CHAPTER_RE = re.compile(r'^(chapter|section)\s+([0-9]+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b[:\.\-]?\s*(.*)$', re.I)
BONUS_RE = re.compile(r'^bonus\s+(section|chapter)\b[:\.\-]?\s*(.*)$', re.I)
# Front matter never belongs on a title/outline slide for a rushed presenter.
FRONT_MATTER_RE = re.compile(r'^(copyright(\s*&\s*use)?|contents|table of contents|dedication|acknowledgements?|all rights reserved|isbn.*|connect with .+)$', re.I)
CONTENTS_RE = re.compile(r'^(contents|table of contents)$', re.I)
# DOCX headings carry page numbers: "# 12 SECTION ONE", "# 2 COPYRIGHT & USE",
# "# 11 CONNECT WITH TFA". Strip the page number so structure detection
# works the same for DOCX input as for PDF input.
PAGE_PREFIX_RE = re.compile(
    r'^\d{1,3}\s+(?=(chapter|section|bonus|copyright|contents|connect\b|'
    r'[A-Z][A-Z &\'\-]{2,}$|[A-Z][A-Z &\'\-]{2,}\b))', re.I)
NUMBERED_RE = re.compile(r'^(\d+(?:\.\d+){0,3})[\.\)\:\-]?\s+(\S.*)$')
BULLET_RE = re.compile(r'^[-*\u2022]\s+(.*)$')
FIGURE_RE = re.compile(r'^(figure|fig\.|table)\s+\d', re.I)
CITATION_ONLY_RE = re.compile(r'^\([^)]{0,80}\)\.?$')
NOISE_RE = re.compile(r'[\s_\-]*\(?(corrected|final|copy|edited|revised|updated|new)\)?$', re.I)


def apply_options(options):
    """Depth + free-text instruction -> config. Returns depth name."""
    global CFG, SHOW_ICONS
    options = options or {}
    depth = str(options.get('depth') or 'standard').lower()
    if depth not in DEPTHS:
        depth = 'standard'
    instruction = str(options.get('instruction') or '').lower()
    if re.search(r'expatiat|expand|more detail|detailed|elaborat|in depth|comprehensive', instruction):
        depth = 'expatiated'
    elif re.search(r'\bbrief\b|concise|short|summary only|few slides', instruction):
        depth = 'concise'
    if re.search(r'no icons|without icons|plain', instruction):
        SHOW_ICONS = False
    CFG = dict(DEPTHS[depth])
    if re.search(r'full references|all references', instruction):
        CFG['refs_per_slide'] = CFG['refs_per_slide'] or 6
    if re.search(r'selected references|few references', instruction):
        CFG['refs_per_slide'] = 0
    return depth


def clean_line(line):
    line = line.replace('\t', ' ').strip()
    line = re.sub(r'[\uf000-\uf8ff]', ' ', line)      # PDF private-use bullets
    line = line.replace('[ ]', '✓').replace('☐', '✓').replace('□', '✓')
    # Split-word artifacts ("te acher", "communicat ion") are repaired
    # document-wide by text_repair.repair_split_words before parsing.
    line = re.sub(r'\b([a-z])([A-Z]{3,})\b', lambda m: m.group(1).upper() + m.group(2).lower(), line)
    line = re.sub(r'\s+', ' ', line)
    line = re.sub(r'\*\*(.*?)\*\*', r'\1', line)
    line = re.sub(r'(?<!\w)\*(.*?)\*(?!\w)', r'\1', line)
    return line.strip()


def clean_title(raw):
    t = clean_line(raw or '')
    t = re.sub(r'^\d+(\.\d+)*[\.\)\:\-]?\s+', '', t)          # strip numbering
    t = re.sub(r'^#+\s*', '', t)
    t = NOISE_RE.sub('', t).strip(' _-()')
    t = t.replace('_', ' ')
    if t.isupper() or t.islower():
        small = {'of', 'the', 'and', 'in', 'on', 'for', 'to', 'a', 'an', 'with'}
        def _cap(w, i):
            bare = re.sub(r'[^A-Za-z]', '', w)
            if bare in ('TFA','CBT','APA','MLA','AI','IT','UK','USA','PDF','CV','HR','ICT','STEM','ISBN'):
                return bare + w[len(bare):]  # keep known acronyms only
            return w.lower() if i and w.lower() in small else w.capitalize()
        t = ' '.join(_cap(w, i) for i, w in enumerate(t.split()))
    # Grammar/shortening fixes seen in real documents
    t = re.sub(r'^([A-Z]{3,})(\s+—)', lambda m: m.group(1).capitalize() + m.group(2), t)
    t = re.sub(r'^Pathophysiological of\b', 'Pathophysiology of', t)
    t = re.sub(r'\s+Underlying\s+', ' — ', t)
    truncated = False
    if len(t) > 80:
        truncated = True
        cut = t[:80]
        for sep in (' — ', ': ', ' and ', ' or ', ', '):
            i = cut.rfind(sep)
            if i > 35:
                t = cut[:i]
                break
        else:
            t = cut.rsplit(' ', 1)[0]
    # Never end a slide title mid-thought ("...that you'll", "...document or").
    # Pronouns only dangle when we truncated: a complete title like
    # "When someone disappoints you" must keep its final "you".
    t = re.sub(r'\s+(and|or|to|the|a|an|for|with|of|in|on)$', '', t, flags=re.I)
    if truncated:
        t = re.sub(r'\s+(that|you\'ll|you|your|be|is|are)$', '', t, flags=re.I)
        t = re.sub(r'\s+(and|or|to|the|a|an|for|with|of|in|on)$', '', t, flags=re.I)
    return t.strip(' .:-—')


def is_all_caps_heading(line):
    letters = re.sub(r'[^A-Za-z]', '', line)
    return (len(letters) >= 3 and letters == letters.upper()
            and len(line) <= 80 and len(line.split()) <= 10
            and not line.endswith(('.', ',', ';')))


def classify(line):
    if not line:
        return ('skip', 0, '')
    # DOCX parse emits markdown headings ("# 12 SECTION ONE"); PDF parse
    # emits plain lines ("SECTION ONE"). Normalise both to the same
    # structure: a markdown heading is a heading, NOT automatically a
    # chapter - only CHAPTER/SECTION/BONUS lines are chapters. Treating
    # every "#" as a chapter destroyed dividers/outline for DOCX input.
    md_level = 0
    txt = line
    m = re.match(r'^(#{1,4})\s+(.*)$', line)
    if m:
        md_level = len(m.group(1))
        txt = m.group(2).strip()
    txt = PAGE_PREFIX_RE.sub('', txt)
    txt = re.sub(r'^\d{1,3}\s+(?=✓)', '', txt)
    if re.search(r'\.{4,}', txt):  # contents dot leaders leaked into body
        return ('skip', 0, '')
    if FRONT_MATTER_RE.match(txt):
        return ('frontmatter', 1, txt)
    m = CHAPTER_RE.match(txt) or BONUS_RE.match(txt)
    if m and len(txt) <= 80:
        return ('chapter', 1, txt)
    if re.match(r'^[A-Z]{2,6}\.$', txt):
        return ('skip', 0, '')  # author signature line, e.g. "TFA."
    if FIGURE_RE.match(txt) or CITATION_ONLY_RE.match(txt):
        return ('skip', 0, '')
    if md_level:
        return ('heading', md_level + 1, txt)
    m = BULLET_RE.match(txt)
    if m:
        return ('bullet', 0, m.group(1).strip())
    m = NUMBERED_RE.match(txt)
    if m:
        num, rest = m.group(1), m.group(2).strip()
        depth = num.count('.') + 1
        if len(txt) <= 95 and len(rest.split()) <= 12 and not rest.endswith('.'):
            return ('heading', min(depth + 1, 4), txt)
        if depth == 1 and len(txt) <= 95:
            return ('bullet', 0, rest)
        if depth == 1:
            # Long numbered paragraph: keep the number so parse_sections
            # can split a merged scenario heading from its body.
            return ('body', 0, txt)
    if is_all_caps_heading(txt):
        return ('heading', 2, txt)
    return ('body', 0, txt)


INCOMPLETE_HEADING_RE = re.compile(
    r'\b(your|the|a|an|to|for|with|of|and|or|that|unnecessary|without|'
    r"you'll|be|is|are|will|would|can|could|should)$", re.I)


def parse_sections(text):
    text = repair_split_words(text.replace('\r\n', '\n'))
    lines = [clean_line(l) for l in text.split('\n')]
    # A contents page lists chapters ahead; its entries (numbered,
    # dot-leader, ALL-CAPS) must all be dropped until the first real
    # chapter. Copyright front matter, by contrast, ends at the first
    # real heading (author's note / how-to-use are kept as intro slides).
    has_chapter = any(classify(l)[0] == 'chapter' for l in lines if l)
    chapters = [{'title': None, 'subtitle': '', 'sections': []}]
    chapter = chapters[0]
    section = None
    pending_subtitle = False
    skipping_front = False
    skipping_contents = False

    def new_section(title, level):
        nonlocal section
        section = {'title': title, 'level': level, 'items': []}
        chapter['sections'].append(section)
        return section

    idx = 0
    while idx < len(lines):
        line = lines[idx]
        idx += 1
        if not line:
            continue
        kind, level, txt = classify(line)
        if kind == 'skip':
            continue
        if kind == 'frontmatter':
            # Drop copyright/contents/connect entirely.
            if CONTENTS_RE.match(txt) and has_chapter:
                skipping_contents = True
            else:
                skipping_front = True
            section = None
            continue
        if skipping_contents:
            if kind != 'chapter':
                continue
            skipping_contents = False
        if skipping_front:
            if kind == 'chapter' or (kind == 'heading' and is_all_caps_heading(txt)):
                skipping_front = False
            else:
                continue
        # Heading split across lines: "ONE MORE THING: DON'T LET TEMPLATES
        # REPLACE YOUR" + "VOICE", or a heading ending mid-phrase whose
        # continuation starts the next body line ("...without unnecessary"
        # + "apologies or pressure. ...").
        if kind == 'heading' and INCOMPLETE_HEADING_RE.search(txt):
            while idx < len(lines) and not lines[idx]:
                idx += 1
            if idx < len(lines):
                nkind, _, ntxt = classify(lines[idx])
                if nkind == 'heading' and len(ntxt.split()) <= 4:
                    txt = f"{txt} {ntxt}"
                    idx += 1
                elif nkind == 'body' and ntxt[:1].islower():
                    first, _, rest = ntxt.partition('. ')
                    if len(first.split()) <= 6:
                        txt = f"{txt} {first}"
                        lines[idx] = rest
                        if not rest:
                            idx += 1
        if kind == 'chapter':
            m = CHAPTER_RE.match(txt)
            label = f"{m.group(1).title()} {m.group(2).title()}" if m else clean_title(txt)
            chapter = {'title': label, 'subtitle': clean_title(m.group(3)) if m and m.group(3) else '',
                       'sections': []}
            chapters.append(chapter)
            section = None
            pending_subtitle = not chapter['subtitle']
            continue
        if pending_subtitle:
            pending_subtitle = False
            if kind == 'heading' and is_all_caps_heading(txt):
                chapter['subtitle'] = clean_title(txt)
                new_section(txt, 2)  # chapter intro text lives here
                continue
        if kind == 'heading':
            if level >= 4 and section is not None and section['level'] < 4:
                section['items'].append(('subhead', txt))
            else:
                new_section(txt, level)
            continue
        # DOCX paragraphs sometimes merge a numbered scenario heading into
        # its body: "04. When you need to request more time or an
        # extension Maybe you have an assignment..." Split heading/body
        # so the scenario gets its own slide, as in the PDF path.
        if kind in ('body', 'bullet'):
            m = (re.match(r'^(\d{1,2}\.\s+(?:When|How|What|Why|Where)\b[^.!?]{8,85}?)\s+'
                          r'(Maybe|Perhaps|Professional|Polite|Warm|Short|Casual|Hello|You|'
                          r'There|It|This|If|After|Before|Sometimes|Often|Many|Most|Some|When|'
                          r'Your|The|Someone)\b(.*)$', txt)
                 or re.match(r'^(\d{1,2}\.\s+[A-Z][A-Z ]+ — [^?]+\?)\s+(.*)$', txt))
            if m and len(m.group(1).split()) <= 14:
                new_section(m.group(1), 2)
                rest = (m.group(2) + m.group(3)) if m.lastindex == 3 else m.group(2)
                section['items'].append(('body', rest.strip()))
                continue
        if section is None:
            new_section(None, 2)
        section['items'].append((kind, txt))
    return [c for c in chapters if c['title'] or c['sections']]


STOP = set('the a an and or of to in for on with is are was were be been being this that these those it its as at by from'.split())
KEYWORDS = ('found', 'show', 'significant', 'therefore', 'however', 'effect', 'result',
            'aim', 'objective', 'conclude', 'recommend', 'important', 'increase',
            'decrease', 'reduce', 'improve', 'associated', 'evidence', 'suggest',
            'prevalence', 'risk', 'impair', 'affect')


def split_sentences(paragraph):
    p = re.sub(r'\b(e\.g|i\.e|et al|Dr|Mr|Mrs|Fig|No)\.', r'\1<DOT>', paragraph)
    p = re.sub(r'(\d)\.(\d)', r'\1<DOT>\2', p)
    # Quote-aware: never split inside a quoted template, otherwise bullets
    # end mid-quote ('...unable to open the file.') and fragments of the
    # next template ('Direct "I wasn\'t.') become bullets of their own.
    parts, start = [], 0
    for m in re.finditer(r'(?<=[.!?])\s+(?=[A-Z0-9(])', p):
        before = p[start:m.start()]
        if before.count('"') % 2 == 1:
            continue  # inside a straight-quoted passage
        if before.count('“') > before.count('”'):
            continue  # inside a curly-quoted passage
        parts.append(p[start:m.start()])
        start = m.end()
    parts.append(p[start:])
    return [s.replace('<DOT>', '.').strip() for s in parts if len(s.strip()) > 25]


def shorten_citations(s):
    """Keep one short citation, drop citation clutter.
    '(Wickwire et al., 2025)' stays; '(A, 2024; B, 2025)' -> '(A, 2024)'."""
    def repl(m):
        inner = m.group(1)
        first = inner.split(';')[0].strip()
        # Author list -> first author et al.
        mm = re.match(r'^([A-Z][A-Za-zÀ-ÿ\'\-]+)(?:\s*,\s*[A-Z]\.)+', first)
        year = re.search(r'(19|20)\d{2}', first)
        if mm and year:
            first = f"{mm.group(1)} et al., {year.group(0)}"
        return f"({first})"
    s = re.sub(r'\(([^)]*\b(?:19|20)\d{2}[^)]*)\)', repl, s)
    s = re.sub(r'\s*\[[0-9,\s\-]+\]', '', s)
    s = re.sub(r'\[Author names[^\]]*\]', '', s)
    return re.sub(r'\s+', ' ', s).strip()


def _close_quote(text):
    """Close an excerpted quote so bullets never dangle mid-template."""
    if text.count('"') % 2 == 1:
        return text + '"'
    if text.count('“') > text.count('”'):
        return text + '”'
    return text


def trim_bullet(s, limit=None):
    limit = limit or CFG['bullet_chars']
    s = shorten_citations(s).strip(' ;,')
    # Drop a leading closing-quote fragment from a template that started
    # in the previous paragraph: 'Thank you for your patience." TFA tip...'
    s = re.sub(r'^[^"]{0,80}[.!?]"[”]?\s+', '', s)
    if s and s[0].islower():
        s = s[0].upper() + s[1:]
    if len(s) <= limit:
        return _close_quote(s)
    # Keep trailing short citation if present
    cite = ''
    m = re.search(r'\s*(\([^)]*(?:19|20)\d{2}\))\.?$', s)
    if m:
        cite = ' ' + m.group(1)
        s = s[:m.start()]
        limit -= len(cite)
    cut = s[:limit]
    # Never cut mid-quote: if the cut lands inside a quoted template,
    # either extend to the closing quote (when close) or cut before the
    # quote opens, so bullets never end like '...open the file.' with
    # the rest of the template missing.
    if cut.count('"') % 2 == 1 or cut.count('“') > cut.count('”'):
        close = min([i for i in (s.find('"', limit), s.find('”', limit)) if i != -1],
                    default=-1)
        if close != -1 and close <= limit + 70:
            return s[:close + 1].rstrip(' ,;') + cite
        open_at = max(cut.rfind('"'), cut.rfind('“'))
        if open_at > limit * 0.4:
            return cut[:open_at].rstrip(' ,;:') + cite + '.'
    # Prefer a sentence boundary inside the limit. When that boundary is
    # inside a quoted template, close the quote: the bullet is then a
    # clean excerpt instead of ending mid-quote.
    sent = max(cut.rfind('. '), cut.rfind('! '), cut.rfind('? '))
    if sent > limit * 0.55:
        return _close_quote(cut[:sent + 1]) + cite
    for sep in ('; ', ', ', ' — ', ' - ', ' which ', ' although ', ' and '):
        idx = cut.rfind(sep)
        if idx > limit * 0.55:
            return _close_quote(cut[:idx].rstrip(' ,;') + '.') + cite
    idx = cut.rfind(' ')
    return _close_quote(cut[:idx].rstrip(' ,;') + '.') + cite


def sentence_score(sentence, index, total):
    s = sentence.lower()
    score = 3.0 if index == 0 else (1.0 if index == total - 1 else 0.0)
    if re.search(r'\d', sentence):
        score += 1.5
    if '%' in sentence:
        score += 1.2
    score += sum(0.6 for k in KEYWORDS if k in s)
    words = len(sentence.split())
    if words > 48:
        score -= 1.5
    elif words < 8:
        score -= 1.0
    return score


def paragraph_bullets(paragraph, max_bullets=None):
    max_bullets = max_bullets or CFG['per_paragraph']
    sentences = split_sentences(paragraph)
    if not sentences:
        return [trim_bullet(paragraph)] if len(paragraph) > 25 else []
    ranked = sorted(range(len(sentences)),
                    key=lambda i: sentence_score(sentences[i], i, len(sentences)),
                    reverse=True)
    chosen = sorted(ranked[:max_bullets])
    return [trim_bullet(sentences[i]) for i in chosen]


def section_groups(section):
    """Split section items into (subhead, [bullets]) groups."""
    groups, lead, current = [], None, []
    for kind, txt in section['items']:
        if kind == 'subhead':
            if current or lead:
                groups.append((lead, current))
            lead, current = clean_title(txt), []
            continue
        if kind == 'bullet':
            got = [trim_bullet(txt)]
        else:
            per = CFG['per_paragraph'] if len(txt.split()) > 70 else 1
            got = paragraph_bullets(txt, per)
        current.extend(got)
    if current or lead:
        groups.append((lead, current))
    # dedupe within section
    seen, out = set(), []
    for lead, bullets in groups:
        uniq = []
        for b in bullets:
            key = ' '.join(w for w in re.findall(r'[a-z0-9]+', b.lower()) if w not in STOP)[:90]
            if key and key not in seen:
                seen.add(key)
                uniq.append(b)
        if uniq:
            out.append((lead, uniq))
    return out


def section_bullets(section, budget=None):
    budget = budget or CFG['section_budget']
    bullets = []
    for lead, group in section_groups(section):
        for i, b in enumerate(group):
            if lead and i == 0 and lead.lower() not in (section['title'] or '').lower() and not b.lower().startswith(lead.lower()[:18]):
                b = trim_bullet(f"{lead}: {b[0].lower() + b[1:]}")
            bullets.append(b)
    return bullets[:budget]


def chunk_bullets(bullets):
    slides, current, chars = [], [], 0
    for b in bullets:
        if current and (len(current) >= CFG['bullets_per_slide']
                        or chars + len(b) > CFG['slide_chars']):
            slides.append(current)
            current, chars = [], 0
        current.append(b)
        chars += len(b)
    if current:
        slides.append(current)
    # Rebalance a 1-bullet orphan tail: 4+1 becomes 3+2.
    if len(slides) >= 2 and len(slides[-1]) == 1 and len(slides[-2]) > 2:
        slides[-1].insert(0, slides[-2].pop())
    return slides


def is_references(section):
    return bool(section['title'] and re.match(r'^(references|bibliography)$',
                                              clean_title(section['title']), re.I))


def reference_slides(section):
    entries = [txt.strip() for kind, txt in section['items'] if len(txt.strip()) > 15]
    entries = [re.sub(r'\[Author names[^\]]*\]', '', e).strip() for e in entries]
    if not entries:
        return []
    per = CFG['refs_per_slide']
    if not per:  # concise: one selected slide, author-year short form
        short = []
        for e in entries:
            m = re.match(r'^(.{2,45}?)\s*\((\d{4})\)', e)
            if m:
                short.append(f"{m.group(1).strip().rstrip(',')} ({m.group(2)})")
        return [{'kind': 'content', 'title': 'Selected References',
                 'bullets': (short or entries)[:5]}]
    chunks = [entries[i:i + per] for i in range(0, len(entries), per)]
    return [{'kind': 'refs',
             'title': f"References ({i + 1}/{len(chunks)})" if len(chunks) > 1 else 'References',
             'bullets': chunk} for i, chunk in enumerate(chunks)]


def find_aim(chapters):
    for c in chapters:
        for s in c['sections']:
            for kind, txt in s['items']:
                if kind != 'body':
                    continue
                for sent in split_sentences(txt):
                    if re.search(r'\b(aim|objective|purpose) of (this|the)\b', sent, re.I):
                        return trim_bullet(sent, 300)
    return None


def outline_rows(chapters):
    rows = []
    for c in chapters:
        if not c['title']:
            continue
        topics = [clean_title(s['title']) for s in c['sections']
                  if s['title'] and not is_references(s)]
        label = c['subtitle'] or c['title']
        if FRONT_MATTER_RE.match(label):
            continue
        # Clean outline: part names only, like a presenter would show.
        # Detail topics only for academic chapters with short topic titles.
        detail = ', '.join(t.lower() for t in topics[:3])
        if detail and len(detail) <= 70 and label.lower() not in detail:
            rows.append(f"{label}: {detail}")
        else:
            rows.append(label)
    return rows[:7]


def section_notes(section, limit=1400):
    """Fuller source text as speaker notes, so a rushed presenter can
    present from Presenter View without editing the deck first."""
    parts = []
    for kind, txt in section['items']:
        if kind == 'subhead':
            parts.append(clean_title(txt) + ':')
        elif len(txt.strip()) > 15:
            parts.append(txt.strip())
    notes = '\n\n'.join(parts)
    return notes[:limit].rsplit(' ', 1)[0] + ('…' if len(notes) > limit else '')


STANDALONE_TITLE_RE = re.compile(
    r'^(when|how|what|the quick|one more|a (quick|little|final)|accuracy|'
    r'purpose|clarity|tone|timing)\b', re.I)


def build_deck(text, title, options=None):
    depth = apply_options(options)
    text = repair_split_words(text)
    chapters = parse_sections(text)
    sections = [s for c in chapters for s in c['sections'] if s['items']]

    deck_title = clean_title(title or '')
    if (not deck_title or len(deck_title) < 4 or CHAPTER_RE.match(deck_title)
            or FRONT_MATTER_RE.match(deck_title)):
        deck_title = ''
        # Real title often quoted in front matter: “What do I say?”
        m = re.search(r'[“"]([A-Z][^”"]{3,60}\?)[”"]', text[:8000])
        if m:
            deck_title = clean_title(m.group(1).rstrip('?')) + '?'
        else:
            for l in [clean_line(x) for x in text.split('\n') if clean_line(x)][:6]:
                if (not CHAPTER_RE.match(l) and not FRONT_MATTER_RE.match(l)
                        and len(l) > 8 and len(l.split()) <= 12):
                    deck_title = clean_title(l)
                    break
    deck_title = deck_title or 'Presentation'
    subtitle = ('Seminar Presentation' if re.search(r'seminar|thesis|chapter', text[:4000], re.I)
                else 'A Practical Communication Toolkit' if re.search(r'toolkit', text[:6000], re.I)
                else 'Presentation')
    slides = [{'kind': 'title', 'title': deck_title, 'subtitle': subtitle}]

    rows = outline_rows(chapters)
    if len(rows) < 2:
        rows = [clean_title(s['title']) for s in sections if s['title']][:6]
    if len(rows) >= 2:
        slides.append({'kind': 'agenda', 'title': 'Outline',
                       'bullets': [trim_bullet(r, 110).rstrip('.') for r in rows]})

    if not sections:
        bullets = []
        for p in [clean_line(l) for l in text.split('\n') if len(clean_line(l)) > 25]:
            bullets.extend(paragraph_bullets(p))
        for i, chunk in enumerate(chunk_bullets(bullets[:60])):
            slides.append({'kind': 'content',
                           'title': 'Key Points' if i == 0 else 'Key Points (continued)',
                           'bullets': chunk})
    else:
        aim_done = False
        seen_titles = set()
        for c in chapters:
            real = [s for s in c['sections'] if s['items']]
            if c['title'] and real and CFG['dividers']:
                slides.append({'kind': 'divider', 'title': c['title'],
                               'subtitle': c['subtitle']})
            pending = None  # (title, bullets) tiny section waiting to merge
            for s in real:
                if is_references(s):
                    if pending:
                        slides.append({'kind': 'content', 'title': pending[0],
                                       'bullets': pending[1], 'notes': pending[2]})
                        pending = None
                    slides.extend(reference_slides(s))
                    continue
                if not s['title'] and len(section_bullets(s)) <= 2:
                    continue  # stray untitled fragment, not a slide
                s_title = clean_title(s['title'] or deck_title)
                norm = re.sub(r'[^a-z]', '', s_title.lower().replace('behaviour','behavior'))
                if norm in seen_titles:
                    continue  # duplicate section (e.g. repeated relationship)
                seen_titles.add(norm)

                # Expatiated: promote subsection groups to their own slides
                groups = section_groups(s)
                named = [(l, g) for l, g in groups if l]
                if depth == 'expatiated' and len(named) >= 3 and re.search(r'types|pathophysiology|mechanisms|categories', s_title, re.I):
                    # Pair neighbouring subsections, Claude-style
                    per_slide = 3 if len(named) > 4 else 2
                    pairs = [named[i:i + per_slide] for i in range(0, len(named), per_slide)][:2]
                    for pair in pairs:
                        p_title = ' and '.join(l for l, _ in pair)
                        p_bullets = []
                        for lead, g in pair:
                            for i, b in enumerate(g[:2]):
                                if i == 0 and not b.lower().startswith(lead.lower()[:18]):
                                    b = trim_bullet(f"{lead}: {b[0].lower() + b[1:]}")
                                p_bullets.append(b)
                        for i, chunk in enumerate(chunk_bullets(p_bullets)):
                            slides.append({'kind': 'cards' if len(chunk) <= 4 else 'content',
                                           'title': clean_title(p_title) if i == 0 else f"{clean_title(p_title)} (continued)",
                                           'bullets': chunk})
                    continue

                bullets = section_bullets(s)
                if not bullets:
                    continue
                if c['subtitle'] and s_title.lower() == c['subtitle'].lower():
                    if depth == 'concise':
                        if slides and slides[-1]['kind'] == 'divider':
                            slides[-1]['notes'] = section_notes(s)
                        continue
                    for i, chunk in enumerate(chunk_bullets(bullets)):
                        slides.append({'kind': 'content',
                                       'title': s_title if i == 0 else f"{s_title} (continued)",
                                       'bullets': chunk, 'notes': section_notes(s)})
                    continue
                if CFG['merge_tiny'] and len(bullets) <= CFG['merge_tiny']:
                    if pending is None:
                        pending = (s_title, list(bullets), section_notes(s), s['level'])
                        continue
                    # Keep accumulating tiny neighbours into one slide.
                    # Standalone topics (scenarios, checklist) keep both
                    # names in the title so neither is swallowed.
                    lead_bullets = [trim_bullet(f"{s_title}: {bullets[0][0].lower() + bullets[0][1:]}")] + bullets[1:]
                    p_title, p_bullets = pending[0], list(pending[1])
                    if pending[3] >= s['level'] and (STANDALONE_TITLE_RE.match(p_title) or STANDALONE_TITLE_RE.match(s_title)):
                        if not p_bullets[0].lower().startswith(p_title.lower()[:20]):
                            p_bullets[0] = trim_bullet(
                                f"{p_title}: {p_bullets[0][0].lower() + p_bullets[0][1:]}")
                        p_title = f"{p_title} & {s_title}"
                    pending = (p_title, p_bullets + lead_bullets,
                               (pending[2] + '\n\n' + section_notes(s)).strip(),
                               pending[3])
                    if len(pending[1]) < 3:
                        continue
                    slides.append({'kind': 'content', 'title': pending[0],
                                   'bullets': pending[1][:CFG['bullets_per_slide']],
                                   'notes': pending[2]})
                    pending = None
                    continue
                if pending:
                    # Parent heading wins ("How to Use This Toolkit" over
                    # its "Here's how..." subsection); standalone topics
                    # keep both names in the merged title.
                    if pending[3] >= s['level'] and STANDALONE_TITLE_RE.match(pending[0]):
                        merged_title = f"{pending[0]} & {s_title}"
                    else:
                        merged_title = (pending[0] if pending[3] < s['level']
                                        or len(pending[1]) >= len(bullets) else s_title)
                    first = pending[1][0]
                    lead = '' if (merged_title == pending[0]
                                  or first.lower().startswith(pending[0].lower()[:20])) else pending[0] + ': '
                    bullets = [trim_bullet(lead + (first[0].lower() + first[1:] if lead else first))] + bullets
                    s_title, pending = merged_title, None
                chunks = chunk_bullets(bullets)
                for i, chunk in enumerate(chunks):
                    kind = 'cards' if (len(chunk) == 4 and all(len(b) < 170 for b in chunk)) else 'content'
                    slides.append({'kind': kind,
                                   'title': s_title if i == 0 else f"{s_title} (continued)",
                                   'bullets': chunk,
                                   'notes': section_notes(s) if i == 0 else ''})
                # Aim slide right after the introduction/background
                if not aim_done and depth != 'concise' and re.search(
                        r'background|introduction', s_title, re.I):
                    aim = find_aim(chapters)
                    if aim:
                        aim_bullets = [aim]
                        # Split aim into focus areas after "attention to"
                        m = re.search(r'attention to (.+)\.?$', aim, re.I)
                        if m:
                            areas = [a.strip() for a in re.split(r',| and ', m.group(1)) if len(a.strip()) > 3]
                            if len(areas) >= 3:
                                aim_bullets = [trim_bullet(aim[:m.start()].rstrip(' ,') + '.', 240),
                                               'Focus areas: ' + ', '.join(areas[:6]) + '.']
                        slides.append({'kind': 'content', 'title': 'Aim of the Seminar'
                                       if subtitle.startswith('Seminar') else 'Aim',
                                       'bullets': aim_bullets})
                    aim_done = True
            if pending:
                # 1-bullet orphan at chapter end (e.g. a short reminder):
                # fold into the previous slide with a lead-in instead of
                # leaving a near-empty slide.
                if (len(pending[1]) == 1 and slides
                        and ('reminder' in pending[0].lower() or not STANDALONE_TITLE_RE.match(pending[0]))
                        and slides[-1]['kind'] in ('content', 'cards')
                        and len(slides[-1].get('bullets', [])) <= 5):
                    lead = pending[1][0]
                    slides[-1]['bullets'] = slides[-1]['bullets'] + [
                        trim_bullet(f"{pending[0]}: {lead[0].lower() + lead[1:]}")]
                    slides[-1]['notes'] = ((slides[-1].get('notes') or '')
                                           + '\n\n' + pending[2]).strip()
                else:
                    slides.append({'kind': 'content', 'title': pending[0],
                                   'bullets': pending[1], 'notes': pending[2]})

    slides.append({'kind': 'closing', 'title': 'Thank You',
                   'subtitle': 'Questions & Discussion',
                   'notes': f"Close by inviting questions on {deck_title}. "
                            "Thank the audience for their time and attention."})
    # Presenter notes for structural slides too
    for sl in slides:
        if sl['kind'] == 'title':
            sl.setdefault('notes', f"Welcome everyone. This presentation covers {deck_title}.")
        elif sl['kind'] == 'agenda':
            sl.setdefault('notes', 'Walk through the outline briefly so the audience knows what to expect: '
                                   + '; '.join(sl.get('bullets', [])) + '.')
        elif sl['kind'] == 'divider':
            sl.setdefault('notes', f"New section: {sl.get('subtitle') or sl['title']}. "
                                   "Pause briefly before moving on.")
    return slides


# ------------------------------------------------------------------ icons
# White glyph icons drawn programmatically with Pillow (no external assets,
# no downloads). Each icon is rendered once per deck at 512px with
# supersampling, then placed inside a coloured circle shape on the slide,
# mirroring the icon-badge style of polished decks.
# Order matters: strong topic icons first, structural icons next, and
# generic/alarm icons last. Previously 'effect' mapped to warning and
# warning outranked sleep/brain, so a thesis titled "Behavioral Effects
# of Sleep Disorders" got a caution triangle on its title slide.
ICON_RULES = [
    ('sleep', ('sleep', 'insomnia', 'dream', 'circadian', 'fatigue', 'apnea', 'narcolepsy')),
    ('brain', ('brain', 'cognitive', 'cognition', 'memory', 'mental', 'psycholog*', 'behaviour', 'behavior', 'behavioural', 'behavioral', 'mind', 'anxiety', 'depression')),
    ('heart', ('appreciation', 'gratitude', 'thank', 'health', 'disease', 'patient', 'medical', 'clinical', 'symptom', 'treatment', 'therapy', 'disorder')),
    ('shield', ('security', 'protect*', 'safety', 'privacy', 'threat', 'attack', 'phish*', 'cyber*')),
    ('code', ('software', 'code', 'coding', 'programming', 'computer', 'technology', 'algorithm', 'developer')),
    ('money', ('money', 'cost', 'budget', 'price', 'finance', 'financial', 'income', 'expense', 'payment', 'naira', 'revenue')),
    ('graduation', ('education', 'school', 'university', 'academic', 'learning', 'degree', 'thesis')),
    ('people', ('team', 'participant', 'population', 'student', 'people', 'community', 'respondent', 'sample', 'user', 'social')),
    ('globe', ('internet', 'online', 'web', 'global', 'worldwide', 'network', 'digital')),
    ('database', ('database', 'server', 'storage', 'records')),
    ('target', ('objective', 'aim', 'goal', 'purpose', 'target', 'mission')),
    ('gear', ('methodology', 'method', 'procedure', 'instrument', 'technique', 'process')),
    ('chart', ('result', 'finding', 'data', 'statistic*', 'analysis', 'prevalence', 'rate', 'survey', 'chart', 'figure')),
    ('check', ('conclusion', 'recommend*', 'summary', 'outcome', 'solution', 'success')),
    ('book', ('reference', 'bibliography', 'literature', 'theory')),
    ('clock', ('following up', 'follow up', 'timing', 'schedule', 'duration', 'deadline', 'timeline')),
    ('bulb', ('idea', 'innovation', 'creative', 'insight', 'discover*', 'invention')),
    ('search', ('search', 'investigat*', 'examin*', 'assess*', 'evaluat*', 'observ*')),
    ('mail', ('email', 'mail', 'message', 'communication', 'contact', 'request', 'asking', 'conversation', 'send')),
    ('list', ('outline', 'agenda', 'overview', 'introduction', 'background', 'scope')),
    ('scale', ('law', 'legal', 'policy', 'ethic*', 'regulation')),
    ('home', ('home', 'house', 'family', 'environment')),
    ('flag', ('launch', 'kickoff')),
    ('doc', ('document', 'report', 'file', 'paper', 'writing')),
    ('question', ('question', 'query', 'faq')),
    # Alarm icon only for genuinely alarming content, never generic
    # words like effect/impact/issue/problem.
    ('warning', ('warning', 'caution', 'danger', 'hazard', 'limitation')),
]

def _icon_match(word, hay):
    # Word-boundary matching so substrings cannot false-trigger:
    # "systematic" must not match gear, "daytime" must not match clock,
    # "meta-analysis" is data (chart), not a gear. A trailing * means
    # an explicit stem (psycholog* -> psychology/psychological).
    if word.endswith('*'):
        return re.search(r'\b' + re.escape(word[:-1]) + r'\w*', hay) is not None
    return re.search(r'\b' + re.escape(word) + r'(?:s|es|ed|ing)?\b', hay) is not None

def pick_icon(title='', bullets=None, kind='content', fallback_title=''):
    if kind == 'agenda' and not bullets:
        return 'list'
    if kind == 'closing':
        return 'check'
    hay = (title or '').lower()
    for name, words in ICON_RULES:
        if any(_icon_match(w, hay) for w in words):
            return name
    hay = hay + ' ' + ' '.join(bullets or []).lower()
    for name, words in ICON_RULES:
        if any(_icon_match(w, hay) for w in words):
            return name
    if fallback_title:
        return pick_icon(fallback_title)
    return 'star'

_ICON_CACHE = {}

def draw_icon_png(name):
    """Return BytesIO PNG of a white icon on transparent background."""
    if name in _ICON_CACHE:
        import io
        return io.BytesIO(_ICON_CACHE[name])
    import io, math
    from PIL import Image, ImageDraw
    S = 512
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    W = (255, 255, 255, 255)
    lw = 34  # stroke width

    def line(pts, width=lw):
        d.line(pts, fill=W, width=width, joint='curve')
        for x, y in (pts[0], pts[-1]):
            r = width / 2
            d.ellipse([x - r, y - r, x + r, y + r], fill=W)

    def circle(cx, cy, r, width=lw, fill=False):
        box = [cx - r, cy - r, cx + r, cy + r]
        if fill:
            d.ellipse(box, fill=W)
        else:
            d.ellipse(box, outline=W, width=width)

    def rrect(box, rad=36, fill=True, width=lw):
        if fill:
            d.rounded_rectangle(box, radius=rad, fill=W)
        else:
            d.rounded_rectangle(box, radius=rad, outline=W, width=width)

    if name == 'target':
        circle(256, 256, 165); circle(256, 256, 95); circle(256, 256, 34, fill=True)
    elif name == 'gear':
        for a in range(0, 360, 45):
            x1 = 256 + 118 * math.cos(math.radians(a)); y1 = 256 + 118 * math.sin(math.radians(a))
            x2 = 256 + 178 * math.cos(math.radians(a)); y2 = 256 + 178 * math.sin(math.radians(a))
            line([(x1, y1), (x2, y2)], 52)
        circle(256, 256, 128, fill=True)
        d.ellipse([256 - 52, 256 - 52, 256 + 52, 256 + 52], fill=(0, 0, 0, 0))
    elif name == 'chart':
        line([(105, 95), (105, 420), (425, 420)])
        for x, h in ((165, 120), (245, 205), (325, 285)):
            rrect([x, 420 - h, x + 52, 420], rad=14)
    elif name == 'check':
        line([(105, 275), (215, 390), (415, 135)], 58)
    elif name == 'book':
        line([(256, 130), (256, 405)])
        d.polygon([(256, 130), (150, 95), (95, 110), (95, 390), (150, 375), (256, 405)], outline=W, width=lw)
        d.polygon([(256, 130), (362, 95), (417, 110), (417, 390), (362, 375), (256, 405)], outline=W, width=lw)
    elif name == 'shield':
        d.polygon([(256, 70), (410, 130), (410, 265), (256, 450), (102, 265), (102, 130)], outline=W, width=lw)
        line([(185, 260), (238, 318), (335, 195)], 42)
    elif name == 'database':
        d.ellipse([105, 80, 407, 185], outline=W, width=lw)
        line([(105, 132), (105, 380)]); line([(407, 132), (407, 380)])
        d.arc([105, 300, 407, 445], 0, 180, fill=W, width=lw)
        d.arc([105, 190, 407, 320], 0, 180, fill=W, width=26)
    elif name == 'people':
        circle(190, 185, 70, fill=True)
        d.pieslice([75, 275, 305, 505], 180, 360, fill=W)
        d.rectangle([75, 390, 305, 425], fill=W)
        circle(350, 200, 56, fill=True)
        d.pieslice([282, 292, 458, 468], 180, 360, fill=W)
        d.rectangle([282, 380, 458, 412], fill=W)
    elif name == 'clock':
        circle(256, 256, 175)
        line([(256, 256), (256, 150)]); line([(256, 256), (345, 300)])
    elif name == 'money':
        circle(256, 256, 175)
        try:
            from PIL import ImageFont
            font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 230)
            d.text((256, 262), '$', font=font, fill=W, anchor='mm')
        except Exception:
            line([(256, 140), (256, 375)], 34)
            d.arc([180, 155, 325, 260], 300, 210, fill=W, width=40)
            d.arc([187, 250, 332, 360], 120, 30, fill=W, width=40)
    elif name == 'heart':
        pts = []
        for i in range(73):
            t = math.pi * 2 * i / 72
            x = 16 * math.sin(t) ** 3
            y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
            pts.append((256 + x * 11.5, 262 - y * 11.5))
        d.polygon(pts, fill=W)
    elif name == 'graduation':
        d.polygon([(256, 140), (460, 235), (256, 330), (52, 235)], fill=W)
        d.pieslice([140, 270, 372, 450], 0, 180, fill=W)
        line([(425, 255), (425, 380)], 30); circle(425, 405, 26, fill=True)
    elif name == 'bulb':
        circle(256, 215, 130)
        line([(205, 345), (307, 345)], 40); line([(215, 400), (297, 400)], 40)
        for a in (205, 250, 290, 335, 20):
            x1 = 256 + 158 * math.cos(math.radians(a)); y1 = 215 + 158 * math.sin(math.radians(a))
            x2 = 256 + 190 * math.cos(math.radians(a)); y2 = 215 + 190 * math.sin(math.radians(a))
            if y2 > 55 and 45 < x2 < 467:
                line([(x1, y1), (x2, y2)], 30)
    elif name == 'warning':
        d.polygon([(256, 80), (455, 425), (57, 425)], outline=W, width=lw)
        line([(256, 215), (256, 330)], 46); circle(256, 380, 24, fill=True)
    elif name == 'search':
        circle(225, 225, 140)
        line([(330, 330), (435, 435)], 58)
    elif name == 'mail':
        rrect([65, 130, 447, 390], rad=34, fill=False)
        line([(75, 150), (256, 295), (437, 150)])
    elif name == 'globe':
        circle(256, 256, 180)
        d.ellipse([176, 76, 336, 436], outline=W, width=28)
        line([(80, 200), (432, 200)], 28); line([(80, 315), (432, 315)], 28)
    elif name == 'code':
        line([(185, 150), (85, 256), (185, 362)], 48)
        line([(327, 150), (427, 256), (327, 362)], 48)
        line([(285, 120), (227, 392)], 40)
    elif name == 'list':
        for y in (140, 256, 372):
            circle(110, y, 26, fill=True)
            line([(175, y), (425, y)], 42)
    elif name == 'question':
        # One continuous stroke: top arc curving into the stem, centred.
        pts = []
        for i in range(41):
            a = math.radians(180 - i * 270 / 40)  # 180 -> -90
            pts.append((256 + 105 * math.cos(a), 185 - 105 * math.sin(a)))
        pts += [(256, 300), (256, 345)]
        line(pts, 54)
        circle(256, 430, 28, fill=True)
    elif name == 'flag':
        line([(125, 70), (125, 450)], 40)
        d.polygon([(125, 85), (400, 85), (335, 165), (400, 245), (125, 245)], fill=W)
    elif name == 'scale':
        line([(256, 85), (256, 400)]); line([(105, 140), (407, 140)])
        for cx in (105, 407):
            line([(cx, 140), (cx - 62, 265)], 24); line([(cx, 140), (cx + 62, 265)], 24)
            d.pieslice([cx - 78, 215, cx + 78, 340], 0, 180, fill=W)
        line([(165, 435), (347, 435)], 42); circle(256, 85, 28, fill=True)
    elif name == 'home':
        line([(80, 260), (256, 95), (432, 260)], 44)
        line([(140, 225), (140, 435), (372, 435), (372, 225)], 40)
        rrect([218, 320, 294, 435], rad=10)
    elif name == 'doc':
        d.polygon([(135, 60), (320, 60), (405, 145), (405, 452), (135, 452)], outline=W, width=lw)
        d.polygon([(320, 60), (320, 145), (405, 145)], fill=W)
        for y in (235, 310, 385):
            line([(185, y), (355, y)], 30)
    elif name == 'sleep':
        # Crescent via mask subtraction so it stays thick and centred.
        from PIL import Image as _Img, ImageDraw as _Draw
        mask = _Img.new('L', (S, S), 0); md = _Draw.Draw(mask)
        md.ellipse([70, 55, 420, 460], fill=255)
        md.ellipse([185, 20, 505, 395], fill=0)
        img.paste(_Img.new('RGBA', (S, S), W), (0, 0), mask)
        d = ImageDraw.Draw(img)
        for cx, cy, r in ((385, 120, 20), (435, 200, 15), (350, 205, 13)):
            pts = []
            for i in range(8):
                ang = math.radians(i * 45)
                rad = r if i % 2 == 0 else r * 0.4
                pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
            d.polygon(pts, fill=W)
    elif name == 'brain':
        # Two-lobed brain: bumpy outline sampled parametrically.
        pts = []
        for i in range(97):
            t = math.pi * 2 * i / 96
            r = 148 + 13 * math.sin(7 * t) + 6 * math.sin(13 * t)
            pts.append((256 + r * 1.12 * math.cos(t), 256 + r * 0.94 * math.sin(t)))
        d.line(pts + [pts[0]], fill=W, width=36, joint='curve')
        line([(256, 125), (256, 390)], 30)
        d.arc([150, 170, 250, 275], 300, 140, fill=W, width=26)
        d.arc([262, 240, 365, 345], 120, 320, fill=W, width=26)
    else:  # star
        pts = []
        for i in range(10):
            ang = math.radians(-90 + i * 36)
            rad = 185 if i % 2 == 0 else 78
            pts.append((256 + rad * math.cos(ang), 256 + rad * math.sin(ang)))
        d.polygon(pts, fill=W)

    # Downscale for anti-aliasing smoothness in PowerPoint
    img = img.resize((256, 256), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    _ICON_CACHE[name] = buf.getvalue()
    buf.seek(0)
    return buf



# ------------------------------------------------------------------ design
# Neat/subtle benchmark style: navy title/dividers with layered icon
# circles, white content slides, tinted row cards with left accent bar
# and small icon badge, teal title underline, no footer clutter.
NAVY = (0x1B, 0x1F, 0x4B)
TEAL = (0x0E, 0x7C, 0x86)
INK = (0x1F, 0x29, 0x37)
MUTED = (0x6B, 0x72, 0x80)
WHITE = (0xFF, 0xFF, 0xFF)
# (accent, tint) pairs cycled per row
# Title/divider/closing artwork geometry in inches on the 13.333x7.5
# slide: concentric circles fully inside the page with a 0.55" right
# margin (the old 4.9x5.4 ellipse ran 0.55" past the right edge and
# looked clipped in PowerPoint).
TITLE_ART = {
    'outer': (8.883, 1.8, 3.9),    # x, y, diameter; right edge 12.783
    'inner': (9.333, 2.25, 3.0),   # concentric with outer
    'icon': (10.083, 3.0, 1.5),    # centred in inner circle
}
ROW_STYLES = [
    ((0x0E, 0x7C, 0x86), (0xE6, 0xF2, 0xF1)),
    ((0x3B, 0x5B, 0xDB), (0xE8, 0xEC, 0xFA)),
    ((0x7C, 0x3A, 0xED), (0xF1, 0xEA, 0xFC)),
    ((0xE8, 0x5D, 0x26), (0xFC, 0xEE, 0xE6)),
    ((0x1E, 0x8E, 0x5A), (0xE7, 0xF4, 0xEC)),
    ((0xB4, 0x53, 0x09), (0xFB, 0xF0, 0xE0)),
]


def render(slides, output_path):
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
    from pptx.enum.shapes import MSO_SHAPE

    def C(rgb):
        return RGBColor(*rgb)

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    sw, sh = prs.slide_width, prs.slide_height
    blank = prs.slide_layouts[6]

    def bg(slide, rgb):
        fill = slide.background.fill
        fill.solid()
        fill.fore_color.rgb = C(rgb)

    def shape(slide, kind, x, y, w, h, rgb):
        s = slide.shapes.add_shape(kind, x, y, w, h)
        s.fill.solid(); s.fill.fore_color.rgb = C(rgb)
        s.line.fill.background()
        s.shadow.inherit = False
        return s

    def textbox(slide, x, y, w, h, text, size, bold=False, rgb=INK,
                align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
        box = slide.shapes.add_textbox(x, y, w, h)
        tf = box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = anchor
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.text = text
        p.font.size = Pt(size); p.font.bold = bold
        p.font.color.rgb = C(rgb); p.font.name = 'Calibri'
        p.alignment = align
        return box

    def icon_badge(slide, x, y, diameter, icon_name, colour):
        if not SHOW_ICONS:
            return
        shape(slide, MSO_SHAPE.OVAL, x, y, diameter, diameter, colour)
        inset = diameter * 0.23
        slide.shapes.add_picture(draw_icon_png(icon_name),
                                 x + inset, y + inset,
                                 diameter - 2 * inset, diameter - 2 * inset)

    def bullet_text(slide, x, y, w, h, text, size):
        """Bold lead-in before a colon, bold key stats."""
        box = slide.shapes.add_textbox(x, y, w, h)
        tf = box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.line_spacing = 1.12
        parts = []
        m = re.match(r'^([^:]{3,42}):\s+(.*)$', text, re.S)
        if m:
            parts = [(m.group(1) + ': ', True), (m.group(2), False)]
        else:
            parts = [(text, False)]
        for chunk, bold in parts:
            for tok in re.split(r'(\d[\d,\.]*\s?%|\d[\d,]{2,})', chunk):
                if not tok:
                    continue
                run = p.add_run(); run.text = tok
                run.font.size = Pt(size)
                run.font.bold = bold or bool(re.fullmatch(r'\d[\d,\.]*\s?%|\d[\d,]{2,}', tok))
                run.font.color.rgb = C(INK)
                run.font.name = 'Calibri'
        return box

    def header(slide, title):
        textbox(slide, Inches(0.55), Inches(0.38), sw - Inches(1.1), Inches(0.85),
                title, 29 if len(title) < 55 else 25, bold=True, rgb=NAVY)
        shape(slide, MSO_SHAPE.RECTANGLE, Inches(0.57), Inches(1.18),
              Inches(0.75), Inches(0.055), TEAL)

    total = len(slides)
    for idx, s in enumerate(slides, 1):
        slide = prs.slides.add_slide(blank)
        if s.get('notes'):
            slide.notes_slide.notes_text_frame.text = s['notes']
        kind = s['kind']
        bullets = s.get('bullets', [])

        if kind in ('title', 'divider', 'closing'):
            bg(slide, NAVY)
            # Layered circles right, icon centre (benchmark motif),
            # fully inside the slide with margin, never clipped.
            ox, oy, od = TITLE_ART['outer']
            ix, iy, idd = TITLE_ART['inner']
            shape(slide, MSO_SHAPE.OVAL, Inches(ox), Inches(oy),
                  Inches(od), Inches(od), (0x0C, 0x5A, 0x66))
            shape(slide, MSO_SHAPE.OVAL, Inches(ix), Inches(iy),
                  Inches(idd), Inches(idd), (0x2F, 0x5F, 0xC4))
            if SHOW_ICONS:
                icon = pick_icon(s['title'] + ' ' + s.get('subtitle', ''), None, kind)
                gx, gy, gd = TITLE_ART['icon']
                slide.shapes.add_picture(draw_icon_png(icon),
                                         Inches(gx), Inches(gy),
                                         Inches(gd), Inches(gd))
            textbox(slide, Inches(0.65), Inches(2.35), Inches(7.9), Inches(1.9),
                    s['title'], 40 if len(s['title']) < 55 else 33,
                    bold=True, rgb=WHITE, anchor=MSO_ANCHOR.MIDDLE)
            if s.get('subtitle'):
                textbox(slide, Inches(0.65), Inches(4.35), Inches(7.9), Inches(0.6),
                        s['subtitle'], 18, rgb=(0x9F, 0xD8, 0xDD))

        elif kind == 'refs':
            bg(slide, WHITE)
            header(slide, s['title'])
            y = 1.55
            row_h = (7.5 - y - 0.35) / max(len(bullets), 1)
            for i, b in enumerate(bullets):
                textbox(slide, Inches(0.55), Inches(y + i * row_h),
                        sw - Inches(1.1), Inches(row_h), b, 13.5, rgb=INK)

        elif kind == 'cards':
            bg(slide, WHITE)
            header(slide, s['title'])
            cols, rows = 2, 2
            gx, gy = Inches(0.55), Inches(1.55)
            cw = (sw - Inches(1.1) - Inches(0.25)) / cols
            ch = (sh - Inches(1.55) - Inches(0.45) - Inches(0.25)) / rows
            for i, b in enumerate(bullets[:4]):
                accent, tint = ROW_STYLES[i % len(ROW_STYLES)]
                x = gx + (i % cols) * (cw + Inches(0.25))
                y = gy + (i // cols) * (ch + Inches(0.25))
                shape(slide, MSO_SHAPE.RECTANGLE, x, y, cw, ch, tint)
                shape(slide, MSO_SHAPE.RECTANGLE, x, y, Inches(0.07), ch, accent)
                icon_badge(slide, x + Inches(0.28), y + Inches(0.28),
                           Inches(0.62), pick_icon('', [b], kind, fallback_title=s['title']), accent)
                bullet_text(slide, x + Inches(0.3), y + Inches(1.12),
                            cw - Inches(0.6), ch - Inches(1.3), b, 16.5)

        else:  # content / agenda: tinted row cards
            bg(slide, WHITE)
            header(slide, s['title'])
            top, bottom = 1.52, 7.12
            n = max(len(bullets), 1)
            gap = 0.16
            row_h = (bottom - top - gap * (n - 1)) / n
            longest = max((len(b) for b in bullets), default=0)
            size = 17 if longest > 190 else (18 if longest > 130 else 19)
            if n <= 2:
                size = 20
            for i, b in enumerate(bullets):
                accent, tint = ROW_STYLES[i % len(ROW_STYLES)]
                y = Inches(top + i * (row_h + gap))
                shape(slide, MSO_SHAPE.RECTANGLE, Inches(0.55), y,
                      sw - Inches(1.1), Inches(row_h), tint)
                shape(slide, MSO_SHAPE.RECTANGLE, Inches(0.55), y,
                      Inches(0.07), Inches(row_h), accent)
                icon_badge(slide, Inches(0.88), y + Inches(row_h / 2 - 0.31),
                           Inches(0.62), pick_icon('', [b], kind, fallback_title=s['title']), accent)
                bullet_text(slide, Inches(1.78), y + Inches(0.08),
                            sw - Inches(2.65), Inches(row_h - 0.16), b, size)

    # Slide numbers + progress bar on every slide except the title, so a
    # presenter always knows where they are in a long deck.
    for idx, slide in enumerate(prs.slides, 1):
        if idx == 1:
            continue
        dark = slides[idx - 1]['kind'] in ('title', 'divider', 'closing')
        textbox(slide, sw - Inches(1.35), sh - Inches(0.42), Inches(0.85),
                Inches(0.3), f"{idx} / {total}", 11,
                rgb=(0x9F, 0xD8, 0xDD) if dark else MUTED, align=PP_ALIGN.RIGHT)
        shape(slide, MSO_SHAPE.RECTANGLE, Inches(0), sh - Inches(0.07),
              sw * idx / total, Inches(0.07), TEAL)

    prs.save(output_path)


def main():
    if len(sys.argv) < 3:
        print("Usage: python3 generate_pptx.py <input_text_file> <output_path> [title] [options_json]",
              file=sys.stderr)
        sys.exit(1)
    text_file, output_path = sys.argv[1], sys.argv[2]
    title = sys.argv[3] if len(sys.argv) > 3 else "Presentation"
    options = {}
    if len(sys.argv) > 4:
        try:
            options = json.loads(sys.argv[4]) or {}
        except Exception:
            options = {}
    with open(text_file, 'r', encoding='utf-8') as f:
        text = f.read()
    if not text.strip():
        print("Error: empty input", file=sys.stderr)
        sys.exit(1)
    render(build_deck(text, title, options), output_path)
    print(output_path)


if __name__ == '__main__':
    try:
        main()
    except ImportError as e:
        print(f"Error importing dependencies: {e}", file=sys.stderr); sys.exit(1)
    except Exception as e:
        print(f"Error generating PowerPoint: {e}", file=sys.stderr); sys.exit(1)
