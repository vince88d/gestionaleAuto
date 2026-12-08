import { corrispondeRicerca, gruppoElenco, ordinaElenco, quandoPrenotazione } from './quandoPrenotazione';

// 2026-10-12 e' un lunedi'.
const base = { dataInizio: '2026-10-12', dataFine: '2026-10-13', oraInizio: '09:00', oraFine: '09:00', targa: 'AB123TR', status: 'attiva' };
const fuori = { ...base, dataInizio: '2026-10-11', dataFine: '2026-10-16', oraFine: '18:00', consegnataIl: '2026-10-11T09:00:00Z' };

test('ritiro oggi, domani e piu avanti', () => {
  expect(quandoPrenotazione(base, '2026-10-12', 1)).toEqual({
    tipo: 'ritiro', principale: 'Ritira oggi, 9:00', secondaria: 'Fino a mar 13/10 · 1 giorno',
  });
  expect(quandoPrenotazione(base, '2026-10-11', 1).principale).toBe('Ritira domani, 9:00');
  expect(quandoPrenotazione(base, '2026-10-01', 1).principale).toBe('Ritira lun 12/10, 9:00');
});

test('auto dal cliente: conta il rientro', () => {
  expect(quandoPrenotazione(fuori, '2026-10-12', 5)).toEqual({
    tipo: 'rientro', principale: 'Rientra ven 16/10, 18:00', secondaria: 'Fuori da dom 11/10 · 5 giorni',
  });
});

test('ritardi: rientro e ritiro passati', () => {
  expect(quandoPrenotazione(fuori, '2026-10-18', 5)).toEqual({
    tipo: 'ritardo', principale: 'In ritardo di 2 giorni', secondaria: 'Doveva tornare ven 16/10',
  });
  expect(quandoPrenotazione(base, '2026-10-13', 1)).toEqual({
    tipo: 'ritardo', principale: 'Ritiro passato da 1 giorno', secondaria: 'Doveva ritirare lun 12/10',
  });
});

test('senza ore e con un altro anno', () => {
  const p = { ...base, oraInizio: '', oraFine: '', dataInizio: '2027-01-05', dataFine: '2027-01-08' };
  expect(quandoPrenotazione(p, '2026-10-12', 0)).toEqual({
    tipo: 'ritiro', principale: 'Ritira mar 5/1/2027', secondaria: 'Fino a ven 8/1/2027',
  });
});

test('gruppi: oggi coi ritardi, auto fuori, prossimi ritiri', () => {
  expect(gruppoElenco(base, '2026-10-12')).toBe('oggi');
  expect(gruppoElenco(base, '2026-10-13')).toBe('oggi');
  expect(gruppoElenco(base, '2026-10-11')).toBe('prossimi');
  expect(gruppoElenco(fuori, '2026-10-12')).toBe('fuori');
  expect(gruppoElenco(fuori, '2026-10-16')).toBe('oggi');
  expect(gruppoElenco(fuori, '2026-10-20')).toBe('oggi');
});

test('ordine: da fare oggi (dal piu vecchio), poi fuori, poi prossimi', () => {
  const elenco = [
    { ...base, id: 'domani', dataInizio: '2026-10-13', dataFine: '2026-10-14' },
    { ...fuori, id: 'fuori' },
    { ...base, id: 'oggi-tardi', oraInizio: '18:00' },
    { ...base, id: 'oggi-presto' },
    { ...fuori, id: 'ritardo', dataInizio: '2026-10-01', dataFine: '2026-10-10' },
  ];
  expect(ordinaElenco(elenco, '2026-10-12').map((p) => p.id))
    .toEqual(['ritardo', 'oggi-presto', 'oggi-tardi', 'fuori', 'domani']);
});

test('ricerca: piu parole, e il telefono con o senza spazi', () => {
  const p = { cliente: 'Mario Rossi', veicolo: 'Fiat Panda', telefono: '333 120 4455' };
  expect(corrispondeRicerca(p, 'rossi panda')).toBe(true);
  expect(corrispondeRicerca(p, '3331204455')).toBe(true);
  expect(corrispondeRicerca(p, '333 120')).toBe(true);
  expect(corrispondeRicerca({ ...p, telefono: '+393331204455' }, '333 120 4455')).toBe(true);
  expect(corrispondeRicerca(p, '999')).toBe(false);
  expect(corrispondeRicerca({}, '')).toBe(true);
});
