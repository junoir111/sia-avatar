import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { CHEMINS, cheminBulle, cheminFicheDemande, cheminFichePrestataire } from '../../chemins';
import { useMatrix } from '../../coquille/FournisseurMatrix';
import {
  PlusDisponible,
  contacter,
  continuerAccord,
  repondreAvatar,
  type Choix,
} from '../../matrix/accord-avatar';
import {
  activerAvatar,
  contexteDe,
  dernierCompris,
  ecouterAvatar,
  lireFiche,
  lireInfos,
  lirePropositions,
  salonAvatar,
  type FicheAvatar,
  type InfoRecue,
  type Proposition,
} from '../../matrix/avatar';
import { Bandeau } from '../../ui/Bandeau';
import { BoutonPrincipal } from '../../ui/BoutonPrincipal';
import { IconeRetour } from '../../ui/icones';
import { familleErreur } from '../profil-client/branchements';
import { etatSucces } from '../mur/navigation-mur';
import { useMoi } from '../mur/useMoi';
import { CarteProposition } from './CarteProposition';
import { cartesAMontrer, ecrireEcartees, lireEcartees, noterInfoVue } from './cartes';
import { FicheVue } from './FicheVue';
import { ParlerAvatar } from './ParlerAvatar';
import './avatar.css';

const PAS_DE_RESEAU = 'Pas de réseau. Réessaie dans un instant.';
const PROBLEME = 'Ça n’a pas marché. Réessaie.';
/** « Relancer » touché (mémoire de l'appli ouverte) : la carte attend la nouvelle proposition. */
const relancees = new Set<string>();

/** Salon avatar, fiche, propositions et nouvelles, tenus à jour. */
function useAvatar(client: MatrixClient | null): {
  actif: boolean;
  fiche: FicheAvatar | null;
  propositions: Proposition[];
  infos: InfoRecue[];
} {
  const [, setTic] = useState(0);
  useEffect(() => {
    if (!client) return;
    return ecouterAvatar(client, () => setTic((t) => t + 1));
  }, [client]);
  if (!client) return { actif: false, fiche: null, propositions: [], infos: [] };
  return {
    actif: salonAvatar(client) !== null,
    fiche: lireFiche(client),
    propositions: lirePropositions(client),
    infos: lireInfos(client),
  };
}

/** « Mon avatar » : sa fiche, puis ce qu'il a négocié, et les choix Continuer / Relancer / Discuter moi-même. */
export function MonAvatar() {
  const navigate = useNavigate();
  const { client } = useMatrix();
  const { moi } = useMoi();
  const { actif, fiche, propositions, infos } = useAvatar(client);
  const [ecartees, setEcartees] = useState(lireEcartees);
  const [activation, setActivation] = useState(false);
  const [bandeau, setBandeau] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<{ id: string; choix: Choix } | null>(null);
  const [, setRelance] = useState(0);
  // Heure de référence pour « il y a » (prise une fois à l'ouverture de l'écran).
  const [maintenant] = useState(() => Date.now());
  const ici = useRef(true);
  useEffect(
    () => () => {
      ici.current = false;
    },
    [],
  );
  // L'explication « ce qui part où » est affichée ici : le Mur cesse de la rappeler.
  useEffect(() => {
    if (actif) noterInfoVue();
  }, [actif]);

  function erreur(e: unknown): string {
    if (e instanceof PlusDisponible) return 'Cette annonce n’est plus sur le Mur.';
    return familleErreur(e) === 'reseau' ? PAS_DE_RESEAU : PROBLEME;
  }

  async function activer() {
    if (!client || activation) return;
    setActivation(true);
    setBandeau(null);
    try {
      await activerAvatar(client);
    } catch (e) {
      if (ici.current) setBandeau(erreur(e));
    } finally {
      if (ici.current) setActivation(false);
    }
  }

  function ecarter(p: Proposition) {
    const suite = new Set(ecartees).add(p.id);
    setEcartees(suite);
    ecrireEcartees(suite);
  }

  async function relancer(c: MatrixClient, p: Proposition) {
    try {
      await repondreAvatar(c, p, 'relancer');
      relancees.add(p.id);
      setRelance((n) => n + 1);
    } catch (e) {
      if (ici.current) setBandeau(erreur(e));
    }
  }

  /** Continuer (prix accepté) ou Discuter moi-même : la bulle part tout de suite, l'autre avatar est prévenu. */
  async function mettreEnRelation(c: MatrixClient, p: Proposition, choix: Choix) {
    if (!moi) {
      setBandeau('Ton profil se charge. Réessaie dans un instant.');
      return;
    }
    const moiPublic = { pseudo: moi.pseudo, zone: moi.zone };
    try {
      const relation =
        choix === 'continuer'
          ? await continuerAccord(c, p, moiPublic)
          : await contacter(c, p, moiPublic);
      // L'autre humain reçoit déjà l'invitation : ce mot à son avatar n'est qu'un plus.
      repondreAvatar(c, p, choix).catch(() => undefined);
      if (!ici.current) return;
      if (relation.reutilisee) navigate(cheminBulle(relation.roomId));
      else navigate(CHEMINS.mur, { state: etatSucces(`C’est envoyé à ${relation.pseudo}`) });
    } catch (e) {
      if (ici.current) setBandeau(erreur(e));
    }
  }

  async function choisir(p: Proposition, choix: Choix) {
    if (!client || enCours) return;
    if (p.negociation === null) {
      // Ancienne proposition (sans négociation) : la fiche, où l'action habituelle attend.
      navigate(
        p.pour === 'client'
          ? cheminFichePrestataire(p.dispo.eventId, '')
          : cheminFicheDemande(p.demande.eventId, ''),
      );
      return;
    }
    setEnCours({ id: p.id, choix });
    setBandeau(null);
    if (choix === 'relancer') await relancer(client, p);
    else await mettreEnRelation(client, p, choix);
    if (ici.current) setEnCours(null);
  }

  const cartes = cartesAMontrer(propositions, ecartees);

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
      {actif && client && fiche && <FicheVue client={client} fiche={fiche} />}
      {actif && client && fiche?.role === 'client' && !fiche.enPause && (
        <ParlerAvatar client={client} compris={dernierCompris(client)} />
      )}
      {actif && !fiche && <p className="avatar__phrase">Ton avatar apprend ton profil…</p>}
      {!actif ? (
        <section className="avatar__accueil">
          <p className="avatar__phrase">
            Ton avatar se met en place tout seul. Il lit le Mur pour toi, négocie avec l’avatar de
            l’autre personne, et te propose ici le meilleur accord.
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
      ) : fiche?.enPause ? (
        <p className="avatar__vide">
          Ton avatar est en pause : il ne cherche plus rien pour toi. Coche « Mon avatar travaille
          pour moi » pour le relancer.
        </p>
      ) : cartes.length === 0 ? (
        <p className="avatar__vide">
          Ton avatar veille. Il te prévient dès qu’il trouve quelque chose. Publie ta demande ou
          rends-toi disponible pour qu’il ait de quoi travailler.
          <br />
          <Link to={CHEMINS.mur}>Retour au Mur</Link>
        </p>
      ) : (
        <ul className="avatar__liste" aria-label="Ce que ton avatar a trouvé">
          {cartes.map((p) => (
            <CarteProposition
              key={p.id}
              p={p}
              infos={infos.filter((i) => i.contexte === contexteDe(p) && i.quand >= p.quand)}
              maintenant={maintenant}
              enCours={enCours?.id === p.id ? enCours.choix : null}
              relancee={relancees.has(p.id)}
              onChoix={(q, choix) => void choisir(q, choix)}
              onNon={ecarter}
            />
          ))}
        </ul>
      )}
      {actif && (
        <section className="avatar__partage" aria-label="Ce qui part où">
          <h2 className="avatar__sous-titre">Ce qui part où</h2>
          <p>
            Ta fiche (rôle, pseudo, quartier, limite, pause) reste sur le serveur de SIA, sans
            chiffrement : l’administrateur peut la voir. L’autre personne ne voit pas ta limite,
            mais si ton avatar s’arrête, elle peut s’en douter.
          </p>
          <p>
            Pour écrire ses messages, ton avatar envoie à une IA gratuite (Google Gemini, ou
            Pollinations en secours) le métier, le quartier et les prix. Jamais ton pseudo, ni celui
            de l’autre.
          </p>
          <p>
            Il ne lit jamais tes bulles. Tu peux l’arrêter quand tu veux : décoche « Mon avatar
            travaille pour moi ». En pause, plus personne ne négocie en ton nom.
          </p>
        </section>
      )}
    </main>
  );
}
