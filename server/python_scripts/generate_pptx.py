#!/usr/bin/env python3
"""Generate a proper PowerPoint deck from text / long documents.

Old behaviour: split on blank lines only, so an uploaded .docx (one
paragraph per line, no blank lines) became ONE slide with the whole
document crammed on it.

New behaviour:
- Parse structure line-by-line: chapters, numbered headings (1.1, 2.7.1),
  markdown headings, all-caps headings, bullets, body paragraphs.
- One content slide per section (continuation slides on overflow),
  chapter divider slides, title slide, agenda from chapters/major
  headings, closing slide.
- Long paragraphs are summarised extractively: best sentences picked,
  citations stripped, bullets capped in count and length so nothing
  overflows the slide.
- 16:9, consistent theme, footer + slide numbers, readable sizes.
"""
import sys, os, re, json

MAX_BULLETS = 5
MAX_BULLET_CHARS = 175
MAX_SLIDE_CHARS = 820

CHAPTER_RE = re.compile(r'^chapter\s+([0-9]+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b[:\.\-]?\s*(.*)$', re.I)
NUMBERED_RE = re.compile(r'^(\d+(?:\.\d+){0,3})[\.\)\:\-]?\s+(\S.*)$')
BULLET_RE = re.compile(r'^[-*\u2022]\s+(.*)$')
FIGURE_RE = re.compile(r'^(figure|fig\.|table)\s+\d', re.I)
CITATION_ONLY_RE = re.compile(r'^\([^)]{0,80}\)\.?$')


def clean_line(line):
    line = line.replace('\t', ' ').strip()
    line = re.sub(r'\s+', ' ', line)
    line = re.sub(r'\*\*(.*?)\*\*', r'\1', line)
    line = re.sub(r'(?<!\w)\*(.*?)\*(?!\w)', r'\1', line)
    return line.strip()


def is_all_caps_heading(line):
    letters = re.sub(r'[^A-Za-z]', '', line)
    return (len(letters) >= 3 and letters == letters.upper()
            and len(line) <= 70 and len(line.split()) <= 9
            and not line.endswith(('.', ',', ';')))


def classify(line):
    """Return (kind, level, text). kind: chapter|heading|bullet|body|skip"""
    if not line:
        return ('skip', 0, '')
    m = re.match(r'^(#{1,4})\s+(.*)$', line)
    if m:
        lvl = len(m.group(1))
        return ('chapter' if lvl == 1 else 'heading', lvl, m.group(2).strip())
    m = CHAPTER_RE.match(line)
    if m and len(line) <= 80:
        return ('chapter', 1, line.title())
    if FIGURE_RE.match(line) or CITATION_ONLY_RE.match(line):
        return ('skip', 0, '')
    m = BULLET_RE.match(line)
    if m:
        return ('bullet', 0, m.group(1).strip())
    m = NUMBERED_RE.match(line)
    if m:
        num, rest = m.group(1), m.group(2).strip()
        depth = num.count('.') + 1
        if len(line) <= 90 and len(rest.split()) <= 11 and not rest.endswith('.'):
            return ('heading', min(depth + 1, 4), line)
        if depth == 1:
            return ('bullet', 0, rest)
    if is_all_caps_heading(line):
        return ('heading', 2, line.title())
    return ('body', 0, line)


def parse_sections(text):
    lines = [clean_line(l) for l in text.replace('\r\n', '\n').split('\n')]
    chapters = []
    chapter = {'title': None, 'sections': []}
    chapters.append(chapter)
    section = None
    pending_subtitle = False

    def new_section(title, level):
        nonlocal section
        section = {'title': title, 'level': level, 'items': []}
        chapter['sections'].append(section)
        return section

    for line in lines:
        if not line:
            continue
        kind, level, txt = classify(line)
        if kind == 'skip':
            continue
        if kind == 'chapter':
            chapter = {'title': txt, 'sections': []}
            chapters.append(chapter)
            section = None
            pending_subtitle = True
            continue
        if pending_subtitle:
            pending_subtitle = False
            if kind == 'heading' and is_all_caps_heading(line):
                chapter['title'] = f"{chapter['title']} — {txt}"
                continue
        if kind == 'heading':
            if level >= 4 and section is not None and section['level'] < 4:
                section['items'].append(('subhead', txt))
            else:
                new_section(txt, level)
            continue
        if section is None:
            new_section(None, 2)
        section['items'].append((kind, txt))

    return [c for c in chapters if c['title'] or c['sections']]


STOP = set('the a an and or of to in for on with is are was were be been being this that these those it its as at by from'.split())
KEYWORDS = ('found', 'show', 'significant', 'therefore', 'however', 'effect', 'result',
            'aim', 'objective', 'conclude', 'recommend', 'important', 'increase',
            'decrease', 'reduce', 'improve', 'associated', 'evidence', 'suggest')


def split_sentences(paragraph):
    p = re.sub(r'\b(e\.g|i\.e|et al|Dr|Mr|Mrs|Fig|No)\.', r'\1<DOT>', paragraph)
    p = re.sub(r'(\d)\.(\d)', r'\1<DOT>\2', p)
    parts = re.split(r'(?<=[.!?])\s+(?=[A-Z0-9(])', p)
    return [s.replace('<DOT>', '.').strip() for s in parts if len(s.strip()) > 25]


def strip_citations(s):
    s = re.sub(r'\s*\([^)]*\b(19|20)\d{2}[^)]*\)', '', s)
    s = re.sub(r'\s*\[[0-9,\s\-]+\]', '', s)
    return re.sub(r'\s+', ' ', s).strip()


def trim_bullet(s, limit=MAX_BULLET_CHARS):
    s = strip_citations(s).strip(' ;,')
    if len(s) <= limit:
        return s
    cut = s[:limit]
    for sep in ('; ', ', ', ' — ', ' - ', ' which ', ' and '):
        idx = cut.rfind(sep)
        if idx > limit * 0.55:
            return cut[:idx].rstrip(' ,;') + '.'
    idx = cut.rfind(' ')
    return cut[:idx].rstrip(' ,;') + '…'


def sentence_score(sentence, index, total):
    s = sentence.lower()
    score = 0.0
    if index == 0:
        score += 3.0
    elif index == total - 1:
        score += 1.0
    if re.search(r'\d', sentence):
        score += 1.5
    if '%' in sentence:
        score += 1.0
    score += sum(0.6 for k in KEYWORDS if k in s)
    words = len(sentence.split())
    if words > 45:
        score -= 1.5
    elif words < 8:
        score -= 1.0
    return score


def paragraph_bullets(paragraph, max_bullets=2):
    sentences = split_sentences(paragraph)
    if not sentences:
        return [trim_bullet(paragraph)] if len(paragraph) > 25 else []
    ranked = sorted(range(len(sentences)),
                    key=lambda i: sentence_score(sentences[i], i, len(sentences)),
                    reverse=True)
    chosen = sorted(ranked[:max_bullets])
    return [trim_bullet(sentences[i]) for i in chosen]


def section_bullets(section, budget):
    bullets = []
    lead = None
    for kind, txt in section['items']:
        if kind == 'subhead':
            lead = re.sub(r'^\d+(\.\d+)*\s+', '', txt).strip()
            continue
        if kind == 'bullet':
            got = [trim_bullet(txt)]
        else:
            per = 2 if len(txt.split()) > 90 else 1
            got = paragraph_bullets(txt, per)
        if lead and got:
            got[0] = trim_bullet(f"{lead}: {got[0][0].lower() + got[0][1:]}")
            lead = None
        bullets.extend(got)
    seen, unique = set(), []
    for b in bullets:
        key = ' '.join(w for w in re.findall(r'[a-z0-9]+', b.lower()) if w not in STOP)[:90]
        if key and key not in seen:
            seen.add(key)
            unique.append(b)
    return unique[:budget]


def chunk_bullets(bullets):
    slides, current, chars = [], [], 0
    for b in bullets:
        if current and (len(current) >= MAX_BULLETS or chars + len(b) > MAX_SLIDE_CHARS):
            slides.append(current)
            current, chars = [], 0
        current.append(b)
        chars += len(b)
    if current:
        slides.append(current)
    return slides


def build_deck(text, title):
    chapters = parse_sections(text)
    word_count = len(text.split())
    sections = [s for c in chapters for s in c['sections'] if s['items']]
    if word_count > 5000:
        budget = 5
    elif word_count > 2000:
        budget = 6
    elif word_count > 700:
        budget = 8
    else:
        budget = 10

    deck_title = (title or '').strip()
    first_lines = [clean_line(l) for l in text.split('\n') if clean_line(l)]
    if (not deck_title or CHAPTER_RE.match(deck_title) or len(deck_title) < 4) and first_lines:
        for l in first_lines[:3]:
            if not CHAPTER_RE.match(l) and len(l) > 8:
                deck_title = l
                break
    deck_title = trim_bullet(deck_title or 'Presentation', 110).rstrip('.')
    if deck_title.isupper():
        deck_title = deck_title.title()

    slides = [{'kind': 'title', 'title': deck_title, 'subtitle': 'Made with RogbaDox'}]

    agenda = [c['title'] for c in chapters if c['title']]
    if len(agenda) < 2:
        agenda = [s['title'] for s in sections if s['title']][:8]
    if len(agenda) >= 2:
        slides.append({'kind': 'agenda', 'title': 'Outline',
                       'bullets': [trim_bullet(a, 90).rstrip('.') for a in agenda[:8]]})

    if not sections:
        paras = [clean_line(l) for l in text.split('\n') if len(clean_line(l)) > 25]
        bullets = []
        for p in paras:
            bullets.extend(paragraph_bullets(p, 2))
        for i, chunk in enumerate(chunk_bullets(bullets[:40])):
            slides.append({'kind': 'content',
                           'title': 'Key Points' if i == 0 else 'Key Points (continued)',
                           'bullets': chunk})
    else:
        for c in chapters:
            real = [s for s in c['sections'] if s['items']]
            if c['title'] and real:
                sub = ' · '.join(re.sub(r'^\d+(\.\d+)*\s+', '', s['title'])
                                  for s in real if s['title'])[:150]
                slides.append({'kind': 'divider', 'title': c['title'], 'subtitle': sub})
            for s in real:
                if s['title'] and re.match(r'^(references|bibliography)$', s['title'].strip(), re.I):
                    refs = []
                    for kind, txt in s['items']:
                        m = re.match(r'^(.{2,45}?)\s*\((\d{4})\)', txt)
                        if m:
                            refs.append(f"{m.group(1).strip().rstrip(chr(44))} ({m.group(2)})")
                    bullets = refs[:5] or section_bullets(s, 5)
                    slides.append({'kind': 'content', 'title': 'Selected References',
                                   'bullets': bullets})
                    continue
                bullets = section_bullets(s, budget)
                if not bullets:
                    continue
                s_title = trim_bullet(s['title'] or deck_title, 95).rstrip('.')
                for i, chunk in enumerate(chunk_bullets(bullets)):
                    slides.append({'kind': 'content',
                                   'title': s_title if i == 0 else f"{s_title} (continued)",
                                   'bullets': chunk})

    slides.append({'kind': 'closing', 'title': 'Thank You',
                   'subtitle': 'Questions & Discussion'})
    return slides


# ---------------------------------------------------------------- icons
# White glyph icons drawn programmatically with Pillow (no external assets,
# no downloads). Each icon is rendered once per deck at 512px with
# supersampling, then placed inside a coloured circle shape on the slide,
# mirroring the icon-badge style of polished decks.
ICON_RULES = [
    ('sleep', ('sleep', 'insomnia', 'dream', 'circadian', 'fatigue', 'night')),
    ('brain', ('brain', 'cognitive', 'memory', 'mental', 'psycholog', 'behaviour', 'behavior', 'mind')),
    ('target', ('objective', 'aim', 'goal', 'purpose', 'target', 'mission')),
    ('gear', ('method', 'procedure', 'design', 'instrument', 'technique', 'process', 'system', 'setting')),
    ('chart', ('result', 'finding', 'data', 'statistic', 'analysis', 'percent', 'rate', 'survey', 'chart', 'figure')),
    ('check', ('conclusion', 'recommend', 'summary', 'outcome', 'solution', 'success', 'complete')),
    ('book', ('reference', 'bibliography', 'literature', 'review', 'theory', 'chapter', 'study', 'research')),
    ('shield', ('security', 'protect', 'safety', 'privacy', 'risk', 'threat', 'attack', 'phish')),
    ('database', ('database', 'server', 'storage', 'record', 'information system')),
    ('people', ('team', 'participant', 'population', 'student', 'people', 'community', 'respondent', 'sample', 'user')),
    ('clock', ('time', 'schedule', 'duration', 'period', 'deadline', 'hour')),
    ('money', ('money', 'cost', 'budget', 'price', 'finance', 'income', 'expense', 'payment', 'naira')),
    ('heart', ('health', 'disease', 'disorder', 'patient', 'medical', 'clinical', 'symptom', 'treatment', 'therapy')),
    ('graduation', ('education', 'school', 'university', 'academic', 'learning', 'degree', 'thesis', 'project')),
    ('bulb', ('idea', 'innovation', 'creative', 'insight', 'discover', 'invention')),
    ('warning', ('problem', 'challenge', 'limitation', 'danger', 'warning', 'issue', 'effect', 'impact', 'harm')),
    ('search', ('search', 'investigat', 'examin', 'assess', 'evaluat', 'observ')),
    ('mail', ('email', 'mail', 'message', 'communication', 'contact')),
    ('globe', ('internet', 'online', 'web', 'global', 'world', 'network', 'digital')),
    ('code', ('software', 'code', 'programming', 'computer', 'technology', 'application', 'algorithm', 'developer')),
    ('list', ('outline', 'agenda', 'content', 'overview', 'introduction', 'background', 'scope')),
    ('question', ('question', 'discussion', 'thank', 'query')),
    ('flag', ('start', 'begin', 'launch', 'first')),
    ('scale', ('law', 'legal', 'policy', 'rule', 'ethic', 'regulation')),
    ('home', ('home', 'house', 'family', 'environment')),
    ('doc', ('document', 'report', 'file', 'paper', 'write', 'writing')),
]

def pick_icon(title='', bullets=None, kind='content'):
    if kind == 'agenda':
        return 'list'
    if kind == 'closing':
        return 'question'
    hay = (title or '').lower()
    for name, words in ICON_RULES:
        if any(w in hay for w in words):
            return name
    hay = hay + ' ' + ' '.join(bullets or []).lower()
    for name, words in ICON_RULES:
        if any(w in hay for w in words):
            return name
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
        circle(185, 190, 72, fill=True)
        d.pieslice([70, 285, 300, 500], 180, 360, fill=W)
        circle(345, 205, 58, fill=True)
        d.pieslice([275, 300, 455, 480], 180, 360, fill=W)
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
        d.polygon([(256, 435), (95, 270), (95, 165), (175, 105), (256, 175), (337, 105), (417, 165), (417, 270)], fill=W)
    elif name == 'graduation':
        d.polygon([(256, 140), (460, 235), (256, 330), (52, 235)], fill=W)
        d.pieslice([140, 270, 372, 450], 0, 180, fill=W)
        line([(425, 255), (425, 380)], 30); circle(425, 405, 26, fill=True)
    elif name == 'bulb':
        circle(256, 215, 130)
        line([(205, 345), (307, 345)], 40); line([(215, 400), (297, 400)], 40)
        for a in (200, 245, 290, 335, 20):
            x1 = 256 + 168 * math.cos(math.radians(a)); y1 = 215 + 168 * math.sin(math.radians(a))
            x2 = 256 + 205 * math.cos(math.radians(a)); y2 = 215 + 205 * math.sin(math.radians(a))
            if y2 > 60:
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
        d.arc([150, 85, 365, 300], 180, 360, fill=W, width=52)
        d.arc([205, 180, 365, 345], 270, 90, fill=W, width=52)
        line([(285, 320), (285, 360)], 52); circle(285, 425, 27, fill=True)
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
        d.polygon([(256, 75), (455, 255), (385, 255), (385, 440), (127, 440), (127, 255), (57, 255)], fill=W)
    elif name == 'doc':
        d.polygon([(135, 60), (320, 60), (405, 145), (405, 452), (135, 452)], outline=W, width=lw)
        line([(320, 60), (320, 145), (405, 145)], 28)
        for y in (235, 310, 385):
            line([(185, y), (355, y)], 30)
    elif name == 'sleep':
        d.pieslice([85, 60, 430, 455], 105, 300, fill=W)
        d.pieslice([190, 35, 500, 400], 105, 300, fill=(0, 0, 0, 0))
        for cx, cy, r in ((385, 120, 20), (435, 200, 15), (350, 205, 13)):
            pts = []
            for i in range(8):
                ang = math.radians(i * 45)
                rad = r if i % 2 == 0 else r * 0.4
                pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
            d.polygon(pts, fill=W)
    elif name == 'brain':
        # Head silhouette with brain swirl
        d.arc([95, 70, 400, 430], 40, 320, fill=W, width=40)
        line([(330, 395), (330, 455)], 40); line([(200, 440), (330, 440)], 40)
        circle(230, 215, 78, width=30)
        d.arc([175, 160, 330, 300], 200, 80, fill=W, width=28)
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


NAVY = (0x1E, 0x1B, 0x4B)
ACCENT = (0x6D, 0x28, 0xD9)
ACCENT2 = (0xE9, 0x45, 0x60)
INK = (0x1F, 0x29, 0x37)
MUTED = (0x6B, 0x72, 0x80)
WHITE = (0xFF, 0xFF, 0xFF)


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
    total = len(slides)

    def bg(slide, rgb):
        fill = slide.background.fill
        fill.solid()
        fill.fore_color.rgb = C(rgb)

    def rect(slide, x, y, w, h, rgb):
        shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, x, y, w, h)
        shape.fill.solid(); shape.fill.fore_color.rgb = C(rgb)
        shape.line.fill.background()
        shape.shadow.inherit = False
        return shape

    def textbox(slide, x, y, w, h, text, size, bold=False, rgb=INK,
                align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
        box = slide.shapes.add_textbox(x, y, w, h)
        tf = box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = anchor
        p = tf.paragraphs[0]
        p.text = text
        p.font.size = Pt(size); p.font.bold = bold
        p.font.color.rgb = C(rgb); p.font.name = 'Calibri'
        p.alignment = align
        return box

    def footer(slide, idx):
        textbox(slide, Inches(0.6), sh - Inches(0.45), Inches(4), Inches(0.3),
                'RogbaDox', 10, rgb=MUTED)
        textbox(slide, sw - Inches(1.6), sh - Inches(0.45), Inches(1), Inches(0.3),
                f"{idx} / {total}", 10, rgb=MUTED, align=PP_ALIGN.RIGHT)

    BADGE_COLOURS = [ACCENT, ACCENT2, (0x0E, 0x76, 0x8E), (0xB4, 0x53, 0x09),
                     (0x15, 0x80, 0x3D), (0x1D, 0x4E, 0xD8)]

    def icon_badge(slide, x, y, diameter, icon_name, colour):
        badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, x, y, diameter, diameter)
        badge.fill.solid(); badge.fill.fore_color.rgb = C(colour)
        badge.line.fill.background()
        badge.shadow.inherit = False
        inset = diameter * 0.24
        slide.shapes.add_picture(draw_icon_png(icon_name),
                                 x + inset, y + inset,
                                 diameter - 2 * inset, diameter - 2 * inset)

    for idx, s in enumerate(slides, 1):
        slide = prs.slides.add_slide(blank)
        kind = s['kind']
        if kind in ('title', 'closing'):
            bg(slide, NAVY)
            rect(slide, Inches(0), Inches(0), Inches(0.18), sh, ACCENT2)
            icon_badge(slide, Inches(0.9), Inches(1.05), Inches(0.95),
                       pick_icon(s['title'], None, kind), ACCENT)
            rect(slide, Inches(0.9), Inches(2.15), Inches(1.1), Inches(0.07), ACCENT2)
            textbox(slide, Inches(0.9), Inches(2.4), sw - Inches(1.8), Inches(1.9),
                    s['title'], 40 if len(s['title']) < 70 else 32, bold=True, rgb=WHITE)
            textbox(slide, Inches(0.9), Inches(4.35), sw - Inches(1.8), Inches(0.6),
                    s.get('subtitle', ''), 18, rgb=(0xC7, 0xD2, 0xFE))
        elif kind == 'divider':
            bg(slide, ACCENT)
            rect(slide, Inches(0), Inches(0), Inches(0.18), sh, ACCENT2)
            icon_badge(slide, sw - Inches(2.5), Inches(1.55), Inches(1.6),
                       pick_icon(s['title'], [s.get('subtitle', '')], kind), NAVY)
            textbox(slide, Inches(0.9), Inches(2.5), sw - Inches(3.6), Inches(1.4),
                    s['title'], 38, bold=True, rgb=WHITE)
            if s.get('subtitle'):
                textbox(slide, Inches(0.9), Inches(3.9), sw - Inches(1.8), Inches(1.2),
                        s['subtitle'], 16, rgb=(0xDD, 0xD6, 0xFE))
            footer(slide, idx)
        else:
            bg(slide, WHITE)
            rect(slide, Inches(0), Inches(0), sw, Inches(0.14), ACCENT)
            bullets = s.get('bullets', [])
            icon_badge(slide, sw - Inches(1.55), Inches(0.38), Inches(0.95),
                       pick_icon(s['title'], bullets, kind),
                       BADGE_COLOURS[idx % len(BADGE_COLOURS)])
            textbox(slide, Inches(0.6), Inches(0.42), sw - Inches(2.5), Inches(0.95),
                    s['title'], 30, bold=True, rgb=NAVY)
            rect(slide, Inches(0.62), Inches(1.32), Inches(0.85), Inches(0.06), ACCENT2)
            size = 20 if len(bullets) <= 4 else 18
            top = 1.72
            row_h = min(0.98, (7.5 - top - 0.75) / max(len(bullets), 1))
            for i, b in enumerate(bullets):
                y = Inches(top + i * row_h)
                icon_badge(slide, Inches(0.68), y + Inches(0.04), Inches(0.44),
                           pick_icon('', [b], kind),
                           BADGE_COLOURS[(idx + i) % len(BADGE_COLOURS)])
                box = slide.shapes.add_textbox(Inches(1.38), y,
                                               sw - Inches(2.05), Inches(row_h))
                tf = box.text_frame
                tf.word_wrap = True
                tf.vertical_anchor = MSO_ANCHOR.TOP
                p = tf.paragraphs[0]
                p.line_spacing = 1.12
                run = p.add_run(); run.text = b
                run.font.size = Pt(size); run.font.color.rgb = C(INK)
                run.font.name = 'Calibri'
            footer(slide, idx)

    prs.save(output_path)


def main():
    if len(sys.argv) < 3:
        print("Usage: python3 generate_pptx.py <input_text_file> <output_path> [title] [options_json]",
              file=sys.stderr)
        sys.exit(1)
    text_file, output_path = sys.argv[1], sys.argv[2]
    title = sys.argv[3] if len(sys.argv) > 3 else "Presentation"
    with open(text_file, 'r', encoding='utf-8') as f:
        text = f.read()
    if not text.strip():
        print("Error: empty input", file=sys.stderr)
        sys.exit(1)
    render(build_deck(text, title), output_path)
    print(output_path)


if __name__ == '__main__':
    try:
        main()
    except ImportError as e:
        print(f"Error importing dependencies: {e}", file=sys.stderr); sys.exit(1)
    except Exception as e:
        print(f"Error generating PowerPoint: {e}", file=sys.stderr); sys.exit(1)
