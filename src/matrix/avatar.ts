import { RoomEvent, type MatrixClient, type MatrixEvent, type Room } from 'matrix-js-sdk';
import {
  lireInfoNegociation,
  lireNegociation,
  type InfoNegociation,
  type Negociation,
} from '../logique/negociation-a2a';
import { estIdEvenement } from '../logique/offres';
import { texteSur } from '../logique/profil';

/*
 * SIA Avatar — côté appli. Activer son avatar = créer un salon privé « Mon avatar SIA » avec le compte @sia-avatar
 * (2 membres, non chiffré, marqué `io.sia.avatar`). Le service du serveur (serveur/avatar/avatar.py) y dépose ses
 * propositions (champ `io.sia.proposition`). Seuls les messages du compte avatar sont lus, et vérifiés.
 * L'avatar s'active TOUT SEUL dès que le rôle est connu (preparerAvatar) et garde sa FICHE dans ce salon
 * (état `io.sia.avatar.fiche`) : rôle, pseudo, quartier, limite de prix, pause.
 */

export const ID_AVATAR = '@sia-avatar:sia.tail94dc60.ts.net';
const TYPE_MARQUE = 'io.sia.avatar';
const TYPE_FICHE = 'io.sia.avatar.fiche';
const CHAMP = 'io.sia.proposition';
const CHAMP_INFO = 'io.sia.info';
export const LIMITE_MAX = 100_000_000;
const CLE_CREATION = 'sia.avatar.creation';
/** Après une création, on attend que le salon arrive par la synchro au lieu d'en créer un deuxième. */
export const ATTENTE_CREATION_MS = 10 * 60_000;

/** Ce que l'avatar sait de son humain. Limite : prix le plus bas (prestataire) ou le plus haut (client). */
export type FicheAvatar = {
  version: 1;
  role: 'prestataire' | 'client';
  pseudo: string;
  zone: string;
  limite: number | null;
  enPause: boolean;
};

export type Profil = Pick<FicheAvatar, 'role' | 'pseudo' | 'zone'>;

export type Proposition = {
  id: string;
  quand: number;
  pour: 'client' | 'prestataire';
  texte: string;
  /** Prix convenu ; après un échec, l'ouverture (publique) de l'autre avatar ; pour une annonce, son prix public. */
  prix: number;
  lieu: string;
  demande: { eventId: string; pseudo: string; service: string; zone: string };
  dispo: { eventId: string; pseudo: string; metier: string; zone: string };
  /** Tour de négociation (0, puis +1 à chaque « Relancer »). */
  tour: number;
  /** Marchandage des deux avatars ; null pour une proposition d'avant la négociation (version 1). */
  negociation: Negociation | null;
};

/** La même paire (une demande, une dispo) : une seule carte, la plus récente. */
export function contexteDe(p: Proposition): string {
  return `${p.demande.eventId}|${p.dispo.eventId}`;
}

/** Version 2 : la négociation doit être bien formée et dire la même chose que le prix annoncé. */
function lireVersion2(p: Record<string, unknown>, prix: number): Negociation | null | false {
  if (p.version === 1) return null;
  if (p.version !== 2 || typeof p.tour !== 'number' || !Number.isInteger(p.tour)) return false;
  if (p.tour < 0 || p.tour > 10) return false;
  // Annonce simple : l'autre n'a pas d'avatar au travail, rien n'a été négocié en son nom.
  if (p.base === 'annonce') return p.a2a === undefined ? null : false;
  const n = lireNegociation(p.a2a);
  const derniere = n?.etapes[n.etapes.length - 1];
  if (!n || !derniere) return false;
  if (n.etat === 'conclue' && (derniere.action !== 'accepte' || derniere.prix !== prix))
    return false;
  return n;
}

/** Même filtre que le Mur : refuse les caractères pièges (sens d'écriture inversé, invisibles…). */
function texte(v: unknown, max: number): string | null {
  return texteSur(v, max);
}

/** Proposition propre, ou null si quoi que ce soit cloche (l'appli ne fait confiance à aucun contenu). */
export function lireProposition(ev: MatrixEvent): Proposition | null {
  const id = ev.getId();
  if (!id || ev.getSender() !== ID_AVATAR || ev.isRedacted() || ev.getType() !== 'm.room.message') {
    return null;
  }
  const contenu = ev.getContent() as Record<string, unknown>;
  const p = contenu[CHAMP] as Record<string, unknown> | undefined;
  if (typeof p !== 'object' || p === null) return null;
  const d = p.demande as Record<string, unknown> | undefined;
  const o = p.dispo as Record<string, unknown> | undefined;
  const corps = texte(contenu.body, 400);
  const lieu = texte(p.lieu, 80);
  const prix = p.prix;
  if (!d || !o || !corps || !lieu || (p.pour !== 'client' && p.pour !== 'prestataire')) return null;
  if (typeof prix !== 'number' || !Number.isInteger(prix) || prix < 1 || prix > 100_000_000)
    return null;
  const demande = {
    eventId: d.event_id,
    pseudo: texte(d.pseudo, 30),
    service: texte(d.service, 40),
    zone: texte(d.zone, 60),
  };
  const dispo = {
    eventId: o.event_id,
    pseudo: texte(o.pseudo, 30),
    metier: texte(o.metier, 40),
    zone: texte(o.zone, 60),
  };
  if (!estIdEvenement(demande.eventId) || !estIdEvenement(dispo.eventId)) return null;
  if (!demande.pseudo || !demande.service || !demande.zone) return null;
  if (!dispo.pseudo || !dispo.metier || !dispo.zone) return null;
  const negociation = lireVersion2(p, prix);
  if (negociation === false) return null;
  return {
    id,
    quand: ev.getTs(),
    pour: p.pour,
    texte: corps,
    prix,
    lieu,
    demande: { ...demande, eventId: demande.eventId as string } as Proposition['demande'],
    dispo: { ...dispo, eventId: dispo.eventId as string } as Proposition['dispo'],
    tour: negociation ? (p.tour as number) : 0,
    negociation,
  };
}

export type InfoRecue = InfoNegociation & { quand: number };

/** Nouvelles de l'autre côté (« a accepté », « préfère discuter »), venues du compte avatar seulement. */
export function lireInfos(c: MatrixClient): InfoRecue[] {
  const salon = salonAvatar(c);
  if (!salon) return [];
  const infos: InfoRecue[] = [];
  for (const ev of salon.getLiveTimeline().getEvents()) {
    if (ev.getSender() !== ID_AVATAR || ev.isRedacted()) continue;
    const i = lireInfoNegociation((ev.getContent() as Record<string, unknown>)[CHAMP_INFO]);
    if (i) infos.push({ ...i, quand: ev.getTs() });
  }
  return infos;
}

/** Salon « avatar » qui est le MIEN : créé et marqué par moi, sur invitation, historique réservé, non chiffré. */
function estMarqueParMoi(salon: Room, moi: string | null): moi is string {
  if (moi === null || salon.getMyMembership() !== 'join') return false;
  const marque = salon.currentState.getStateEvents(TYPE_MARQUE, '');
  if (!marque || marque.getSender() !== moi || salon.getCreator() !== moi) return false;
  if (salon.hasEncryptionStateEvent()) return false;
  return salon.getJoinRule() === 'invite' && salon.getHistoryVisibility() !== 'world_readable';
}

/** Qui d'autre est là : l'avatar seul, personne (l'avatar est parti), ou un intrus. */
function presence(salon: Room, moi: string): 'avatar' | 'personne' | 'intrus' {
  const membres = [...salon.getJoinedMembers(), ...salon.getMembersWithMembership('invite')];
  const autres = new Set(membres.map((m) => m.userId).filter((u) => u !== moi));
  if (autres.size === 0) return 'personne';
  return autres.size === 1 && autres.has(ID_AVATAR) ? 'avatar' : 'intrus';
}

function estSalonAvatar(salon: Room, moi: string | null): boolean {
  return estMarqueParMoi(salon, moi) && presence(salon, moi) === 'avatar';
}

function creeLe(salon: Room): number {
  return salon.currentState.getStateEvents('m.room.create', '')?.getTs() ?? Number.MAX_SAFE_INTEGER;
}

/** Mon salon avatar, ou null si l'avatar n'est pas activé sur ce compte. */
export function salonAvatar(c: MatrixClient): Room | null {
  try {
    const moi = c.getUserId();
    const miens = c.getRooms().filter((s) => estSalonAvatar(s, moi));
    // Deux salons (deux téléphones activés au même instant) : le plus ancien, même choix que le serveur.
    miens.sort((a, b) => creeLe(a) - creeLe(b) || (a.roomId < b.roomId ? -1 : 1));
    return miens[0] ?? null;
  } catch {
    return null; // client pas encore prêt : pas d'avatar visible
  }
}

/** Fiche propre, ou null si quoi que ce soit cloche. */
export function nettoyerFiche(brut: unknown): FicheAvatar | null {
  if (typeof brut !== 'object' || brut === null) return null;
  const f = brut as Record<string, unknown>;
  const pseudo = texte(f.pseudo, 30);
  const zone = texte(f.zone, 60);
  const limite = f.limite ?? null;
  if (f.version !== 1 || (f.role !== 'prestataire' && f.role !== 'client')) return null;
  if (!pseudo || !zone || typeof f.enPause !== 'boolean') return null;
  if (limite !== null && !estLimite(limite)) return null;
  return { version: 1, role: f.role, pseudo, zone, limite, enPause: f.enPause };
}

export function estLimite(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= LIMITE_MAX;
}

/** La fiche de mon avatar (écrite par moi), ou null. */
export function lireFiche(c: MatrixClient): FicheAvatar | null {
  const salon = salonAvatar(c);
  const ev = salon?.currentState.getStateEvents(TYPE_FICHE, '');
  if (!ev || ev.getSender() !== c.getUserId()) return null;
  return nettoyerFiche(ev.getContent());
}

/** Enregistre la fiche dans mon salon avatar (le serveur la relit à chaque passage). */
export async function ecrireFiche(c: MatrixClient, fiche: FicheAvatar): Promise<void> {
  const salon = salonAvatar(c);
  if (!salon) throw new Error('avatar pas activé');
  await c.sendStateEvent(salon.roomId, TYPE_FICHE as never, fiche as never, '');
}

/**
 * Fiche à écrire pour suivre mon profil, ou null si rien n'a changé. La limite et la pause sont gardées ;
 * au changement de rôle la limite est oubliée (un budget de client n'est pas un prix de prestataire).
 */
export function ficheAJour(ancienne: FicheAvatar | null, profil: Profil): FicheAvatar | null {
  if (
    ancienne &&
    ancienne.role === profil.role &&
    ancienne.pseudo === profil.pseudo &&
    ancienne.zone === profil.zone
  ) {
    return null;
  }
  const memeRole = ancienne?.role === profil.role;
  return {
    version: 1,
    role: profil.role,
    pseudo: profil.pseudo,
    zone: profil.zone,
    limite: memeRole ? (ancienne?.limite ?? null) : null,
    enPause: ancienne?.enPause ?? false,
  };
}

/** Active l'avatar : salon privé non chiffré avec le compte avatar, qui l'accepte tout seul. */
export async function activerAvatar(c: MatrixClient, fiche?: FicheAvatar): Promise<string> {
  const deja = salonAvatar(c);
  if (deja) return deja.roomId;
  const etat = [{ type: TYPE_MARQUE, state_key: '', content: { version: 1 } }];
  if (fiche) etat.push({ type: TYPE_FICHE, state_key: '', content: fiche as never });
  const { room_id } = await c.createRoom({
    preset: 'private_chat' as never,
    name: 'Mon avatar SIA',
    invite: [ID_AVATAR],
    initial_state: etat,
  });
  return room_id;
}

function creationRecente(userId: string, maintenant: number): boolean {
  try {
    const r = JSON.parse(localStorage.getItem(CLE_CREATION) ?? 'null') as {
      userId?: unknown;
      quand?: unknown;
    } | null;
    if (r?.userId !== userId || typeof r.quand !== 'number') return false;
    return maintenant >= r.quand && maintenant - r.quand < ATTENTE_CREATION_MS;
  } catch {
    return false;
  }
}

function noterCreation(userId: string, maintenant: number): void {
  try {
    localStorage.setItem(CLE_CREATION, JSON.stringify({ userId, quand: maintenant }));
  } catch {
    // Stockage indisponible : au pire un 2e salon, et le plus ancien reste le seul utilisé.
  }
}

let preparation: Promise<void> | null = null;
/** Au-delà, plus aucun salon avatar n'est créé tout seul (protection contre une boucle). */
export const SALONS_MAX = 3;

/**
 * Pas de salon avatar visible : on regarde d'abord MES salons marqués (membres chargés, car l'appli ne les
 * charge qu'à la demande). L'avatar en est parti (serveur occupé…) : on l'y réinvite, la fiche et la pause
 * restent. Sinon seulement, un nouveau salon, une fois toutes les 10 minutes et 3 au plus.
 * Rend true si un salon avatar existe déjà.
 */
async function retrouverOuCreer(
  c: MatrixClient,
  moi: string,
  profil: Profil,
  maintenant: number,
): Promise<boolean> {
  const marques = c.getRooms().filter((s) => estMarqueParMoi(s, moi));
  await Promise.all(marques.map((s) => s.loadMembersIfNeeded()));
  if (salonAvatar(c)) return true;
  const sansAvatar = marques
    .filter((s) => presence(s, moi) === 'personne')
    .sort((a, b) => creeLe(a) - creeLe(b))[0];
  if (sansAvatar) {
    await c.invite(sansAvatar.roomId, ID_AVATAR);
    return false;
  }
  if (marques.length >= SALONS_MAX || creationRecente(moi, maintenant)) return false;
  await activerAvatar(c, ficheAJour(null, profil) ?? undefined);
  noterCreation(moi, maintenant);
  return false;
}

/**
 * Avatar automatique : dès que mon rôle est connu, mon avatar existe et sa fiche suit mon profil.
 * Ne fait rien de réseau quand tout est à jour. Ne rejette jamais (rattrapé à l'écran suivant).
 */
export function preparerAvatar(
  c: MatrixClient,
  profil: Profil,
  maintenant = Date.now(),
): Promise<void> {
  if (preparation) return preparation;
  preparation = (async () => {
    const userId = c.getUserId();
    if (!userId) return;
    if (!salonAvatar(c) && !(await retrouverOuCreer(c, userId, profil, maintenant))) return;
    const voulue = ficheAJour(lireFiche(c), profil);
    if (voulue) await ecrireFiche(c, voulue);
  })()
    .catch(() => undefined)
    .finally(() => {
      preparation = null;
    });
  return preparation;
}

/** Les propositions de mon avatar, la plus récente d'abord. */
export function lirePropositions(c: MatrixClient): Proposition[] {
  const salon = salonAvatar(c);
  if (!salon) return [];
  return salon
    .getLiveTimeline()
    .getEvents()
    .map(lireProposition)
    .filter((p): p is Proposition => p !== null)
    .sort((a, b) => b.quand - a.quand);
}

/** Prévient à chaque nouvel événement d'un salon (le mien compris). Rend la fonction qui arrête d'écouter. */
export function ecouterAvatar(c: MatrixClient, rappel: () => void): () => void {
  try {
    c.on(RoomEvent.Timeline, rappel);
    c.on(RoomEvent.MyMembership, rappel);
  } catch {
    return () => undefined;
  }
  return () => {
    c.off(RoomEvent.Timeline, rappel);
    c.off(RoomEvent.MyMembership, rappel);
  };
}

// ---------- « Parle à ton avatar » ----------

const TYPE_PAROLE = 'io.sia.parole';
const CHAMP_COMPRIS = 'io.sia.compris';
export const PAROLE_MAX = 300;

/** Ce que l'avatar a compris d'une phrase (service null = pas compris). */
export type Compris = {
  id: string;
  parole: string;
  quand: number;
  texte: string;
  service: string | null;
  zone: string | null;
  budget: number | null;
  /** Rôle pour lequel l'avatar a compris (null : réponse ancienne, sans rôle). */
  role: 'client' | 'prestataire' | null;
};

/** Envoie ma phrase à mon avatar (le serveur la lit au passage suivant, chaque minute). Rend son identifiant. */
export async function parlerAvatar(c: MatrixClient, phrase: string): Promise<string> {
  const salon = salonAvatar(c);
  const texteSur = texte(phrase, PAROLE_MAX);
  if (!salon) throw new Error('avatar pas activé');
  if (!texteSur) throw new Error('phrase invalide');
  const { event_id } = await c.sendEvent(
    salon.roomId,
    TYPE_PAROLE as never,
    { version: 1, texte: texteSur } as never,
  );
  return event_id;
}

/** Réponse de l'avatar à une de mes phrases, vérifiée (venue du compte avatar seulement), ou null. */
export function lireCompris(ev: MatrixEvent): Compris | null {
  const id = ev.getId();
  if (!id || ev.getSender() !== ID_AVATAR || ev.isRedacted()) return null;
  const contenu = ev.getContent() as Record<string, unknown>;
  const c = contenu[CHAMP_COMPRIS] as Record<string, unknown> | undefined;
  const corps = texte(contenu.body, 400);
  if (!c || c.version !== 1 || typeof c.parole !== 'string' || !corps) return null;
  const service = c.service === null ? null : texte(c.service, 40);
  if (service === null && c.service !== null) return null;
  const zone = c.zone == null ? null : texte(c.zone, 40);
  const budget = estLimite(c.budget) ? c.budget : null;
  const role = c.role === 'client' || c.role === 'prestataire' ? c.role : null;
  return { id, parole: c.parole, quand: ev.getTs(), texte: corps, service, zone, budget, role };
}

/** La dernière réponse de mon avatar à une de mes phrases, ou null. */
export function dernierCompris(c: MatrixClient): Compris | null {
  const salon = salonAvatar(c);
  if (!salon) return null;
  const tous = salon
    .getLiveTimeline()
    .getEvents()
    .map(lireCompris)
    .filter((x): x is Compris => x !== null);
  return tous.sort((a, b) => b.quand - a.quand)[0] ?? null;
}
