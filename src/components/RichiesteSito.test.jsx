import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RichiesteSito from './RichiesteSito';

const mockConferma = jest.fn(() => Promise.resolve());
const mockRifiuta = jest.fn(() => Promise.resolve());
const mockPreventivo = jest.fn(() => Promise.resolve({ link: 'http://x', scadeIl: 0, emailInviata: true }));
let mockModoKm = 'pacchetti';
jest.mock('../lib/firestoreChilometri', () => ({ useFormuleKm: () => ({ modo: mockModoKm }) }));
jest.mock('../lib/firestoreSito', () => ({ ascoltaPagamentoInSede: (cb) => { cb(true); return () => {}; } }));
jest.mock('../lib/richiesteSito', () => ({
  confermaRichiestaSito: (...a) => mockConferma(...a),
  rifiutaRichiestaSito: (...a) => mockRifiuta(...a),
  inviaPreventivoRichiesta: (...a) => mockPreventivo(...a),
  messaggioErroreRichiesta: () => 'errore',
}));

const apri = (nome = 'Mario Rossi') => fireEvent.click(screen.getByRole('button', { name: new RegExp(`richiesta di ${nome}$`) }));

const tra = (ore) => ({ toMillis: () => Date.now() + ore * 3600e3 });
const richiesta = {
  id: 'r1', cliente: 'Mario Rossi', telefono: '333 123 4567', categoria: 'SUV',
  dataInizio: '2099-10-24', oraInizio: '09:00', dataFine: '2099-10-27', oraFine: '18:00',
  protezione: { tipo: 'totale', prezzo: 72, danni: 0, furto: 300, cauzione: 500 }, optional: [{ nome: 'Seggiolino', quantita: 1, totale: 24 }],
  totaleNoleggio: 165,
  status: 'richiesta-sito', richiestaSenzaPagamento: true, scadeIl: tra(2), totaleListino: 261,
};

test('non mostra niente senza richieste', () => {
  const { container } = render(<RichiesteSito prenotazioni={[{ id: 'x', status: 'attiva' }]} oggi="2026-10-17" />);
  expect(container).toBeEmptyDOMElement();
});

test('da rispondere: una riga con le informazioni principali e il pulsante «Rispondi»', () => {
  render(<RichiesteSito prenotazioni={[richiesta]} oggi="2026-10-17" />);
  expect(screen.getByText('Mario Rossi')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /333 123 4567/ })).toHaveAttribute('href', 'tel:3331234567');
  expect(screen.getByText(/Scade tra 1 ora|Scade tra 2 ore/)).toBeInTheDocument();
  expect(screen.getByText(/SUV · 4 giorni/)).toBeInTheDocument();
  expect(screen.getByText('261 €')).toBeInTheDocument();
  expect(screen.getByText('da listino')).toBeInTheDocument();
  expect(screen.getByText('Da rispondere')).toBeInTheDocument();
  expect(screen.getByText('1 da rispondere')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Rispondi alla richiesta di Mario Rossi' })).toHaveTextContent('Rispondi');
  expect(screen.queryByText(/Seggiolino/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Conferma|Rifiuta|preventivo/i })).not.toBeInTheDocument();
});

test('Dettagli mostra il conto e le auto libere, e conferma con il prezzo scritto li\'', async () => {
  const veicoli = [{ targa: 'AA111AA', marca: 'Fiat', modello: '500X', categoria: 'SUV' }];
  render(<RichiesteSito prenotazioni={[richiesta]} veicoli={veicoli} oggi="2026-10-17" />);
  apri();
  expect(screen.getByText('Seggiolino × 1')).toBeInTheDocument();
  expect(screen.getByText('Protezione:')).toBeInTheDocument();
  expect(screen.getByText('Totale')).toBeInTheDocument();
  expect(screen.getByText('Scelto dal cliente sul sito')).toBeInTheDocument();
  expect(screen.getByText('Fiat 500X')).toBeInTheDocument();
  expect(screen.getByText('AA111AA')).toBeInTheDocument();
  expect(screen.getByText('1 auto disponibile')).toBeInTheDocument();
  const prezzo = screen.getByLabelText('Il tuo prezzo');
  expect(prezzo.value).toBe('261');
  fireEvent.change(prezzo, { target: { value: '230' } });
  expect(screen.getByText('Sconto di 31 € sul listino')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Conferma, paga al ritiro/ }));
  expect(screen.getByLabelText('Prezzo concordato').value).toBe('230');
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e avvisa il cliente' }));
  await waitFor(() => expect(mockConferma).toHaveBeenCalledWith('r1', 230));
});

test('annullando una conferma si torna ai Dettagli con il prezzo scritto', () => {
  render(<RichiesteSito prenotazioni={[richiesta]} oggi="2026-10-17" />);
  apri();
  fireEvent.change(screen.getByLabelText('Il tuo prezzo'), { target: { value: '200' } });
  fireEvent.click(screen.getByRole('button', { name: /Prepara preventivo/ }));
  expect(screen.getByText(/Nella richiesta avevi scritto 200 €/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Indietro' }));
  expect(screen.getByLabelText('Il tuo prezzo').value).toBe('200');
});

test('senza un prezzo valido non conferma', () => {
  render(<RichiesteSito prenotazioni={[richiesta]} oggi="2026-10-17" />);
  apri();
  fireEvent.change(screen.getByLabelText('Il tuo prezzo'), { target: { value: 'boh' } });
  fireEvent.click(screen.getByRole('button', { name: /Conferma, paga al ritiro/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e avvisa il cliente' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/Scrivi il prezzo/);
  expect(mockConferma).not.toHaveBeenCalled();
});

test('rifiuta dai Dettagli, dopo la conferma', async () => {
  render(<RichiesteSito prenotazioni={[richiesta]} oggi="2026-10-17" />);
  apri();
  fireEvent.click(screen.getByRole('button', { name: /Rifiuta/ }));
  expect(screen.getByText(/il cliente riceve un'email gentile/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Sì, rifiuta' }));
  await waitFor(() => expect(mockRifiuta).toHaveBeenCalledWith('r1'));
});

test('km scritti dal cliente e categoria senza tariffa: il prezzo lo scrive lo staff', () => {
  const senza = { ...richiesta, totaleNoleggio: 0, totaleListino: 0, optional: [], chilometri: { nome: '900 km dichiarati', kmDichiarati: 900, importo: 0 } };
  render(<RichiesteSito prenotazioni={[senza]} oggi="2026-10-17" />);
  expect(screen.getByText('prezzo da decidere')).toBeInTheDocument();
  apri();
  expect(screen.getByLabelText('Il tuo prezzo').value).toBe('');
  expect(screen.getByText(/non comprende i km dichiarati/)).toBeInTheDocument();
});

const illimitati = { ...richiesta, chilometri: { formulaId: 'illimitati', nome: 'Km illimitati', importo: 0 } };

test('il cliente scrive i km e sceglie «illimitati»: il prezzo dei km è da decidere', () => {
  mockModoKm = 'dichiarati';
  render(<RichiesteSito prenotazioni={[illimitati]} oggi="2026-10-17" />);
  apri();
  expect(screen.getByText('Da decidere')).toBeInTheDocument();
  expect(screen.getByText('Totale senza i km')).toBeInTheDocument();
  expect(screen.getByText(/non comprende i km illimitati/)).toBeInTheDocument();
  expect(screen.getByText('Uguale al listino senza km')).toBeInTheDocument();
  mockModoKm = 'pacchetti';
});

test('pacchetto «illimitati» a 0 €: è compreso, niente avviso', () => {
  render(<RichiesteSito prenotazioni={[illimitati]} oggi="2026-10-17" />);
  apri();
  expect(screen.queryByText('Da decidere')).not.toBeInTheDocument();
  expect(screen.getByText('Totale da listino')).toBeInTheDocument();
  expect(screen.queryByText(/non comprende i km/)).not.toBeInTheDocument();
});

test('preventivo inviato: attesa cliente, la cifra inviata e solo «Dettagli»', () => {
  const inviata = { ...richiesta, daPreventivo: true, preventivo: { totale: 230 }, note: 'arrivo tardi' };
  render(<RichiesteSito prenotazioni={[inviata]} oggi="2026-10-17" />);
  expect(screen.getByText('Attesa cliente')).toBeInTheDocument();
  expect(screen.getByText('1 in attesa del cliente')).toBeInTheDocument();
  expect(screen.getByText('230 €')).toBeInTheDocument();
  expect(screen.getByText('preventivo')).toBeInTheDocument();
  expect(screen.getByText('ha scritto una nota')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Dettagli della richiesta di Mario Rossi' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Rispondi/ })).not.toBeInTheDocument();
});

test('prima quelle da rispondere, poi in attesa, poi le scadute', () => {
  const elenco = [
    { ...richiesta, id: 's', cliente: 'Scaduta Uno', scadeIl: tra(-1) },
    { ...richiesta, id: 'a', cliente: 'Attesa Uno', scadeIl: tra(1), daPreventivo: true, preventivo: { totale: 100 } },
    { ...richiesta, id: 'r', cliente: 'Nuova Uno', scadeIl: tra(20) },
  ];
  render(<RichiesteSito prenotazioni={elenco} oggi="2026-10-17" />);
  expect(screen.getAllByRole('button', { name: /richiesta di/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
    'Rispondi alla richiesta di Nuova Uno',
    'Dettagli della richiesta di Attesa Uno',
    'Dettagli della richiesta di Scaduta Uno',
  ]);
  expect(screen.getByText('1 da rispondere · 1 in attesa · 1 scaduta')).toBeInTheDocument();
  expect(screen.getByText(/Scaduta (oggi|ieri)/)).toBeInTheDocument();
});

const componi = () => fireEvent.click(screen.getByRole('button', { name: /Prepara preventivo|Modifica preventivo/ }));

test('componi il preventivo: voci dal listino, sconto e invio', async () => {
  render(<RichiesteSito prenotazioni={[richiesta]} oggi="2026-10-17" />);
  apri();
  componi();
  expect(screen.getByLabelText('Importo: Noleggio, 4 giorni').value).toBe('165');
  expect(screen.getByText('Cauzione da lasciare al ritiro')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Aggiungi uno sconto/ }));
  fireEvent.change(screen.getByLabelText('Importo: Sconto'), { target: { value: '11' } });
  fireEvent.click(screen.getByRole('button', { name: 'Invia email con il link' }));
  await waitFor(() => expect(mockPreventivo).toHaveBeenCalledWith('r1', 250, 24, true, [
    { nome: 'Noleggio, 4 giorni', importo: 165 },
    { nome: 'Protezione Totale', importo: 72 },
    { nome: 'Seggiolino × 1', importo: 24 },
    { nome: 'Sconto', importo: -11, sconto: true },
  ], 'online'));
});

test('preventivo con i km da decidere: si invia solo dopo averli scritti', () => {
  mockModoKm = 'dichiarati';
  render(<RichiesteSito prenotazioni={[illimitati]} oggi="2026-10-17" />);
  apri();
  componi();
  const invia = screen.getByRole('button', { name: 'Invia email con il link' });
  expect(invia).toBeDisabled();
  expect(screen.getByText('Manca il prezzo: Chilometri illimitati')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Importo: Chilometri illimitati'), { target: { value: '0' } });
  expect(invia).toBeEnabled();
  mockModoKm = 'pacchetti';
});

test('nuovo preventivo: riparte dalle voci già inviate', () => {
  const inviata = { ...richiesta, daPreventivo: true, preventivo: { totale: 230, voci: [{ nome: 'Noleggio, 4 giorni', importo: 240 }, { nome: 'Sconto', importo: -10 }] } };
  render(<RichiesteSito prenotazioni={[inviata]} oggi="2026-10-17" />);
  apri();
  componi();
  expect(screen.getByLabelText('Importo: Noleggio, 4 giorni').value).toBe('240');
  expect(screen.getByLabelText('Importo: Sconto').value).toBe('10');
});

test('nuovo preventivo dopo uno con il solo totale: ricorda la cifra già inviata', () => {
  render(<RichiesteSito prenotazioni={[{ ...richiesta, daPreventivo: true, preventivo: { totale: 230 } }]} oggi="2026-10-17" />);
  apri();
  componi();
  expect(screen.getByText(/Nella richiesta avevi scritto 230 €/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Aggiungi uno sconto di 31 €' }));
  expect(screen.getByLabelText('Importo: Sconto').value).toBe('31');
});

test('«In sede»: il preventivo parte con quel modo di pagamento', async () => {
  render(<RichiesteSito prenotazioni={[richiesta]} oggi="2026-10-17" />);
  apri();
  componi();
  fireEvent.click(screen.getByRole('radio', { name: 'In sede' }));
  fireEvent.click(screen.getByRole('button', { name: 'Invia email con il link' }));
  await waitFor(() => expect(mockPreventivo).toHaveBeenLastCalledWith('r1', 261, 24, true, expect.any(Array), 'sede'));
});

test('preventivo ancora valido: si aspetta il cliente, al telefono si conferma solo quella cifra', async () => {
  const inviata = { ...richiesta, daPreventivo: true, preventivo: { totale: 230, pagamento: 'sede' } };
  render(<RichiesteSito prenotazioni={[inviata]} oggi="2026-10-17" />);
  apri();
  expect(screen.getByText('In attesa del cliente')).toBeInTheDocument();
  expect(screen.getByText(/Preventivo di 230 €, pagamento in sede/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Modifica preventivo/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Conferma, paga al ritiro/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ha accettato al telefono?' }));
  expect(screen.getByLabelText('Prezzo concordato')).toHaveAttribute('readonly');
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e avvisa il cliente' }));
  await waitFor(() => expect(mockConferma).toHaveBeenLastCalledWith('r1', 230));
});

describe('tante richieste', () => {
  const molte = Array.from({ length: 50 }, (_, i) => ({
    ...richiesta, id: `m${i}`, cliente: `Cliente ${i}`, telefono: `333 000 ${String(i).padStart(4, '0')}`, scadeIl: tra(1 + i * 0.4),
  }));
  const bottoni = () => screen.getAllByRole('button', { name: /richiesta di Cliente/ });

  test('mostra le tre più urgenti e un link per le altre', () => {
    render(<RichiesteSito prenotazioni={molte} oggi="2026-10-17" />);
    expect(bottoni()).toHaveLength(3);
    const link = screen.getByRole('button', { name: /Mostra le altre 47/ });
    expect(link).toHaveTextContent(/scadono entro 3 ore/);
    expect(screen.queryByRole('region', { name: /Altre 47 richieste/ })).not.toBeInTheDocument();
  });

  test('apre le altre in un riquadro scorrevole, le filtra e le cerca', () => {
    render(<RichiesteSito prenotazioni={molte} oggi="2026-10-17" />);
    fireEvent.click(screen.getByRole('button', { name: /Mostra le altre 47/ }));
    expect(screen.getByRole('region', { name: /Altre 47 richieste/ })).toBeInTheDocument();
    expect(bottoni()).toHaveLength(50);

    fireEvent.click(screen.getByRole('button', { name: /Scadono entro 3 ore/ }));
    expect(bottoni().length).toBeGreaterThan(3);
    expect(bottoni().length).toBeLessThan(50);

    fireEvent.click(screen.getByRole('button', { name: /^Tutte/ }));
    fireEvent.change(screen.getByLabelText('Cerca tra le altre richieste'), { target: { value: 'Cliente 30' } });
    expect(bottoni()).toHaveLength(4);
    fireEvent.change(screen.getByLabelText('Cerca tra le altre richieste'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nessuna richiesta corrisponde.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mostra meno' }));
    expect(bottoni()).toHaveLength(3);
  });

  test('anche dalle altre si aprono i Dettagli', () => {
    render(<RichiesteSito prenotazioni={molte} oggi="2026-10-17" />);
    fireEvent.click(screen.getByRole('button', { name: /Mostra le altre 47/ }));
    apri('Cliente 10');
    expect(screen.getByRole('dialog')).toHaveTextContent('Richiesta di noleggio dal sitoCliente 10');
  });
});
