import type { CodesIntegration, Integrations, Pegase, Publication } from '@pegase/extension-sdk';

/** Code à copier pour une plateforme : clé dans Publication.integration, titre, mode d'emploi */
const PLATEFORMES: ReadonlyArray<[keyof CodesIntegration, string, string]> = [
  ['spip', 'SPIP', 'Avec le plugin PégaseLab pour SPIP (4.x ou 5.x), dans le texte d’un article.'],
  ['wordpress', 'WordPress', 'Avec le plugin PégaseLab pour WordPress (6.0 ou suivant), dans un article ou une page.'],
  ['moodle', 'Moodle', 'Avec le filtre PégaseLab pour Moodle (4.1 ou suivant), dans une page, une étiquette, un forum…'],
  ['carte', 'Lien à coller', 'Pour un ENT ou un outil qui reconnaît les liens enrichis (oEmbed) : la carte s’affiche à la place de l’adresse.'],
  ['iframe', 'Autre site : iframe', 'Pour tout autre site qui accepte le code HTML.'],
];

export interface OptionsIntegration {
  pegase: Pegase;
  projet: string;
  publication: Publication | null | undefined;
  /** désignation du parcours dans les textes : « le conducteur », « le diaporama »… */
  nom: string;
  /** accord au féminin (« l'histoire peut être intégrée ») */
  feminin?: boolean;
  /** ce que font les visiteurs (« y jouent » par défaut, « la lisent »…) et nom des sessions (« Parties » par défaut) */
  visiteurs?: string;
  sessions?: string;
  /** niveau du titre du bloc (3 par défaut) ; les titres des codes sont au niveau suivant */
  niveau?: 2 | 3;
  /** publication à jour, après le choix de l'auteur */
  changer(publication: Publication): void;
  expliquer(erreur: unknown): string;
}

function element<K extends keyof HTMLElementTagNameMap>(nom: K, attributs: Record<string, string> = {}, ...enfants: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = document.createElement(nom);
  for (const [cle, valeur] of Object.entries(attributs)) e.setAttribute(cle, valeur);
  e.append(...enfants);
  return e;
}

/** Copie d'un code : presse-papiers, sinon sélection et copie du champ (iframe isolée sans accès au presse-papiers) */
async function copier(champ: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(champ.value);
    return true;
  } catch {
    champ.focus();
    champ.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}

/**
 * Intégration web du parcours publié (Pégase 1.55.0, SDK 0.10.0) : case pour permettre son intégration dans d'autres
 * sites, codes à copier quand elle est choisie, parties lancées depuis ces sites. Pour un parcours non publié ou
 * retiré, une explication. Le Core demande confirmation de chaque choix.
 */
export function blocIntegration(options: OptionsIntegration): HTMLElement | null {
  const { pegase, projet, publication, nom } = options;
  const titre = options.niveau === 2 ? 'h2' : 'h3';
  const sousTitre = options.niveau === 2 ? 'h3' : 'h4';
  if (!publication || publication.retrait) {
    // pas encore publié, ou retiré : l'intégration est expliquée plutôt que cachée
    return element('div', { class: 'integration' },
      element(titre, {}, 'Intégration web'),
      element('p', { class: 'integration-statut' }, publication
        ? 'Retiré du lecteur : publiez de nouveau pour pouvoir l\'intégrer dans d\'autres sites.'
        : 'Après la publication, une case permettra de l\'intégrer dans d\'autres sites (SPIP, WordPress, Moodle, ENT, iframe).'));
  }
  const actif = publication.integration_web === true;
  const e = options.feminin ? 'e' : '';
  const statut = element('p', { role: 'status', class: 'integration-statut' });
  const caseIntegration = element('input', { type: 'checkbox', id: 'integration-web' });
  caseIntegration.checked = actif;
  caseIntegration.addEventListener('change', async () => {
    const choix = caseIntegration.checked;
    caseIntegration.disabled = true;
    try {
      options.changer(await pegase.projets.integrer(projet, choix));
    } catch (erreur) {
      caseIntegration.checked = !choix;
      caseIntegration.disabled = false;
      statut.textContent = options.expliquer(erreur);
    }
  });
  const bloc = element('div', { class: 'integration' },
    element(titre, {}, 'Intégration web'),
    element('label', { class: 'integration-case' }, caseIntegration,
      ` Intégration web : ${nom} peut être intégré${e} dans un site SPIP, WordPress ou Moodle, un ENT, ou tout site qui accepte une iframe. Les visiteurs ${options.visiteurs ?? 'y jouent'} sans quitter le site.`),
    element('p', { class: 'discret' }, `Tout site pourra l’afficher. Dépublié${e}, ${nom} n’est plus intégrable ; une nouvelle publication garde ce choix.`),
    statut);

  const codes = publication.integration;
  if (actif && codes) {
    const liste = element('div', { class: 'integration-codes' });
    for (const [cle, plateforme, aide] of PLATEFORMES) {
      const champ = element('textarea', { readonly: '', rows: cle === 'iframe' ? '3' : '1', 'aria-label': `Code pour ${plateforme}`, spellcheck: 'false' });
      champ.value = codes[cle];
      champ.addEventListener('focus', () => champ.select());
      const boutonCopier = element('button', { type: 'button' }, 'Copier');
      boutonCopier.addEventListener('click', async () => {
        boutonCopier.textContent = await copier(champ) ? 'Copié' : 'Sélectionné : copiez-le';
        setTimeout(() => { boutonCopier.textContent = 'Copier'; }, 2000);
      });
      liste.append(element('div', { class: 'integration-code' },
        element(sousTitre, {}, plateforme), element('p', { class: 'discret' }, aide),
        element('div', { class: 'integration-ligne' }, champ, boutonCopier)));
    }
    const parties = element('p', { class: 'discret', id: 'integration-parties' });
    bloc.append(liste, parties);
    pegase.projets.integrations(projet).then((integrations: Integrations) => {
      const sites = integrations.sites.filter((s) => s.site !== null).map((s) => `${s.site} (${s.parties})`);
      parties.textContent = `${options.sessions ?? 'Parties'} lancées depuis d’autres sites : ${integrations.parties}${sites.length ? ` — ${sites.join(', ')}` : ''}.`;
    }).catch(() => { parties.remove(); });
  }
  return bloc;
}
