import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { AvatarAutomatique } from '../src/coquille/AvatarAutomatique';
import { useMatrix } from '../src/coquille/FournisseurMatrix';
import { moiConnu, useMoi } from '../src/ecrans/mur/useMoi';
import { preparerAvatar } from '../src/matrix/avatar';
import { lireSession } from '../src/matrix/session';

vi.mock('../src/coquille/FournisseurMatrix', () => ({ useMatrix: vi.fn() }));
vi.mock('../src/matrix/session', () => ({ lireSession: vi.fn() }));
vi.mock('../src/ecrans/mur/useMoi', () => ({ useMoi: vi.fn(), moiConnu: vi.fn() }));
vi.mock('../src/matrix/avatar', () => ({ preparerAvatar: vi.fn(async () => undefined) }));

const CLIENT = { simule: true } as never;
const MOI = '@moi:sia.tail94dc60.ts.net';

function afficher() {
  render(
    <MemoryRouter initialEntries={['/mur']}>
      <AvatarAutomatique />
      <Routes>
        <Route path="/mur" element={<Link to="/avatar">aller</Link>} />
        <Route path="/avatar" element={<p>écran avatar</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('avatar activé tout seul', () => {
  beforeEach(() => {
    vi.mocked(preparerAvatar).mockClear();
    vi.mocked(useMatrix).mockReturnValue({ client: CLIENT, etat: 'pret' });
    vi.mocked(lireSession).mockReturnValue({ userId: MOI } as never);
    vi.mocked(moiConnu).mockReturnValue(undefined);
    vi.mocked(useMoi).mockReturnValue({ moi: null, userId: MOI, chargement: false });
  });

  it('rôle connu : l’avatar est préparé avec le profil', () => {
    vi.mocked(useMoi).mockReturnValue({
      moi: { role: 'client', pseudo: 'palmier', zone: 'Nzeng' },
      userId: MOI,
      chargement: false,
    });
    afficher();
    expect(preparerAvatar).toHaveBeenCalledWith(CLIENT, {
      role: 'client',
      pseudo: 'palmier',
      zone: 'Nzeng',
    });
  });

  it('pas encore de profil (rôle pas choisi) : rien', () => {
    afficher();
    expect(preparerAvatar).not.toHaveBeenCalled();
  });

  it('profil tout juste enregistré à l’inscription : vu sans attendre le serveur', () => {
    vi.mocked(moiConnu).mockReturnValue({ role: 'prestataire', pseudo: 'baobab', zone: 'Akanda' });
    afficher();
    expect(preparerAvatar).toHaveBeenCalledWith(CLIENT, {
      role: 'prestataire',
      pseudo: 'baobab',
      zone: 'Akanda',
    });
  });

  it('relancé à chaque changement d’écran (un échec est retenté)', () => {
    vi.mocked(moiConnu).mockReturnValue({ role: 'prestataire', pseudo: 'baobab', zone: 'Akanda' });
    afficher();
    fireEvent.click(screen.getByText('aller'));
    expect(screen.getByText('écran avatar')).toBeInTheDocument();
    expect(preparerAvatar).toHaveBeenCalledTimes(2);
  });

  it('pas connecté : rien', () => {
    vi.mocked(lireSession).mockReturnValue(null);
    vi.mocked(moiConnu).mockReturnValue({ role: 'prestataire', pseudo: 'baobab', zone: 'Akanda' });
    afficher();
    expect(preparerAvatar).not.toHaveBeenCalled();
  });
});
