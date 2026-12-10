# Boîte à histoires — extension de Pégase

Écrire des **histoires illustrées, lues et sonorisées** dans [Pégase](https://github.com/PoongalOO/pegaselab), puis les
faire lire dans le lecteur de Pégase et dans PégaseLab, avec ou sans réseau. Une histoire est un petit livre : une
couverture, des pages, une page de fin. Chaque page assemble du texte, des images, des sons et des vidéos, et peut être
lue à voix haute.

L'interface reprend celle de l'éditeur de l'ExpressLab (bandeau, menu de création à gauche avec les pages, partie de
droite), sans modes de validation ni QR codes : on passe de page en page.

## Contenu d'une histoire

- **Couverture**, qui est la page d'accueil : image, titre, sous-titre, résumé, âge conseillé, crédits et bouton
  « Commencer la lecture » (« Reprendre à la page n » quand la lecture a été interrompue sur l'appareil).
- **Crédits** : auteurs du texte, illustrateurs, voix, éditeur et collection. Ils figurent sur la couverture et sur la
  page de fin.
- **Pages** : blocs **Texte** (paragraphes, **gras** et *italique*), **Image** (texte alternatif, légende), **Son** et
  **Vidéo** (titre, transcription). Deux mises en page : blocs les uns sous les autres, ou première image en pleine page
  et texte en bandeau. Chaque page peut avoir une **narration** (son et texte lu) et un titre pour le sommaire.
- **Page de fin** : « Fin », les crédits, « Relire depuis le début ».

## Lecture

- Boutons **Précédent** et **Suite**, flèches du clavier ou glissement du doigt. Le **sommaire** s'ouvre par un bouton,
  ou par la barre d'actions de l'hôte (Pégase 1.61.0) qui affiche aussi « Couverture » et le rang de la page (« 3/12 »).
- **Transition entre les pages**, pour toute l'histoire ou pour une page :
  - un son joué avant la page : page qui tourne, carillon ou clochette, synthétisés dans le navigateur (aucun fichier,
    aucun droit à céder), ou un son déposé par l'auteur ;
  - un effet visuel à l'entrée de la page : page qui tourne, fondu ou glissement. Il n'est pas joué si l'appareil demande
    de réduire les animations.
- **Narration** lancée seule à l'ouverture de la page, ou par le bouton « Écouter » de la barre du bas, entre « Précédent »
  et « Suite » : toujours au même endroit, quelle que soit la page (titre, mise en page), désactivé sur une page sans
  narration. En **lecture enchaînée**, la page suivante s'ouvre à la fin de la narration.
- **Barre de progression** du son ou de la vidéo en cours (narration, bloc Son ou Vidéo), en haut du livre, sous la barre
  de titre ; atténuée pendant une pause, retirée à la fin du son.
- Thèmes de l'ExpressLab (Ardoise, Lagon, Corail, Forêt, Minuit, Lavande, Éditorial, Pop) et trois tailles de texte.

## Sons : conversion en AAC ou en Opus

À chaque son déposé, l'éditeur affiche son format, son poids et sa durée, puis le **poids obtenu en AAC (.m4a)** :

| Réglage | AAC (.m4a) | Opus (.webm) |
|---|---|---|
| Voix : narration, dialogues | 64 kb/s, mono | 32 kb/s, mono |
| Musique : musique, ambiances | 128 kb/s, stéréo | 96 kb/s, stéréo |

La conversion se fait dans le navigateur de l'auteur, avec WebCodecs et un assemblage M4A ou WebM écrit pour
l'extension. Le son n'est envoyé à aucun service. Une fois la conversion faite, l'éditeur montre le poids réel et
l'écart, et l'auteur peut écouter le résultat avant de choisir le fichier à déposer. Si le fichier converti est plus
lourd, l'éditeur conseille de garder l'original.

Le format dépend du navigateur de l'auteur :

- **AAC**, quand le navigateur sait l'encoder : Chrome et Edge sous Windows et macOS, Safari 26. C'est le format
  préféré, car tous les appareils le lisent.
- **Opus**, sinon : Firefox, Chrome et Edge sous Linux, Chromebooks. Le poids en AAC reste affiché à titre indicatif.
  L'Opus est encore plus léger, mais les iPhone et iPad antérieurs à iOS 17.4 (mars 2024) ne le lisent pas. L'éditeur
  le signale au moment de la conversion et dans la partie Publication. Sur ces appareils, le lecteur affiche un message
  à la place du son.
- **Aucune conversion**, quand le navigateur n'a pas WebCodecs : l'éditeur l'explique et propose de déposer le fichier
  d'origine, si Pégase accepte son format (M4A, MP3, WAV ou WebM, 15 Mo au plus).

## Pages

- **Mes histoires** (carte « Boîte à histoires ») : vue en cartes avec la couverture en vignette, ou vue liste ;
  recherche par titre, code ou nom ; nouvelle histoire, aperçu, copie, suppression.
- **Éditeur** : Couverture, Crédits, Interface, Lecture et transitions, Aperçu, Publication, Résultats, puis les pages.
  Le bouton + ajoute une page, et on glisse-dépose les pages pour changer leur ordre. L'enregistrement est automatique.
- **Médiathèque** : elle réunit la médiathèque d'Escape Place et le poids du jeu de piste.
  - Poids de l'histoire téléchargée par les lecteurs, réparti entre images, sons et vidéos.
  - Espace utilisé par le compte et son quota, avec une alerte à 90 %.
  - Fichiers de l'histoire, du plus lourd au plus léger : où chacun sert (« Couverture », « Page 3 : narration »…),
    filtre par nature, fichiers de plus de 5 Mo signalés.
  - « Alléger » convertit un son déjà déposé en AAC ou en Opus et le remplace partout dans l'histoire.
  - Un fichier inutilisé se retire de l'histoire (il reste dans le compte) ou se supprime ; avant la suppression,
    l'éditeur indique les autres histoires qui s'en servent.
  - Dépôt de plusieurs fichiers à la fois, avec la conversion proposée pour chaque son ; ajout des fichiers des autres
    histoires.

  Les fichiers déposés mais pas encore utilisés sont notés dans le stockage privé de l'extension, et non dans
  l'histoire : ils ne sont donc pas téléchargés avec elle.
- **Publication** : il faut d'abord cocher « Je détiens les droits ». Des conseils d'accessibilité s'affichent (textes
  alternatifs, transcriptions), mais ils n'empêchent pas de publier. L'image de couverture sert de vignette dans
  PégaseLab. On peut aussi intégrer l'histoire dans un site (SPIP, WordPress, Moodle, iframe), la dépublier ou la
  désinstaller des mobiles.
- **Résultats** : compteurs anonymes, sans nom ni pseudo :
  - lectures commencées ;
  - histoires lues jusqu'au bout ;
  - page où les lecteurs s'arrêtent le plus souvent.

  L'aperçu de l'éditeur n'est pas compté.

## Exigences

- Pégase 1.55.0 ou plus récent. Fonctions facultatives : avec Pégase 1.60.0, la page atteinte est gardée sur l'appareil
  pour reprendre la lecture ; avec Pégase 1.61.0, le lecteur utilise la barre d'actions de l'hôte.
- Permissions : `projets:lire`, `projets:creer`, `projets:modifier`, `projets:supprimer`, `fichiers:deposer`,
  `fichiers:medias`, `parcours:publier`, `stockage:prive` ; `resultats:lire` (facultative) pour les compteurs.

## Développement

```sh
npm ci
npm test            # TypeScript, construction (validation du manifeste, archive .pegext reproductible), tests
npm run valider     # construction et validation seulement
CHROMIUM=/chemin/vers/chrome npm run test:navigateur   # essais dans Chromium (faux Core)
```

Les tests des assembleurs M4A et WebM font lire les fichiers produits par `ffprobe` et `ffmpeg`, quand ils sont
installés. Dans Chromium, l'essai de conversion Opus utilise le vrai encodeur du navigateur ; l'AAC, absent sous Linux,
est essayé avec un faux encodeur qui rend les trames d'un vrai flux AAC.

Publier une version : changez `version` dans le manifeste et dans `package.json`, commitez, puis poussez l'étiquette
`vX.Y.Z`. Le workflow **Publication** construit l'archive et son empreinte SHA-256, puis crée la release.

## Licence

MIT, voir [LICENSE](LICENSE).
