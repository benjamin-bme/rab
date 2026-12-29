# Compte rendu 3 : repérer et bloquer une attaque

**Objectif :** attaquer mon serveur depuis une deuxième machine, retrouver ses traces dans les journaux, puis la faire bloquer automatiquement. Tous les tests portent sur mes propres machines.

| Machine | Rôle | Adresse |
| --- | --- | --- |
| Ubuntu Server | Le serveur | `192.168.1.18` |
| Kali Linux | L'attaquant | `192.168.1.19` |

## 1. L'attaque, sans protection

**En SSH**, avec les noms `admin` et `root` : refusé, car le serveur n'accepte que les clés.

![Connexions SSH refusées](images/tp3-ssh-refus.png)

**Sur le site**, avec Nikto, qui cherche des pages cachées et des défauts de configuration :

```bash
nikto -h https://192.168.1.18 -maxtime 60s
```

![Premier scan Nikto](images/tp3-nikto-avant.png)

Nikto envoie 8 197 requêtes en 25 secondes et va au bout de son scan. Rien ne l'arrête.

## 2. Les traces dans les journaux

```bash
sudo journalctl -u ssh --since "15 min ago" --no-pager | grep -iE "invalid|not allowed"
```

![Tentatives SSH dans le journal](images/tp3-journal-ssh.png)

On retrouve l'adresse de Kali et les deux noms essayés. `root` est refusé parce qu'il n'est pas dans `AllowUsers`, le réglage ajouté pendant l'audit.

## 3. Le blocage automatique

Fail2ban lit le journal de Nginx et compte les erreurs 400, 403 et 404 de chaque adresse. Au bout de 20 erreurs en 60 secondes, l'adresse est bloquée pendant 10 minutes.

Fichiers : [le filtre](../serveur/fail2ban-filtre-rab-scan.conf) et [la règle de blocage](../serveur/fail2ban-rab.conf).

## 4. La même attaque, avec Fail2ban

![Deuxième scan Nikto](images/tp3-nikto-apres.png)

Le serveur refuse les connexions (`Connection refused`) et Nikto abandonne à environ 2 % du scan.

![Kali dans la liste des adresses bloquées](images/tp3-banni.png)

## Résultats

| | Avant | Après |
| --- | --- | --- |
| Requêtes envoyées par Nikto | 8 197, scan terminé en 25 secondes | 145, scan arrêté à environ 2 % |
| Temps avant le blocage | Jamais bloqué | Moins de 50 secondes |
| Accès depuis mon iPhone | Normal | Normal |

## Limites

- Un attaquant lent, ou qui change d'adresse, passe sous le seuil.
- Un seuil trop bas bloquerait de vrais visiteurs.
- Nikto signale deux en-têtes absents, `Permissions-Policy` et `Strict-Transport-Security`. Ils restent à ajouter.

**Ce que j'en retiens :** les journaux montrent l'attaque, mais personne ne les lit en continu. Fail2ban le fait à ma place et réagit en moins d'une minute.
