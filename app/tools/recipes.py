# Builds recipes.js and photos/ : ideas shown in the recipe library.
# Photos: Open Images V7 (CC BY 2.0), cropped and resized. Usage: python3 recipes.py <pk.json> <folder of the originals>
import json, sys, os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)) + '/../'
F = {x['id']: x for x in json.load(open(here + 'foods.json'))}
F['x-curry'] = dict(id='x-curry', n='Pâte de curry', k=120, p=3, c=12, f=5)
R = [
 ('pancakes', 'Pancakes avoine et fruits frais', 0, {'32140': 60, '22000': 120, '13005': 80, '13014': 100, '13021': 40, '13015': 30}, ["Mixe l'avoine, les œufs et la banane.", "Cuis de petites louches à la poêle, 2 minutes par face.", "Pose les fruits coupés dessus."]),
 ('omelette', 'Omelette aux herbes', 1, {'22000': 180, '11003': 8, '17270': 5}, ["Bats les œufs avec la ciboulette et du poivre.", "Chauffe l'huile, verse, remue 20 secondes.", "Laisse prendre, puis plie."]),
 ('tartine', 'Tartine champignons épinards', 2, {'7111': 50, '20056': 120, '20270': 40, '20172': 40, '17270': 5}, ["Fais dorer les champignons dans l'huile.", "Ajoute les tomates, puis les épinards 1 minute.", "Sers sur le pain grillé."]),
 ('poulet-asperges', 'Poulet rôti, asperges et riz', 4, {'36017': 180, '20299': 150, 'riz': 70, '17270': 8}, ["Assaisonne le poulet et rôtis-le à 200 °C.", "Ajoute les asperges huilées pour les 10 dernières minutes.", "Sers sur le riz cuit."]),
 ('pates-poulet', 'Pâtes, poulet et tomates cerises', 5, {'pates': 90, '36017': 150, '20172': 100, '20217': 30, '17270': 8}, ["Cuis les pâtes, garde un peu d'eau.", "Saisis le poulet en cubes, ajoute les tomates.", "Mélange avec la roquette hors du feu."]),
 ('curry', 'Curry de poulet et riz', 15, {'36017': 180, 'riz': 80, '18041': 80, '20034': 60, 'x-curry': 20}, ["Fais revenir l'oignon, puis la pâte de curry 1 minute.", "Ajoute le poulet, puis le lait de coco. Laisse mijoter 15 minutes.", "Sers avec le riz."]),
 ('saumon', 'Salade de saumon fumé', 6, {'26037': 90, '20031': 120, '20019': 60, '17270': 8}, ["Lave et essore la salade.", "Ajoute le concombre en fines tranches.", "Pose le saumon, puis l'huile et du citron."]),
 ('riz-poulet', 'Riz et poulet vapeur', 7, {'36017': 170, 'riz': 90, '20019': 80, '20087': 20, '11104': 15}, ["Cuis le poulet 15 minutes à la vapeur.", "Cuis le riz, tranche le concombre.", "Émince le poulet, ajoute le poivron et la sauce soja."]),
 ('boeuf', 'Bœuf grillé aux poivrons', 8, {'6206': 180, '20087': 150, '20034': 60, '17270': 8}, ["Saisis le bœuf à feu vif, puis laisse-le reposer.", "Fais sauter les poivrons et l'oignon dans l'huile.", "Tranche la viande et sers sur les légumes."]),
 ('paella', 'Riz façon paella au poulet', 14, {'36017': 150, 'riz': 80, '20087': 100, 'pois': 40, '20034': 50, '17270': 8}, ["Dore le poulet dans l'huile, réserve-le.", "Fais revenir l'oignon et le poivron, ajoute le riz.", "Couvre d'eau, remets le poulet et les petits pois, cuis 18 minutes."]),
 ('avocat', 'Avocat garni, tomate et fraises', 9, {'13004': 140, 'tomate': 60, '13014': 50, '25604': 30, '17270': 5}, ["Coupe l'avocat en deux et prélève la chair en cubes.", "Mélange avec la tomate et les fraises.", "Remets dans les coques avec la salade."]),
 ('betterave', 'Betterave, feta et radis', 13, {'20003': 200, '12060': 50, '20045': 40, '20217': 20, '17270': 8}, ["Coupe la betterave cuite en quartiers.", "Émiette la feta, tranche les radis.", "Ajoute la roquette et l'huile."]),
]
alias = {k: F[i] for k, i in {'riz': '9100', 'pates': '9810', 'pois': '20084', 'tomate': '20276'}.items()}
pk, out = json.load(open(sys.argv[1])), []
for key, n, i, items, steps in R:
    _, img, m = pk[i]
    im = Image.open(f'{sys.argv[2]}/{img}.jpg').convert('RGB'); w, h = im.size
    if w > h: x = (w - h) // 2; im = im.crop((x, 0, x + h, h))
    im.thumbnail((900, 900)); im.save(here + f'photos/{key}.jpg', quality=80, progressive=True)
    l = []
    for f, g in items.items():
        x = alias.get(f) or F[f]
        assert None not in (x['k'], x['p'], x['c'], x['f']), x
        l.append({**{k: x[k] for k in ('id', 'n', 'k', 'p', 'c', 'f')}, 'g': g})
    t = {k: sum(e[k] * e['g'] / 100 for e in l) for k in 'kpcf'}
    print(n, {k: round(v) for k, v in t.items()})
    out.append({'id': 'r-' + key, 'n': n, 'img': key, 'idea': True, 'by': m['Author'], 'src': m['OriginalLandingURL'], 'steps': steps, 'items': l})
open(here + 'recipes.js', 'w').write('// Built by tools/recipes.py. Values per 100 g: Ciqual. Photos: CC BY 2.0, authors in `by`, cropped.\nconst RECIPES = ' + json.dumps(out, ensure_ascii=False, indent=1) + ';\n')
