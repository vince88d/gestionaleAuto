import { contoPrenotazione, pagamentoPrenotazione } from './contoPrenotazione';

const sito = {
  status: 'attiva', totale: 168, totaleNoleggio: 120,
  protezione: { tipo: 'base', prezzo: 0 }, chilometri: { nome: 'Km illimitati', importo: 36 },
  optional: [{ id: 's', nome: 'Seggiolino', quantita: 1, totale: 12 }],
};

test('le voci che sommano al prezzo si mostrano con gli importi', () => {
  const c = contoPrenotazione(sito, 3);
  expect(c.tipo).toBe('listino');
  expect(c.righe.map((r) => r.importo)).toEqual([120, 0, 36, 12]);
});

test('prezzo concordato diverso dal listino: scelte senza cifre', () => {
  const c = contoPrenotazione({ ...sito, totale: 150 }, 3);
  expect(c.tipo).toBe('scelte');
  expect(c.totale).toBe(150);
  expect(c.righe.every((r) => r.importo === null && r.dettaglio === '')).toBe(true);
});

test('il preventivo accettato vale piu\' del listino', () => {
  const c = contoPrenotazione({ ...sito, totale: 150, preventivo: { voci: [{ nome: 'Noleggio', importo: 160 }, { nome: 'Sconto', importo: -10 }] } }, 3);
  expect(c.tipo).toBe('preventivo');
});

test('pagamento: solo da dati registrati', () => {
  const euro = (n) => `${n} €`;
  expect(pagamentoPrenotazione({ ...sito, paymentIntentId: 'pi' }, false, euro).titolo).toBe('Pagata online');
  expect(pagamentoPrenotazione({ ...sito, richiestaSenzaPagamento: true }, false, euro).titolo).toBe('Da pagare al ritiro');
  expect(pagamentoPrenotazione({ ...sito, richiestaSenzaPagamento: true }, true, euro)).toBeNull();
  expect(pagamentoPrenotazione({ status: 'attiva', prezzoTotale: 100 }, false, euro)).toBeNull();
  expect(pagamentoPrenotazione({ status: 'annullata', rimborsato: 90, penaleTrattenuta: 10 }, false, euro).testo).toBe('Rimborsati 90 € · Penale trattenuta 10 €');
});

test('km: la moltiplicazione si scrive solo se torna con l\'importo salvato', () => {
  const p = { totaleNoleggio: 120, prezzoTotale: 156, chilometri: { nome: 'Km illimitati', importo: 36, supplementoGiorno: 12 } };
  const km = (giorni) => contoPrenotazione(p, giorni).righe.find((r) => r.chiave === 'km').dettaglio;
  expect(km(3)).toContain('× 3 giorni');
  expect(km(5)).toBe('');
});
