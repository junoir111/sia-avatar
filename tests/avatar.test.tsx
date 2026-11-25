import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { MatrixEvent } from 'matrix-js-sdk';
import { CHEMINS } from '../src/chemins';
import { useMatrix } from '../src/coquille/FournisseurMatrix';
import { MonAvatar } from '../src/ecrans/avatar/MonAvatar';
import {
  ID_AVATAR,
  activerAvatar,
  lireProposition,
  lirePropositions,
  salonAvatar,
} from '../src/matrix/avatar';

vi.mock('../src/coquille/FournisseurMatrix', () => ({ useMatrix: vi.fn() }));
vi.mock('../src/matrix/avatar', async (original) => ({
  ...(await original<typeof import('../src/matrix/avatar')>()),
  activerAvatar: vi.fn(),
  lirePropositions: vi.fn(() => []),
  salonAvatar: vi.fn(() => null),
  ecouterAvatar: vi.fn(() => () => undefined),
}));

const PROPOSITION = {
  version: 1,
  pour: 'client',
  demande: {
    event_id: '$d1',
    pseudo: 'palmier',
    service: 'Plombier',
    zone: 'Akanda',
    budget: 10000,
  },
  dispo: { event_id: '$p1', pseudo: 'baobab', metier: 'Plombier', zone: 'Akanda' },
  prix: 8000,
  base: 'tarif',
  lieu: 'le prestataire se déplace',
};

function ev(sender: string, contenu: Record<string, unknown>) {
  return {
    getId: () => '$prop1',
    getSender: () => sender,
    isRedacted: () => false,
    getType: () => 'm.room.message',
    getContent: () => contenu,
    getTs: () => 1000,
  } as unknown as MatrixEvent;
}

describe('lecture des propositions', () => {
  it('lit une proposition bien formée venant du compte avatar', () => {
    const p = lireProposition(
      ev(ID_AVATAR, { body: 'Ton avatar a trouvé…', 'io.sia.proposition': PROPOSITION }),
    );
    expect(p).toMatchObject({ pour: 'client', prix: 8000, dispo: { eventId: '$p1' } });
  });

  it('ignore tout ce qui ne vient pas du compte avatar', () => {
    expect(
      lireProposition(ev('@escroc:sia', { body: 'x', 'io.sia.proposition': PROPOSITION })),
    ).toBeNull();
  });

  it('ignore une proposition mal formée (prix, identifiant, rôle)', () => {
    const mauvais = [
      { ...PROPOSITION, prix: -5 },
      { ...PROPOSITION, pour: 'admin' },
      { ...PROPOSITION, dispo: { ...PROPOSITION.dispo, event_id: 'pas-un-id' } },
    ];
    for (const p of mauvais) {
      expect(lireProposition(ev(ID_AVATAR, { body: 'x', 'io.sia.proposition': p }))).toBeNull();
    }
  });
});

function Lieu() {
  return <p data-testid="lieu">{useLocation().pathname}</p>;
}

function afficher() {
  render(
    <MemoryRouter initialEntries={[CHEMINS.avatar]}>
      <Lieu />
      <Routes>
        <Route path={CHEMINS.avatar} element={<MonAvatar />} />
        <Route path={CHEMINS.mur} element={<p>écran mur</p>} />
        <Route path={CHEMINS.fichePrestataire} element={<p>fiche prestataire</p>} />
        <Route path={CHEMINS.ficheDemande} element={<p>fiche demande</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('écran « Mon avatar »', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(useMatrix).mockReturnValue({ client: { simule: true } as never, etat: 'pret' });
    vi.mocked(salonAvatar).mockReturnValue(null);
    vi.mocked(lirePropositions).mockReturnValue([]);
    vi.mocked(activerAvatar).mockReset().mockResolvedValue('!avatar:sia');
  });

  it('pas encore activé : on explique, puis « Activer mon avatar »', async () => {
    afficher();
    expect(screen.getByText(/Il ne lit jamais tes bulles/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon avatar' }));
    await waitFor(() => expect(activerAvatar).toHaveBeenCalled());
  });

  it('une proposition : « Oui » ouvre la fiche du prestataire, « Non » la range', () => {
    vi.mocked(salonAvatar).mockReturnValue({} as never);
    const p = lireProposition(
      ev(ID_AVATAR, { body: 'Plombier à Akanda, 8 000 F', 'io.sia.proposition': PROPOSITION }),
    );
    vi.mocked(lirePropositions).mockReturnValue(p ? [p] : []);
    afficher();
    expect(screen.getByText('Plombier à Akanda, 8 000 F')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Non' }));
    expect(screen.queryByText('Plombier à Akanda, 8 000 F')).not.toBeInTheDocument();
    expect(screen.getByText(/Ton avatar veille/)).toBeInTheDocument();
  });

  it('« Oui, je le contacte » mène à la fiche du prestataire', () => {
    vi.mocked(salonAvatar).mockReturnValue({} as never);
    const p = lireProposition(
      ev(ID_AVATAR, { body: 'Proposition', 'io.sia.proposition': PROPOSITION }),
    );
    vi.mocked(lirePropositions).mockReturnValue(p ? [p] : []);
    afficher();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, je le contacte' }));
    expect(screen.getByText('fiche prestataire')).toBeInTheDocument();
  });

  it('la flèche retour ramène au Mur', () => {
    afficher();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(screen.getByText('écran mur')).toBeInTheDocument();
  });
});
