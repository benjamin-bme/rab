# Builds photos/t-*.jpg and thumbs.js : small food photos chosen from words in a food's name.
# Photos: Open Images V7 (CC BY 2.0), cropped. Usage: python3 thumbs.py <sel3.json> <sel2.json> <folder of the originals>
import json, sys, os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)) + '/../'
A, B = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
T = [('avoine', A[156], 'avoine|muesli|cereale|granola'), ('skyr', A[12], 'skyr|yaourt|fromage blanc|petit suisse|faisselle'), ('oeuf', A[14], 'oeuf|omelette'), ('banane', A[31], 'banane'),
 ('poulet', A[42], 'poulet|dinde|volaille|escalope'), ('saumon', A[43], 'saumon|truite'), ('poisson', B[44], 'poisson|sardine|maquereau|thon|cabillaud|colin|merlu|lieu'), ('pain', A[45], 'pain|baguette|biscotte'),
 ('fromage', A[61], 'fromage|mozzarella|feta|emmental|comte|ricotta|camembert|chevre'), ('patate', A[72], 'pomme de terre|patate|puree'), ('lait', A[82], 'lait'), ('miel', A[94], 'miel'), ('brocoli', A[102], 'brocoli|chou'),
 ('pomme', A[106], 'pomme'), ('tomate', A[122], 'tomate|ketchup'), ('carotte', A[134], 'carotte'), ('pates', A[139], 'pates|spaghetti|nouille|tagliatelle|coquillette|macaroni'), ('boeuf', A[145], 'boeuf|steak|bifteck|veau'),
 ('avocat', A[148], 'avocat|guacamole'), ('chocolat', A[168], 'chocolat|brownie|cacao'), ('biscuit', A[180], 'biscuit|cookie|galette|gateau'), ('amande', A[186], 'amande|noix|noisette|cacahuete|cajou|pistache'),
 ('courgette', A[212], 'courgette|concombre'), ('salade', A[225], 'salade|laitue|epinard|roquette|mache'), ('haricot', A[234], 'haricot|petits pois'), ('pizza', A[244], 'pizza'), ('burger', A[252], 'burger|sandwich|kebab'),
 ('fraise', A[262], 'fraise|framboise|fruits rouges'), ('beurre', A[62], 'beurre|margarine'), ('riz', A[7], 'riz|semoule|boulgour|quinoa')]
out, by = [], {}
for key, (_, i, m), words in T:
    im = Image.open(f'{sys.argv[3]}/{i}.jpg').convert('RGB'); w, h = im.size
    s = min(w, h); x, y = (w - s) // 2, (h - s) // 2
    if key == 'riz': s, x, y = int(w * .3), int(w * .17), int(h * .5)  # the plain rice beside the curry
    im.crop((x, y, x + s, y + s)).resize((400, 400), Image.LANCZOS).save(here + f'photos/t-{key}.jpg', quality=72, progressive=True)
    out.append([key, words]); by[m['Author']] = m['OriginalLandingURL']
open(here + 'thumbs.js', 'w').write('// Built by tools/thumbs.py. Words are matched without accents; the one found first in the name wins.\nconst THUMBS = ' + json.dumps(out, ensure_ascii=False) + ';\nconst THUMBS_BY = ' + json.dumps(by, ensure_ascii=False) + ';\n')
im = Image.new('RGB', (200 * 10, 600)); [im.paste(Image.open(here + f'photos/t-{k}.jpg').resize((200, 200)), (j % 10 * 200, j // 10 * 200)) for j, (k, _) in enumerate(out)]; im.save('/tmp/th.jpg')
