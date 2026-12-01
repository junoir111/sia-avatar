import { describe, expect, it } from 'vitest';
import {
  ETAPES_MAX,
  decrireEtape,
  decrireInfo,
  lireInfoNegociation,
  lireNegociation,
} from '../src/logique/negociation-a2a';

function message(avatar: string, action: string, prix: unknown) {
  return {
    kind: 'message',
    role: 'agent',
    messageId: `m-${avatar}-${String(prix)}`,
    metadata: { avatar },
    parts: [{ kind: 'data', data: { action, prix } }],
  };
}

function tache(etat = 'completed', historique: unknown[] = HISTORIQUE) {
  return {
    kind: 'task',
    id: 'neg-1',
    contextId: '$d|$p',
    status: { state: etat },
    history: historique,
  };
}

const HISTORIQUE = [
  message('prestataire', 'offre', 12000),
  message('client', 'offre', 8500),
  message('prestataire', 'contre', 10500),
  message('client', 'accepte', 10500),
];

describe('négociation entre avatars (tâche A2A)', () => {
  it('lit une négociation conclue, étape par étape', () => {
    expect(lireNegociation(tache())).toEqual({
      id: 'neg-1',
      etat: 'conclue',
      etapes: [
        { avatar: 'prestataire', action: 'offre', prix: 12000 },
        { avatar: 'client', action: 'offre', prix: 8500 },
        { avatar: 'prestataire', action: 'contre', prix: 10500 },
        { avatar: 'client', action: 'accepte', prix: 10500 },
      ],
    });
    expect(lireNegociation(tache('failed'))?.etat).toBe('echouee');
  });

  it('refuse tout ce qui cloche', () => {
    const mauvaises = [
      null,
      { ...tache(), kind: 'message' },
      { ...tache(), id: '' },
      tache('working'),
      tache('completed', []),
      tache(
        'completed',
        Array.from({ length: ETAPES_MAX + 1 }, () => HISTORIQUE[0]),
      ),
      tache('completed', [message('escroc', 'offre', 1000)]),
      tache('completed', [message('client', 'paye', 1000)]),
      tache('completed', [message('client', 'offre', 0)]),
      tache('completed', [message('client', 'offre', 1.5)]),
      tache('completed', [message('client', 'offre', '1000')]),
      tache('completed', [{ ...message('client', 'offre', 1000), role: 'user' }]),
      tache('completed', [{ ...message('client', 'offre', 1000), parts: [] }]),
    ];
    for (const m of mauvaises) expect(lireNegociation(m)).toBeNull();
  });

  it('raconte chaque étape du point de vue de celui qui lit', () => {
    const e = { avatar: 'client', action: 'offre', prix: 8500 } as const;
    expect(decrireEtape(e, 'client')).toBe('Ton avatar propose 8 500 F');
    expect(decrireEtape(e, 'prestataire')).toBe('Son avatar propose 8 500 F');
    expect(decrireEtape({ ...e, action: 'accepte', prix: 10500 }, 'prestataire')).toBe(
      'Son avatar accepte 10 500 F',
    );
  });
});

describe('nouvelles de l’autre côté', () => {
  const ACCEPTE = {
    version: 1,
    contexte: '$d|$p',
    sorte: 'accepte',
    pseudo: 'palmier',
    prix: 10500,
  };

  it('lit « a accepté » et « préfère discuter », et les raconte à partir des données', () => {
    const i = lireInfoNegociation(ACCEPTE);
    expect(i).toEqual({ contexte: '$d|$p', sorte: 'accepte', pseudo: 'palmier', prix: 10500 });
    expect(i && decrireInfo(i)).toBe('palmier a accepté l’accord à 10 500 F.');
    const d = lireInfoNegociation({ ...ACCEPTE, sorte: 'discuter', prix: null });
    expect(d && decrireInfo(d)).toBe('palmier préfère discuter directement avec toi.');
  });

  it('refuse une nouvelle bizarre', () => {
    for (const m of [
      null,
      { ...ACCEPTE, version: 2 },
      { ...ACCEPTE, sorte: 'paye' },
      { ...ACCEPTE, prix: null },
      { ...ACCEPTE, prix: -1 },
      { ...ACCEPTE, sorte: 'discuter' },
      { ...ACCEPTE, pseudo: ' ' },
    ]) {
      expect(lireInfoNegociation(m)).toBeNull();
    }
  });
});
