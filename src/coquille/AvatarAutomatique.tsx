import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { moiConnu, useMoi } from '../ecrans/mur/useMoi';
import { preparerAvatar } from '../matrix/avatar';
import { lireSession } from '../matrix/session';
import { useMatrix } from './FournisseurMatrix';

/*
 * Chaque compte a son avatar, sans bouton à toucher : dès que le rôle est connu (profil enregistré, à
 * l'inscription comme à chaque ouverture), le salon de l'avatar est créé et sa fiche suit le profil.
 * Relu à chaque changement d'écran : un profil tout juste enregistré est vu aussitôt, un échec est retenté.
 * Ne montre rien.
 */

function PourCeCompte({ client, userId }: { client: MatrixClient; userId: string }) {
  const { key } = useLocation();
  const { moi: lu } = useMoi();
  const moi = moiConnu(userId) ?? lu;
  const role = moi?.role ?? null;
  const pseudo = moi?.pseudo ?? '';
  const zone = moi?.zone ?? '';
  useEffect(() => {
    if (role === null) return;
    void preparerAvatar(client, { role, pseudo, zone });
  }, [client, role, pseudo, zone, key]);
  return null;
}

export function AvatarAutomatique() {
  const { client } = useMatrix();
  const session = lireSession();
  if (!client || !session) return null;
  return <PourCeCompte key={session.userId} client={client} userId={session.userId} />;
}
