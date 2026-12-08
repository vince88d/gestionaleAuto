import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import InfoModal from './InfoModal';

// Il modale non deve generare PDF in questo test.
jest.mock('jspdf', () => jest.fn());
jest.mock('html2canvas', () => jest.fn());
jest.mock('../utils/pdfRientro', () => ({
  ...jest.requireActual('../utils/pdfRientro'),
  salvaVerbaleRientro: jest.fn(),
  stampaVerbaleRientro: jest.fn(),
}));

// Solo quello che si vede: la copia nascosta per il PDF sta fuori dalla finestra.
const finestra = () => within(screen.getByRole('dialog'));

const azioni = { onClose: jest.fn(), onModifica: jest.fn(), onElimina: jest.fn(), onConcludi: jest.fn() };

// Una prenotazione nata dal sito non ha `schedaVeicolo`: la compila lo staff
// alla consegna. Aprire le info non deve mandare in crash l'app (pagina bianca).
const prenotazioneDalSito = {
  id: 'p1', origine: 'sito', status: 'attiva', categoria: 'City Car',
  cliente: 'Mario Rossi', emailCliente: 'mario@example.it', codiceFiscale: 'RSSMRA80A01H501U',
  veicolo: 'City Car (da assegnare)', targa: '', dataInizio: '2026-10-10', dataFine: '2026-10-12',
};

test('le info di una prenotazione del sito, senza scheda veicolo, si aprono senza errori', () => {
  render(<InfoModal isOpen prenotazione={prenotazioneDalSito} {...azioni} />);
  expect(finestra().getByRole('heading', { name: 'Mario Rossi' })).toBeInTheDocument();
  expect(screen.queryByText('Accessori')).toBeNull();
});

test('una prenotazione pagata online mostra "Annulla e rimborsa" invece di "Annulla prenotazione"', () => {
  render(<InfoModal isOpen prenotazione={{ ...prenotazioneDalSito, paymentIntentId: 'pi_1' }} {...azioni} />);
  expect(screen.getByText('Annulla e rimborsa')).toBeTruthy();
  expect(screen.queryByText('Annulla prenotazione')).toBeNull();
});

test('una prenotazione creata dal gestionale (senza pagamento online) mostra "Annulla prenotazione"', () => {
  render(<InfoModal isOpen prenotazione={{ ...prenotazioneDalSito, origine: undefined }} {...azioni} />);
  expect(screen.getByText('Annulla prenotazione')).toBeTruthy();
});

test('consegne di prima con gli accessori: solo quelli presenti, non quelli spenti', () => {
  const conScheda = {
    ...prenotazioneDalSito,
    consegnataIl: '2026-10-10T09:00:00Z',
    schedaVeicolo: { accessori: { cric: true, triangolo: false, altro: '' } },
  };
  render(<InfoModal isOpen prenotazione={conScheda} {...azioni} />);
  expect(finestra().getByText('Completa')).toBeInTheDocument();
  expect(finestra().getByText('Cric')).toBeInTheDocument();
  expect(screen.queryByText(/Triangolo/)).toBeNull();
});

test('dotazione alla consegna: presenti, mancanti, chiavi e nota', () => {
  const conScheda = {
    ...prenotazioneDalSito,
    consegnataIl: '2026-10-01T09:00:00Z',
    schedaVeicolo: { kmIniziali: '1000', dotazione: { voci: ['Cric', 'Cavo di ricarica'], presenti: ['Cric'], impostata: true, chiaviConsegnate: 2, note: 'in officina' } },
  };
  render(<InfoModal isOpen prenotazione={conScheda} {...azioni} />);
  expect(finestra().getByText('Mancava: Cavo di ricarica')).toBeInTheDocument();
  expect(finestra().getByText(/in officina/)).toBeInTheDocument();
});

test('dopo la consegna il registro del controllo neopatentati si vede; senza registro no', () => {
  const consegnata = { ...prenotazioneDalSito, consegnataIl: '2026-10-26T09:00:00Z', schedaVeicolo: { kmIniziali: '1000' } };
  const registro = {
    esito: 'no', controllatoIl: '2026-10-26T09:42:00', controllatoDa: 'staff@example.com', rilascioPatente: '2025-09-02', finoAl: '2028-09-02',
    veicolo: { targa: 'KL456CD', potenzaKw: 110, kwPerTonnellata: 66.465, fonteRapporto: 'libretto', limiti: { kwPerTonnellata: 75, kwMax: 105 } },
  };
  const { unmount } = render(<InfoModal isOpen prenotazione={{ ...consegnata, controlloNeopatentati: registro }} {...azioni} />);
  expect(screen.getAllByText('Auto non adatta ai neopatentati').length).toBeGreaterThan(0);
  unmount();
  render(<InfoModal isOpen prenotazione={consegnata} {...azioni} />);
  expect(screen.queryByText(/Controllo neopatentati/)).toBeNull();
});

test('veicolo assegnato ma non consegnato: prossimo passo "Consegna l\'auto", non "Ricevi"', () => {
  const onConsegna = jest.fn();
  const assegnata = { ...prenotazioneDalSito, targa: 'AA111AA', veicolo: 'Fiat Panda' };
  render(<InfoModal isOpen prenotazione={assegnata} {...azioni} onConsegna={onConsegna} />);
  expect(screen.getByText('Alla consegna segni km, carburante, dotazione e firma')).toBeTruthy();
  screen.getByRole('button', { name: /Consegna l'auto/ }).click();
  expect(onConsegna).toHaveBeenCalledWith(assegnata);
  expect(screen.queryByRole('button', { name: /Ricevi l'auto/ })).toBeNull();
});

test('prenotazione del sito senza auto: prossimo passo "Scegli l\'auto", categoria pagata', () => {
  const onScegliAuto = jest.fn();
  render(<InfoModal isOpen prenotazione={prenotazioneDalSito} {...azioni} onConsegna={jest.fn()} onScegliAuto={onScegliAuto} />);
  expect(screen.getByText('Categoria pagata')).toBeTruthy();
  expect(screen.getAllByText('Auto da scegliere').length).toBeGreaterThan(0);
  screen.getByRole('button', { name: /Scegli l'auto/ }).click();
  expect(onScegliAuto).toHaveBeenCalledWith(prenotazioneDalSito);
  expect(screen.queryByRole('button', { name: /Consegna l'auto/ })).toBeNull();
});

test('in sola lettura (archivio) nessun prossimo passo, ne\' modifica o annullamento', () => {
  render(<InfoModal isOpen prenotazione={prenotazioneDalSito} onClose={jest.fn()} soloLettura />);
  expect(screen.queryByRole('button', { name: /Scegli l'auto|Consegna l'auto|Modifica|Annulla/ })).toBeNull();
});

test('dopo la consegna: "Ricevi l\'auto" e i km alla consegna', () => {
  const consegnata = {
    ...prenotazioneDalSito, targa: 'AA111AA', veicolo: 'Fiat Panda',
    consegnataIl: '2026-10-10T09:00:00.000Z', schedaVeicolo: { kmIniziali: '45000', carburante: 'Pieno' },
  };
  render(<InfoModal isOpen prenotazione={consegnata} {...azioni} onConsegna={jest.fn()} />);
  expect(screen.getByRole('button', { name: /Ricevi l'auto/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Consegna l'auto/ })).toBeNull();
  expect(screen.getByText('45.000')).toBeTruthy();
});

// «Email consegna» / «Email rientro»: salva il PDF, mostra il file e apre la bozza.
describe('email di riepilogo', () => {
  const rientrata = {
    ...prenotazioneDalSito, status: 'completata', emailCliente: 'mario@example.it', veicolo: 'Fiat Panda', targa: 'AA111AA',
    consegnataIl: '2026-10-10T08:00:00.000Z', schedaVeicolo: { kmIniziali: '1000', carburante: 'Pieno' },
    rientro: { dataRientro: '2026-10-12', oraRientro: '09:00', km: 1200, kmConsegna: 1000, carburante: 'Pieno', addebiti: [], totaleAddebiti: 0 },
  };

  afterEach(() => { delete window.electronAPI; });

  const apriMenuInvia = () => fireEvent.click(screen.getByRole('button', { name: /invia riepilogo/i }));

  test('«Invia riepilogo» è il pulsante principale solo se non c\'è un prossimo passo', () => {
    window.electronAPI = { salvaDocumentiPrenotazione: jest.fn(), apriBozzaEmail: jest.fn() };
    const { unmount } = render(<InfoModal isOpen prenotazione={rientrata} {...azioni} />);
    expect(screen.getByRole('button', { name: /invia riepilogo/i })).toHaveClass('vd-btn--primario');
    unmount();
    const inCorso = { ...rientrata, status: 'attiva', rientro: undefined, veicolo: 'Fiat Panda', targa: 'AA111AA' };
    render(<InfoModal isOpen prenotazione={inCorso} {...azioni} />);
    expect(screen.getByRole('button', { name: /ricevi l'auto/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /invia riepilogo/i })).not.toHaveClass('vd-btn--primario');
  });

  test('copia il testo del rientro negli appunti, senza «in allegato»', async () => {
    window.electronAPI = { salvaDocumentiPrenotazione: jest.fn(), apriBozzaEmail: jest.fn() };
    const scrivi = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: scrivi } });
    render(<InfoModal isOpen prenotazione={rientrata} {...azioni} />);
    apriMenuInvia();
    fireEvent.click(within(screen.getByRole('group', { name: /copia il testo/i })).getByRole('menuitem', { name: /rientro/i }));
    await waitFor(() => expect(scrivi).toHaveBeenCalled());
    expect(scrivi.mock.calls[0][0]).toContain('IL RIENTRO');
    expect(scrivi.mock.calls[0][0]).not.toContain('In allegato');
  });

  test('il menu Documenti: rientro non ancora avvenuto è disattivato; Esc chiude il menu', () => {
    window.electronAPI = { salvaDocumentiPrenotazione: jest.fn(), apriBozzaEmail: jest.fn() };
    render(<InfoModal isOpen prenotazione={{ ...rientrata, rientro: undefined, status: 'attiva' }} {...azioni} />);
    fireEvent.click(screen.getByRole('button', { name: /^documenti/i }));
    screen.getAllByRole('menuitem', { name: /verbale di rientro/i }).forEach((voce) => expect(voce).toBeDisabled());
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('Documenti → Stampa senza salvare: apre il verbale di rientro senza chiedere dove salvare', async () => {
    const { stampaVerbaleRientro } = require('../utils/pdfRientro');
    stampaVerbaleRientro.mockResolvedValue({ success: true });
    window.electronAPI = { salvaDocumentiPrenotazione: jest.fn(), stampaPdf: jest.fn(), apriBozzaEmail: jest.fn() };
    render(<InfoModal isOpen prenotazione={rientrata} {...azioni} />);
    fireEvent.click(screen.getByRole('button', { name: /^documenti/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Stampa senza salvare' })).getByRole('menuitem', { name: /rientro/i }));
    await waitFor(() => expect(stampaVerbaleRientro).toHaveBeenCalled());
    expect(window.electronAPI.salvaDocumentiPrenotazione).not.toHaveBeenCalled();
  });

  test('rientro: salva il PDF, poi apre la bozza con il file da mostrare', async () => {
    const { salvaVerbaleRientro } = require('../utils/pdfRientro');
    salvaVerbaleRientro.mockResolvedValue({ success: true, paths: ['/tmp/Verbale_rientro.pdf'] });
    window.electronAPI = { salvaDocumentiPrenotazione: jest.fn(), apriBozzaEmail: jest.fn().mockResolvedValue({ success: true }) };
    render(<InfoModal isOpen prenotazione={rientrata} {...azioni} />);
    apriMenuInvia();
    fireEvent.click(within(screen.getByRole('group', { name: 'Per email' })).getByRole('menuitem', { name: /rientro/i }));
    await waitFor(() => expect(window.electronAPI.apriBozzaEmail).toHaveBeenCalled());
    const dati = window.electronAPI.apriBozzaEmail.mock.calls[0][0];
    expect(dati).toMatchObject({ to: 'mario@example.it', subject: 'Verbale di rientro - Fiat Panda AA111AA', mostraFile: '/tmp/Verbale_rientro.pdf' });
    expect(dati.body).toContain('Chilometri: 1000 → 1200 (200 km percorsi)');
  });

  test('se il salvataggio del PDF e\' annullato l\'email non si apre', async () => {
    const { salvaVerbaleRientro } = require('../utils/pdfRientro');
    salvaVerbaleRientro.mockResolvedValue({ success: false, cancelled: true });
    window.electronAPI = { salvaDocumentiPrenotazione: jest.fn(), apriBozzaEmail: jest.fn() };
    render(<InfoModal isOpen prenotazione={rientrata} {...azioni} />);
    apriMenuInvia();
    fireEvent.click(within(screen.getByRole('group', { name: 'Per email' })).getByRole('menuitem', { name: /rientro/i }));
    await waitFor(() => expect(salvaVerbaleRientro).toHaveBeenCalled());
    expect(window.electronAPI.apriBozzaEmail).not.toHaveBeenCalled();
  });
});

describe('conto, rientro e stati', () => {
  const rientrata = {
    ...prenotazioneDalSito, status: 'completata', veicolo: 'Panda', targa: 'AA111AA', prezzoTotale: 168,
    consegnataIl: '2026-10-10T09:00:00', schedaVeicolo: { kmIniziali: '48318', carburante: 'Pieno' },
    rientro: {
      dataRientro: '2026-10-12', oraRientro: '09:00', km: 48400, kmConsegna: 48318, carburante: '3/4', carburanteConsegna: 'Pieno',
      addebiti: [{ id: 'pulizia', nome: 'Pulizia straordinaria', importo: 30 }], totaleAddebiti: 30,
      cauzione: { importo: 500, trattenuta: 30, sbloccata: 470, restano: 0 },
    },
  };

  test('concluso: confronto consegna/rientro e conto del rientro', () => {
    render(<InfoModal isOpen prenotazione={rientrata} onClose={jest.fn()} soloLettura />);
    expect(finestra().getByText('48.400')).toBeInTheDocument();
    expect(finestra().getByText('82 percorsi')).toBeInTheDocument();
    expect(finestra().getByText('3/4')).toBeInTheDocument();
    expect(finestra().getByText('Addebito: Pulizia straordinaria')).toBeInTheDocument();
    expect(finestra().getByText('Cauzione sbloccata')).toBeInTheDocument();
  });

  test('auto da scegliere: dice quante sono libere', () => {
    render(<InfoModal isOpen prenotazione={prenotazioneDalSito} {...azioni} onScegliAuto={jest.fn()} libere={2} />);
    expect(finestra().getByText('2 auto disponibili')).toBeInTheDocument();
  });

  test('annullata con rimborso: lo dice', () => {
    render(<InfoModal isOpen prenotazione={{ ...prenotazioneDalSito, status: 'annullata', rimborsato: 90 }} onClose={jest.fn()} soloLettura />);
    expect(finestra().getByText('Rimborsati 90 €')).toBeInTheDocument();
  });

  test('concluso prima del rientro completo: restano i danni scritti', () => {
    render(<InfoModal isOpen prenotazione={{ ...prenotazioneDalSito, status: 'completata', descrizioneDanno: 'Paraurti graffiato', daRiparare: true }} onClose={jest.fn()} soloLettura />);
    expect(finestra().getByText('Paraurti graffiato')).toBeInTheDocument();
    expect(finestra().getByText('Da riparare')).toBeInTheDocument();
  });
});

describe('dettagli: titolo e auto da cambiare', () => {
  const daConsegnare = {
    id: 'p9', status: 'attiva', cliente: 'Sara Blu', veicolo: 'Alfa Romeo Giulia', targa: 'AB222BB',
    dataInizio: '2026-10-19', dataFine: '2026-10-22', rilascioPatente: '2025-03-14',
  };

  test('in testata c\'e\' lo stato e il Cliente dice cosa manca', () => {
    render(<InfoModal isOpen prenotazione={daConsegnare} {...azioni} onConsegna={jest.fn()} />);
    expect(finestra().getByText('Da consegnare')).toBeInTheDocument();
    expect(screen.getByText(/codice fiscale e patente da inserire alla consegna/)).toBeInTheDocument();
    expect(screen.getByText('Da completare')).toBeInTheDocument();
  });

  test('con l\'auto non adatta il prossimo passo e\' «Cambia l\'auto», non «Consegna»', () => {
    const onCambiaAuto = jest.fn();
    render(<InfoModal isOpen prenotazione={daConsegnare} {...azioni} onConsegna={jest.fn()} onCambiaAuto={onCambiaAuto}
      daCambiare={{ esito: 'no', messaggio: 'Auto oltre i limiti di legge per un neopatentato.' }} />);
    expect(screen.getByText("Cambia l'auto prima di consegnare.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Consegna l'auto/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Cambia auto/ }));
    expect(onCambiaAuto).toHaveBeenCalledWith(daConsegnare);
  });
});

test('le chiavi stanno in una riga sola, non anche dentro la dotazione', () => {
  const p = {
    ...prenotazioneDalSito, consegnataIl: '2026-10-10T09:00:00',
    schedaVeicolo: { dotazione: { voci: ['Cric', 'Triangolo'], presenti: ['Cric'], impostata: true, chiaviConsegnate: 2 } },
  };
  render(<InfoModal isOpen prenotazione={p} {...azioni} />);
  expect(finestra().getByRole('rowheader', { name: 'Chiavi' })).toBeInTheDocument();
  expect(finestra().queryByText(/Chiavi consegnate/)).toBeNull();
});

test('cauzione e franchigie da pagare a parte solo finche\' il noleggio e\' aperto', () => {
  const p = { ...prenotazioneDalSito, protezione: { tipo: 'base', prezzo: 0, cauzione: 300 } };
  const { unmount } = render(<InfoModal isOpen prenotazione={p} {...azioni} />);
  expect(finestra().getByText('Da pagare a parte, non nel totale')).toBeInTheDocument();
  expect(finestra().getByText('Scelto dal cliente sul sito')).toBeInTheDocument();
  unmount();
  render(<InfoModal isOpen soloLettura prenotazione={{ ...p, status: 'completata' }} {...azioni} />);
  expect(finestra().queryByText('Da pagare a parte, non nel totale')).toBeNull();
  expect(finestra().queryByText('Scelto dal cliente sul sito')).toBeNull();
});

test('prenotazione fatta in ufficio senza voci: solo il totale, nessuna riga vuota', () => {
  render(<InfoModal isOpen prenotazione={{ id: 'u', status: 'attiva', cliente: 'Ugo Banco', veicolo: 'Fiat 500', targa: 'CC333CC', dataInizio: '2026-10-10', dataFine: '2026-10-12', prezzoTotale: 90 }} {...azioni} />);
  expect(finestra().queryByText('Noleggio', { selector: '.ric-conto-tipo' })).toBeNull();
  expect(finestra().getByText('Totale')).toBeInTheDocument();
});
