# Compte rendu 1 : héberger mon app sur un serveur Linux

**Objectif :** faire tourner l'application sur un serveur Ubuntu à moi, accessible depuis mon téléphone, avec un accès sécurisé.

## Environnement

| Élément | Choix |
| --- | --- |
| Machine | Machine virtuelle VirtualBox sur un PC Windows |
| Système | Ubuntu Server LTS |
| Réseau | Accès par pont, `192.168.1.18` |
| Serveur web | Nginx |

Le mode pont donne au serveur sa propre adresse sur le réseau, comme un vrai appareil.

## 1. Sécuriser l'accès SSH

Je crée une clé sur Windows, protégée par une passphrase, et je l'envoie au serveur :

```powershell
ssh-keygen -t ed25519
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh rab@192.168.1.18 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"
```

J'interdis ensuite les mots de passe et la connexion de `root` :

```bash
echo -e "PasswordAuthentication no\nPermitRootLogin no" | sudo tee /etc/ssh/sshd_config.d/10-durab.conf
sudo sshd -t && sudo systemctl restart ssh
```

**Vérification :** sans la clé, le serveur refuse.

![Connexion sans clé refusée](images/tp1-ssh-refus.png)

## 2. Installer l'application

```bash
sudo apt install -y nginx unzip
sudo mkdir -p /var/www/rab
sudo unzip -o ~/rab.zip -d /var/www/rab
sudo chown -R root:root /var/www/rab
sudo chmod -R u=rwX,go=rX /var/www/rab
```

Nginx peut lire les fichiers, mais pas les modifier.

## 3. Passer en HTTPS

Sans nom de domaine, je crée un certificat auto-signé :

```bash
sudo openssl req -x509 -newkey rsa:2048 -nodes -days 365 -keyout /etc/ssl/private/rab.key -out /etc/ssl/certs/rab.crt -subj "/CN=192.168.1.18" -addext "subjectAltName=IP:192.168.1.18"
```

Nginx renvoie HTTP vers HTTPS. La configuration est dans [`serveur/nginx-rab.conf`](../serveur/nginx-rab.conf), avec les protections ajoutées pendant l'audit.

![Configuration Nginx valide](images/tp1-nginx.png)

Le navigateur affiche « Non sécurisé » : la connexion est chiffrée, mais aucune autorité reconnue n'a signé le certificat.

## 4. Activer le pare-feu

SSH est autorisé en premier, pour ne pas perdre l'accès :

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

![Pare-feu actif](images/tp1-pare-feu.png)

## Problèmes rencontrés

| Problème | Cause | Solution |
| --- | --- | --- |
| Le serveur demandait encore le mot de passe | Clé envoyée depuis le serveur au lieu de Windows | Relancer la commande depuis Windows |
| Dossier `/var/www/rab` introuvable | Commandes collées ensemble, en partie perdues | Les lancer une par une et vérifier |
| Pare-feu installé mais inactif | Même cause | Refaire chaque règle, contrôler avec `ufw status` |

**Ce que j'en retiens :** toujours vérifier le résultat d'une commande de sécurité, au lieu de supposer qu'elle est passée.
