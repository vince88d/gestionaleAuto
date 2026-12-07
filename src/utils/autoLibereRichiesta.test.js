import { autoLibereRichiesta } from './autoLibereRichiesta';

const richiesta = { id: 'r1', categoria: 'SUV', dataInizio: '2099-01-10', dataFine: '2099-01-12' };
const veicoli = [{ targa: 'AA111AA', categoria: 'SUV' }, { targa: 'BB222BB', categoria: 'SUV' }];
const domani = { toMillis: () => Date.now() + 86400e3 };
const hold = (prenotazioneId) => ({ prenotazioneId, categoria: 'SUV', dataInizio: '2099-01-10', dataFine: '2099-01-12', scadeIl: domani });
const senzaTarga = { id: 'p2', status: 'attiva', origine: 'sito', categoria: 'SUV', targa: '', dataInizio: '2099-01-11', dataFine: '2099-01-13' };

test('l\'hold della richiesta stessa non le toglie il posto', () => {
  expect(autoLibereRichiesta(richiesta, veicoli, [richiesta], [hold('r1')]).quante).toBe(2);
});

test('contano le prenotazioni senza targa e le altre richieste in attesa', () => {
  expect(autoLibereRichiesta(richiesta, veicoli, [senzaTarga], []).quante).toBe(1);
  expect(autoLibereRichiesta(richiesta, veicoli, [senzaTarga], [hold('r1'), hold('r9')]).quante).toBe(0);
  expect(autoLibereRichiesta(richiesta, veicoli.slice(0, 1), [senzaTarga], []).quante).toBe(0);
});
