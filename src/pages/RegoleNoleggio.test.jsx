import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import RegoleNoleggio from './RegoleNoleggio';

let invia;
const mockSalva = jest.fn(() => Promise.resolve());
jest.mock('react-toastify', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('../lib/firestoreRegole', () => ({
  ascoltaRegole: (onDati) => { invia = onDati; return () => {}; },
  salvaRegole: (...a) => mockSalva(...a),
}));

const apri = (dati = { dati: undefined, esiste: false }) => {
  render(<RegoleNoleggio onVaiA={() => {}} />);
  act(() => invia(dati));
};

beforeEach(() => mockSalva.mockClear());

test('mai scritte: avviso; si sceglie il carburante, si usa il testo suggerito e si salva', async () => {
  apri();
  expect(screen.getByText(/Non ancora scritte/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /Pieno \/ pieno/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Usa il testo suggerito' }));
  fireEvent.click(screen.getByRole('button', { name: /^Salva$/ }));
  await waitFor(() => expect(mockSalva).toHaveBeenCalled());
  const salvato = mockSalva.mock.calls[0][0];
  expect(salvato.carburante.tipo).toBe('pienoPieno');
  expect(salvato.documenti.testo).toMatch(/patente del conducente/);
});

test('«Scrivo io il testo» senza testo: non salva e mostra l\'errore', () => {
  apri();
  fireEvent.click(screen.getByRole('radio', { name: /Scrivo io il testo/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Salva$/ }));
  expect(mockSalva).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent(/Scrivi la regola/);
});

test('gli interruttori «Mostra sul sito» partono accesi e si spengono', async () => {
  apri({ dati: { carburante: { tipo: 'stessoLivello' }, documenti: { testo: 'Patente' } }, esiste: true });
  const cauzione = screen.getByRole('switch', { name: 'Mostra sul sito: cauzione' });
  expect(cauzione).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(cauzione);
  fireEvent.click(screen.getByRole('switch', { name: 'Mostra sul sito: documenti' }));
  fireEvent.click(screen.getByRole('button', { name: /^Salva$/ }));
  await waitFor(() => expect(mockSalva).toHaveBeenCalled());
  const salvato = mockSalva.mock.calls[0][0];
  expect(salvato.cauzione.mostra).toBe(false);
  expect(salvato.documenti.mostra).toBe(false);
  expect(salvato.franchigia.mostra).toBe(true);
});

test('salvate: Salva spento finche\' non cambia nulla', () => {
  apri({ dati: { carburante: { tipo: 'pienoPieno' } }, esiste: true });
  expect(screen.getByRole('button', { name: /^Salva$/ })).toBeDisabled();
});
