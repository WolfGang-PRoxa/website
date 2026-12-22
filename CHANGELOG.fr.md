# Journal des modifications

[English](CHANGELOG.md)

Toutes les modifications notables du projet sont consignées dans ce fichier.
Le format s'inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), et le projet suit le [versionnage sémantique](https://semver.org/lang/fr/spec/v2.0.0.html).

## [Unreleased]

### Ajouts

- Prettier et ESLint, avec `npm run format`, `npm run lint` et `npm run check` (vérifications Prettier, ESLint et TypeScript).
- Intégration continue : GitHub Actions lance `npm run check` et `npm run build` à chaque push et pull request.
- Lantern parmi les projets principaux (anglais et français), avec son icône, et dans `llms.txt`.
- Undercover (web) parmi les projets principaux (anglais et français), avec son icône, un lien « Jouer dans le navigateur » vers undercover.romainpiau.dev, et dans `llms.txt`. Sa version vient du `package.json` de sa branche `main` (il n'a pas de release) ; son lien « Code source » n'apparaît qu'une fois le dépôt public.
- Lien « Buy Me a Coffee » dans le pied de page.
- Icône du site en PNG 1024 px (`public/icon-1024.png`), tirée de `favicon.svg` ; les pages ne la chargent pas.
- Tests de mise en page (`npm run test:layout`, lancés par la CI) : chaque page, en français et en anglais, est ouverte dans Chrome à 390, 1100, 1600 et 2560 px pour vérifier que rien ne déborde, n'est coupé ni superposé, et que le contenu occupe la largeur.

### Améliorations

- TypeScript 6.0 au lieu de 7.0, car typescript-eslint ne prend pas encore en charge TypeScript 7.
- Icônes des applications plus légères : le build en fait des copies WebP en 40, 80, 120 et 240 px (avec `sharp`), servies à la taille d'affichage avec `srcset` ; les originaux de `public/icons/` ne changent pas.
- Grands écrans : les projets principaux passent sur deux colonnes quand la place le permet, et les mentions légales occupent la largeur en colonnes au lieu d'une colonne étroite au milieu.
- Le script n'oblige plus le navigateur à calculer la mise en page pendant le chargement.
- Le paquet s'appelle `website`, comme le dépôt (au lieu de `romainpiau.dev`).

### Corrections

- Le bandeau défilant de la stack ne saute plus sur le côté pendant l'animation du thème jour / nuit : il se met en pause le temps de l'animation.
- Le lien caché « Aller au contenu » n'apparaît plus en haut de la page sur iPhone.
- Les versions des projets principaux suivent les dernières releases : elles sont remises à jour dans le navigateur avec la liste des dépôts, sans attendre un nouveau déploiement. Si l'API GitHub ne répond pas au build, la liste et les versions sont reprises de `/api/repos` du site en ligne plutôt que du dernier build.
- Sur les téléphones d'environ 390 px de large, le nom du site ne touche plus le bouton FR / EN.
- CV Studio retrouve son icône, son nom et sa description dans la liste des dépôts (son dépôt a été renommé `cv-studio`).

## [2.0.0] - 2026-11-22

Refonte complète du site, reconstruit de zéro avec Vite et TypeScript.

### Ajouts

- Nouveau design moderne avec animations au défilement, thème clair / sombre et mise en page adaptée du téléphone aux grands écrans.
- Section des projets principaux : Minecraft Modding Manager, Universal Learn Academy et Interactive Music Player, avec leur icône, leur dernière version et un bouton Télécharger pour chaque projet qui a une release.
- Liste de tous les dépôts GitHub publics, écrite dans la page au build et rafraîchie en direct (`/api/repos`).
- Héros avec les années de code et le nombre de dépôts publics et privés (`/api/profile`), et calendrier des contributions GitHub (`/api/contributions`).
- Versions anglaise et française : `/` choisit la langue selon le pays du visiteur (anglais par défaut), et un bouton FR / EN en change instantanément sans recharger. `/en/` et `/fr/` restent de vraies pages générées à l'avance.
- Sections Stack et Contact, page des mentions légales et page 404.
- Référencement : sitemap, images de partage, `robots.txt` et `llms.txt` ; `www.romainpiau.dev` et `romainpiau.pages.dev` redirigent vers `romainpiau.dev`.
- En-têtes de sécurité stricts (HSTS, et une CSP avec les empreintes des scripts en ligne, calculées au build).

### Améliorations

- Hébergement déplacé de Netlify vers Cloudflare Pages, avec les Pages Functions.
- Les polices sont hébergées par le site et chaque fichier généré porte une empreinte de son contenu dans son nom, ce qui permet de le garder en cache un an.
- Accessibilité améliorée (lien d'évitement, libellés, navigation au clavier, animations réduites).

### Suppressions

- L'ancien design et son code.
