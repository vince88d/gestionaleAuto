import { annullamentiDaVedere, quandoAnnullata, testiAvviso } from './avvisiAnnullamento';
import { eNonAndata, motivoMancata, avevaPagato, importoMancata, riepilogoAnnullati, dataDiRiferimento } from './archivio';

jest.mock('../lib/firestorePrenotazioni', () => ({ STATI_PRENOTAZIONE_NON_CONFERMATE: [] }));

const adesso = new Date(2026, 11, 7, 18, 0).getTime();
const il = (giorno, ora = 15) => new Date(2026, 11, giorno, ora, 20).toISOString();
const annullata = { id: 'a', status: 'annullata', annullataDa: 'cliente', annullataIl: il(7), richiestaSenzaPagamento: true, cliente: 'Paolo', categoria: 'City Car', dataInizio: '2026-12-10', oraInizio: '12:00' };

test('avviso solo per gli annullamenti del cliente, recenti e non ancora visti', () => {
  const elenco = [
    annullata,
    { ...annullata, id: 'visto', annullamentoVistoIl: il(7) },
    { ...annullata, id: 'staff', annullataDa: 'staff@x.it' },
    { ...annullata, id: 'vecchio', annullataIl: new Date(2026, 10, 20).toISOString() },
    { ...annullata, id: 'eliminato', eliminato: true },
    { ...annullata, id: 'ieri', annullataIl: { toDate: () => new Date(2026, 11, 6, 9, 0) } },
  ];
  expect(annullamentiDaVedere(elenco, adesso).map((p) => p.id)).toEqual(['a', 'ieri']);
});

test('testi: richiesta mai pagata e prenotazione rimborsata', () => {
  const euro = (n) => `${n} €`;
  const t = testiAvviso(annullata, adesso, euro);
  expect(t.titolo).toBe('Paolo ha annullato la richiesta');
  expect(t.riga).toContain('annullata oggi alle 15:20');
  expect(t.effetto).toBe('Non aveva pagato niente. L’auto è di nuovo libera.');
  const pagata = testiAvviso({ ...annullata, richiestaSenzaPagamento: false, confermataIl: il(1), rimborsato: 120 }, adesso, euro);
  expect(pagata.titolo).toBe('Paolo ha annullato la prenotazione');
  expect(pagata.effetto).toContain('Rimborsati 120 €');
  expect(quandoAnnullata(il(6, 18), adesso)).toBe('ieri alle 18:20');
});

test('non andate a buon fine: annullate, rifiutate e scadute col ritiro passato', () => {
  const oggi = '2026-12-07';
  const scaduta = { status: 'scaduta', richiestaSenzaPagamento: true, dataInizio: '2026-12-04', scadeIl: il(3) };
  expect(eNonAndata(annullata, oggi)).toBe(true);
  expect(eNonAndata({ status: 'rifiutata' }, oggi)).toBe(true);
  expect(eNonAndata(scaduta, oggi)).toBe(true);
  expect(eNonAndata({ ...scaduta, dataInizio: '2026-12-09' }, oggi)).toBe(false); // ancora tra le richieste
  expect(eNonAndata({ status: 'annullata' }, oggi)).toBe(false); // pagamento abbandonato
  expect(motivoMancata(scaduta).testo).toBe('Scaduta senza risposta');
  expect(motivoMancata({ ...scaduta, preventivo: { totale: 120 } }).testo).toBe('Preventivo non pagato');
  expect(motivoMancata({ status: 'rifiutata', rifiutataIl: il(5) }).testo).toBe('Rifiutata da voi');
  expect(dataDiRiferimento(scaduta)).toBe('2026-12-03');
  expect(importoMancata({ totale: 80, preventivo: { totale: 120 } })).toBe(120);
});

test('«pagato» conta solo chi aveva pagato davvero', () => {
  const paga = { status: 'annullata', annullataDa: 'cliente', totale: 100, pagataOnline: true, rimborsato: 100 };
  const ritiro = { status: 'annullata', annullataDa: 'cliente', totale: 80, richiestaSenzaPagamento: true };
  expect(avevaPagato(ritiro)).toBe(false);
  expect(riepilogoAnnullati([paga, ritiro])).toEqual({ numero: 2, pagato: 100, rimborsato: 100, trattenuto: 0 });
});

test('una richiesta rifiutata non è una prenotazione e non occupa auto', () => {
  const { occupantiTranne } = require('./regolePrenotazione');
  const rifiutata = { id: 'r', status: 'rifiutata', targa: 'AA111AA' };
  expect(occupantiTranne([rifiutata], 'x')).toEqual([]);
  const { isPrenotazioneVisibile } = jest.requireActual('../lib/firestorePrenotazioni');
  expect(isPrenotazioneVisibile(rifiutata)).toBe(false);
});
