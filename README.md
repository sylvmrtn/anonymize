# Anonymiseur

Retirez les données personnelles d'un courrier, d'un scan ou d'un PDF avant de le coller dans une IA, puis remettez-les dans sa réponse. Tout se fait dans le navigateur : aucun texte, aucun fichier n'est envoyé à un serveur.

Fonctionne avec n'importe quel assistant : Claude, ChatGPT, Copilot, Gemini, Mistral…

![Un courrier de sinistre et sa version anonymisée, où chaque donnée personnelle est remplacée par une étiquette colorée](docs/screenshots/anonymiser.png)

> Les noms, adresses et numéros des captures sont fictifs.

## Pourquoi

Une IA rédige très bien un courrier de réponse, mais coller le dossier d'un client dans un service en ligne pose un problème de confidentialité, et souvent de RGPD. L'Anonymiseur remplace les données identifiantes par des étiquettes (`[NOM_1]`, `[IBAN_1]`…) avant l'envoi, puis remet les vraies valeurs dans le texte produit par l'IA. Ce que vous envoyez reste exploitable par l'IA, mais ne permet plus d'identifier le client.

## Fonctionnalités

### Texte, image ou PDF

Collez un texte, ou déposez une image (PNG, JPG) ou un PDF. Les PDF texte sont lus directement. Les scans et les photos passent par une reconnaissance de caractères (OCR) en français, exécutée dans le navigateur.

### Une étiquette par personne

Une même personne garde la même étiquette dans tout le document. « Madame Sophie Martin-Leroy » en en-tête et « Madame Martin-Leroy » dans la formule d'appel deviennent tous deux `[NOM_1]`. L'IA sait donc qu'il s'agit d'une seule personne.

### Relecture

Chaque famille de données a sa couleur. Survolez une étiquette pour voir la valeur d'origine, cliquez dessus pour la laisser visible, sélectionnez un mot oublié pour le masquer partout. Les boutons du bas activent ou désactivent une famille entière.

![Relecture : le nom de la cliente laissé visible, et une info-bulle qui montre le numéro de téléphone caché derrière l'étiquette TEL_1](docs/screenshots/relecture.png)

### Rétablir la réponse

Collez la réponse de l'IA dans l'onglet « Rétablir » : chaque étiquette retrouve sa valeur, surlignée pour la vérification. Les variantes que certaines IA produisent (`NOM\_1`, `NOM 1`, `**NOM_1**`, minuscules) sont reconnues. Une étiquette inventée par l'IA est signalée.

![Onglet Rétablir : à gauche la réponse de l'IA avec ses étiquettes, à droite le même courrier avec les vraies données surlignées en vert](docs/screenshots/retablir.png)

### Termes à toujours ou jamais masquer

« Toujours masquer » couvre ce que la détection ne connaît pas, comme un numéro de contrat ou de sinistre. « Ne jamais masquer » épargne votre propre nom ou celui de votre société ; seule cette liste est mémorisée sur le poste.

### Thème sombre et mobile

L'interface suit le réglage du système et s'adapte aux petits écrans.

<p>
  <img src="docs/screenshots/anonymiser-sombre.png" alt="L'outil en thème sombre" width="68%">
  <img src="docs/screenshots/mobile.png" alt="Le texte anonymisé sur un écran de téléphone" width="26%">
</p>

## Données détectées

| Famille | Exemples |
|---|---|
| Personnes | civilité + nom, prénom connu + nom, NOM + prénom, champs « Nom : », « Assuré : », « Bénéficiaire : »… |
| E-mails et téléphones | adresses e-mail, numéros français (fixes, mobiles, +33) et internationaux |
| Adresses | n° + type de voie, BP / CS, bâtiment / appartement, code postal + ville (+ CEDEX) |
| Identifiants | n° de sécurité sociale (NIR), IBAN (clé vérifiée), BIC, SIREN / SIRET, TVA intracommunautaire, plaques d'immatriculation |
| Dates de naissance | dates précédées de « né(e) le », « date de naissance »… |
| Entreprises | « Société X », « Cabinet X », « X SARL », « SAS X »… |
| Montants | 1 245,50 €, 380 euros, 2 k€… |
| Autres dates | désactivé par défaut |

La détection est conçue pour des documents en français. Elle repose sur des règles et sur les 5 400 prénoms les plus donnés en France (fichier Insee), pas sur un modèle d'IA. Elle se trompe donc de façon prévisible. Un nom de famille rare écrit seul, ou un prénom qui est aussi un mot courant (Rose, Pierre, Claire), peut passer. Relisez le texte avant de le copier.

## Confidentialité

- Le texte, les fichiers et la table de correspondance restent dans l'onglet du navigateur. Fermer l'onglet les efface.
- La page ne charge rien depuis l'extérieur : pdf.js, Tesseract.js et les données de langue sont hébergés avec elle. Elle n'utilise ni cookies ni outil de statistiques.
- Le `.htaccess` fourni ajoute une `Content-Security-Policy` (`connect-src 'self'`) : même en cas de bug, le navigateur refuse d'envoyer des données vers un autre site.

Pour le vérifier vous-même : chargez la page, coupez la connexion, puis anonymisez un texte ou un fichier. Tout continue de fonctionner. Dans les outils de développement du navigateur (onglet Réseau), aucune requête ne part pendant le traitement.

> Remplacer les données par des étiquettes est une pseudonymisation, pas une anonymisation au sens du RGPD : la table de correspondance permet de revenir en arrière, mais elle ne quitte jamais votre poste. L'outil retire les données personnelles, pas les informations confidentielles de l'entreprise (contenu d'un rapport, conditions commerciales…). En cas de doute, demandez l'avis de votre délégué à la protection des données.

## Installation

L'outil tient en fichiers statiques, sans compilation ni base de données. Comptez environ 16 Mo, dont l'essentiel pour l'OCR.

### Essayer en local

```bash
git clone https://github.com/sylvmrtn/anonymize.git
cd anonymize
python3 -m http.server 8765 --directory public
```

Ouvrez ensuite http://localhost:8765.

L'outil doit être servi par un serveur web : ouvert directement depuis le disque (`file://`), le navigateur bloque l'OCR et la lecture des PDF.

### Mettre en ligne

1. Copiez le contenu du dossier `public/` à la racine d'un site en HTTPS, y compris le fichier caché `.htaccess`. Avec FileZilla, activez *Serveur → Forcer l'affichage des fichiers cachés*.
2. Ouvrez le site, collez un texte d'essai, puis importez une image. La première lecture d'image télécharge environ 15 Mo depuis votre serveur ; les suivantes sont beaucoup plus rapides.

Le `.htaccess` fonctionne tel quel sur Apache et LiteSpeed (la plupart des hébergements mutualisés). Il déclare les types `.mjs` et `.wasm`, force le HTTPS et ajoute les en-têtes de sécurité. Sur Nginx ou Caddy, reproduisez ces règles dans la configuration du serveur : sans le bon type pour `.mjs`, les PDF ne s'ouvrent pas.

## Structure

```
public/
├── index.html
├── css/app.css
├── js/
│   ├── detect.js     détection, étiquetage et rétablissement
│   ├── extract.js    lecture des PDF (pdf.js) et des images (Tesseract.js)
│   ├── app.js        interface
│   └── prenoms.js    prénoms usuels (Insee)
└── vendor/           pdf.js 4.10 et Tesseract.js 5.1, avec les données de langue française
```

## Licences

- Code de l'outil : MIT, voir [LICENSE](LICENSE).
- [pdf.js](https://github.com/mozilla/pdf.js) et [Tesseract.js](https://github.com/naptha/tesseract.js) : Apache 2.0, licences dans `public/vendor/`.
- Prénoms : [fichier des prénoms de l'Insee](https://www.insee.fr/fr/statistiques/7633685), édition 2022, sous Licence Ouverte Etalab 2.0.
