import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { MatrixClient, MatrixEvent } from 'matrix-js-sdk';
import { CHEMINS, cheminDemandeRapide } from '../src/chemins';
import { ParlerAvatar } from '../src/ecrans/avatar/ParlerAvatar';
import { ID_AVATAR, lireCompris, parlerAvatar, type Compris } from '../src/matrix/avatar';

vi.mock('../src/matrix/avatar', async (original) => ({
  ...(await original<typeof import('../src/matrix/avatar')>()),
  parlerAvatar: vi.fn(),
}));

const COMPRIS: Compris = {
  id: '$compris',
  parole: '$parole',
  quand: 2,
  texte: 'J’ai compris : Plombier à Akanda, budget 10 000 F. Je prépare ta demande ?',
  service: 'Plombier',
  zone: 'Akanda',
  budget: 10000,
  role: 'client',
};

function Lieu() {
  const l = useLocation();
  return <p data-testid="lieu">{l.pathname + l.search}</p>;
}

function afficher(compris: Compris | null) {
  render(
    <MemoryRouter initialEntries={[CHEMINS.avatar]}>
      <Lieu />
      <Routes>
        <Route
          path={CHEMINS.avatar}
          element={<ParlerAvatar client={{} as MatrixClient} compris={compris} />}
        />
        <Route path={CHEMINS.profilClient} element={<p>page demande</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('« Parle à ton avatar »', () => {
  beforeEach(() => vi.mocked(parlerAvatar).mockReset().mockResolvedValue('$parole'));

  it('envoie la phrase, puis attend la réponse de l’avatar', async () => {
    afficher(null);
    fireEvent.change(screen.getByLabelText(/Dis-lui ce que tu cherches/), {
      target: { value: 'Un plombier à Akanda, 10 000 F' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer à mon avatar' }));
    await waitFor(() =>
      expect(parlerAvatar).toHaveBeenCalledWith(
        expect.anything(),
        'Un plombier à Akanda, 10 000 F',
      ),
    );
    expect(await screen.findByText(/Ton avatar réfléchit/)).toBeInTheDocument();
    expect(screen.getByText(/N’écris ni ton nom ni ton numéro/)).toBeInTheDocument();
  });

  it('« Oui, prépare ma demande » ouvre la demande déjà remplie', () => {
    afficher(COMPRIS);
    fireEvent.click(screen.getByRole('button', { name: 'Oui, prépare ma demande' }));
    expect(screen.getByText('page demande')).toBeInTheDocument();
    expect(screen.getByTestId('lieu').textContent).toBe(
      cheminDemandeRapide('Plombier', '', 'Akanda', 10000),
    );
  });

  it('pas compris : juste le message, pas de bouton « Oui »', () => {
    afficher({
      ...COMPRIS,
      service: null,
      zone: null,
      budget: null,
      texte: 'Je n’ai pas bien compris.',
    });
    expect(screen.getByText('Je n’ai pas bien compris.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Oui, prépare ma demande' }),
    ).not.toBeInTheDocument();
  });

  it('le lien porte le quartier et le budget', () => {
    expect(cheminDemandeRapide('Plombier', '', 'Akanda', 10000)).toBe(
      '/profil/client?service=Plombier&texte=&zone=Akanda&budget=10000',
    );
  });
});

describe('lecture de la réponse de l’avatar', () => {
  function ev(sender: string, compris: Record<string, unknown>) {
    return {
      getId: () => '$c',
      getSender: () => sender,
      isRedacted: () => false,
      getTs: () => 5,
      getContent: () => ({ body: 'J’ai compris : Plombier.', 'io.sia.compris': compris }),
    } as unknown as MatrixEvent;
  }
  const BON = { version: 1, parole: '$parole', service: 'Plombier', zone: 'Akanda', budget: 10000 };

  it('venue du compte avatar seulement', () => {
    expect(lireCompris(ev(ID_AVATAR, BON))).toMatchObject({ service: 'Plombier', budget: 10000 });
    expect(lireCompris(ev('@escroc:s', BON))).toBeNull();
  });

  it('refuse un budget ou un service bizarres', () => {
    expect(lireCompris(ev(ID_AVATAR, { ...BON, budget: -3 }))?.budget).toBeNull();
    expect(lireCompris(ev(ID_AVATAR, { ...BON, service: 'plom‮bier' }))).toBeNull();
    expect(lireCompris(ev(ID_AVATAR, { ...BON, service: null }))?.service).toBeNull();
  });
});
