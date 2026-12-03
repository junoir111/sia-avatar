import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { MatrixClient } from 'matrix-js-sdk';
import { CHEMINS, cheminProfilRapide } from '../src/chemins';
import { ParlerAvatar } from '../src/ecrans/avatar/ParlerAvatar';
import {
  LIGNE_PRIX_AVATAR,
  avecModeleProfil,
} from '../src/ecrans/profil-prestataire/modele-avatar';
import type { Compris } from '../src/matrix/avatar';
import type { SaisieProfil } from '../src/logique/profil';

vi.mock('../src/matrix/avatar', async (original) => ({
  ...(await original<typeof import('../src/matrix/avatar')>()),
  parlerAvatar: vi.fn(),
}));

const COMPRIS: Compris = {
  id: '$c',
  parole: '$p',
  quand: 2,
  texte: 'J’ai compris : tu proposes Plombier à Akanda, à partir de 8 000 F.',
  service: 'Plombier',
  zone: 'Akanda',
  budget: 8000,
  role: 'prestataire',
};

const VIDE: SaisieProfil = {
  pseudo: 'koba',
  metier: '',
  zone: '',
  recoit: false,
  deplace: false,
  services: [
    { label: '', prix: '' },
    { label: '', prix: '' },
  ],
};

function Lieu() {
  const l = useLocation();
  return <p data-testid="lieu">{l.pathname + l.search}</p>;
}

describe('« Parle à ton avatar » côté prestataire', () => {
  it('textes du prestataire et « Oui » ouvre son profil déjà rempli', () => {
    render(
      <MemoryRouter initialEntries={[CHEMINS.avatar]}>
        <Lieu />
        <Routes>
          <Route
            path={CHEMINS.avatar}
            element={
              <ParlerAvatar client={{} as MatrixClient} compris={COMPRIS} role="prestataire" />
            }
          />
          <Route path={CHEMINS.profilPrestataire} element={<p>page profil</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByLabelText(/Dis-lui ce que tu proposes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, remplis mon profil' }));
    expect(screen.getByText('page profil')).toBeInTheDocument();
    expect(screen.getByTestId('lieu').textContent).toBe(
      '/profil/prestataire?metier=Plombier&zone=Akanda&tarif=8000',
    );
  });

  it('le profil reçoit métier, quartier et une ligne « Prix de départ »', () => {
    const s = avecModeleProfil(
      VIDE,
      new URLSearchParams(cheminProfilRapide('Plombier', 'Akanda', 8000).split('?')[1]),
    );
    expect(s.metier).toBe('Plombier');
    expect(s.zone).toBe('Akanda');
    expect(s.services[0]?.label).toBe(LIGNE_PRIX_AVATAR);
    expect(s.services[0]?.prix.replace(/\D/g, '')).toBe('8000');
    expect(s.pseudo).toBe('koba');
  });

  it('sans métier rien ne change ; prix bizarre ignoré ; services pleins gardés', () => {
    expect(avecModeleProfil(VIDE, new URLSearchParams('zone=Akanda'))).toBe(VIDE);
    expect(avecModeleProfil(VIDE, new URLSearchParams('metier=Plombier&tarif=0')).services).toEqual(
      VIDE.services,
    );
    const plein = {
      ...VIDE,
      services: [1, 2, 3].map((n) => ({ label: `S${n}`, prix: `${n}000` })),
    };
    expect(
      avecModeleProfil(plein, new URLSearchParams('metier=Plombier&tarif=8000')).services,
    ).toEqual(plein.services);
  });

  it('le prix déjà présent n’est pas ajouté une 2e fois', () => {
    const avec = {
      ...VIDE,
      services: [
        { label: 'Fuite', prix: '8 000' },
        { label: '', prix: '' },
      ],
    };
    expect(
      avecModeleProfil(avec, new URLSearchParams('metier=Plombier&tarif=8000')).services,
    ).toEqual(avec.services);
  });
});

describe('réponse d’un autre rôle', () => {
  it('pas de bouton « Oui » si l’avatar a compris pour l’autre rôle', () => {
    render(
      <MemoryRouter initialEntries={[CHEMINS.avatar]}>
        <ParlerAvatar
          client={{} as MatrixClient}
          compris={{ ...COMPRIS, role: 'client' }}
          role="prestataire"
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: /^Oui/ })).not.toBeInTheDocument();
  });
});
