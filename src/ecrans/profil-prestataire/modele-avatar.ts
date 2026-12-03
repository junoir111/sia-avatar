import { LIMITES, formaterPrix } from '../../logique/profil';
import type { SaisieProfil } from '../../logique/profil';

/** Nom de la ligne de prix remplie par l'avatar (la personne peut le changer). */
export const LIGNE_PRIX_AVATAR = 'Prix de départ';

/**
 * « Parle à ton avatar » (prestataire) : le métier, le quartier et le prix de départ compris par l'avatar sont posés
 * dans le formulaire. Rien n'est envoyé : la personne vérifie, puis touche SIA elle-même. Fonction pure.
 */
export function avecModeleProfil(saisie: SaisieProfil, requete: URLSearchParams): SaisieProfil {
  const metier = requete.get('metier')?.trim().slice(0, LIMITES.metier);
  if (!metier) return saisie;
  const zone = requete.get('zone')?.trim().slice(0, LIMITES.zone) || saisie.zone;
  const tarifLu = (requete.get('tarif') ?? '').replace(/\D/g, '').slice(0, 9);
  const tarif = Number(tarifLu);
  if (!tarifLu || tarif < 1 || tarif > LIMITES.prixMax) return { ...saisie, metier, zone };
  const prix = formaterPrix(tarif);
  if (saisie.services.some((l) => l.prix.replace(/\D/g, '') === String(tarif))) {
    return { ...saisie, metier, zone }; // ce prix y est déjà
  }
  const vide = saisie.services.findIndex((l) => l.label.trim() === '' && l.prix.trim() === '');
  const ligne = { label: LIGNE_PRIX_AVATAR, prix };
  const services =
    vide >= 0
      ? saisie.services.map((l, i) => (i === vide ? ligne : l))
      : saisie.services.length < LIMITES.servicesMax
        ? [...saisie.services, ligne]
        : saisie.services; // déjà 3 services : on ne remplace rien
  return { ...saisie, metier, zone, services };
}
