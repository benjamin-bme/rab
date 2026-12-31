# Compte rendu 4 : isoler le serveur dans une DMZ

**Objectif :** empêcher qu'un serveur piraté serve à atteindre les autres machines de la maison.

## Le problème de départ

Le serveur était sur le même réseau que mon PC et mon iPhone. Il pouvait joindre la box, donc un attaquant l'aurait pu aussi.

![Le serveur atteint la box](images/tp4-avant-box.png)

## Le réseau mis en place

Un pare-feu OPNsense 26.7, dans une machine virtuelle à trois cartes réseau, sépare trois zones.

```mermaid
flowchart TB
    WAN["WAN : réseau de la maison<br/>192.168.1.0/24"]
    FW["OPNsense"]
    LAN["LAN : administration<br/>10.0.10.0/24"]
    DMZ["DMZ : serveur web<br/>10.0.20.10"]
    WAN -->|"80 et 443 pour tous, 22 pour mon PC"| FW
    LAN -->|"administration"| FW
    FW --> DMZ
    DMZ -. "bloqué" .-> LAN
```

Le serveur a une adresse fixe, voir [`serveur/netplan-99-rab.yaml`](../serveur/netplan-99-rab.yaml).

## Les règles

**Depuis la DMZ**, le serveur peut seulement utiliser le DNS du pare-feu et aller sur Internet, pour ses mises à jour. L'alias `reseaux_prives` regroupe toutes les adresses privées, et le `!` veut dire « sauf ».

![Règles de la DMZ](images/tp4-regles-dmz.png)

**Depuis l'extérieur**, trois redirections (NAT de destination) :

| Source | Port sur le pare-feu | Redirigé vers |
| --- | --- | --- |
| Tout le monde | 443 | `10.0.20.10:443` |
| Tout le monde | 80 | `10.0.20.10:80` |
| Mon PC uniquement | 22 | `10.0.20.10:22` |

Tout le reste est bloqué par défaut.

## Les tests

**Le serveur ne peut plus aller vers le LAN, mais garde Internet :**

![Tests depuis le serveur](images/tp4-serveur-isole.png)

**Le journal du pare-feu montre les tentatives bloquées :**

![Journal du pare-feu](images/tp4-journal.png)

**Un attaquant ne voit que le site.** Scan Nmap depuis Kali, l'adresse matérielle est masquée :

![Nmap depuis Kali](images/tp4-nmap.png)

## Résultats

| Depuis | Vers | Avant | Après |
| --- | --- | --- | --- |
| Le serveur | La box | Autorisé | Bloqué |
| Le serveur | Le LAN | Pas de zone séparée | Bloqué |
| Le serveur | Internet | Autorisé | Autorisé |
| Mon iPhone | Le site | Autorisé | Autorisé |
| Kali | SSH, port 22 | Ouvert | Bloqué |

## Une panne rencontrée

Après le déplacement, le site et SSH ne répondaient plus. J'ai testé le chemin morceau par morceau : le pare-feu atteignait bien le serveur, donc le problème venait des redirections. J'avais mis l'adresse du serveur comme destination, alors que le visiteur demande celle du pare-feu. J'avais aussi fixé le port source, qui est en réalité choisi au hasard par l'appareil du visiteur.

## Limites

- Le serveur peut encore envoyer des données vers Internet. Une entreprise limiterait aussi les sorties.
- Tout tourne sur un seul PC. En entreprise, le pare-feu serait un équipement séparé.
- Le DHCP du LAN ne répond pas encore : la machine d'administration a une adresse fixe.

**Ce que j'en retiens :** UFW protège une machine, OPNsense protège un réseau. Si l'un tombe, l'autre reste.
