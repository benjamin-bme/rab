# Du rab

Une application web de nutrition et de musculation, hébergée sur mon propre serveur Linux, puis auditée, corrigée et isolée dans une DMZ.

Projet personnel réalisé avec l'aide d'une IA (code de l'application, guides et dépannage). J'ai choisi les fonctionnalités, testé l'application, installé le serveur et mené les tests de sécurité.

## L'application

- Journal alimentaire : recherche d'aliments et de marques, ou repas écrit en une phrase.
- Objectifs de calories et de protéines, suivi du poids.
- Séances de musculation : calendrier, charges, records, séries par muscle.
- Repas enregistrés et stock de courses.
- Trois parties, que chacun active ou non.

HTML, CSS et JavaScript, sans framework.

**Pour l'essayer :** dans le dossier `app`, lancer `python -m http.server 8000`, ouvrir `http://localhost:8000`, puis toucher « Essayer ». Les données restent dans le navigateur. Les photos de repas ne marchent pas dans cette version.

## Le serveur

Ubuntu Server dans une machine virtuelle VirtualBox, placée dans une DMZ derrière un pare-feu OPNsense.

| Élément | Réglage |
| --- | --- |
| Accès | SSH par clé uniquement, `root` interdit |
| Pare-feu | UFW : ports 22, 80 et 443 seulement |
| Site | Nginx, HTTP redirigé vers HTTPS, certificat auto-signé |
| Protections | `Content-Security-Policy`, `nosniff`, `Referrer-Policy` |
| Blocage | Fail2ban : 20 erreurs en 60 secondes, bloqué 10 minutes |

[Compte rendu 1 : héberger l'application](docs/tp1-serveur.md) · [Fichiers de configuration](serveur/)

## L'audit de sécurité

| Test | Résultat | Suite |
| --- | --- | --- |
| Ports ouverts (Nmap) | 22, 80, 443 | 9 ports de messagerie en trop, identifiés comme un faux positif |
| Trafic (Wireshark) | Chiffré | Rien à corriger |
| En-têtes de sécurité | Absents | Trois ajoutés dans Nginx |
| Code piégé dans les données | **Exécuté (XSS)** | Bloqué par Nginx, puis corrigé dans le code |

[Compte rendu 2 : auditer le serveur](docs/tp2-audit.md)

## La détection d'attaque

Une machine Kali Linux scanne le site avec Nikto, avant et après l'installation de Fail2ban.

| | Sans Fail2ban | Avec Fail2ban |
| --- | --- | --- |
| Requêtes envoyées | 8 197 en 25 secondes | 145, puis bloqué |
| Scan | Terminé | Arrêté à environ 2 % |

[Compte rendu 3 : repérer et bloquer une attaque](docs/tp3-detection.md)

## L'isolation du réseau

Un pare-feu OPNsense sépare trois zones : la maison, l'administration et la DMZ, où se trouve le serveur.

| Depuis | Vers | Avant | Après |
| --- | --- | --- | --- |
| Le serveur | La box de la maison | Autorisé | Bloqué |
| Une machine attaquante | SSH | Ouvert | Bloqué |
| Un visiteur | Le site | Autorisé | Autorisé |

[Compte rendu 4 : isoler le serveur dans une DMZ](docs/tp4-dmz.md)

## Tests

`node --test app/tests/lib.test.js` vérifie les calculs. GitHub les relance à chaque envoi. `app/tests/page.test.js` pilote un vrai navigateur, dont un test qui vérifie que du code piégé n'est jamais exécuté.

## Limites et suite

- Certificat non reconnu par les navigateurs, serveur accessible seulement chez moi.
- À venir : sauvegarder et restaurer, Active Directory, Azure.

## Sources

- Aliments : [table Ciqual](https://ciqual.anses.fr/), Anses, Licence Ouverte.
- Marques : [Open Food Facts](https://fr.openfoodfacts.org), licence ODbL. Les fichiers `brands-1.csv` et `brands-2.csv` en sont tirés et restent sous cette licence.
- Photos : Open Images, CC BY 2.0. Les auteurs sont indiqués dans `recipes.js` et `thumbs.js`.
- Icônes : Lucide. Police : Manrope.
