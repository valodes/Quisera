# Déployer Quisera gratuitement sur Oracle Cloud Always Free

Ce guide déploie Quisera en HTTPS automatique (Let's Encrypt via Caddy) sur une VM ARM gratuite à vie d'Oracle Cloud, avec persistance SQLite + photos de recettes.

## Prérequis
- Un compte **Oracle Cloud Free Tier** (carte bancaire demandée à l'inscription pour vérification, **non débitée** tant que tu restes dans les ressources *Always Free*).
- Un nom de domaine ou un sous-domaine gratuit sur **[DuckDNS](https://www.duckdns.org/)** (ex. `monfoyer-quisera.duckdns.org`).
- Un terminal SSH sur ton PC perso.

---

## 1. Créer la VM Always Free sur Oracle Cloud

1. Dans la console Oracle Cloud, va dans **Compute → Instances → Create instance**.
2. **Name** : `quisera`.
3. **Image and shape** :
   - **Image** : `Canonical Ubuntu 24.04` (ou `22.04`).
   - **Shape** : clique *Change shape* → **Ampere** → `VM.Standard.A1.Flex` (*Always Free-eligible*).
   - Mets **2 OCPU** et **12 Go de RAM** (le quota gratuit va jusqu'à 4 OCPU / 24 Go RAM).
   - *Astuce si « Out of capacity »* : passe à **1 OCPU / 6 Go RAM** ou essaie un autre Availability Domain (AD-1 / AD-2 / AD-3).
4. **Networking** : laisse le VCN par défaut avec **Assign a public IPv4 address** activé.
5. **Add SSH keys** : télécharge la clé privée proposée (*Save private key*, ex. `quisera.key`) ou colle ta clé publique `~/.ssh/id_ed25519.pub`.
6. **Boot volume** : `50 Go` (inclus dans les 200 Go gratuits).
7. Clique **Create** et note l'**adresse IP publique** (`<IP_VM>`).

---

## 2. Ouvrir les ports HTTP/HTTPS (80 et 443)

Il y a **deux** pare-feux sur Oracle Cloud (le piège classique) :

### A. Dans la console Oracle Cloud (VCN)
1. Sur la fiche de ton instance, clique sur le **Subnet** → puis sur la **Default Security List**.
2. **Add Ingress Rules** (ajoute 2 règles) :
   - Source CIDR : `0.0.0.0/0` · Protocol : `TCP` · Destination Port Range : `80`
   - Source CIDR : `0.0.0.0/0` · Protocol : `TCP` · Destination Port Range : `443`

### B. Dans Ubuntu (après connexion SSH)
Depuis ton PC perso :
```bash
chmod 600 ~/Downloads/quisera.key
ssh -i ~/Downloads/quisera.key ubuntu@<IP_VM>
```

Une fois connecté à la VM, ouvre les ports dans `iptables` (Oracle Ubuntu bloque 80/443 par défaut) :
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

---

## 3. Configurer le nom de domaine (DuckDNS)

1. Va sur [duckdns.org](https://www.duckdns.org/), connecte-toi et crée un sous-domaine (ex. `quisera-foyer`).
2. Colle `<IP_VM>` dans le champ **current ip** et clique **update ip**.
3. Vérifie depuis la VM que le DNS pointe bien sur ton IP :
   ```bash
   getent hosts quisera-foyer.duckdns.org
   ```

---

## 4. Installer Docker sur la VM

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker
docker compose version
```

---

## 5. Cloner et configurer Quisera

```bash
git clone https://github.com/valodes/Quisera.git
cd Quisera
cp deploy/.env.prod.example deploy/.env.prod
```

Génère un secret fort :
```bash
openssl rand -base64 48
```

Édite `deploy/.env.prod` (`nano deploy/.env.prod`) et renseigne au minimum :
```env
DOMAIN=quisera-foyer.duckdns.org
APP_URL=https://quisera-foyer.duckdns.org
TRUSTED_ORIGINS=https://quisera-foyer.duckdns.org
BETTER_AUTH_SECRET=<colle-le-secret-généré>
```
*(Ajoute aussi `QUITOQUE_MAIL` / `QUITOQUE_MAIL_PASSWORD` et `SMTP_*` si souhaité.)*

---

## 6. Lancer la mise en production

```bash
docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod up -d --build
```

Le premier build dure ~2 minutes (compilation TypeScript + Vite sur ARM). Les migrations SQLite s'appliquent automatiquement au démarrage, et Caddy génère le certificat HTTPS Let's Encrypt en quelques secondes.

Vérifie que tout est `healthy` :
```bash
docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod ps
curl -fsS https://quisera-foyer.duckdns.org/health
```

---

## 7. Créer ton compte admin & installer la PWA

1. Crée le premier compte foyer :
   ```bash
   docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod exec app \
     node dist/cli/users.js bootstrap-admin
   ```
   *(Ou passe directement par `https://quisera-foyer.duckdns.org/inscription`.)*
2. Sur **iPad / iPhone** (Safari) : ouvre `https://quisera-foyer.duckdns.org` → bouton **Partager** → **Sur l'écran d'accueil**.

---

## 8. Exploitation courante (mises à jour & sauvegardes)

### Mettre à jour Quisera après un `git push`
```bash
cd ~/Quisera
git pull --ff-only
docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod up -d --build
```
*(Les données SQLite et photos sont dans le volume Docker `app_data` et ne sont jamais touchées.)*

### Sauvegarder SQLite (+ cron automatique)
Sauvegarde manuelle dans `/data/backups` :
```bash
docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod exec app \
  node dist/cli/database.js backup
```

Pour une sauvegarde quotidienne automatique à 3 h du matin (`crontab -e`) :
```cron
0 3 * * * cd /home/ubuntu/Quisera && docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod exec -T app node dist/cli/database.js backup >/dev/null 2>&1
```

### Voir les logs en cas de souci
```bash
docker compose -f deploy/compose.oracle.yaml --env-file deploy/.env.prod logs -f app caddy
```
