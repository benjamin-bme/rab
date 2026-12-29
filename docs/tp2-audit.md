# Compte rendu 2 : auditer la sécurité de mon serveur

**Objectif :** tester mon serveur comme le ferait un attaquant, corriger, puis refaire les mêmes tests. Tous les tests portent sur ma propre machine.

## Test 1 : les ports ouverts

```powershell
nmap -Pn -sT -sV --unprivileged 192.168.1.18
```

![Résultat de Nmap](images/tp2-nmap.png)

22, 80 et 443 sont ouverts, 988 ports sont filtrés par le pare-feu. Mais neuf ports de messagerie et de forums apparaissent aussi ouverts, alors que rien de tel n'est installé.

**Vérification 1 :** sur le serveur, `sudo ss -tlnp` ne montre aucun de ces ports.

![Ports qui écoutent sur le serveur](images/tp2-ports-serveur.png)

**Vérification 2 :** le même scan vers `192.0.2.1`, une adresse réservée où il n'y a aucune machine, donne aussi des ports « ouverts ».

![Mêmes ports sur une adresse vide](images/tp2-faux-positif.png)

**Conclusion :** faux positif. La réponse vient de mon PC, sans doute de l'antivirus qui analyse les mails.

## Test 2 : le trafic

Dans Wireshark, avec le filtre `ip.addr == 192.168.1.18`, le contenu des paquets est illisible : HTTPS fait son travail. La première ligne, qui contient les adresses matérielles, est masquée.

![Contenu chiffré](images/tp2-wireshark.png)

## Test 3 : les en-têtes de sécurité

`curl.exe -k -I https://192.168.1.18` ne montre aucune protection du navigateur.

![Avant correction](images/tp2-avant.png)

## Test 4 : du code piégé dans les données

Je range du code à la place d'un poids, dans les données de l'application. Il change le titre de l'onglet en « PIRATE ».

![Code exécuté](images/tp2-pirate.png)

**Le code s'exécute : c'est une faille XSS.** L'application affichait un poids sans vérifier que c'était un nombre. La gravité est faible, car il faut déjà pouvoir modifier les données de la personne.

## Corrections

**Dans Nginx :** trois en-têtes, dont `Content-Security-Policy`, qui interdit au navigateur d'exécuter du code étranger au site.

![Après correction](images/tp2-apres.png)

**Dans l'application :** chaque nombre est converti à la lecture, donc le faux poids est ignoré. Un test automatique vérifie que la faille ne revient pas.

![Application corrigée](images/tp2-corrige.png)

**Dans SSH :** un seul utilisateur autorisé et trois essais au maximum, voir [`serveur/ssh-10-durab.conf`](../serveur/ssh-10-durab.conf).

## Résultats

| Test | Avant | Après |
| --- | --- | --- |
| Ports ouverts | 22, 80, 443 | 22, 80, 443 |
| Trafic | Chiffré | Chiffré |
| En-têtes de sécurité | Aucun | 3 |
| Code piégé | Exécuté | Bloqué par Nginx et ignoré par l'application |
| SSH | Clé obligatoire | Clé obligatoire, un seul utilisateur, 3 essais |

**Ce que j'en retiens :** deux protections valent mieux qu'une. Si l'application a une faille, le serveur peut encore bloquer l'attaque.
