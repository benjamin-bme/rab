"""Build brands-1.csv and brands-2.csv (tab separated) from the Open Food Facts export.

Usage: python3 brands.py <fr.tsv> <output folder>
fr.tsv holds these columns of the official export, for products sold in France:
code, product_name, brands, quantity, unique_scans_n, completeness, serving_size,
serving_quantity, energy-kcal_100g, energy_100g, fat, carbohydrates, proteins, last_modified_t, fiber, sugars, salt
Output columns: code, name, brand, kcal, protein, carbs, fat, serving in grams, fibre, sugars, salt (empty = unknown). Most scanned first.
Source: Open Food Facts (https://world.openfoodfacts.org), Open Database License.
"""
import html, re, sys

MIN_SCANS, FIRST_FILE_SCANS = 2, 5


def number(s):
    try:
        x = float(s)
    except ValueError:
        return None
    return x if 0 <= x < 1e5 else None


def clean(s, size):
    s = re.sub(r"\s+", " ", html.unescape(s)).strip(" ,-")
    if s.isupper() and len(s) > 4:
        s = s.capitalize()
    return s[:size]


def short(x):
    return f"{round(x, 1):g}"


rows, seen, dropped = [], set(), 0
for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
    r = line.rstrip("\n").split("\t")
    if len(r) != 17 or not r[0].isdigit() or r[0] in seen:
        continue
    scans = number(r[4]) or 0
    if scans < MIN_SCANS:
        continue
    kj = number(r[9])
    k = number(r[8]) if r[8] else (kj / 4.184 if kj is not None else None)
    f, c, p = number(r[10]), number(r[11]), number(r[12])
    name = clean(r[1], 90)
    # Drop entries whose numbers contradict each other: kJ typed as kcal, over 100 g, and so on.
    if None in (k, p, c, f) or len(name) < 2 or k > 930 or p + c + f > 101:
        dropped += 1
        continue
    guess = 4 * p + 4 * c + 9 * f
    if not guess * 0.6 - 20 <= k <= guess * 1.35 + 40:
        dropped += 1
        continue
    brand = clean(r[2].split(",")[0], 40)
    serving = number(r[7])
    u = short(serving) if serving and 1 <= serving <= 1000 and serving != 100 else ""
    fi, su, sa = number(r[14]), number(r[15]), number(r[16])
    # A value that cannot be right is unknown: sugars are part of the carbs, and the rest has to fit in 100 g.
    fi = short(fi) if fi is not None and p + c + f + fi <= 105 else ""
    su = short(su) if su is not None and su <= c + 0.5 else ""
    sa = f"{round(sa, 2):g}" if sa is not None and sa <= 100 else ""
    seen.add(r[0])
    rows.append((scans, "\t".join([r[0], name, brand, short(k), short(p), short(c), short(f), u, fi, su, sa]).rstrip("\t")))

rows.sort(key=lambda x: -x[0])
for file, keep in (("brands-1.csv", lambda s: s >= FIRST_FILE_SCANS), ("brands-2.csv", lambda s: s < FIRST_FILE_SCANS)):
    part = [t for s, t in rows if keep(s)]
    open(f"{sys.argv[2]}/{file}", "w", encoding="utf-8").write("\n".join(part) + "\n")
    print(file, len(part))
print("ecartes", dropped)
