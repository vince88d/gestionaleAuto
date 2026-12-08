// «Regole del noleggio»: carburante e documenti da portare, scritti dallo staff,
// e la scelta di mostrare o no sul sito anche cauzione e franchigia (gli importi
// stanno in «Protezioni e cauzione»). Documento pubblico impostazioni/regole.
// Mockup: formiarent-documenti/mockup/gestionale-regole-noleggio.html
// Il sito le legge con le stesse regole (formiarent: src/lib/regole.ts).
export const MAX_TESTO_REGOLA = 400;

export const TIPI_CARBURANTE = [
  { id: 'pienoPieno', titolo: 'Pieno / pieno', sotto: 'Ritira pieno, riconsegna pieno' },
  { id: 'stessoLivello', titolo: 'Come lo trovi', sotto: 'Riconsegna con lo stesso livello' },
  { id: 'testo', titolo: 'Scrivo io il testo', sotto: 'Una regola diversa' },
];

export const DOCUMENTI_SUGGERITO = [
  'Patente di chi guida, in corso di validità',
  'Documento d’identità, in corso di validità',
  'La carta usata per il pagamento, intestata a chi guida',
].join('\n');

export const REGOLE_DI_PARTENZA = {
  carburante: { mostra: true, tipo: '', testo: '' },
  documenti: { mostra: true, testo: '' },
  cauzione: { mostra: true },
  franchigia: { mostra: true },
};

const testoPulito = (t) => String(t ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

// Dal documento (anche mancante o sporco) alle regole con i tipi giusti.
// Cauzione e franchigia sono visibili se non si dice altrimenti: erano gia' sul sito.
export function normalizzaRegole(dati) {
  const c = dati?.carburante || {};
  const d = dati?.documenti || {};
  const tipo = TIPI_CARBURANTE.some((t) => t.id === c.tipo) ? c.tipo : '';
  return {
    carburante: { mostra: c.mostra !== false, tipo, testo: testoPulito(c.testo).slice(0, MAX_TESTO_REGOLA) },
    documenti: { mostra: d.mostra !== false, testo: testoPulito(d.testo).slice(0, MAX_TESTO_REGOLA) },
    cauzione: { mostra: dati?.cauzione?.mostra !== false },
    franchigia: { mostra: dati?.franchigia?.mostra !== false },
  };
}

export const regolePerForm = (dati) => normalizzaRegole(dati);

// Quello che si salva.
export function preparaRegole(form) {
  const n = normalizzaRegole(form);
  return {
    ...n,
    carburante: { ...n.carburante, testo: n.carburante.tipo === 'testo' ? n.carburante.testo : '' },
  };
}

// Errori per campo: { 'carburante.testo': '...' }.
export function validaRegole(form) {
  const errori = {};
  const c = form?.carburante || {};
  if (c.tipo === 'testo' && !testoPulito(c.testo)) errori['carburante.testo'] = 'Scrivi la regola oppure scegli un’altra opzione.';
  if (testoPulito(c.testo).length > MAX_TESTO_REGOLA) errori['carburante.testo'] = `Al massimo ${MAX_TESTO_REGOLA} caratteri.`;
  if (testoPulito(form?.documenti?.testo).length > MAX_TESTO_REGOLA) errori['documenti.testo'] = `Al massimo ${MAX_TESTO_REGOLA} caratteri.`;
  return errori;
}

// Cosa il sito mostra davvero: una regola senza testo, o spenta, non compare.
export function regolePerSito(dati) {
  const r = normalizzaRegole(dati);
  const carburanteOk = r.carburante.mostra && (r.carburante.tipo === 'pienoPieno' || r.carburante.tipo === 'stessoLivello'
    || (r.carburante.tipo === 'testo' && r.carburante.testo !== ''));
  return {
    carburante: carburanteOk ? { tipo: r.carburante.tipo, testo: r.carburante.testo } : null,
    documenti: r.documenti.mostra && r.documenti.testo ? r.documenti.testo : null,
    cauzione: r.cauzione.mostra,
    franchigia: r.franchigia.mostra,
  };
}
