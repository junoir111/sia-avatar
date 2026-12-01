// SIA Avatar — lecture sûre d'une négociation entre deux avatars (sans écran, sans réseau).
// Le serveur la décrit comme une « tâche » du protocole A2A (Agent2Agent) : un identifiant, un état
// (completed = accord, failed = pas d'accord) et l'historique des messages des deux avatars, chacun avec
// un seul morceau de données { action, prix }. On ne fait confiance à rien : tout est vérifié.

import { formaterPrix } from './profil';

export type Camp = 'prestataire' | 'client';
export type EtapeNegociation = {
  avatar: Camp;
  action: 'offre' | 'contre' | 'accepte';
  prix: number;
};
export type Negociation = { id: string; etat: 'conclue' | 'echouee'; etapes: EtapeNegociation[] };

export const ETAPES_MAX = 20;
const PRIX_MAX = 100_000_000;

function objet(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function lireEtape(brut: unknown): EtapeNegociation | null {
  const message = objet(brut);
  const parts = message?.parts;
  if (!message || message.kind !== 'message' || message.role !== 'agent') return null;
  if (!Array.isArray(parts) || parts.length !== 1) return null;
  const part = objet(parts[0]);
  const donnees = objet(part?.data);
  const avatar = objet(message.metadata)?.avatar;
  if (part?.kind !== 'data' || !donnees) return null;
  if (avatar !== 'prestataire' && avatar !== 'client') return null;
  const { action, prix } = donnees;
  if (action !== 'offre' && action !== 'contre' && action !== 'accepte') return null;
  if (typeof prix !== 'number' || !Number.isInteger(prix) || prix < 1 || prix > PRIX_MAX) {
    return null;
  }
  return { avatar, action, prix };
}

/** Négociation propre, ou null si quoi que ce soit cloche. */
export function lireNegociation(brut: unknown): Negociation | null {
  const tache = objet(brut);
  const etat = objet(tache?.status)?.state;
  const historique = tache?.history;
  if (!tache || tache.kind !== 'task' || typeof tache.id !== 'string') return null;
  if (tache.id === '' || tache.id.length > 80) return null;
  if (etat !== 'completed' && etat !== 'failed') return null;
  if (!Array.isArray(historique) || historique.length < 1 || historique.length > ETAPES_MAX) {
    return null;
  }
  const etapes = historique.map(lireEtape);
  if (etapes.some((e) => e === null)) return null;
  return {
    id: tache.id,
    etat: etat === 'completed' ? 'conclue' : 'echouee',
    etapes: etapes as EtapeNegociation[],
  };
}

/** Nouvelle de l'autre côté, déposée par le serveur : l'autre a accepté l'accord, ou préfère discuter lui-même. */
export type InfoNegociation = {
  contexte: string;
  sorte: 'accepte' | 'discuter';
  pseudo: string;
  prix: number | null;
};

/** Nouvelle propre (champ `io.sia.info`), ou null. L'expéditeur est vérifié par l'appelant. */
export function lireInfoNegociation(brut: unknown): InfoNegociation | null {
  const i = objet(brut);
  const pseudo = typeof i?.pseudo === 'string' ? i.pseudo.trim() : '';
  if (!i || i.version !== 1 || typeof i.contexte !== 'string' || i.contexte.length > 200)
    return null;
  if ((i.sorte !== 'accepte' && i.sorte !== 'discuter') || pseudo === '' || pseudo.length > 30) {
    return null;
  }
  const prix = i.prix ?? null;
  const prixOk =
    typeof prix === 'number' && Number.isInteger(prix) && prix >= 1 && prix <= PRIX_MAX;
  if (i.sorte === 'accepte' ? !prixOk : prix !== null) return null;
  return { contexte: i.contexte, sorte: i.sorte, pseudo, prix: prix as number | null };
}

/** Phrase de la nouvelle, écrite ici à partir des données vérifiées (jamais le texte du serveur). */
export function decrireInfo(i: InfoNegociation): string {
  return i.sorte === 'accepte' && i.prix !== null
    ? `${i.pseudo} a accepté l’accord à ${formaterPrix(i.prix)} F.`
    : `${i.pseudo} préfère discuter directement avec toi.`;
}

/** Une ligne de l'échange, vue par `pour` : « Ton avatar propose 8 500 F », « Son avatar accepte 9 000 F ». */
export function decrireEtape(e: EtapeNegociation, pour: Camp): string {
  const qui = e.avatar === pour ? 'Ton avatar' : 'Son avatar';
  const verbe = { offre: 'propose', contre: 'répond', accepte: 'accepte' }[e.action];
  return `${qui} ${verbe} ${formaterPrix(e.prix)} F`;
}
