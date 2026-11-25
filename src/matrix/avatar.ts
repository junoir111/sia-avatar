import { RoomEvent, type MatrixClient, type MatrixEvent, type Room } from 'matrix-js-sdk';
import { estIdEvenement } from '../logique/offres';

/*
 * SIA Avatar — côté appli. Activer son avatar = créer un salon privé « Mon avatar SIA » avec le compte @sia-avatar
 * (2 membres, non chiffré, marqué `io.sia.avatar`). Le service du serveur (serveur/avatar/avatar.py) y dépose ses
 * propositions (champ `io.sia.proposition`). Seuls les messages du compte avatar sont lus, et vérifiés.
 */

export const ID_AVATAR = '@sia-avatar:sia.tail94dc60.ts.net';
const TYPE_MARQUE = 'io.sia.avatar';
const CHAMP = 'io.sia.proposition';

export type Proposition = {
  id: string;
  quand: number;
  pour: 'client' | 'prestataire';
  texte: string;
  prix: number;
  lieu: string;
  demande: { eventId: string; pseudo: string; service: string; zone: string };
  dispo: { eventId: string; pseudo: string; metier: string; zone: string };
};

function texte(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : null;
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
  return {
    id,
    quand: ev.getTs(),
    pour: p.pour,
    texte: corps,
    prix,
    lieu,
    demande: { ...demande, eventId: demande.eventId as string } as Proposition['demande'],
    dispo: { ...dispo, eventId: dispo.eventId as string } as Proposition['dispo'],
  };
}

function estSalonAvatar(salon: Room, moi: string | null): boolean {
  if (salon.getMyMembership() !== 'join') return false;
  if (!salon.currentState.getStateEvents(TYPE_MARQUE, '')) return false;
  if (salon.hasEncryptionStateEvent()) return false;
  // Le salon doit être le MIEN : créé et marqué par moi, sur invitation, historique réservé aux membres.
  const marque = salon.currentState.getStateEvents(TYPE_MARQUE, '');
  if (moi === null || salon.getCreator() !== moi || marque?.getSender() !== moi) return false;
  if (salon.getJoinRule() !== 'invite' || salon.getHistoryVisibility() === 'world_readable') {
    return false;
  }
  const membres = salon.getJoinedMembers().map((m) => m.userId);
  const invites = salon.getMembersWithMembership('invite').map((m) => m.userId);
  const tous = new Set([...membres, ...invites]);
  return tous.size === 2 && tous.has(ID_AVATAR) && moi !== null && tous.has(moi);
}

/** Mon salon avatar, ou null si l'avatar n'est pas activé sur ce compte. */
export function salonAvatar(c: MatrixClient): Room | null {
  try {
    const moi = c.getUserId();
    return c.getRooms().find((s) => estSalonAvatar(s, moi)) ?? null;
  } catch {
    return null; // client pas encore prêt : pas d'avatar visible
  }
}

/** Active l'avatar : salon privé non chiffré avec le compte avatar, qui l'accepte tout seul. */
export async function activerAvatar(c: MatrixClient): Promise<string> {
  const deja = salonAvatar(c);
  if (deja) return deja.roomId;
  const { room_id } = await c.createRoom({
    preset: 'private_chat' as never,
    name: 'Mon avatar SIA',
    invite: [ID_AVATAR],
    initial_state: [{ type: TYPE_MARQUE, state_key: '', content: { version: 1 } }],
  });
  return room_id;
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
