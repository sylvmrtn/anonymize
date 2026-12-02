# Anonymiseur

Un outil web pour retirer les données personnelles d'un texte, d'une image ou d'un PDF avant de le coller dans une IA (Claude, ChatGPT, Copilot, Gemini, Mistral…), puis pour remettre les vraies données dans la réponse.

Tout se passe dans le navigateur. Le serveur ne sert que des fichiers statiques : il ne reçoit ni le texte, ni les fichiers, ni la table de correspondance.

## Fonctionnement

1. Collez un texte, ou déposez une image (PNG, JPG) ou un PDF, même scanné. Le texte des images et des scans est lu sur place avec Tesseract.js.
2. Les données repérées sont remplacées par des étiquettes stables : `[NOM_1]`, `[TEL_1]`, `[ADRESSE_1]`… Une même personne garde la même étiquette dans tout le texte.
3. Relisez : un clic sur une étiquette laisse la donnée visible, une sélection masque un mot partout.
4. Copiez le texte et envoyez-le à l'IA.
5. Dans l'onglet « Rétablir », collez sa réponse : les étiquettes sont remplacées par les vraies données. Les variantes que certaines IA produisent (`NOM\_1`, `NOM 1`, `**NOM_1**`) sont reconnues.

La table de correspondance n'existe que dans l'onglet ouvert et disparaît à sa fermeture.

## Données détectées

| Famille | Exemples |
|---|---|
| Personnes | civilité + nom, prénom connu + nom, champs « Nom : », « Assuré : »… |
| E-mails et téléphones | adresses e-mail, numéros français et internationaux |
| Adresses | n° + type de voie, BP / CS, code postal + ville (+ CEDEX) |
| Identifiants | n° de sécurité sociale (NIR), IBAN (clé vérifiée), BIC, SIREN / SIRET, TVA, immatriculations |
| Dates de naissance | dates précédées de « né(e) le », « date de naissance »… |
| Entreprises | « Société X », « Cabinet X », « X SARL », « SAS X »… |
| Montants | 1 245,50 €, 380 euros, 2 k€… |
| Autres dates | désactivé par défaut |

La détection est faite pour des documents en français. Elle repose sur des règles et sur la liste des prénoms de l'Insee, pas sur un modèle d'IA : un nom rare écrit seul, ou un prénom qui est aussi un mot courant (Rose, Pierre, Claire), peut passer. Relisez toujours avant de copier.

## Installation

Aucune compilation ni dépendance côté serveur. Copiez le contenu du dossier `public/` sur n'importe quel hébergement web en HTTPS (Apache ou LiteSpeed pour profiter du `.htaccess`), y compris le fichier caché `.htaccess`.

Le `.htaccess` déclare les types `.mjs` et `.wasm` et ajoute une `Content-Security-Policy` qui interdit au navigateur d'envoyer des données vers un autre site. Sur un autre serveur (Nginx, Caddy…), reproduisez ces en-têtes.

Pour l'essayer en local :

```bash
python3 -m http.server 8765 --directory public
```

puis ouvrez http://localhost:8765.

## Vérifier que rien ne sort

Chargez la page, coupez la connexion, puis anonymisez un texte ou un fichier : tout continue de fonctionner. Dans les outils de développement (onglet Réseau), aucune requête ne part pendant le traitement.

## Structure

```
public/
├── index.html, css/, favicon.svg
├── js/detect.js     détection et étiquetage
├── js/extract.js    lecture des PDF (pdf.js) et des images (Tesseract.js)
├── js/app.js        interface
├── js/prenoms.js    prénoms usuels
└── vendor/          pdf.js et Tesseract.js, hébergés avec la page
```

## Licences

- Code de l'outil : MIT, voir [LICENSE](LICENSE).
- [pdf.js](https://github.com/mozilla/pdf.js) et [Tesseract.js](https://github.com/naptha/tesseract.js) : Apache 2.0, licences dans `public/vendor/`.
- Prénoms : [fichier des prénoms de l'Insee](https://www.insee.fr/fr/statistiques/7633685) (édition 2022), sous Licence Ouverte Etalab 2.0.

Cet outil aide à pseudonymiser un texte ; il ne remplace pas une relecture humaine ni l'avis de votre délégué à la protection des données.
