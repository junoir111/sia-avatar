import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { MatrixEvent } from 'matrix-js-sdk';
import { CHEMINS } from '../src/chemins';
import { useMatrix } from '../src/coquille/FournisseurMatrix';
import { MonAvatar } from '../src/ecrans/avatar/MonAvatar';
import {
  PlusDisponible,
  continuerAccord,
  contacter,
  repondreAvatar,
} from '../src/matrix/accord-avatar';
import {
  ID_AVATAR,
  lireFiche,
  lireProposition,
  lirePropositions,
  salonAvatar,
  type Proposition,
} from '../src/matrix/avatar';

vi.mock('../src/coquille/FournisseurMatrix', () => ({ useMatrix: vi.fn() }));
vi.mock('../src/ecrans/mur/useMoi', () => ({
  useMoi: () => ({
    moi: { role: 'client', pseudo: 'palmier', zone: 'Akanda' },
    userId: '@c:s',
    chargement: false,
  }),
}));
vi.mock('../src/matrix/avatar', async (original) => ({
  ...(await original<typeof import('../src/matrix/avatar')>()),
  lirePropositions: vi.fn(() => []),
  salonAvatar: vi.fn(() => ({})),
  ecouterAvatar: vi.fn(() => () => undefined),
  lireFiche: vi.fn(() => null),
  lireInfos: vi.fn(() => []),
}));
vi.mock('../src/matrix/accord-avatar', async (original) => ({
  ...(await original<typeof import('../src/matrix/accord-avatar')>()),
  continuerAccord: vi.fn(),
  contacter: vi.fn(),
  repondreAvatar: vi.fn(),
}));

function etape(avatar: string, action: string, prix: number) {
  return {
    kind: 'message',
    role: 'agent',
    metadata: { avatar },
    parts: [{ kind: 'data', data: { action, prix } }],
  };
}

type Options = { id?: string; ts?: number; prix?: number; etat?: string; tour?: number };

function proposition(o: Options = {}): MatrixEvent {
  const prix = o.prix ?? 10500;
  const debut = [etape('prestataire', 'offre', 15000), etape('client', 'offre', 8500)];
  const history = o.etat === 'failed' ? debut : [...debut, etape('client', 'accepte', prix)];
  const contenu = {
    body: `Ton avatar a négocié : ${prix} F`,
    'io.sia.proposition': {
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
      prix,
      base: o.etat === 'failed' ? 'echec' : 'negocie',
      lieu: 'le prestataire se déplace',
      tour: o.tour ?? 0,
      a2a: { kind: 'task', id: 'neg-1', status: { state: o.etat ?? 'completed' }, history },
    },
  };
  return {
    getId: () => o.id ?? '$prop',
    getSender: () => ID_AVATAR,
    isRedacted: () => false,
    getType: () => 'm.room.message',
    getContent: () => contenu,
    getTs: () => o.ts ?? 1000,
  } as unknown as MatrixEvent;
}

function montrer(...ps: (Proposition | null)[]) {
  vi.mocked(lirePropositions).mockReturnValue(ps.filter((p): p is Proposition => p !== null));
  render(
    <MemoryRouter initialEntries={[CHEMINS.avatar]}>
      <Routes>
        <Route path={CHEMINS.avatar} element={<MonAvatar />} />
        <Route path={CHEMINS.mur} element={<p>écran mur</p>} />
        <Route path={CHEMINS.bulle} element={<p>écran bulle</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('négociation des avatars, à l’écran', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(useMatrix).mockReturnValue({ client: { simule: true } as never, etat: 'pret' });
    vi.mocked(salonAvatar).mockReturnValue({} as never);
    vi.mocked(lireFiche).mockReturnValue(null);
    vi.mocked(continuerAccord)
      .mockReset()
      .mockResolvedValue({ roomId: '!b', reutilisee: false, pseudo: 'baobab' });
    vi.mocked(contacter)
      .mockReset()
      .mockResolvedValue({ roomId: '!b', reutilisee: true, pseudo: 'baobab' });
    vi.mocked(repondreAvatar).mockReset().mockResolvedValue(undefined);
  });

  it('lit une proposition négociée ; refuse un prix qui ne colle pas à la négociation', () => {
    expect(lireProposition(proposition())?.negociation?.etat).toBe('conclue');
    const faux = proposition();
    const contenu = faux.getContent() as { 'io.sia.proposition': { prix: number } };
    contenu['io.sia.proposition'].prix = 9000; // l'annonce dit 9 000, l'accord dit 10 500
    expect(lireProposition(faux)).toBeNull();
  });

  it('accord : le prix en grand, la négociation à déplier, les 4 choix', () => {
    montrer(lireProposition(proposition()));
    expect(screen.getByText('10 500 F')).toBeInTheDocument();
    expect(screen.getByText('Son avatar propose 15 000 F')).toBeInTheDocument();
    expect(screen.getByText('Ton avatar accepte 10 500 F')).toBeInTheDocument();
    for (const nom of ['Continuer', 'Relancer', 'Discuter moi-même', 'Non merci']) {
      expect(screen.getByRole('button', { name: nom })).toBeInTheDocument();
    }
    expect(screen.getByText(/Jamais ton pseudo/)).toBeInTheDocument();
  });

  it('« Continuer » : mise en relation, l’avatar est prévenu, retour au Mur', async () => {
    const p = lireProposition(proposition());
    montrer(p);
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByText('écran mur')).toBeInTheDocument();
    expect(continuerAccord).toHaveBeenCalledWith(expect.anything(), p, {
      pseudo: 'palmier',
      zone: 'Akanda',
    });
    expect(repondreAvatar).toHaveBeenCalledWith(expect.anything(), p, 'continuer');
  });

  it('« Discuter moi-même » : bulle déjà ouverte, on y va', async () => {
    montrer(lireProposition(proposition()));
    fireEvent.click(screen.getByRole('button', { name: 'Discuter moi-même' }));
    expect(await screen.findByText('écran bulle')).toBeInTheDocument();
    expect(repondreAvatar).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'discuter');
  });

  it('« Relancer » : l’avatar renégocie, la carte attend', async () => {
    montrer(lireProposition(proposition({ id: '$relance' })));
    fireEvent.click(screen.getByRole('button', { name: 'Relancer' }));
    expect(await screen.findByText(/Ton avatar renégocie/)).toBeInTheDocument();
    expect(repondreAvatar).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'relancer');
  });

  it('plus de « Relancer » après 2 relances', () => {
    montrer(lireProposition(proposition({ id: '$tour2', tour: 2 })));
    expect(screen.queryByRole('button', { name: 'Relancer' })).not.toBeInTheDocument();
  });

  it('pas d’accord : seulement « Discuter moi-même » et « Non merci »', () => {
    montrer(lireProposition(proposition({ id: '$echec', etat: 'failed', prix: 15000 })));
    expect(screen.getByText('Pas d’accord')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuer' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discuter moi-même' })).toBeInTheDocument();
  });

  it('une seule carte par paire : la plus récente', () => {
    const vieille = lireProposition(proposition({ id: '$vieille', ts: 1000, prix: 10500 }));
    const neuve = lireProposition(proposition({ id: '$neuve', ts: 2000, prix: 9500 }));
    montrer(neuve, vieille);
    expect(screen.getByText('9 500 F')).toBeInTheDocument();
    expect(screen.queryByText('10 500 F')).not.toBeInTheDocument();
  });

  it('annonce disparue : message clair, la carte reste', async () => {
    vi.mocked(continuerAccord).mockRejectedValue(new PlusDisponible());
    montrer(lireProposition(proposition({ id: '$disparue' })));
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    expect(await screen.findByText('Cette annonce n’est plus sur le Mur.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continuer' })).toBeEnabled());
  });
});
