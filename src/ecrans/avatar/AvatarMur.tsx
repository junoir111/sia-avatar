import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { CHEMINS } from '../../chemins';
import { ecouterAvatar, lirePropositions, salonAvatar } from '../../matrix/avatar';
import { cartesAMontrer, infoVue, lireEcartees } from './cartes';
import { IconeChevron, IconePersonnes } from '../../ui/icones';

/** Ligne du Mur vers « Mon avatar » : il se prépare, il veille, ou ce qu'il a négocié. La 1re fois : ce qu'il fait. */
export function AvatarMur({ client }: { client: MatrixClient | null }) {
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!client) return;
    return ecouterAvatar(client, () => setTic((t) => t + 1));
  }, [client]);
  if (!client) return null;
  const actif = salonAvatar(client) !== null;
  const nombre = actif ? cartesAMontrer(lirePropositions(client), lireEcartees()).length : 0;
  let texte = 'Ton avatar se prépare : il cherchera et négociera pour toi';
  if (actif && !infoVue())
    texte = 'Ton avatar travaille pour toi. Vois ce qu’il sait et ce qu’il partage';
  else if (actif && nombre > 0) {
    texte = `Ton avatar a ${nombre} proposition${nombre > 1 ? 's' : ''} pour toi`;
  } else if (actif) texte = 'Ton avatar veille pour toi';
  return (
    <Link className="mur__prevenir" to={CHEMINS.avatar}>
      <IconePersonnes taille={20} />
      <span>{texte}</span>
      <IconeChevron />
    </Link>
  );
}
