import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { cheminDemandeRapide } from '../../chemins';
import { PAROLE_MAX, parlerAvatar, type Compris } from '../../matrix/avatar';
import { Bandeau } from '../../ui/Bandeau';
import { BoutonSecondaire } from '../../ui/BoutonSecondaire';
import { familleErreur } from '../profil-client/branchements';

type Proprietes = { client: MatrixClient; compris: Compris | null };

/**
 * « Parle à ton avatar » (client) : il écrit ce qu'il cherche en mots simples ; l'avatar répond « J'ai compris : … » ;
 * « Oui » ouvre la demande déjà remplie, que la personne vérifie et publie elle-même.
 */
export function ParlerAvatar({ client, compris }: Proprietes) {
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
          Dis-lui ce que tu cherches, avec le quartier et ton budget
        </label>
        <textarea
          id="parole-avatar"
          className="avatar__zone-texte"
          value={phrase}
          maxLength={PAROLE_MAX}
          rows={3}
          placeholder="Il me faut un plombier à Akanda demain, 10 000 F maximum"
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
            {montre.service && (
              <button
                type="button"
                className="avatar__oui"
                onClick={() =>
                  navigate(
                    cheminDemandeRapide(montre.service ?? '', '', montre.zone, montre.budget),
                  )
                }
              >
                Oui, prépare ma demande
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
