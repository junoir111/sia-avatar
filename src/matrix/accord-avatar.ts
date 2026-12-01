import type { MatrixClient } from 'matrix-js-sdk';
import type { ParticipantBulle } from '../logique/etat-bulle';
import { formaterPrix } from '../logique/profil';
import { salonAvatar, type Proposition } from './avatar';
import { demanderA, direOui, envoyerMessage, type MiseEnRelation } from './bulles';
import { lireStatuts, trouverDemande } from './mur';

/*
 * SIA Avatar — ce que l'humain répond à une négociation de son avatar.
 * - continuer : il accepte le prix ; la mise en relation part tout de suite (bulle chiffrée habituelle)
 *   avec une première ligne « Accord trouvé par nos avatars : … ».
 * - discuter : il reprend la main ; même mise en relation, sans prix.
 * - relancer : son avatar renégocie (le serveur serre sa limite d'un cran et revient avec un autre prix).
 * Le choix est aussi écrit dans le salon avatar (`io.sia.reponse`) : le serveur prévient l'autre avatar.
 */

export type Choix = 'continuer' | 'relancer' | 'discuter';
const TYPE_REPONSE = 'io.sia.reponse';

/** L'annonce de l'autre n'est plus sur le Mur : rien à contacter. */
export class PlusDisponible extends Error {}

/** Écrit mon choix dans mon salon avatar (lu par le serveur au passage suivant, chaque minute). */
export async function repondreAvatar(c: MatrixClient, p: Proposition, choix: Choix): Promise<void> {
  const salon = salonAvatar(c);
  if (!salon) throw new Error('avatar pas activé');
  await c.sendEvent(
    salon.roomId,
    TYPE_REPONSE as never,
    {
      version: 1,
      proposition: p.id,
      choix,
    } as never,
  );
}

/** Met en relation selon la proposition. Tout est relu sur le Mur (source sûre), rien n'est cru sur parole. */
export async function contacter(
  c: MatrixClient,
  p: Proposition,
  moi: ParticipantBulle,
): Promise<MiseEnRelation & { pseudo: string }> {
  if (p.pour === 'client') {
    const statut = (await lireStatuts(c)).find((s) => s.eventId === p.dispo.eventId);
    if (!statut) throw new PlusDisponible();
    return { ...(await demanderA(c, statut.userId, moi)), pseudo: statut.pseudo };
  }
  const annonce = await trouverDemande(c, p.demande.eventId);
  if (!annonce || annonce.demande.fin <= Date.now()) throw new PlusDisponible();
  const relation = await direOui(c, annonce.demande, p.demande.eventId, moi);
  return { ...relation, pseudo: annonce.demande.pseudo };
}

/** « Continuer » : mise en relation, puis le prix convenu en première ligne de la bulle. */
export async function continuerAccord(
  c: MatrixClient,
  p: Proposition,
  moi: ParticipantBulle,
): Promise<MiseEnRelation & { pseudo: string }> {
  const relation = await contacter(c, p, moi);
  // La bulle est faite : un échec de cette ligne ne doit pas faire croire que tout a raté.
  await envoyerMessage(
    c,
    relation.roomId,
    `Accord trouvé par nos avatars : ${formaterPrix(p.prix)} F.`,
  ).catch(() => undefined);
  return relation;
}
