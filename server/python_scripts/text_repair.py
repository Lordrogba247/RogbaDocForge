#!/usr/bin/env python3
"""Repair split-word extraction artifacts ("te acher", "communicat ion").

Documents that round-tripped through PDF -> Word often contain words
split by a stray space. Hard-coding individual words does not scale, so
repair is generalised:

* a pair is joined when the joined form is a common English word, or
  appears intact elsewhere in the same document (document vocabulary),
* or one side is a fragment that cannot stand alone (single letter,
  suffix like "ion"/"ed", or a short non-word fragment),
* and never when both sides are ordinary words ("you need", "follow up").

Used by parse_upload (DOCX/PDF input) and generate_pptx (pasted text),
so every conversion path gets the same cleanup.
"""
import re
from collections import Counter

# Ordinary words that must never be glued to a neighbour. Deliberately
# broad: false joins are worse than a missed repair.
COMMON = set("""
demand demands demanded demanding demandingly boundary boundaries boundarys
can't won't don't doesn't didn't isn't aren't wasn't weren't haven't hasn't hadn't couldn't shouldn't wouldn't i'm i've i'll i'd you're you've you'll you'd we're we've we'll they're they've they'll it's that's there's here's what's let's
a about above academic academics accept accepted accepting accepts account accounted accounting
accounts accuracy accurate accurately achieve achieved achievement achievements achieves achieving acknowledge acknowledgement
acknowledgment across actual actually adapt adapted adapting add added adding address addresses
adds advance advice affected affecting affects afraid after afternoon afternoons again against
age agenda agendas ago agree agreed agreeing agreement agreements agrees air alive
all allow allowed allowing allows almost along already also although always am
among amount amounts an and animal animals annual annually another anothers answer
answered answering answers anticipate anticipated anticipates anticipating anxiety any anyone anything apologies
apologise apologised apologize apologized apology appear appeared appearing appears apple apples application
applied apply applying appointment appointments appreciate appreciation approach approaches april are area
areas arm armies army around arrive arrived arrives arriving art as ask
asked asking asks asleep asleeps assist assistance assistant assistants associated association associations
at ate atom attack attacked attacking attacks attend attendance attending audience audiences
august author authors autumn autumns availability available avoid avoided avoiding avoids awake
awakes awaking away awoke babies baby back bad balance balances ball banana
bananas band bank banked banking banks bar basic basically battle battles be
bear beat became because become becomes becoming bed been before began begin
beginning begins begun behavior behaviors behaviour behaviours being believe believed believes believing
below beneficial benefit benefits best better between big bigger biggest bill billed
billing bills bird birds birth births bit black blue board boards boat
bodies body bomb bombs bonus book books born both bought boundaries boundary
box boy boys brain brains branch branches bread breads break breakfast breakfasts
breaking breaks bridge bridges brief briefly bright bring bringing brings broke broken
brother brothers brought brown browse browsed browses browsing budget budgeted budgeting budgets
build building buildings builds built burn business businesses busy but buy buying
buys by calculate calculated calculates calculating calendar calendars call called calling calls
came can cancel cancelled captain car card cards care career careers carefully
cares caring carried carries carry carrying case cash cashes casual cat catch
catches catching cats caught cause caused causes causing cell centuries century certain
certainly change changed changes changing chapter chapters character charge charged charges charging
chat chats chatted chatting cheap cheaper cheapest check checked checking checklist checklists
checks cheese cheeses chick chicken chickens child children choose chooses choosing chord
chose chosen circle circumstance circumstances cities city clarified clarifies clarify clarifying clarity
clear clearly client clients climb clinic clinical clinics close closed closes closing
clothe cloud clouds cloudy coast coat coffee coffees cognition cognitive cold collaborate
collaboration collect college colleges color come comes comfortable coming committee committees common
commonly communicate communicated communicates communicating communication communities community companies company complete completed
completely completes completing concept concepts concern concerned concerning concerns condition confidence confident
confidently confirm confirmation confirmed confirming confirms congratulate congratulated congratulations connect connected connection
connections consider consideration considered considering consonant constant constantly consumer consumers contact contacts
contain contained containing contains content contents context continue continued continues continuing contribute
contributed contribution contributions control conversation conversations cook cooked cooking cooks copy copyright
corner correct corrected correction corrections cost costing costs could council councils count
counted counting countries country counts course court courts cover covered covers cow
cows create created creates creating credit credited crediting credits cried crop cultural
culture cultures currently customer customers cut dad daily dance danger dangerous dangers
date dated dates dating daughter daughters day days dead deadline deadlines deal
dealing deals dealt dear death deaths debit debited debiting debits debt debts
decade decades december decide decided decides deciding decimal decline declined declining decrease
decreased decreases decreasing deep defend defended defending defends definitely degree delay delayed
delays deliver delivered delivery demonstrate demonstrated demonstrates demonstrating department departments deposit deposits
depression describe described describes describing despite detail detailed details develop developed developing
develops dictionary did didn't die died dies different differently difficult difficulties difficulty
digital dinner dinners direct disagree disagreed disagreeing disagrees disappoint disappointed disappointing disappointment
disappointments discomfort discount discounted discounting discounts discuss discussed discusses discussing discussion discussions
disease diseases dislike disliked dislikes disliking disorder disorders distant divide divided divides
dividing division do doctor doctors document documents does dog dogs doing done
door doors double doubles down drank draw dream dreamed dreaming dreams dress
drink drinking drinks drive driven drives driving drop dropped dropping drops drove
dry duck ducks due dues during dying each ear earlier early earth
earths east easy eat eaten eating eats economic economically economies economy edge
education educational effect effects egg eggs eight eighth eighthly either electric element
else email emailed emailing emails emotion emotional emotions employee employees employer employers
emptily empty enable enabled enables enabling encourage encouragement encouraging end ended ending
ends enemy energy engine english enjoy enjoyed enjoying enjoys enough ensure ensured
ensures ensuring enter entered entering enters equal equally errand errands especially even
evening evenings event events ever every everyday everyone everything evidence evidences exactly
example examples excite exercise exit exited exiting exits expect expectation expectations expected
expecting expects expense expenses expensive expensively experience experiences explain explained explaining explains
explanation explanations express expressed expresses expressing extension extensions eye face faced faces
facing fact factor factors failed failing failure failures fair fall fallen falling
falls families family far fast faster fastest fat father fathers favor favors
favour favours february fee feed feedback feel feeling feelings feels fees feet
fell felt few field fields fifth fifthly fig fight fighting fights figure
fill final finally finance financed finances financial financially financing find finding findings
finds finger finish finished finishes finishing fire firm firms first firstly fish
fishes fit five flew flies floor floors flow flower flowers flown fly
flying follow followed following follows food foods foot for forbade forbid forbidding
forbids force forest forests forget forgets forgot forgotten form format formats forward
fought found four fourth fourthly fraction free freed freeing frees friday fridays
friend friendly friends friendship friendships from fruit fruits full fully fun future
futures game garden gas gave general generally gentle genuine genuinely get gets
getting girl girls give given gives giving glad glass go goat goats
goes going gold gone good goods got gotten government governments gradual gradually
grand grass grasses grateful gratitude great grew ground group groups grow growing
grown grows guidance guide guides gun guns had hair half halves hand
handle handled handles handling happen happened happening happens happy hard harder hardest
has hate hated hates hating have he head heading headings health healthy
hear heard hearing hears heart heat heavier heaviest heavy held hello help
helped helper helpers helping helps her here hey high higher highest hill
him himself his historical historically histories history hit hold holding holds holiday
holidays home homes honest hope hoped hopes hoping horse horses hospital hospitals
hot hotel hotels hour hours house houses how however huge hugest human
humans hundred hunt husband husbands i ice idea identified identifies identify identifying
if imagine immediately impact impacts implied implies imply implying importance important importantly
improve improved improves improving in inch include included includes including income incomes
increase increased increases increasing indian indicate indicated indicates indicating industries industry insect
inside insomnia instant instrument intend intended intending intends interest interested interests internship
internships interview interviews into introduce introduction introductions invitation invitations invite invited invoice
invoices involve involved involves involving is island islands it item items its
january job jobs journey journeyed journeying journeys joy judge judges july jump
jumped jumping jumps june just keep keeping keeps kept kid kids kill
killed killing kills kind kindly king kitchen kitchens knew know knowing known
knows lain lake lakes land language large larger largest last lastly late
later latest laugh law laws lawyer lawyers lay learn learned learning leave
leaves leaving lecturer lecturers led left leg legal legally length lengths let
lets letter letting lie lies life lift lifted lifting lifts light lighter
lightest like liked likes liking line liquid list listen listened listening listens
literally little live lived lives living loan loaned loaning loans locate lock
locked locking locks log lone long longer longest look looked looking looks
lost loud love loved loves loving low lower lowered lowering lowers lowest
lunch lunches lying made magnet main mainly maintain maintained maintaining maintains major
majority make makes making man manage managed management managements manager managers manages
managing many map march mark market marketed marketing markets mass master match
material matter may maybe me meal meals mean means meant measure measured
measures measuring meat meats medical medicine medicines meet meeting meetings memories memory
men mental mention mentioned mentioning mentions message messaged messages messaging metal method
microphone middle midnight midnights might mile milk milks million minister ministers ministries
ministry minor minority minute minutes miss mistake mistakes misunderstand misunderstanding misunderstandings mix
mixed mixes mixing modern moderns moment moments monday mondays money moneys month
monthly months moon moons more morning mornings most mother mothers motion mount
mountain mountains move moved moves moving much multiplied multiplies multiply multiplying music
must mutual mutually my name narrow narrower narrowest nation natural naturally nature
near necessarily necessary neck need needed needing needs negotiate negotiating negotiation neighbor
neighbors neighbour neighbours network networking never new news next nexts night nights
ninth ninthly no nobody nonrefundable noon noons nor normal normally north not
note notes nothing notice noticed notices noticing november now number numbers numeral
object observe obtain obtained obtaining obtains occasion occasions occur occurred occurring occurs
ocean oceans october of off offer offered offering offers office officer officers
offices often oh oil old on once one ones only open opened
opening opens opportunities opportunity opposite oppositely or orange oranges order organ organisation
organisations organise organised organising organization organizations organize organized organizing original other others
our out outline outlines outside over own owner owners oxygen page pages
paid paint pair paper paragraph paragraphs parent parents part partial partially participate
participated participates participating particular particularly partner partners partnership partnerships parts party passed
past pasts path patient patients pattern pause paused pauses pausing pay paying
payment payments pays pdf people perhaps period periods permission permissions permit permits
permitted permitting person personal personalise personalised personalities personality personalize personalized personally phone
phoned phones phoning photo photograph photos phrase phrases physical pick picked picking
picks picture piece pig pigs pitch place places plan plane planned planning
plans plant platform platforms play please point pointed pointing points police polices
policies policy polite populate position positions possible possibly post practical practice practices
prefer preferred preferring prefers preparation preparations prepare prepared prepares preparing present presentation
presentations presented presenter presenters presenting presents preserve pretty prevalence prevalent prevent prevented
preventing prevents price priced prices pricing private privately probable probably problem produce
produced produces producing product products profession professional professionals professions project projects proper
protect protected protecting protects prove proved proven proves provide provided provides providing
proving public publics publish published publishing pull pulled pulling pulls purpose purposes
push pushed pushes pushing put puts putting qualities quality quantities quantity quarter
quarters question questions quick quicker quickest quickly quiet quite quotient race radio
rain rained raining rains raise raised raises raising ran range rapid rapider
rapidest reach reached reaches reaching read reader readers readiness reading reads ready
realise realised realize realized really reason receipt receipts receive received receives receiving
recent recently recognise recognised recognize recognized recommend recommendation recommendations record red redistribution
reduce reduced reduces reducing reduction referral referrals refundable refuse refused refuses refusing
regarding regardless regards region regions regular regularly reject rejected rejecting rejection rejections
rejects relationship relationships relevant remain remained remaining remains remember remembered remembering remembers
remind reminded reminder reminders reminding reminds repeat repeated repeatedly repeating repeats replied
replies reply replying represent represented representing represents reproduce request requested requesting requests
require required requirement requirements requires requiring reschedule research resell reserved respect respected
respectful respectfully respects respond responded responding responds response responses rest restaurant restaurants
rested resting rests result results return returned returning returns rice rices ridden
ride rides riding right rights ring rise risen rises rising risk risks
risky river rivers road roads rock rode roll roof roofs room rooms
root rope rose rough rougher roughest run running runs safe safeties safety
said sail salaries salary sale sales same sames sand sat saturday saturdays
save saved saves saving saw say scale schedule scheduled schedules scheduling school
schools score script scripts sea seas season seasonal seasons seat second secondly
seconds section sections sector sectors securities security see seeing seek seeking seem
seemed seeming seems seen sees segment select selected selecting selects sell selling
sells seminar seminars send sending sends sense sent sentence sentences separate september
service services set sets setting settle seven seventh seventhly several shall shape
share shared shares sharing she sheep sheeps sheet shell ship shop shopped
shopping shops shore short shorter shortest should show showed showing shown shows
side sign significant significantly silent silver similar similarly simple simply since sincerely
sing single singles sister sisters sit sits sitting situation situations sixth sixthly
size sized sizes sizing skies skill skills sky slave sleep sleeping sleeps
slept slide slides slight slightly slip slow slower slowest slowly small smaller
smallest smell smooth smoother smoothest snow snowed snowing snows so social socially
societies society soft softer softest soil sold soldier soldiers solution solve some
somebody someone something sometimes son song sons soon sooner soonest sorry sought
sound sounding sounds south space speak speaking speaks special specially specific specifically
speech speed spell spend spending spends spent spite spoke spoken spring springs
square staff staffs stage stand standing stands star stars start started starting
starts state stated states stating station stay stayed staying stays stead steadily
steady steam steel step still stone stood stop stopped stopping stops store
stores storm storms stormy story straight strange street streets strong stronger strongest
student students studies study subject substance subtract subtracted subtracting subtracts success successful
such sudden suddenly suffix sugar suggest suggested suggesting suggestion suggestions suggests sum
summer summers sums sun sunday sundays sunny suns supervisor supervisors supplier suppliers
supply support supported supporting supports sure surely surface surprise swam swim swimming
swims syllable symptom symptoms system table take taken takes taking talk talked
talking talks tall task tasks taught tax taxed taxes taxing tea teach
teacher teachers teaching team teams teas teeth tell telling tells temperature template
templates ten tenth tenthly test text texted texting texts than thank thanks
that the their them then therapies therapy there therefore these thesis they
thick thicker thickest thin thing think thinking thinks thinner thinnest third thirdly
this those though thought thoughtfully thousand threat threats three threw through throw
throwing thrown throws thursday thursdays time timely times timing timings tinier tiniest
tiny tip tips tire tired tireder tiredest title titles to today todays
together told tomorrow tomorrows tone tones too took tool toolkit toolkits top
total totally totals touch touched touches touching tour toured touring tours toward
town towns track traditional traditionally train transaction transactions transfer transferred transferring transfers
travel traveling travelled travels treatment treatments tree trees trip triple triples tripped
tripping trips true try tuesday tuesdays turn turned turning turns two type
unavailable unclear uncomfortable under understand understanding understands understood unequal unequally unit universities
university unless unlike unlikes unlock unlocked unlocking unlocks unpaid until up update
updated updates updating upon upset upsets upsetting us use used user users
uses using usual usually vacation vacations valley value valued values valuing vary
very view village villages visibility visible visibly visit visited visiting visits voice
voices volunteer volunteered volunteering volunteers vowel wage wages wait waited waiting waits
wake wakes waking walk walked walking walks wall walls want wanted wanting
wants war warm wars was watch watched watches watching water waters wave
waves way we weak weaker weakest weapon weapons wear weather weathers wednesday
wednesdays week weekend weekends weekly weeks weighed weighing weight weights well went
were what whatever wheel when whenever where wherever whether which while white
who whoever whole wholly whom whose why wide wider widest wife wild
will willing win wind window windows winds windy winter winters wish wished
wishes wishing with within without wives woke woken woman women wonder wood
word wording words work worker workers working workplace world worlds worth worths
worthwhile worthy would write writer writers writes writing written wrote year yearly
years yes yesterday yesterdays yet you young your
""".split())

SUFFIX_FRAGMENTS = {
    "ion", "tion", "sion", "ed", "ing", "ly", "er", "ers", "est", "ment",
    "ments", "ness", "able", "ible", "ous", "ious", "ive", "al", "ally",
    "ence", "ance", "ity", "ities", "ies", "ful", "less", "ish", "ist",
    "ists", "ism", "ize", "ise", "ized", "ised", "izing", "ising", "ate",
    "ated", "ating", "ure", "ures", "age", "ages", "dom", "hood", "ship",
    "ships", "ward", "wards", "wise",
}

WORD_RE = re.compile(r"[A-Za-z]+(?:['’][A-Za-z]+)?")


def _joined_case(a, b):
    joined = a + b
    if a.isupper() and b.isupper():
        return joined.upper()
    if a[:1].isupper() and a[1:].islower():
        # "Che Cklist" -> "Checklist", "Te acher" -> "Teacher"
        return joined[:1].upper() + joined[1:].lower()
    if a.isupper() and b.islower():
        return joined.upper()
    return joined


def _should_join(a, b, vocab):
    al, bl = a.lower(), b.lower()
    joined = al + bl
    if al in COMMON and bl in COMMON:
        return False  # "follow up on" must not become "follow upon"
    if joined in COMMON:
        return True  # includes contractions: "c an't" -> "can't"
    if "'" in al or "’" in al or "'" in bl or "’" in bl:
        return False
    if vocab.get(joined, 0) >= 1 and (al not in COMMON or bl not in COMMON):
        # The intact word occurs elsewhere in this document.
        if vocab.get(al, 0) <= vocab.get(joined, 0) or vocab.get(bl, 0) <= vocab.get(joined, 0):
            return True
    if len(al) == 1 or len(bl) == 1:
        # Single-letter fragment: "th e", "ho w", "o r", "updat e".
        # But "a meeting" / "I wanted" are real sentences.
        single = al if len(al) == 1 else bl
        # "a" and "I" are real words, never fragments: "typed a message",
        # "am I sending" must not glue. Genuine splits end in e/d/r/w...
        if single in ("a", "i"):
            return False
        return True
    if bl in SUFFIX_FRAGMENTS and al not in COMMON:
        return True
    if al not in COMMON and bl not in COMMON and (len(al) <= 3 or len(bl) <= 3):
        # Short non-word fragment next to another non-word: "te acher",
        # "wi thout", "co mmunicate". Legit unknown pairs (names) are
        # usually longer on both sides.
        if re.search(r"[aeiou]", joined):
            return True
    return False


def repair_split_words(text):
    if not text:
        return text
    # Apostrophe splits first: "Here' s", "TFA' s", "don' t", "I 'm"
    text = re.sub(r"(\w)['’]\s+(s|t|re|ve|ll|d|m)\b", r"\1'\2", text)
    text = re.sub(r"(\w)\s+['’](m|s|t|re|ve|ll|d)\b", r"\1'\2", text)
    # Hyphen splits: "FOLLOW -UP", "follow -up", "20 -minute"
    text = re.sub(r"(\w)\s+-(\w)", r"\1-\2", text)
    vocab = Counter(w.lower() for w in WORD_RE.findall(text))
    out_lines = []
    for line in text.split("\n"):
        # Repeatedly join adjacent fragments (a word may split twice).
        for _ in range(3):
            changed = False
            parts = []
            pos = 0
            tokens = list(WORD_RE.finditer(line))
            i = 0
            while i < len(tokens):
                tok = tokens[i]
                if i + 1 < len(tokens):
                    nxt = tokens[i + 1]
                    between = line[tok.end():nxt.start()]
                    # Lookahead: "an u pdate" / "help y ou" - the fragment
                    # belongs to the NEXT word, not the previous one. Defer
                    # when the next pair forms a known word and this pair
                    # does not.
                    defer = False
                    if between == " " and i + 2 < len(tokens):
                        third = tokens[i + 2]
                        if line[nxt.end():third.start()] == " ":
                            cur = (tok.group() + nxt.group()).lower()
                            nxt_join = (nxt.group() + third.group()).lower()
                            if (cur not in COMMON and vocab.get(cur, 0) == 0
                                    and (nxt_join in COMMON or vocab.get(nxt_join, 0) >= 1)
                                    and _should_join(nxt.group(), third.group(), vocab)):
                                defer = True
                    if between == " " and not defer and _should_join(tok.group(), nxt.group(), vocab):
                        parts.append(line[pos:tok.start()])
                        parts.append(_joined_case(tok.group(), nxt.group()))
                        pos = nxt.end()
                        i += 2
                        changed = True
                        continue
                i += 1
            if not changed:
                break
            parts.append(line[pos:])
            line = "".join(parts)
        out_lines.append(line)
    return "\n".join(out_lines)
