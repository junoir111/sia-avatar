import { contexteDe, type Proposition } from '../../matrix/avatar';

/*
 * Mémoire du téléphone pour « Mon avatar » (effacée à la déconnexion, voir CLES_APPAREIL) :
 * les propositions écartées (« Non merci ») et si l'explication « ce qui part où » a déjà été vue.
 */

const CLE_ECARTEES = 'sia.avatar.ecartees';
const CLE_INFO_VUE = 'sia.avatar.info-vue';
const ECARTEES_MAX = 200;

export function lireEcartees(): Set<string> {
  try {
    const brut: unknown = JSON.parse(localStorage.getItem(CLE_ECARTEES) ?? '[]');
    return new Set(
      Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

export function ecrireEcartees(ids: Set<string>): void {
  try {
    localStorage.setItem(CLE_ECARTEES, JSON.stringify([...ids].slice(-ECARTEES_MAX)));
  } catch {
    // Stockage indisponible : la carte reviendra au prochain lancement, sans gravité.
  }
}

/** Une carte par paire (une demande, une dispo) : la proposition la plus récente, sauf si on l'a écartée. */
export function cartesAMontrer(propositions: Proposition[], ecartees: Set<string>): Proposition[] {
  const vues = new Set<string>();
  return propositions.filter((p) => {
    const contexte = contexteDe(p);
    if (vues.has(contexte)) return false;
    vues.add(contexte);
    return !ecartees.has(p.id);
  });
}

export function infoVue(): boolean {
  try {
    return localStorage.getItem(CLE_INFO_VUE) === '1';
  } catch {
    return false;
  }
}

export function noterInfoVue(): void {
  try {
    localStorage.setItem(CLE_INFO_VUE, '1');
  } catch {
    // Stockage indisponible : le Mur rappellera l'explication, sans gravité.
  }
}
