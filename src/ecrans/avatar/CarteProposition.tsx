import type { Choix } from '../../matrix/accord-avatar';
import type { Proposition } from '../../matrix/avatar';
import { decrireEtape, decrireInfo, type InfoNegociation } from '../../logique/negociation-a2a';
import { formaterPrix } from '../../logique/profil';
import { ilYa } from '../mur/navigation-mur';

export const RELANCES_MAX = 2;

type Proprietes = {
  p: Proposition;
  infos: InfoNegociation[];
  maintenant: number;
  /** Choix en cours d'envoi pour cette carte (boutons occupés). */
  enCours: Choix | null;
  /** « Relancer » touché : l'avatar renégocie, la carte attend la nouvelle proposition. */
  relancee: boolean;
  onChoix: (p: Proposition, choix: Choix) => void;
  onNon: (p: Proposition) => void;
};

/** Une proposition de l'avatar : le prix en grand, son message, la négociation à déplier, les choix. */
export function CarteProposition({
  p,
  infos,
  maintenant,
  enCours,
  relancee,
  onChoix,
  onNon,
}: Proprietes) {
  const negociee = p.negociation !== null;
  const conclue = p.negociation?.etat === 'conclue';
  const occupe = enCours !== null;
  return (
    <li className="avatar__carte">
      {negociee && (
        <p className="avatar__prix">{conclue ? `${formaterPrix(p.prix)} F` : 'Pas d’accord'}</p>
      )}
      <p className="avatar__texte">{p.texte}</p>
      <p className="avatar__quand">{ilYa(p.quand, maintenant)}</p>
      {infos.map((i) => (
        <p key={`${i.sorte}-${i.pseudo}`} className="avatar__info">
          {decrireInfo(i)}
        </p>
      ))}
      {p.negociation && (
        <details className="avatar__detail">
          <summary>Voir la négociation</summary>
          <ol>
            {p.negociation.etapes.map((e, n) => (
              // Les étapes ne bougent jamais : leur rang suffit comme clé.
              <li key={n}>{decrireEtape(e, p.pour)}</li>
            ))}
          </ol>
        </details>
      )}
      {relancee ? (
        <p className="avatar__attente" role="status">
          Ton avatar renégocie… Sa réponse arrive dans une minute environ.
        </p>
      ) : (
        <div className="avatar__actions">
          {!negociee && (
            <button
              type="button"
              className="avatar__oui"
              disabled={occupe}
              onClick={() => onChoix(p, 'continuer')}
            >
              {p.pour === 'client' ? 'Oui, je le contacte' : 'Oui, je regarde'}
            </button>
          )}
          {conclue && (
            <button
              type="button"
              className="avatar__oui"
              disabled={occupe}
              onClick={() => onChoix(p, 'continuer')}
            >
              {enCours === 'continuer' ? 'C’est parti…' : 'Continuer'}
            </button>
          )}
          {conclue && p.tour < RELANCES_MAX && (
            <button
              type="button"
              className="avatar__autre"
              disabled={occupe}
              onClick={() => onChoix(p, 'relancer')}
            >
              Relancer
            </button>
          )}
          {negociee && (
            <button
              type="button"
              className={conclue ? 'avatar__autre' : 'avatar__oui'}
              disabled={occupe}
              onClick={() => onChoix(p, 'discuter')}
            >
              {enCours === 'discuter' ? 'J’ouvre la bulle…' : 'Discuter moi-même'}
            </button>
          )}
          <button type="button" className="avatar__non" disabled={occupe} onClick={() => onNon(p)}>
            {negociee ? 'Non merci' : 'Non'}
          </button>
        </div>
      )}
    </li>
  );
}
