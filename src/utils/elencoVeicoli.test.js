import { situazioneVeicolo, avvisiScadenze } from './elencoVeicoli';

jest.mock('../lib/firestorePrenotazioni', () => ({
  STATI_PRENOTAZIONE_NON_CONFERMATE: ['richiesta-sito', 'scaduta', 'pagamento-fallito'],
}));

const oggi = '2026-12-08';
const auto = { id: 'a', targa: 'AA000AA', categoria: 'SUV' };
const noleggio = (dati) => ({ id: 'p', targa: 'AA000AA', status: 'attiva', cliente: 'Paolo Neri', ...dati });
const stato = (veicolo, ...prenotazioni) => situazioneVeicolo(veicolo, { veicoli: [veicolo], prenotazioni, oggi });

test('auto non riportata: non e\' libera, e\' in ritardo', () => {
  const s = stato(auto, noleggio({ consegnataIl: '2026-12-01', dataInizio: '2026-12-01', dataFine: '2026-12-07' }));
  expect([s.gruppo, s.etichetta]).toEqual(['fuori', 'In ritardo']);
});

test('dal cliente, da consegnare, libera con prossima uscita, sospesa', () => {
  expect(stato(auto, noleggio({ consegnataIl: '2026-12-07', dataInizio: '2026-12-07', dataFine: '2026-12-10' })).etichetta).toBe('Dal cliente');
  expect(stato(auto, noleggio({ dataInizio: oggi, dataFine: '2026-12-10', oraInizio: '11:00' })).dettaglio).toBe('Paolo Neri · esce oggi alle 11:00');
  expect(stato(auto, noleggio({ dataInizio: '2026-12-14', dataFine: '2026-12-15' })).dettaglio).toBe('esce il 14/12/2026');
  expect(stato({ ...auto, sospeso: true, sospesoMotivo: 'in officina' }).dettaglio).toBe('in officina');
});

test('scadenze passate o entro 30 giorni', () => {
  const v = { scadenze: { assicurazione: '2026-12-01', bollo: '2027-06-01', revisione: '2026-12-21' } };
  expect(avvisiScadenze(v, oggi).map((a) => a.testo)).toEqual(['Assicurazione scaduta', 'Revisione tra 13 giorni']);
});

test('impegnata: prenotazione dal sito senza targa sull\'unica auto della categoria', () => {
  const s = stato(auto, noleggio({ targa: '', categoria: 'SUV', origine: 'sito', pagataOnline: true, dataInizio: oggi, dataFine: oggi }));
  expect([s.gruppo, s.etichetta]).toEqual(['fuori', 'Impegnata']);
});
