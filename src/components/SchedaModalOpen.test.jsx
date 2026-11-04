import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SchedaModalOpen from './SchedaModalOpen';

// Le foto dal telefono parlano con Firebase: qui non servono.
jest.mock('./FotoDalTelefono', () => () => null);
jest.mock('../lib/storageFoto', () => ({ caricaFotoDanno: jest.fn() }));

const prenotazione = {
  id: 'p1', cliente: 'Mario Rossi', veicolo: 'Fiat Panda', targa: 'AA111AA', dataInizio: '2099-10-12', dataFine: '2099-10-15',
  codiceFiscale: 'RSSMRA80A01H501U', patente: 'AB1234567',
};
const cliente = { scadenzaPatente: '2099-12-31', rilascioPatente: '2015-05-01' };

function Prova({ onSave, scheda = { carburante: '', kmIniziali: '', danni: '' } }) {
  const [s, setS] = useState(scheda);
  return (
    <SchedaModalOpen
      isOpen onRequestClose={jest.fn()} prenotazione={prenotazione} cliente={cliente}
      schedaVeicolo={s} setSchedaVeicolo={setS} documenti={{}} onDocumentiChange={jest.fn()} onSave={onSave}
    />
  );
}

const avanti = () => fireEvent.click(screen.getByRole('button', { name: /avanti: riepilogo e contratto/i }));

test('con carburante e km mancanti non si va avanti e lo dice, accanto al pulsante e sotto i campi', () => {
  const onSave = jest.fn();
  render(<Prova onSave={onSave} />);
  expect(screen.queryByText(/^Manca:/)).toBeNull(); // prima del tentativo niente rosso
  avanti();
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText('Manca: carburante e km')).toBeInTheDocument();
  expect(screen.getByText('Scegli il livello del carburante.')).toBeInTheDocument();
  expect(screen.getByText('Scrivi i km del contachilometri.')).toBeInTheDocument();
});

test('compilando i campi l\'avviso sparisce da solo e si puo\' andare avanti', () => {
  const onSave = jest.fn();
  render(<Prova onSave={onSave} />);
  avanti();
  fireEvent.click(screen.getByRole('radio', { name: '3/4' }));
  expect(screen.getByText('Manca: km')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/km alla consegna/i), { target: { value: '45000' } });
  expect(screen.queryByText(/^Manca:/)).toBeNull();
  avanti();
  expect(onSave).toHaveBeenCalledTimes(1);
});

test('porta lo sguardo sul primo campo mancante (carburante)', () => {
  const scorri = jest.fn();
  Element.prototype.scrollIntoView = scorri;
  render(<Prova onSave={jest.fn()} />);
  avanti();
  expect(scorri).toHaveBeenCalled();
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: '1/4' }));
});

test('un danno segnato sullo schema senza descrizione blocca; scrivendola si va avanti e il testo riassuntivo si aggiorna', () => {
  const onSave = jest.fn();
  render(<Prova onSave={onSave} scheda={{
    carburante: '3/4', kmIniziali: '45000', danni: '',
    segniDanni: [{ id: 'a', vista: 'sx', x: 300, y: 56, tipo: 'Graffio', testo: '' }],
  }} />);
  avanti();
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText('Manca: descrizione dei danni')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Descrizione del danno 1'), { target: { value: 'portiera sinistra' } });
  expect(screen.queryByText(/^Manca:/)).toBeNull();
  avanti();
  expect(onSave).toHaveBeenCalledTimes(1);
});

test('a un neopatentato non si consegna un\'auto troppo potente', () => {
  const onSave = jest.fn();
  const potente = { targa: 'AA111AA', carburante: 'Diesel', potenzaKw: 110, taraKg: 1300 };
  function Neo() {
    const [s, setS] = useState({ carburante: 'Pieno', kmIniziali: '1000', danni: '' });
    return (
      <SchedaModalOpen
        isOpen onRequestClose={jest.fn()} prenotazione={{ ...prenotazione, rilascioPatente: '2099-01-01' }} cliente={{ scadenzaPatente: '2099-12-31' }}
        veicolo={potente} schedaVeicolo={s} setSchedaVeicolo={setS} documenti={{}} onDocumentiChange={jest.fn()} onSave={onSave}
      />
    );
  }
  render(<Neo />);
  expect(screen.getByText(/Auto oltre i limiti di legge per un neopatentato/)).toBeInTheDocument();
  avanti();
  expect(onSave).not.toHaveBeenCalled();
});

test('consegna bloccata: «Avanti» spento e due azioni per risolvere', () => {
  const onCambiaAuto = jest.fn();
  const onModifica = jest.fn();
  const potente = { targa: 'AA111AA', carburante: 'Diesel', potenzaKw: 110, taraKg: 1300 };
  function Neo() {
    const [s, setS] = useState({ carburante: 'Pieno', kmIniziali: '1000', danni: '' });
    return (
      <SchedaModalOpen
        isOpen onRequestClose={jest.fn()} prenotazione={{ ...prenotazione, rilascioPatente: '2099-01-01' }} cliente={{ scadenzaPatente: '2099-12-31' }}
        veicolo={potente} schedaVeicolo={s} setSchedaVeicolo={setS} documenti={{}} onDocumentiChange={jest.fn()} onSave={jest.fn()}
        onCambiaAuto={onCambiaAuto} onModifica={onModifica}
      />
    );
  }
  render(<Neo />);
  expect(screen.getByText('Questa auto non si può consegnare a un neopatentato')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Avanti: riepilogo e contratto/ })).toBeDisabled();
  expect(screen.getByText("Per andare avanti scegli un'altra auto.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Scegli un'altra auto/ }));
  expect(onCambiaAuto).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Modifica la prenotazione' }));
  expect(onModifica).toHaveBeenCalled();
});

// Patente scaduta: «Inserisci i nuovi dati» apre i tre campi, con il valore di prima sotto.
function ProvaPatenteScaduta({ onSave }) {
  const [s, setS] = useState({ carburante: '3/4', kmIniziali: '1000', danni: '' });
  const [documenti, setDocumenti] = useState({});
  return (
    <SchedaModalOpen
      isOpen onRequestClose={jest.fn()} prenotazione={{ ...prenotazione, patente: 'VECCHIA1' }}
      cliente={{ patente: 'VECCHIA1', scadenzaPatente: '2000-01-01', rilascioPatente: '1990-01-01' }}
      schedaVeicolo={s} setSchedaVeicolo={setS} documenti={documenti} onDocumentiChange={setDocumenti} onSave={onSave}
    />
  );
}

test('patente scaduta: blocca, ma si possono inserire i dati nuovi e poi si va avanti', () => {
  const onSave = jest.fn();
  render(<ProvaPatenteScaduta onSave={onSave} />);
  expect(screen.getByText(/non si può consegnare/)).toBeInTheDocument();
  avanti();
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: /patente è stata rinnovata/i }));
  expect(screen.getByLabelText(/numero patente/i)).toHaveValue('VECCHIA1'); // si parte dai dati di adesso
  fireEvent.change(screen.getByLabelText(/numero patente/i), { target: { value: 'NUOVA123' } });
  fireEvent.change(screen.getByLabelText(/scadenza patente/i), { target: { value: '2099-12-31' } });
  expect(screen.queryByText(/non si può consegnare/)).toBeNull();
  expect(screen.getByText(/Nuova scadenza valida/)).toBeInTheDocument();
  avanti();
  expect(onSave).toHaveBeenCalledTimes(1);
});

test('«Annulla la correzione» riporta i dati di prima', () => {
  render(<ProvaPatenteScaduta onSave={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /patente è stata rinnovata/i }));
  fireEvent.click(screen.getByRole('button', { name: /annulla la correzione/i }));
  expect(screen.getByText(/non si può consegnare/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/numero patente/i)).toBeNull();
});

test('patente valida: resta un link discreto «Correggi i dati della patente»', () => {
  render(<Prova onSave={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Correggi i dati della patente' })).toBeInTheDocument();
});
