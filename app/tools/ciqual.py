"""Build foods.json from pages of the public Ciqual search service.

Usage: python3 ciqual.py <folder with p*.json> <foods.json>
Source: Anses, table Ciqual (https://ciqual.anses.fr), Licence Ouverte.
"""
import glob, json, sys

WANTED = {
    "Energie, Règlement UE N° 1169/2011 (kcal/100 g)": "k",
    "Protéines, N x 6.25 (g/100 g)": "p",
    "Glucides (g/100 g)": "c",
    "Lipides (g/100 g)": "f",
    "Fibres alimentaires (g/100 g)": "fi",
    "Sucres (g/100 g)": "su",
    "Sel chlorure de sodium (g/100 g)": "sa",
}


def value(text):
    text = text.strip().replace(",", ".")
    if text in ("", "-"):
        return None
    if text.startswith("traces"):
        return 0
    if text.startswith("<"):
        return round(float(text[1:]) / 2, 3)
    number = float(text)
    return int(number) if number.is_integer() else number


rows = {}
for path in glob.glob(sys.argv[1] + "/p*.json"):
    for hit in json.load(open(path, encoding="utf-8"))["hits"]["hits"]:
        s = hit["_source"]
        row = {"id": s["code"], "n": s["nomFr"].strip(), "k": None, "p": None, "c": None, "f": None}
        for x in s["compos"]:
            key = WANTED.get(x["constNomFr"])
            if key:
                row[key] = value(x["compoTeneur"])
        # Fibre, sugars and salt are left out when unknown.
        row = {m: v for m, v in row.items() if v is not None or m in "kpcf"}
        if any(row[m] is not None for m in "kpcf"):
            rows[row["id"]] = row

out = sorted(rows.values(), key=lambda r: r["n"].casefold())
with open(sys.argv[2], "w", encoding="utf-8") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in out) + "\n]\n")
print(len(out), "aliments,", sum(any(r[m] is None for m in "kpcf") for r in out), "avec une valeur manquante")
