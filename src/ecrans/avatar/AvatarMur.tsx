import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { CHEMINS } from '../../chemins';
import { ecouterAvatar, lirePropositions, salonAvatar } from '../../matrix/avatar';
import { IconeChevron, IconePersonnes } from '../../ui/icones';

/** Ligne du Mur vers « Mon avatar » : l'activer, ou voir combien de propositions il a trouvées. */
export function AvatarMur({ client }: { client: MatrixClient | null }) {
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!client) return;
    return ecouterAvatar(client, () => setTic((t) => t + 1));
  }, [client]);
  if (!client) return null;
  const actif = salonAvatar(client) !== null;
  const nombre = actif ? lirePropositions(client).length : 0;
  const texte = !actif
    ? 'Active ton avatar : il cherche et négocie pour toi'
    : nombre > 0
      ? `Ton avatar a trouvé ${nombre} proposition${nombre > 1 ? 's' : ''}`
      : 'Ton avatar veille pour toi';
  return (
    <Link className="mur__prevenir" to={CHEMINS.avatar}>
      <IconePersonnes taille={20} />
      <span>{texte}</span>
      <IconeChevron />
    </Link>
  );
}
