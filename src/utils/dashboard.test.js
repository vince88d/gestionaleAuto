import { riepilogoDashboard, serieUltimi12Mesi, prezzoPrenotazione, veicoliLiberiNelPeriodo, ritardiNascosti, RIGHE_OGGI_CON_I_CLIENTI, perCategoria, cercaAuto } from './dashboard';

jest.mock('../lib/firestorePrenotazioni', () => ({
  STATI_PRENOTAZIONE_NON_CONFERMATE: ['richiesta-sito', 'scaduta', 'pagamento-fallito'],
}));

const OGGI = '2026-09-23';
const veicoli = [
  { id: 'v1', marca: 'Fiat', modello: 'Ducato', targa: 'AD123XY', categoria: 'Furgone',
    scadenze: { assicurazione: '2027-04-11', bollo: '2026-10-05', revisione: '2026-09-18' },
    danni: [{ descrizione: 'graffio', daRiparare: true }, { descrizione: 'vecchio', daRiparare: false }] },
  { id: 'v2', marca: 'Citroen', modello: 'C3', targa: 'EF456GH', categoria: 'City Car', scadenze: { assicurazione: '2026-10-13' } },
  { id: 'v3', marca: 'Fiat', modello: 'Panda', targa: 'GH789IJ', categoria: 'City Car' },
  { id: 'v4', marca: 'Jeep', modello: 'Renegade', targa: 'KL012MN', categoria: 'SUV' },
];
const prenotazioni = [
  { id: 'p1', targa: 'EF456GH', status: 'attiva', dataInizio: '2026-09-21', dataFine: '2026-09-23', prezzoTotale: 105 },
  { id: 'p2', targa: 'AD123XY', status: 'attiva', dataInizio: '2026-09-23', dataFine: '2026-09-26', prezzoTotale: 340 },
  { id: 'p3', targa: '', origine: 'sito', categoria: 'SUV', status: 'attiva', dataInizio: '2026-09-23', dataFine: '2026-09-25', totale: 240 },
  { id: 'p4', targa: 'GH789IJ', status: 'completata', dataInizio: '2026-08-14', dataFine: '2026-08-18', prezzoTotale: 150, daRiparare: true, descrizioneDanno: 'specchietto' },
  { id: 'p5', targa: 'GH789IJ', status: 'completata', dataInizio: '2025-08-10', dataFine: '2025-08-12', prezzoTotale: 999 },
  { id: 'p6', targa: 'GH789IJ', status: 'attiva', dataInizio: '2026-10-02', dataFine: '2026-10-04', prezzoTotale: 90 },
];

describe('riepilogoDashboard', () => {
  const r = riepilogoDashboard({ veicoli, prenotazioni, holds: [], oggi: OGGI });

  test('flotta e liberi oggi (anche la categoria piena per il sito conta)', () => {
    expect(r.flotta).toBe(4);
    // Ducato e C3 occupati per targa, la Renegade (unico SUV) e' presa dalla richiesta del sito non assegnata.
    expect(r.liberiOggi.map((v) => v.id)).toEqual(['v3']);
  });

  test('in corso, in arrivo, ritiri e riconsegne di oggi', () => {
    expect(r.inCorso.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(r.inArrivo.map((p) => p.id)).toEqual(['p6']);
    expect(r.ritiriOggi.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(r.riconsegneOggi.map((p) => p.id)).toEqual(['p1']);
  });

  test('incasso del mese conta anche le richieste del sito (campo totale)', () => {
    expect(r.incassoMese).toBe(105 + 340 + 240);
  });

  test('da assegnare, danni e scadenze in ordine di urgenza', () => {
    expect(r.daAssegnare.map((p) => p.id)).toEqual(['p3']);
    expect(r.danniDaRiparare.map((d) => [d.veicolo.id, d.descrizione, d.origine])).toEqual([
      ['v1', 'graffio', 'veicolo'],
      ['v3', 'specchietto', 'riconsegna'],
    ]);
    // Per segnarli riparati: posizione nel veicolo o prenotazione d'origine.
    expect(r.danniDaRiparare[0].indice).toBe(0);
    expect(r.danniDaRiparare[1].prenotazione.id).toBe('p4');
    expect(r.scadenze.map((s) => [s.nome, s.giorni])).toEqual([
      ['Revisione', -5], ['Bollo', 12], ['Assicurazione', 20],
    ]);
  });
});

describe('da consegnare, da ricevere e scadenze divise', () => {
  const consegnata = { consegnataIl: '2026-09-20T09:00:00Z' };
  const lista = [
    { id: 'a', targa: 'AD123XY', status: 'attiva', dataInizio: '2026-09-23', dataFine: '2026-09-25' },
    { id: 'b', targa: 'EF456GH', status: 'attiva', dataInizio: '2026-09-21', dataFine: '2026-09-28' },
    { id: 'c', targa: 'GH789IJ', status: 'attiva', dataInizio: '2026-09-23', dataFine: '2026-09-27', ...consegnata },
    { id: 'd', targa: 'KL012MN', status: 'attiva', dataInizio: '2026-09-18', dataFine: '2026-09-23', ...consegnata },
    { id: 'e', targa: 'KL012MN', status: 'attiva', dataInizio: '2026-09-10', dataFine: '2026-09-20', ...consegnata },
    { id: 'f', targa: 'AD123XY', status: 'attiva', dataInizio: '2026-09-30', dataFine: '2026-10-02' },
    { id: 'g', targa: '', origine: 'sito', categoria: 'SUV', status: 'attiva', dataInizio: '2026-09-23', dataFine: '2026-09-24' },
  ];
  const r = riepilogoDashboard({ veicoli, prenotazioni: lista, holds: [], oggi: OGGI });

  test('da consegnare: oggi o in ritardo, solo con auto assegnata e non ancora data', () => {
    expect(r.daConsegnare.map((p) => p.id)).toEqual(['b', 'a']);
  });

  test('da ricevere: consegnate che rientrano oggi o dovevano gia\' rientrare', () => {
    expect(r.daRicevere.map((p) => p.id)).toEqual(['e', 'd']);
  });

  test('un\'auto consegnata e non riportata non e\' libera, anche dopo la data di fine', () => {
    const auto = [{ id: 'x', targa: 'XX111XX' }];
    const inRitardo = [{ id: 'r', targa: 'XX111XX', status: 'attiva', dataInizio: '2026-09-10', dataFine: '2026-09-20', ...consegnata }];
    expect(riepilogoDashboard({ veicoli: auto, prenotazioni: inRitardo, oggi: OGGI }).liberiOggi).toEqual([]);
    expect(veicoliLiberiNelPeriodo(auto, OGGI, OGGI, inRitardo, [], OGGI)).toEqual([]);
    // Non ancora consegnata: la data passata non la tiene occupata.
    const maiConsegnata = [{ ...inRitardo[0], consegnataIl: undefined }];
    expect(riepilogoDashboard({ veicoli: auto, prenotazioni: maiConsegnata, oggi: OGGI }).liberiOggi).toHaveLength(1);
  });

  test('auto fuori: tutte quelle consegnate e non chiuse', () => {
    expect(r.fuori.map((p) => p.id)).toEqual(['c', 'd', 'e']);
  });

  test('scadenze divise tra gia\' passate e in arrivo', () => {
    expect(r.scadute.map((s) => s.nome)).toEqual(['Revisione']);
    expect(r.inScadenza.map((s) => s.nome)).toEqual(['Bollo', 'Assicurazione']);
  });
});

describe('serieUltimi12Mesi', () => {
  test('12 mesi fino a quello in corso, senza mescolare gli anni', () => {
    const serie = serieUltimi12Mesi(prenotazioni, OGGI);
    expect(serie).toHaveLength(12);
    expect(serie[0].chiave).toBe('2025-10');
    expect(serie[11].chiave).toBe('2026-09');
    expect(serie.find((m) => m.chiave === '2026-08')).toMatchObject({ prenotazioni: 1, incasso: 150 });
    expect(serie[11]).toMatchObject({ prenotazioni: 3, incasso: 685 });
    // Il noleggio dell'agosto 2025 e' fuori dagli ultimi 12 mesi.
    expect(serie.reduce((t, m) => t + m.incasso, 0)).toBe(150 + 685);
  });
});

describe('prezzoPrenotazione e veicoliLiberiNelPeriodo', () => {
  test('prezzo da prezzoTotale o, per il sito, da totale', () => {
    expect(prezzoPrenotazione({ prezzoTotale: '120.5' })).toBe(120.5);
    expect(prezzoPrenotazione({ prezzoTotale: '', totale: 80 })).toBe(80);
    expect(prezzoPrenotazione({})).toBe(0);
  });

  test('ricerca per periodo: esclude chi ha prenotazioni sovrapposte', () => {
    const liberi = veicoliLiberiNelPeriodo(veicoli, '2026-10-01', '2026-10-03', prenotazioni, []);
    expect(liberi.map((v) => v.id)).toEqual(['v1', 'v2', 'v4']);
  });
});

describe('auto sospese nella dashboard', () => {
  const conSospeso = veicoli.map((v) => (v.id === 'v3' ? { ...v, sospeso: true } : v));
  const r = riepilogoDashboard({ veicoli: conSospeso, prenotazioni, holds: [], oggi: OGGI });

  test('le prenotazioni ancora da onorare su un\'auto sospesa vanno riassegnate', () => {
    expect(r.suVeicoloSospeso.map((p) => p.id)).toEqual(['p6']);
  });

  test('un\'auto sospesa non e mai libera oggi', () => {
    expect(r.liberiOggi.map((v) => v.id)).toEqual([]);
  });

  test('senza sospesi non c\'e niente da riassegnare', () => {
    expect(riepilogoDashboard({ veicoli, prenotazioni, holds: [], oggi: OGGI }).suVeicoloSospeso).toEqual([]);
  });
});

describe('ritardiNascosti', () => {
  const righe = [{ r: true }, { r: true }, { r: true }, { r: true }, { r: true }, { r: true }, { r: true }, { r: false }, { r: false }];
  const inRitardo = (p) => p.r;
  it('conta solo i ritardi dopo le righe visibili', () => {
    expect(ritardiNascosti(righe, RIGHE_OGGI_CON_I_CLIENTI, inRitardo)).toBe(2);
  });
  it('zero se tutto e visibile o non ci sono ritardi nascosti', () => {
    expect(ritardiNascosti(righe.slice(0, 5), 5, inRitardo)).toBe(0);
    expect(ritardiNascosti([...righe.slice(0, 2), { r: false }, { r: false }, { r: false }, { r: false }, { r: false }, { r: false }], 5, inRitardo)).toBe(0);
  });
});

describe('scadenze messe da parte con «Non ora»', () => {
  const auto = (avviso, data = '2026-09-01') => [{
    id: 'a', targa: 'AA000AA', scadenze: { assicurazione: data }, avvisiNascosti: { assicurazione: avviso },
  }];
  const conta = (veicoli) => {
    const r = riepilogoDashboard({ veicoli, oggi: OGGI });
    return [r.scadute.length, r.messeDaParte.length];
  };

  test('per sempre, o fino a un giorno che deve ancora arrivare', () => {
    expect(conta(auto({ data: '2026-09-01', fino: '' }))).toEqual([0, 1]);
    expect(conta(auto({ data: '2026-09-01', fino: '2026-09-24' }))).toEqual([0, 1]);
  });

  test('torna il giorno scelto', () => {
    expect(conta(auto({ data: '2026-09-01', fino: OGGI }))).toEqual([1, 0]);
  });

  test('torna se la data di scadenza cambia', () => {
    expect(conta(auto({ data: '2026-09-01', fino: '' }, '2026-09-02'))).toEqual([1, 0]);
  });
});

test('auto divise per categoria, in ordine di nome', () => {
  const gruppi = perCategoria([{ id: 1, categoria: 'SUV' }, { id: 2 }, { id: 3, categoria: 'City Car' }, { id: 4, categoria: 'SUV' }]);
  expect(gruppi.map((g) => [g.nome, g.auto.map((v) => v.id)])).toEqual([['City Car', [3]], ['Senza categoria', [2]], ['SUV', [1, 4]]]);
});

test('ricerca auto per nome o targa', () => {
  const auto = [{ id: 1, marca: 'Fiat', modello: 'Panda', targa: 'AB123CD' }, { id: 2, marca: 'Ford', modello: 'Transit', targa: 'EF456GH' }];
  const trova = (testo) => cercaAuto(auto, testo).map((v) => v.id);
  expect(trova('')).toEqual([1, 2]);
  expect(trova('panda fiat')).toEqual([1]);
  expect(trova('ef 456')).toEqual([2]);
  expect(trova('clio')).toEqual([]);
});
