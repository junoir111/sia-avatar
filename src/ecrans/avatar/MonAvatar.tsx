import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { CHEMINS, cheminFicheDemande, cheminFichePrestataire } from '../../chemins';
import { useMatrix } from '../../coquille/FournisseurMatrix';
import {
  activerAvatar,
  ecouterAvatar,
  lirePropositions,
  salonAvatar,
  type Proposition,
} from '../../matrix/avatar';
import { Bandeau } from '../../ui/Bandeau';
import { BoutonPrincipal } from '../../ui/BoutonPrincipal';
import { IconeRetour } from '../../ui/icones';
import { familleErreur } from '../profil-client/branchements';
import { ilYa } from '../mur/navigation-mur';
import './avatar.css';

const CLE_ECARTEES = 'sia.avatar.ecartees';
const ECARTEES_MAX = 200;

function lireEcartees(): Set<string> {
  try {
    const brut: unknown = JSON.parse(localStorage.getItem(CLE_ECARTEES) ?? '[]');
    return new Set(
      Array.isArray(brut) ? brut.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

function ecrireEcartees(ids: Set<string>): void {
  try {
    localStorage.setItem(CLE_ECARTEES, JSON.stringify([...ids].slice(-ECARTEES_MAX)));
  } catch {
    // Stockage indisponible : la carte reviendra au prochain lancement, sans gravité.
  }
}

/** Salon avatar et propositions, tenus à jour. */
function useAvatar(client: MatrixClient | null): { actif: boolean; propositions: Proposition[] } {
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!client) return;
    return ecouterAvatar(client, () => setTic((t) => t + 1));
  }, [client]);
  if (!client) return { actif: false, propositions: [] };
  return { actif: salonAvatar(client) !== null, propositions: lirePropositions(client) };
}

/** « Mon avatar » : l'activer, puis voir ce qu'il a trouvé et répondre Oui / Non. */
export function MonAvatar() {
  const navigate = useNavigate();
  const { client } = useMatrix();
  const { actif, propositions } = useAvatar(client);
  const [ecartees, setEcartees] = useState(lireEcartees);
  const [activation, setActivation] = useState(false);
  const [bandeau, setBandeau] = useState<string | null>(null);
  // Heure de référence pour « il y a » (prise une fois à l'ouverture de l'écran).
  const [maintenant] = useState(() => Date.now());
  const ici = useRef(true);
  useEffect(
    () => () => {
      ici.current = false;
    },
    [],
  );

  async function activer() {
    if (!client || activation) return;
    setActivation(true);
    setBandeau(null);
    try {
      await activerAvatar(client);
    } catch (e) {
      if (ici.current) {
        setBandeau(
          familleErreur(e) === 'reseau'
            ? 'Pas de réseau. Réessaie dans un instant.'
            : 'Ça n’a pas marché. Réessaie.',
        );
      }
    } finally {
      if (ici.current) setActivation(false);
    }
  }

  function ecarter(id: string) {
    const suite = new Set(ecartees).add(id);
    setEcartees(suite);
    ecrireEcartees(suite);
  }

  function accepter(p: Proposition) {
    // Oui = on ouvre la fiche concernée, où l'action habituelle attend (Demander, ou D'accord ?).
    if (p.pour === 'client') navigate(cheminFichePrestataire(p.dispo.eventId, ''));
    else navigate(cheminFicheDemande(p.demande.eventId, ''));
  }

  const visibles = propositions.filter((p) => !ecartees.has(p.id));

  return (
    <main className="ecran avatar">
      <button
        type="button"
        className="retour"
        aria-label="Retour"
        onClick={() => navigate(CHEMINS.mur)}
      >
        <IconeRetour />
      </button>
      <h1 className="avatar__titre">Mon avatar</h1>
      {bandeau && <Bandeau message={bandeau} />}
      {!actif ? (
        <section className="avatar__accueil">
          <p className="avatar__phrase">
            Ton avatar lit le Mur pour toi. Dès qu’un client ou un prestataire te correspond, il
            calcule un accord et te le propose ici. Tu n’as plus qu’à dire Oui ou Non.
          </p>
          <p className="avatar__phrase avatar__phrase--douce">
            Il ne lit jamais tes bulles. Il ne donne ni ton nom ni ton numéro. Ses propositions
            passent par le serveur de SIA, sans chiffrement.
          </p>
          <BoutonPrincipal
            chargement={activation}
            disabled={!client}
            onClick={() => void activer()}
          >
            Activer mon avatar
          </BoutonPrincipal>
        </section>
      ) : visibles.length === 0 ? (
        <p className="avatar__vide">
          Ton avatar veille. Il te prévient dès qu’il trouve quelque chose. Publie ta demande ou
          rends-toi disponible pour qu’il ait de quoi travailler.
          <br />
          <Link to={CHEMINS.mur}>Retour au Mur</Link>
        </p>
      ) : (
        <ul className="avatar__liste" aria-label="Ce que ton avatar a trouvé">
          {visibles.map((p) => (
            <li key={p.id} className="avatar__carte">
              <p className="avatar__texte">{p.texte}</p>
              <p className="avatar__quand">{ilYa(p.quand, maintenant)}</p>
              <div className="avatar__actions">
                <button type="button" className="avatar__oui" onClick={() => accepter(p)}>
                  {p.pour === 'client' ? 'Oui, je le contacte' : 'Oui, je regarde'}
                </button>
                <button type="button" className="avatar__non" onClick={() => ecarter(p.id)}>
                  Non
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
