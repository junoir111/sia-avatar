import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';
import {
  ATTENTE_CREATION_MS,
  ID_AVATAR,
  ficheAJour,
  lireFiche,
  nettoyerFiche,
  preparerAvatar,
  salonAvatar,
  type FicheAvatar,
} from '../src/matrix/avatar';

const MOI = '@moi:sia.tail94dc60.ts.net';
const FICHE: FicheAvatar = {
  version: 1,
  role: 'prestataire',
  pseudo: 'baobab',
  zone: 'Akanda',
  limite: 8000,
  enPause: false,
};

type Etat = { getSender: () => string; getContent: () => object; getTs: () => number };

function etat(sender: string, contenu: object, ts = 1): Etat {
  return { getSender: () => sender, getContent: () => contenu, getTs: () => ts };
}

/** Salon avatar conforme (créé et marqué par moi, sur invitation, 2 membres, non chiffré). */
function salonFaux(
  o: { roomId?: string; cree?: number; fiche?: object; ficheDe?: string; avatar?: boolean } = {},
) {
  const etats: Record<string, Etat> = {
    'io.sia.avatar': etat(MOI, { version: 1 }),
    'm.room.create': etat(MOI, {}, o.cree ?? 1),
  };
  if (o.fiche) etats['io.sia.avatar.fiche'] = etat(o.ficheDe ?? MOI, o.fiche);
  return {
    roomId: o.roomId ?? '!avatar:sia',
    getMyMembership: () => 'join',
    hasEncryptionStateEvent: () => false,
    getCreator: () => MOI,
    getJoinRule: () => 'invite',
    getHistoryVisibility: () => 'shared',
    getJoinedMembers: () =>
      o.avatar === false ? [{ userId: MOI }] : [{ userId: MOI }, { userId: ID_AVATAR }],
    getMembersWithMembership: () => [],
    loadMembersIfNeeded: vi.fn(async () => true),
    currentState: {
      getStateEvents: (type: string, cle: string) => (cle === '' ? (etats[type] ?? null) : null),
    },
  };
}

function client(salons: ReturnType<typeof salonFaux>[]) {
  const c = {
    getUserId: () => MOI,
    getRooms: () => salons,
    createRoom: vi.fn(async () => ({ room_id: '!nouveau:sia' })),
    sendStateEvent: vi.fn(async () => ({ event_id: '$fiche' })),
    invite: vi.fn(async () => ({})),
  };
  return { c, mc: c as unknown as MatrixClient };
}

describe('fiche de l’avatar', () => {
  it('garde une fiche bien formée, limite absente = celle du Mur', () => {
    expect(nettoyerFiche(FICHE)).toEqual(FICHE);
    const sansLimite = {
      version: 1,
      role: 'prestataire',
      pseudo: 'baobab',
      zone: 'Akanda',
      enPause: false,
    };
    expect(nettoyerFiche(sansLimite)).toEqual({ ...FICHE, limite: null });
  });

  it('refuse rôle inconnu, limite bizarre, pause absente, pseudo vide', () => {
    const mauvaises = [
      { ...FICHE, role: 'admin' },
      { ...FICHE, limite: 0 },
      { ...FICHE, limite: 1.5 },
      { ...FICHE, limite: 100_000_001 },
      { ...FICHE, limite: '8000' },
      { ...FICHE, enPause: 'non' },
      { ...FICHE, pseudo: '  ' },
      { ...FICHE, version: 2 },
      null,
      'fiche',
    ];
    for (const f of mauvaises) expect(nettoyerFiche(f)).toBeNull();
  });

  it('suit le profil : rien à écrire si rien n’a changé', () => {
    expect(ficheAJour(FICHE, { role: 'prestataire', pseudo: 'baobab', zone: 'Akanda' })).toBeNull();
  });

  it('nouveau quartier : limite et pause gardées', () => {
    const pause = { ...FICHE, enPause: true };
    expect(ficheAJour(pause, { role: 'prestataire', pseudo: 'baobab', zone: 'Owendo' })).toEqual({
      ...pause,
      zone: 'Owendo',
    });
  });

  it('changement de rôle : la limite est oubliée, la pause gardée', () => {
    expect(ficheAJour(FICHE, { role: 'client', pseudo: 'baobab', zone: 'Akanda' })).toEqual({
      ...FICHE,
      role: 'client',
      limite: null,
    });
  });

  it('première fiche : au travail, sans limite', () => {
    expect(ficheAJour(null, { role: 'client', pseudo: 'palmier', zone: 'Nzeng' })).toEqual({
      version: 1,
      role: 'client',
      pseudo: 'palmier',
      zone: 'Nzeng',
      limite: null,
      enPause: false,
    });
  });

  it('ne lit que la fiche écrite par moi', () => {
    expect(lireFiche(client([salonFaux({ fiche: FICHE })]).mc)).toEqual(FICHE);
    expect(lireFiche(client([salonFaux({ fiche: FICHE, ficheDe: ID_AVATAR })]).mc)).toBeNull();
    expect(lireFiche(client([]).mc)).toBeNull();
  });

  it('deux salons avatar : le plus ancien, comme le serveur', () => {
    const recent = salonFaux({ roomId: '!recent:sia', cree: 50 });
    const ancien = salonFaux({ roomId: '!ancien:sia', cree: 10 });
    expect(salonAvatar(client([recent, ancien]).mc)?.roomId).toBe('!ancien:sia');
  });
});

describe('avatar automatique', () => {
  const PROFIL = { role: 'prestataire', pseudo: 'baobab', zone: 'Akanda' } as const;

  beforeEach(() => {
    localStorage.clear();
  });

  it('pas de salon : il est créé une seule fois, avec la fiche dedans', async () => {
    const { c, mc } = client([]);
    await preparerAvatar(mc, PROFIL, 1000);
    expect(c.createRoom).toHaveBeenCalledTimes(1);
    expect(c.createRoom).toHaveBeenCalledWith(
      expect.objectContaining({
        invite: [ID_AVATAR],
        initial_state: [
          { type: 'io.sia.avatar', state_key: '', content: { version: 1 } },
          {
            type: 'io.sia.avatar.fiche',
            state_key: '',
            content: { ...FICHE, limite: null },
          },
        ],
      }),
    );
    // Le salon n'est pas encore arrivé par la synchro : on n'en crée pas un deuxième.
    await preparerAvatar(mc, PROFIL, 1000 + ATTENTE_CREATION_MS - 1);
    expect(c.createRoom).toHaveBeenCalledTimes(1);
    // Toujours rien après 10 minutes : on réessaie.
    await preparerAvatar(mc, PROFIL, 1000 + ATTENTE_CREATION_MS);
    expect(c.createRoom).toHaveBeenCalledTimes(2);
  });

  it('deux appels au même instant : un seul salon', async () => {
    const { c, mc } = client([]);
    await Promise.all([preparerAvatar(mc, PROFIL), preparerAvatar(mc, PROFIL)]);
    expect(c.createRoom).toHaveBeenCalledTimes(1);
  });

  it('salon sans fiche (ancienne version) : la fiche est ajoutée', async () => {
    const { c, mc } = client([salonFaux()]);
    await preparerAvatar(mc, PROFIL);
    expect(c.createRoom).not.toHaveBeenCalled();
    expect(c.sendStateEvent).toHaveBeenCalledWith(
      '!avatar:sia',
      'io.sia.avatar.fiche',
      { ...FICHE, limite: null },
      '',
    );
  });

  it('l’avatar est parti de mon salon : il y est réinvité, fiche et pause gardées', async () => {
    const parti = salonFaux({ fiche: { ...FICHE, enPause: true }, avatar: false });
    const { c, mc } = client([parti]);
    await preparerAvatar(mc, PROFIL);
    expect(parti.loadMembersIfNeeded).toHaveBeenCalled();
    expect(c.invite).toHaveBeenCalledWith('!avatar:sia', ID_AVATAR);
    expect(c.createRoom).not.toHaveBeenCalled();
    expect(c.sendStateEvent).not.toHaveBeenCalled();
  });

  it('3 salons marqués déjà là (intrus dedans) : plus aucune création', async () => {
    const intrus = (n: number) => ({
      ...salonFaux({ roomId: `!s${n}:sia` }),
      getJoinedMembers: () => [{ userId: MOI }, { userId: '@intrus:sia' }],
    });
    const { c, mc } = client([intrus(1), intrus(2), intrus(3)]);
    await preparerAvatar(mc, PROFIL);
    expect(c.createRoom).not.toHaveBeenCalled();
    expect(c.invite).not.toHaveBeenCalled();
  });

  it('tout est à jour : aucun envoi', async () => {
    const { c, mc } = client([salonFaux({ fiche: FICHE })]);
    await preparerAvatar(mc, PROFIL);
    expect(c.createRoom).not.toHaveBeenCalled();
    expect(c.sendStateEvent).not.toHaveBeenCalled();
  });

  it('serveur injoignable : pas d’erreur, et on réessaie au prochain écran', async () => {
    const { c, mc } = client([]);
    c.createRoom.mockRejectedValueOnce(new TypeError('réseau'));
    await expect(preparerAvatar(mc, PROFIL)).resolves.toBeUndefined();
    await preparerAvatar(mc, PROFIL);
    expect(c.createRoom).toHaveBeenCalledTimes(2);
  });
});
