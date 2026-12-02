import { useState } from 'react';
import type { FormEvent } from 'react';
import type { MatrixClient } from 'matrix-js-sdk';
import { ecrireFiche, estLimite, type FicheAvatar } from '../../matrix/avatar';
import { Bandeau } from '../../ui/Bandeau';
import { BandeauSucces } from '../../ui/BandeauSucces';
import { BoutonSecondaire } from '../../ui/BoutonSecondaire';
import { CaseACocher } from '../../ui/CaseACocher';
import { Champ } from '../../ui/Champ';
import { familleErreur } from '../profil-client/branchements';

/** « 12 000 » → 12000 ; vide → null ; sinon un message pour l'utilisateur. */
function lireLimite(saisie: string): { ok: true; limite: number | null } | { ok: false } {
  if (saisie.trim() === '') return { ok: true, limite: null };
  const n = Number(saisie);
  return estLimite(n) ? { ok: true, limite: n } : { ok: false };
}

/** « Ce que ton avatar sait de toi » : profil, limite de prix, pause. */
export function FicheVue({ client, fiche }: { client: MatrixClient; fiche: FicheAvatar }) {
  // Dernière fiche envoyée d'ici : elle passe devant celle du serveur tant que la synchro ne l'a pas rendue.
  const [ecrite, setEcrite] = useState<FicheAvatar | null>(null);
  const base = ecrite ?? fiche;
  const [saisie, setSaisie] = useState(() => (fiche.limite ? String(fiche.limite) : ''));
  const [erreur, setErreur] = useState<string | null>(null);
  const [bandeau, setBandeau] = useState<string | null>(null);
  const [succes, setSucces] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const prestataire = base.role === 'prestataire';

  async function enregistrer(changement: Partial<FicheAvatar>, message: string) {
    const avant = ecrite;
    const suivante = { ...base, ...changement };
    setEcrite(suivante);
    setEnvoi(true);
    setBandeau(null);
    setSucces(null);
    try {
      await ecrireFiche(client, suivante);
      setSucces(message);
    } catch (e) {
      setEcrite(avant);
      setBandeau(
        familleErreur(e) === 'reseau'
          ? 'Pas de réseau. Réessaie dans un instant.'
          : 'Ça n’a pas marché. Réessaie.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  function enregistrerLimite(e: FormEvent) {
    e.preventDefault();
    const lu = lireLimite(saisie);
    if (!lu.ok) {
      setErreur('Un montant en francs, sans espace (par exemple 8000).');
      return;
    }
    void enregistrer({ limite: lu.limite }, 'Ton avatar a retenu ta limite.');
  }

  return (
    <section className="avatar__fiche" aria-label="Ce que ton avatar sait de toi">
      <h2 className="avatar__sous-titre">Ce que ton avatar sait de toi</h2>
      <p className="avatar__qui">
        {prestataire ? 'Prestataire' : 'Client'} · {base.pseudo} · {base.zone}
      </p>
      <form className="avatar__limite" onSubmit={enregistrerLimite} noValidate>
        <Champ
          libelle={prestataire ? 'Ton prix le plus bas (F)' : 'Ton budget le plus haut (F)'}
          valeur={saisie}
          onChange={(v) => {
            setSaisie(v.replace(/\D/g, '').slice(0, 9));
            setErreur(null);
          }}
          aide={
            prestataire
              ? 'Ton avatar ne descendra jamais en dessous. Vide : ton tarif. L’autre ne voit pas ce chiffre, mais s’il voit ton avatar s’arrêter, il peut s’en douter.'
              : 'Ton avatar ne montera jamais au-dessus. Vide : le budget de ta demande. L’autre ne voit pas ce chiffre, mais s’il voit ton avatar s’arrêter, il peut s’en douter.'
          }
          erreur={erreur ?? undefined}
          inputMode="numeric"
          maxLength={9}
        />
        <BoutonSecondaire type="submit" disabled={envoi}>
          Enregistrer
        </BoutonSecondaire>
      </form>
      <CaseACocher
        libelle="Mon avatar travaille pour moi"
        cochee={!base.enPause}
        onChange={(cochee) =>
          void enregistrer(
            { enPause: !cochee },
            cochee ? 'Ton avatar se remet au travail.' : 'Ton avatar est en pause.',
          )
        }
      />
      {bandeau && <Bandeau message={bandeau} />}
      {succes && <BandeauSucces message={succes} />}
    </section>
  );
}
