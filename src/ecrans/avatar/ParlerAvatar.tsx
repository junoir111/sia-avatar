import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { cheminDemandeRapide, cheminProfilRapide } from '../../chemins';
import { PAROLE_MAX, parlerAvatar, type Compris } from '../../matrix/avatar';
import { Bandeau } from '../../ui/Bandeau';
import { BoutonSecondaire } from '../../ui/BoutonSecondaire';
import { familleErreur } from '../profil-client/branchements';

type Role = 'client' | 'prestataire';
type Proprietes = { client: MatrixClient; compris: Compris | null; role?: Role };

const TEXTES: Record<Role, { etiquette: string; exemple: string; oui: string }> = {
  client: {
    etiquette: 'Dis-lui ce que tu cherches, avec le quartier et ton budget',
    exemple: 'Il me faut un plombier à Akanda demain, 10 000 F maximum',
    oui: 'Oui, prépare ma demande',
  },
  prestataire: {
    etiquette: 'Dis-lui ce que tu proposes, avec ton quartier et ton prix de départ',
    exemple: 'Je suis plombier à Akanda, 8 000 F le déplacement',
    oui: 'Oui, remplis mon profil',
  },
};

/**
 * « Parle à ton avatar » : le client écrit ce qu'il cherche, le prestataire ce qu'il propose, en mots simples ;
 * l'avatar répond « J'ai compris : … » ; « Oui » ouvre la demande (ou le profil) déjà rempli, que la personne vérifie
 * et publie elle-même.
 */
export function ParlerAvatar({ client, compris, role = 'client' }: Proprietes) {
  const mots = TEXTES[role];
  const navigate = useNavigate();
  const [phrase, setPhrase] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [attendue, setAttendue] = useState<string | null>(null);
  const [ecarte, setEcarte] = useState<string | null>(null);
  const [bandeau, setBandeau] = useState<string | null>(null);
  const enAttente = attendue !== null && compris?.parole !== attendue;
  const montre = compris && compris.id !== ecarte && !enAttente ? compris : null;

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (phrase.trim() === '' || envoi) return;
    setEnvoi(true);
    setBandeau(null);
    try {
      setAttendue(await parlerAvatar(client, phrase));
      setPhrase('');
    } catch (erreur) {
      setBandeau(
        familleErreur(erreur) === 'reseau'
          ? 'Pas de réseau. Réessaie dans un instant.'
          : 'Ça n’a pas marché. Réessaie.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section className="avatar__fiche" aria-label="Parle à ton avatar">
      <h2 className="avatar__sous-titre">Parle à ton avatar</h2>
      <form className="avatar__limite" onSubmit={envoyer} noValidate>
        <label className="avatar__etiquette" htmlFor="parole-avatar">
          {mots.etiquette}
        </label>
        <textarea
          id="parole-avatar"
          className="avatar__zone-texte"
          value={phrase}
          maxLength={PAROLE_MAX}
          rows={3}
          placeholder={mots.exemple}
          onChange={(e) => setPhrase(e.target.value)}
        />
        <p className="avatar__quand">
          Ta phrase part à une IA (Google Gemini, ou Pollinations en secours). N’écris ni ton nom ni
          ton numéro.
        </p>
        <BoutonSecondaire type="submit" disabled={envoi || phrase.trim() === ''}>
          {envoi ? 'Envoi…' : 'Envoyer à mon avatar'}
        </BoutonSecondaire>
      </form>
      {bandeau && <Bandeau message={bandeau} />}
      {enAttente && (
        <p className="avatar__attente" role="status">
          Ton avatar réfléchit… Sa réponse arrive dans une minute environ.
        </p>
      )}
      {montre && (
        <div className="avatar__carte">
          <p className="avatar__texte">{montre.texte}</p>
          <div className="avatar__actions">
            {montre.service && (montre.role ?? 'client') === role && (
              <button
                type="button"
                className="avatar__oui"
                onClick={() =>
                  navigate(
                    role === 'prestataire'
                      ? cheminProfilRapide(montre.service ?? '', montre.zone, montre.budget)
                      : cheminDemandeRapide(montre.service ?? '', '', montre.zone, montre.budget),
                  )
                }
              >
                {mots.oui}
              </button>
            )}
            <button type="button" className="avatar__non" onClick={() => setEcarte(montre.id)}>
              {montre.service ? 'Non, je réécris' : 'D’accord'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
