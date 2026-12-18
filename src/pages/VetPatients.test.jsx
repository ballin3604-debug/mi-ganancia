import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'biz-vet-1',
    user: { uid: 'u-1', displayName: 'Dra. Sofía' },
    sellerName: 'Dra. Sofía',
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-vet-1', name: 'Clínica Veterinaria NEYO' },
    settings: { businessName: 'Clínica Veterinaria NEYO', phone: '67840273' },
  }),
}));

vi.mock('../services/products', () => ({
  getProducts: vi.fn().mockResolvedValue([
    { id: 'prod-1', name: 'Amoxicilina 500mg', category: 'Farmacia', price: 25, stock: 12 },
  ]),
}));

vi.mock('../services/vet', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getOwners: vi.fn().mockResolvedValue([
      { id: 'owner-1', name: 'María López', phone: '67840273', address: 'Av. Banzer', notes: '' },
    ]),
    getPets: vi.fn().mockResolvedValue([
      {
        id: 'pet-1',
        ownerId: 'owner-1',
        name: 'Toby',
        species: 'perro',
        breed: 'Golden Retriever',
        sex: 'M',
        birthdate: '2023-05-10',
        weight: 28.5,
        color: 'Dorado',
        allergies: 'Penicilina',
        sterilized: true,
        notes: 'Muy tranquilo',
      },
    ]),
    getRecords: vi.fn().mockResolvedValue([
      {
        id: 'rec-1',
        petId: 'pet-1',
        visitDate: '2026-12-10',
        attentionType: 'consulta',
        weight: 28.5,
        temperature: 38.6,
        heartRate: 92,
        respiratoryRate: 24,
        reason: 'Control general y revisión dermatológica',
        diagnosis: 'Dermatitis leve por contacto',
        treatment: 'Limpieza tópica y antibiótico oral',
        vetName: 'Dra. Sofía',
        nextVisitDate: '2026-12-20',
        notes: '',
      },
    ]),
    getPrescriptions: vi.fn().mockResolvedValue([
      {
        id: 'rx-1',
        petId: 'pet-1',
        createdAt: '2026-12-10T14:00:00Z',
        items: [
          {
            name: 'Cefalexina 500mg',
            dosage: '1 tableta',
            frequency: 'Cada 12 horas',
            duration: '7 días',
            route: 'Oral',
          },
        ],
        notes: 'Completar todo el ciclo antibiótico.',
      },
    ]),
    getVaccinations: vi.fn().mockResolvedValue([
      {
        id: 'vac-1',
        petId: 'pet-1',
        category: 'vacuna',
        vaccineName: 'Séxtuple Canina',
        batchNumber: 'LOT-2026A',
        dose: '1 ml',
        dateApplied: '2026-11-01',
        nextDue: '2027-11-01',
        vetName: 'Dra. Sofía',
        notes: '',
      },
    ]),
  };
});

import VetPatients from './VetPatients';

const EMOJI_RE = /\p{Extended_Pictographic}/u;

describe('VetPatients page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders patient directory, clinical history, antibiotics/prescriptions, and vaccines without emojis', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/veterinaria/pacientes']}>
        <Routes>
          <Route path="/veterinaria/pacientes" element={<VetPatients />} />
          <Route path="/veterinaria/pacientes/:petId" element={<VetPatients />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Toby').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('Toby')[0]);

    await waitFor(() => {
      expect(screen.getByText(/Dermatitis leve por contacto/)).toBeTruthy();
    });
    expect(screen.getByText(/Penicilina/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Medicamentos y Recetas/i }));
    await waitFor(() => {
      expect(screen.getByText('Cefalexina 500mg')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Vacunas y Desparasitación/i }));
    await waitFor(() => {
      expect(screen.getByText('Séxtuple Canina')).toBeTruthy();
    });

    expect(EMOJI_RE.test(container.textContent || '')).toBe(false);
  });
});
