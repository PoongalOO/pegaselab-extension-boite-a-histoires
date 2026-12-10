// Faux Core de Pégase pour les essais dans le navigateur : une page hôte place la page de l'extension dans une iframe
// isolée (sandbox, origine opaque, politique de sécurité stricte comme dans Pégase) et répond au pont pegase-pont/1
// avec des projets gardés en mémoire. Chromium sous Linux encode en Opus mais pas en AAC ; option encodeurAac : faux
// AudioEncoder (WebCodecs) qui rend les trames d'un vrai flux AAC ; option sansEncodeur : aucun AudioEncoder.
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

// localhost : contexte sécurisé, comme Pégase servi en HTTPS (WebCodecs n'existe que dans un contexte sécurisé)
export const ORIGINE = 'http://localhost:4173';
const RACINE = join(import.meta.dirname, '..', '..', 'build', 'extension');
// politique des fichiers d'extension du Core (PagesController::CSP_FICHIERS)
const CSP =
  "sandbox allow-scripts allow-forms; default-src 'none'; script-src 'self'; style-src 'self'; " +
  "img-src 'self' data: blob:; font-src 'self'; media-src 'self' data: blob:; connect-src 'none'; form-action 'none'; " +
  "frame-src 'none'; worker-src 'none'; base-uri 'none'; frame-ancestors 'self'";
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

// script de la page hôte : pont, projets, navigation entre les pages de l'extension
function hote() {
  const PONT = 'pegase-pont/1';
  const etat = (window.etatCore = {
    navigations: [],
    titres: [],
    suppressionAcceptee: true,
    conflit: false,
    // délai des réponses aux listes, en millisecondes (le vrai Core répond en réseau)
    delaiListe: 0,
    suivant: 1,
    // joueur : parcours publié, résultats reçus (une ligne par session, mise à jour), lecteur hors ligne
    parcours: null,
    resultats: [],
    horsLigne: false,
    // barre d'actions de l'hôte (Pégase 1.61.0) : barres reçues, dans l'ordre
    barre: false,
    barres: [],
    // médiathèque de l'auteur
    fichiers: [],
    // stockage privé (préférences de l'éditeur), par collection puis clé
    stockage: {},
    // publication : confirmée ou non par l'auteur, points d'entrée reçus ; résultats lus par l'auteur
    publicationAcceptee: true,
    acces: null,
    permissionResultats: true,
    resultatsAuteur: [],
    // état du joueur gardé sur l'appareil (Pégase 1.60.0)
    etatJoueur: null,
    // médias connus (identifiant → adresse data:), en plus des fichiers déposés
    medias: {},
    // place du compte (quota null : sans limite)
    quota: { utilise: 0, quota: 104857600 },
  });
  const projets = (window.projetsCore = new Map());
  const cadre = document.querySelector('iframe');
  let contexte = null;

  window.ouvrirPage = (page, parametre = null) => {
    contexte = {
      pont: PONT,
      extension: { id: 'poongaloo/boite-a-histoires', version: '0.1.0' },
      utilisateur: { connecte: true, id: 'u1', niveau: 'valide' },
      permissions: [],
      page,
      parametre,
      langue: 'fr',
      ...(page === 'joueur'
        ? {
            joueur: { session: 's1', pseudo: null, parcours: 'ext-essai123' },
            horsLigne: etat.horsLigne,
            ...(etat.barre ? { barre: true } : {}),
          }
        : {}),
    };
    cadre.src = page === 'joueur' ? '/ext/joueur/index.html' : `/ext/interface/${page}.html`;
  };
  // QR code scanné par le lecteur pendant la partie
  window.scannerCore = (parametre) =>
    cadre.contentWindow.postMessage(
      { pont: PONT, type: 'notification', nom: 'parametre', donnees: { parametre } },
      '*',
    );
  window.ajouterProjet = (projet) => projets.set(projet.id, projet);
  // action de la barre touchée par la personne (notification « action »)
  window.toucherAction = (id) =>
    cadre.contentWindow.postMessage({ pont: PONT, type: 'notification', nom: 'action', donnees: { id } }, '*');

  const erreur = (code, message) => ({ ok: false, erreur: { code, message } });
  const maintenant = () => new Date().toISOString();
  const methodes = {
    'projets.lister': () => ({ projets: [...projets.values()] }),
    'projets.lire': ({ id }) => projets.get(id) ?? erreur('introuvable', 'Projet introuvable.'),
    'projets.creer': ({ titre, contenu }) => {
      const id = `p${etat.suivant++}`;
      const projet = { id, titre, contenu, version: 1, cree: maintenant(), modifie: maintenant(), publication: null };
      projets.set(id, projet);
      return projet;
    },
    'projets.modifier': ({ id, titre, contenu, version }) => {
      const projet = projets.get(id);
      if (!projet) return erreur('introuvable', 'Projet introuvable.');
      if (etat.conflit || projet.version !== version) return erreur('conflit', 'Version dépassée.');
      Object.assign(projet, { titre, contenu, version: version + 1, modifie: maintenant() });
      return projet;
    },
    'projets.publier': ({ id, acces, vignette }) => {
      const projet = projets.get(id);
      if (!projet) return erreur('introuvable', 'Projet introuvable.');
      if (!etat.publicationAcceptee) return erreur('annule_par_utilisateur', 'Annulé.');
      const version = (projet.publication?.version ?? 0) + 1;
      etat.acces = acces ?? [];
      etat.vignette = vignette;
      projet.publication = {
        code: 'ext-essai123',
        version,
        publie: maintenant(),
        adresse: 'http://pegase.test/extensions/joueur/ext-essai123',
        codes_qr: 'http://pegase.test/extensions/parcours/ext-essai123/codes',
        vignette: vignette ?? null,
      };
      return projet.publication;
    },
    // intégration web (Pégase 1.55.0) : choix gardé dans la publication, codes à copier quand il est fait
    'projets.integrer': ({ id, web }) => {
      const projet = projets.get(id);
      if (!projet?.publication) return erreur('introuvable', 'Ce projet n\'est pas publié.');
      if (web && projet.publication.retrait) return erreur('invalide', 'Ce parcours est retiré : publiez-le de nouveau avant de l\'intégrer dans d\'autres sites.');
      const code = projet.publication.code;
      const carte = `http://pegase.test/carte/${code}`;
      delete projet.publication.integration;
      Object.assign(projet.publication, { integration_web: web === true }, web ? { integration: {
        spip: `<pegase|code=${code}>`, wordpress: `[pegase code="${code}"]`, moodle: `[pegase code=${code}]`, carte,
        iframe: `<iframe src="${carte}" title="Parcours PégaseLab ${code}" width="640" height="600"></iframe>`,
      } } : {});
      return projet.publication;
    },
    'projets.integrations': () => ({ parties: 3, sites: [{ site: 'ent.example', parties: 2, dernierePartie: maintenant() }, { site: null, parties: 1, dernierePartie: maintenant() }] }),
    'projets.depublier': ({ id }) => {
      const projet = projets.get(id);
      if (!projet?.publication) return erreur('introuvable', 'Parcours introuvable.');
      Object.assign(projet.publication, { retrait: 'depublie', retire: maintenant() });
      return projet.publication;
    },
    'projets.desinstaller': ({ id }) => {
      const projet = projets.get(id);
      if (!projet?.publication) return erreur('introuvable', 'Parcours introuvable.');
      Object.assign(projet.publication, { retrait: 'desinstalle', retire: maintenant() });
      return projet.publication;
    },
    'resultats.lister': () =>
      etat.permissionResultats
        ? { resultats: etat.resultatsAuteur }
        : erreur('permission_refusee', 'Permission refusée.'),
    'parcours.lire': () => etat.parcours ?? erreur('introuvable', 'Parcours introuvable.'),
    'resultats.enregistrer': (resultat) => {
      // trop de requêtes (refusDebit : nombre de refus à rendre), comme le joueur hors ligne du lecteur
      if (etat.refusDebit > 0) {
        etat.refusDebit--;
        etat.refusesDebit = (etat.refusesDebit ?? 0) + 1;
        return erreur('debit_depasse', 'Trop de requêtes.');
      }
      etat.resultats.push(resultat);
      return { enregistre: true };
    },
    // fichier déposé ou média connu : son contenu en adresse data: ; sinon image de remplacement (data: est permis aux
    // images et aux médias par la politique du Core)
    'fichiers.adresse': async ({ id }) => {
      const blob = window.blobsCore?.[id];
      if (blob) {
        const adresse = await new Promise((fin) => { const l = new FileReader(); l.onload = () => fin(l.result); l.readAsDataURL(blob); });
        return { adresse, expire: '2099-01-01T00:00:00Z' };
      }
      if (etat.medias[id]) return { adresse: etat.medias[id], expire: '2099-01-01T00:00:00Z' };
      return { adresse:
        'data:image/svg+xml,' +
        encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#5a6b7d"/><text x="8" y="50" fill="#fff" font-size="12">${id.slice(-4)}</text></svg>`,
        ),
      expire: '2099-01-01T00:00:00Z' };
    },
    'permissions.verifier': ({ permissions = [] }) => ({
      accordees: etat.permissionResultats ? ['resultats:lire'] : [],
      verification: Object.fromEntries(permissions.map((n) => [n, n !== 'resultats:lire' || etat.permissionResultats])),
    }),
    'joueur.etat.lire': () => etat.etatJoueur ?? { valeur: null, modifie: null },
    'joueur.etat.ecrire': ({ valeur }) => {
      etat.etatJoueur = { valeur, modifie: maintenant() };
      return etat.etatJoueur;
    },
    'stockage.lister': ({ collection }) => ({
      documents: Object.values(etat.stockage[collection] ?? {}),
      suivant: null,
    }),
    'stockage.lire': ({ collection, cle }) =>
      etat.stockage[collection]?.[cle] ?? erreur('introuvable', 'Document introuvable.'),
    'stockage.ecrire': ({ collection, cle, valeur }) => {
      const avant = etat.stockage[collection]?.[cle];
      const document = { cle, valeur, version: (avant?.version ?? 0) + 1, modifie: maintenant() };
      etat.stockage[collection] = { ...etat.stockage[collection], [cle]: document };
      return document;
    },
    'joueur.barre.definir': (barre) => {
      if (!etat.barre) return erreur('permission_refusee', 'Opération indisponible dans le joueur hors ligne.');
      etat.barres.push(barre);
      return { affichee: true };
    },
    'fichiers.lister': () => ({ fichiers: etat.fichiers }),
    // contenu d'un fichier déposé : Blob joint à la réponse (comme le pont du Core)
    'fichiers.lire': ({ id }) => window.blobsCore?.[id] ?? erreur('introuvable', 'Fichier introuvable.'),
    'quota.lire': () => ({ compte: etat.quota, partage: { utilise: 0, quota: 5242880 } }),
    // fichier joint au message du pont : nature déduite de son type, identifiant au format de Pégase
    'fichiers.deposer': (_, blob) => {
      if (etat.depotRefuse) return erreur('quota_depasse', 'Quota dépassé.');
      const type = blob?.type || 'image/png';
      const nature = type.startsWith('audio/') ? 'audio' : type.startsWith('video/') ? 'video' : 'image';
      const fichier = {
        // compteur : un identifiant jamais repris, même après une suppression
        id: `01JD${String((etat.suivantFichier = (etat.suivantFichier ?? 10) + 1)).padStart(22, '0')}`,
        type: nature === 'image' ? 'image/png' : type,
        nature,
        taille: blob?.size ?? 0,
        ...(nature === 'image' ? { largeur: 1600, hauteur: 900 } : { nom: blob?.name ?? 'fichier' }),
        cree: maintenant(),
      };
      etat.fichiers.unshift(fichier);
      // contenu gardé hors de l'état copié (structuredClone) : lu par les essais
      (window.blobsCore ??= {})[fichier.id] = blob;
      return fichier;
    },
    'fichiers.supprimer': ({ id }) => {
      etat.fichiers = etat.fichiers.filter((f) => f.id !== id);
      return null;
    },
    'projets.supprimer': ({ id }) => {
      if (!etat.suppressionAcceptee) return erreur('annule_par_utilisateur', 'Annulé.');
      projets.delete(id);
      return null;
    },
  };

  window.addEventListener('message', async (evenement) => {
    const m = evenement.data;
    if (evenement.source !== cadre.contentWindow || !m || m.pont !== PONT) return;
    const repondre = (message) => cadre.contentWindow.postMessage({ pont: PONT, ...message }, '*');
    if (m.type === 'signal') {
      if (m.signal === 'pret') repondre({ type: 'notification', nom: 'contexte', donnees: contexte });
      if (m.signal === 'titre') etat.titres.push(m.texte);
      if (m.signal === 'naviguer') {
        etat.navigations.push({ page: m.page, parametre: m.parametre ?? null });
        window.ouvrirPage(m.page, m.parametre ?? null);
      }
      if (m.signal === 'hauteur') cadre.style.height = `${m.hauteur}px`;
      return;
    }
    if (m.type === 'requete') {
      const methode = methodes[m.methode];
      const resultat = methode
        ? structuredClone(await methode(m.parametres ?? {}, m.fichier))
        : erreur('methode_inconnue', m.methode);
      const envoyer = () =>
        resultat && resultat.ok === false
          ? repondre({ type: 'reponse', id: m.id, ...resultat })
          : repondre({ type: 'reponse', id: m.id, ok: true, resultat });
      if (m.methode === 'projets.lister' && etat.delaiListe) setTimeout(envoyer, etat.delaiListe);
      else envoyer();
    }
  });
}

const PAGE_HOTE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Pégase (essai)</title>
<style>body{margin:0}iframe{border:0;width:100%;height:600px;display:block}</style></head>
<body><iframe title="Contenu d'extension" sandbox="allow-scripts allow-forms"></iframe><script>(${hote})()</script></body></html>`;

/**
 * Faux AudioEncoder et AudioData (WebCodecs) : AAC-LC seulement ; à la fin (flush), rend les trames du flux de
 * référence, la première avec la description du décodeur (AudioSpecificConfig). Compte les échantillons reçus.
 */
function fauxEncodeurAac({ trames, config }) {
  const octets = (tableau) => new Uint8Array(tableau);
  window.AudioData = class {
    constructor(init) { Object.assign(this, init); }
    close() {}
  };
  window.AudioEncoder = class {
    static async isConfigSupported(c) { return { supported: c.codec === 'mp4a.40.2', config: c }; }
    constructor({ output, error }) { this.output = output; this.error = error; this.state = 'unconfigured'; this.encodeQueueSize = 0; window.echantillonsAac = 0; }
    configure(c) { this.config = c; this.state = 'configured'; window.configAacRecue = { ...c }; }
    encode(donnees) { window.echantillonsAac += donnees.numberOfFrames; }
    async flush() {
      trames.forEach((t, i) => {
        const b = octets(t);
        this.output({ byteLength: b.length, copyTo: (dest) => dest.set(b) }, i === 0 ? { decoderConfig: { codec: 'mp4a.40.2', description: octets(config) } } : undefined);
      });
    }
    close() { this.state = 'closed'; }
  };
}

/** Navigateur prêt : Chromium de Playwright, ou celui désigné par CHROMIUM */
export async function lancer() {
  return chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
}

/** Onglet avec le faux Core ; renvoie l'onglet et le cadre de l'extension */
export async function ouvrir(
  navigateur,
  {
    largeur = 1280,
    projets = [],
    page = 'histoires',
    parametre = null,
    parcours = null,
    horsLigne = false,
    horloge = false,
    barre = false,
    etatJoueur = null,
    medias = {},
    reduireAnimations = false,
    encodeurAac = null,
    sansEncodeur = false,
  } = {},
) {
  const contexteNavigateur = await navigateur.newContext({
    viewport: { width: largeur, height: 900 },
    locale: 'fr-FR',
    reducedMotion: reduireAnimations ? 'reduce' : 'no-preference',
  });
  // faux encodeur AAC, dans toutes les fenêtres (l'iframe de l'extension comprise)
  if (encodeurAac) await contexteNavigateur.addInitScript(fauxEncodeurAac, encodeurAac);
  // navigateur sans WebCodecs (ou sans aucun encodeur audio)
  if (sansEncodeur) await contexteNavigateur.addInitScript(() => { delete window.AudioEncoder; });
  const onglet = await contexteNavigateur.newPage();
  const erreurs = [];
  // axe-core relit les feuilles de style par fetch, ce que la politique du Core interdit : ce n'est pas l'extension
  const axe =
    /^Connecting to '[^']+\.css' violates the following Content Security Policy directive: "connect-src 'none'"/;
  onglet.on('console', (m) => m.type() === 'error' && !axe.test(m.text()) && erreurs.push(m.text()));
  onglet.on('pageerror', (e) => erreurs.push(e.message));
  await onglet.route(`${ORIGINE}/**`, (route) => {
    const chemin = new URL(route.request().url()).pathname;
    if (chemin === '/') return route.fulfill({ contentType: 'text/html', body: PAGE_HOTE });
    if (!chemin.startsWith('/ext/') || chemin.includes('..')) return route.fulfill({ status: 404 });
    try {
      const corps = readFileSync(join(RACINE, chemin.slice(5)));
      return route.fulfill({
        body: corps,
        headers: {
          'content-type': TYPES[extname(chemin)] ?? 'application/octet-stream',
          'content-security-policy': CSP,
          'access-control-allow-origin': '*',
        },
      });
    } catch {
      return route.fulfill({ status: 404 });
    }
  });
  // horloge maîtrisée (chronomètre du mode animation) : installée avant le chargement, dans l'iframe aussi
  if (horloge) await onglet.clock.install({ time: new Date('2026-11-17T09:00:00') });
  await onglet.goto(`${ORIGINE}/`);
  for (const projet of projets) await onglet.evaluate((p) => window.ajouterProjet(p), projet);
  await onglet.evaluate(
    ([pc, hl, ba, ej, me]) => Object.assign(window.etatCore, { parcours: pc, horsLigne: hl, barre: ba, etatJoueur: ej, medias: me }),
    [parcours, horsLigne, barre, etatJoueur, medias],
  );
  await onglet.evaluate(([pg, pa]) => window.ouvrirPage(pg, pa), [page, parametre]);
  const cadre = onglet.frameLocator('iframe');
  return {
    onglet,
    cadre,
    erreurs,
    core: () => onglet.evaluate(() => ({ ...window.etatCore, projets: [...window.projetsCore.values()] })),
  };
}

/** Cadre Playwright de l'extension (pour axe-core) */
export const cadreExtension = (onglet) => onglet.frames().find((f) => f !== onglet.mainFrame());
