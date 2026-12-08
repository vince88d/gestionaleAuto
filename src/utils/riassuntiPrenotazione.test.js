import { riassuntoCliente, clienteDaCompletare } from './riassuntiPrenotazione';

test('il cliente in una riga, con quello che manca prima della consegna', () => {
  expect(riassuntoCliente({ cliente: 'Mario Rossi', emailCliente: 'm@r.it' })).toBe('Mario Rossi · m@r.it');
  expect(riassuntoCliente({})).toBe('Dati del cliente non indicati');
  expect(riassuntoCliente({ status: 'attiva', cliente: 'Sara' })).toBe('Sara · codice fiscale e patente da inserire alla consegna');
  expect(clienteDaCompletare({ status: 'completata' })).toBe(false);
});
