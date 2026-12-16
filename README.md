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
- **Lecture automatique** (depuis la version 0.7.0), quand l'hôte la demande (`contexte.lectureAutomatique`, SDK 0.16.0) :
  dans **PégaseLab** sous Android, un tag NFC qui porte l'adresse de l'histoire l'ouvre directement. Le tag s'écrit
  depuis la page ouverte par le bouton **Écrire les tags NFC**, sous « Imprimer ses QR codes » dans la partie
  Publication (Pégase 1.70.0) : dans Chrome sous Android, ou en copiant l'adresse pour un lecteur NFC USB. La lecture commence seule à la première page, sans couverture ni reprise, puis passe de
  page en page sans toucher l'écran, quels que soient les réglages de l'histoire :
  - page avec narration : la narration est lancée seule, la page suivante s'ouvre à sa fin ;
  - page sans narration (ou dont le son est illisible) : sa première vidéo est jouée jusqu'à la fin ; sans vidéo, la
    page reste affichée 8 secondes plus le temps de lire son texte (environ 3 mots par seconde), 30 secondes au plus ;
  - la lecture s'arrête sur la page de fin. Les boutons Précédent et Suite restent utilisables.
- **Barre de progression** du son ou de la vidéo en cours (narration, bloc Son ou Vidéo), en haut du livre, sous la barre
  de titre ; atténuée pendant une pause, retirée à la fin du son.
- Thèmes de l'ExpressLab (Ardoise, Lagon, Corail, Forêt, Minuit, Lavande, Éditorial, Pop) et trois tailles de texte.

## Sons : conversion en AAC ou en Opus

Depuis la version 0.4.0, la conversion des sons est faite par **Pégase** (1.64.0 et suivants), avec sa fenêtre de
conversion commune à toutes les extensions : l'éditeur dépose chaque son avec l'option `alleger` de
`fichiers.deposer`. Pégase affiche alors le format, le poids et la durée du son, le poids estimé pour chaque réglage,
convertit le son dans le navigateur de l'auteur (il n'est envoyé à aucun service), le fait écouter, puis dépose le son
allégé ou l'original, au choix de l'auteur.

| Réglage | AAC (.m4a) | Opus (.webm) |
|---|---|---|
| Voix : narration, dialogues | 64 kb/s, mono | 32 kb/s, mono |
| Musique : musique, ambiances | 128 kb/s, stéréo | 96 kb/s, stéréo |

L'AAC est proposé quand le navigateur sait l'encoder (Chrome et Edge sous Windows et macOS, Safari 26), l'Opus sinon
(Firefox, Chrome et Edge sous Linux, Chromebooks). L'Opus n'est pas lu par les iPhone et iPad antérieurs à iOS 17.4
(mars 2024) : l'éditeur le signale dans la partie Publication, et le lecteur affiche un message à la place du son sur ces
appareils. Le code de conversion (WebCodecs, assemblage M4A et WebM) vit désormais dans le portail
(`portail/public/js/medias/conversion-son.js` du dépôt pegaselab), avec ses tests.

## Vidéos : compression en MP4

Depuis la version 0.6.0, chaque vidéo (bloc Vidéo d'une page, dépôt dans la médiathèque, bouton **Alléger** d'une vidéo
déjà déposée) est déposée avec l'option `alleger` : avec **Pégase 1.67.0** et suivants, la fenêtre de compression des
vidéos de Pégase montre le poids, la durée et la définition de la vidéo, le poids estimé en 720p et en 480p (ou un
réglage calculé pour tenir sous 15 Mo), convertit la vidéo en MP4 (H.264) dans le navigateur, la fait regarder, puis
dépose la vidéo allégée ou l'original. Une vidéo de téléphone de plus de 15 Mo n'est donc plus refusée par l'éditeur ;
avec une version plus ancienne de Pégase, elle est refusée par Pégase au dépôt, avec son message.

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
  - « Alléger » ouvre la fenêtre de conversion de Pégase pour un son déjà déposé, puis remplace le son allégé partout
    dans l'histoire (si l'auteur garde l'original, rien ne change).
  - Un fichier inutilisé se retire de l'histoire (il reste dans le compte) ou se supprime ; avant la suppression,
    l'éditeur indique les autres histoires qui s'en servent.
  - Dépôt de plusieurs fichiers à la fois, avec la conversion de Pégase proposée pour chaque son ; ajout des fichiers des autres
    histoires.

  Les fichiers déposés mais pas encore utilisés sont notés dans le stockage privé de l'extension, et non dans
  l'histoire : ils ne sont donc pas téléchargés avec elle.
- **Publication** : il faut d'abord cocher « Je détiens les droits ». Des conseils d'accessibilité s'affichent (textes
  alternatifs, transcriptions), mais ils n'empêchent pas de publier. L'image de couverture sert de vignette dans
  PégaseLab. Une fois l'histoire publiée, la page montre le QR code « Télécharger dans PégaseLab » (Pégase 1.65.0),
  avec son image SVG à télécharger, et le bouton « Imprimer ses QR codes ». On peut aussi intégrer l'histoire dans un
  site (SPIP, WordPress, Moodle, iframe), la dépublier ou la désinstaller des mobiles.
- **Résultats** :
  - **Fréquentation** de l'histoire publiée (depuis la version 0.9.0, Pégase 1.71.0, `projets.statistiques`, SDK
    0.18.0) : téléchargements dans PégaseLab, lancements et parties depuis d'autres sites (SPIP, WordPress, Moodle), au
    total puis par mois, du plus récent au plus ancien. Elle est lue à part des compteurs et s'affiche aussi sans la
    permission `resultats:lire` ; avec un Pégase plus ancien, la partie l'explique et montre les compteurs.
  - Compteurs anonymes des lectures, sans nom ni pseudo : lectures commencées, histoires lues jusqu'au bout, page où
    les lecteurs s'arrêtent le plus souvent.

  L'aperçu de l'éditeur n'est pas compté.

## Exigences

- Pégase 1.64.0 ou plus récent (conversion des sons). Fonctions facultatives : avec Pégase 1.60.0, la page atteinte est gardée sur l'appareil
  pour reprendre la lecture ; avec Pégase 1.61.0, le lecteur utilise la barre d'actions de l'hôte ; avec Pégase 1.65.0,
  la partie Publication montre le QR code « Télécharger dans PégaseLab » (depuis la version 0.5.0) ; avec Pégase
  1.67.0, les vidéos de plus de 15 Mo sont allégées au dépôt (depuis la version 0.6.0) ; avec Pégase 1.69.0 et
  PégaseLab 2.27.0 sous Android, une carte NFC lance la lecture automatique de l'histoire (depuis la version 0.7.0) ;
  avec Pégase 1.70.0, le bouton « Écrire les tags NFC » de la partie Publication ouvre la page d'écriture des tags
  (depuis la version 0.8.0) ; avec Pégase 1.71.0, la partie Résultats montre la fréquentation de l'histoire publiée
  (depuis la version 0.9.0).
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
