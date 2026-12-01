import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';
import {
  PlusDisponible,
  contacter,
  continuerAccord,
  repondreAvatar,
} from '../src/matrix/accord-avatar';
import { salonAvatar, type Proposition } from '../src/matrix/avatar';
import { demanderA, direOui, envoyerMessage } from '../src/matrix/bulles';
import { lireStatuts, trouverDemande } from '../src/matrix/mur';

vi.mock('../src/matrix/avatar', async (original) => ({
  ...(await original<typeof import('../src/matrix/avatar')>()),
  salonAvatar: vi.fn(),
}));
vi.mock('../src/matrix/bulles', () => ({
  demanderA: vi.fn(),
  direOui: vi.fn(),
  envoyerMessage: vi.fn(),
}));
vi.mock('../src/matrix/mur', () => ({ lireStatuts: vi.fn(), trouverDemande: vi.fn() }));

const MOI = { pseudo: 'palmier', zone: 'Akanda' };
const P: Proposition = {
  id: '$prop',
  quand: 1,
  pour: 'client',
  texte: 'J’ai négocié pour toi : 10 500 F',
  prix: 10500,
  lieu: 'le prestataire se déplace',
  demande: { eventId: '$d', pseudo: 'palmier', service: 'Plombier', zone: 'Akanda' },
  dispo: { eventId: '$p', pseudo: 'baobab', metier: 'Plombier', zone: 'Akanda' },
  tour: 0,
  negociation: { id: 'neg-1', etat: 'conclue', etapes: [] },
};

function client() {
  const sendEvent = vi.fn(async () => ({ event_id: '$r' }));
  return { sendEvent, c: { sendEvent } as unknown as MatrixClient };
}

describe('réponses à l’avatar et mise en relation', () => {
  beforeEach(() => {
    vi.mocked(demanderA).mockReset().mockResolvedValue({ roomId: '!bulle', reutilisee: false });
    vi.mocked(direOui).mockReset().mockResolvedValue({ roomId: '!bulle', reutilisee: false });
    vi.mocked(envoyerMessage).mockReset().mockResolvedValue('$m');
    vi.mocked(lireStatuts).mockReset();
    vi.mocked(trouverDemande).mockReset();
    vi.mocked(salonAvatar).mockReturnValue({ roomId: '!avatar' } as never);
  });

  it('le choix part dans MON salon avatar, avec la proposition visée', async () => {
    const { c, sendEvent } = client();
    await repondreAvatar(c, P, 'relancer');
    expect(sendEvent).toHaveBeenCalledWith('!avatar', 'io.sia.reponse', {
      version: 1,
      proposition: '$prop',
      choix: 'relancer',
    });
  });

  it('client : le prestataire est relu sur le Mur, puis « Demander » habituel', async () => {
    const { c } = client();
    vi.mocked(lireStatuts).mockResolvedValue([
      { eventId: '$p', userId: '@p:s', pseudo: 'baobab' },
    ] as never);
    const r = await contacter(c, P, MOI);
    expect(demanderA).toHaveBeenCalledWith(c, '@p:s', MOI);
    expect(r).toEqual({ roomId: '!bulle', reutilisee: false, pseudo: 'baobab' });
  });

  it('prestataire : la demande est relue sur le Mur, puis « D’accord » habituel', async () => {
    const { c } = client();
    const demande = { pseudo: 'palmier', fin: Date.now() + 60_000 };
    vi.mocked(trouverDemande).mockResolvedValue({ demande } as never);
    await contacter(c, { ...P, pour: 'prestataire' }, MOI);
    expect(direOui).toHaveBeenCalledWith(c, demande, '$d', MOI);
  });

  it('annonce disparue ou expirée : PlusDisponible, rien n’est envoyé', async () => {
    const { c } = client();
    vi.mocked(lireStatuts).mockResolvedValue([]);
    await expect(contacter(c, P, MOI)).rejects.toBeInstanceOf(PlusDisponible);
    vi.mocked(trouverDemande).mockResolvedValue({ demande: { fin: 1 } } as never);
    await expect(contacter(c, { ...P, pour: 'prestataire' }, MOI)).rejects.toBeInstanceOf(
      PlusDisponible,
    );
    expect(demanderA).not.toHaveBeenCalled();
    expect(direOui).not.toHaveBeenCalled();
  });

  it('« Continuer » : le prix convenu en première ligne ; son échec ne casse rien', async () => {
    const { c } = client();
    vi.mocked(lireStatuts).mockResolvedValue([
      { eventId: '$p', userId: '@p:s', pseudo: 'baobab' },
    ] as never);
    vi.mocked(envoyerMessage).mockRejectedValue(new TypeError('réseau'));
    const r = await continuerAccord(c, P, MOI);
    expect(envoyerMessage).toHaveBeenCalledWith(
      c,
      '!bulle',
      'Accord trouvé par nos avatars : 10 500 F.',
    );
    expect(r.roomId).toBe('!bulle');
  });
});
