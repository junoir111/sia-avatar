import { describe, expect, it } from 'vitest';
import type { MatrixEvent } from 'matrix-js-sdk';
import { ID_AVATAR, lireProposition } from '../src/matrix/avatar';
import { lireInfoNegociation } from '../src/logique/negociation-a2a';

function ev(proposition: Record<string, unknown>, body = 'J’ai trouvé : 9 500 F (son tarif)') {
  return {
    getId: () => '$annonce',
    getSender: () => ID_AVATAR,
    isRedacted: () => false,
    getType: () => 'm.room.message',
    getContent: () => ({ body, 'io.sia.proposition': proposition }),
    getTs: () => 1000,
  } as unknown as MatrixEvent;
}

const ANNONCE = {
  version: 2,
  pour: 'client',
  demande: {
    event_id: '$d1',
    pseudo: 'palmier',
    service: 'Plombier',
    zone: 'Akanda',
    budget: 10000,
  },
  dispo: { event_id: '$p1', pseudo: 'baobab', metier: 'Plombier', zone: 'Akanda' },
  prix: 9500,
  base: 'annonce',
  lieu: 'le prestataire se déplace',
  tour: 0,
};

describe('annonce simple (l’autre n’a pas d’avatar au travail)', () => {
  it('se lit sans négociation : la carte propose seulement de contacter', () => {
    const p = lireProposition(ev(ANNONCE));
    expect(p).toMatchObject({ prix: 9500, negociation: null, tour: 0 });
  });

  it('une « annonce » qui prétend porter une négociation est refusée', () => {
    expect(lireProposition(ev({ ...ANNONCE, a2a: { kind: 'task' } }))).toBeNull();
  });

  it('caractères pièges refusés, comme sur le Mur (texte, pseudo, nouvelles)', () => {
    expect(lireProposition(ev(ANNONCE, 'Accord‮ F 0005'))).toBeNull();
    expect(
      lireProposition(ev({ ...ANNONCE, dispo: { ...ANNONCE.dispo, pseudo: 'bao​bab' } })),
    ).toBeNull();
    expect(
      lireInfoNegociation({
        version: 1,
        contexte: '$d|$p',
        sorte: 'discuter',
        pseudo: 'pal‮mier',
        prix: null,
      }),
    ).toBeNull();
  });
});
