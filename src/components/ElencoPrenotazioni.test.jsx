import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ElencoPrenotazioni from './ElencoPrenotazioni';

const base = { status: 'attiva', targa: 'AA111AA', veicolo: 'Fiat Panda', dataInizio: '2026-10-12', dataFine: '2026-10-15', prezzoTotale: 150 };
const monta = (prenotazioni, altro = {}) => {
  const azioni = { onDettagli: jest.fn(), onScegli: jest.fn(), onCambia: jest.fn(), onConsegna: jest.fn(), onRicevi: jest.fn(), onPagina: jest.fn() };
  render(<ElencoPrenotazioni prenotazioni={prenotazioni} pagina={1} perPagina={10} oggi="2026-10-12" veicoli={[]} idSospesi={new Set()} {...azioni} {...altro} />);
  return azioni;
};

test('gruppi: il pulsante e pieno solo per le cose di oggi', () => {
  const azioni = monta([
    { ...base, id: 'a', cliente: 'Oggi Uno' },
    { ...base, id: 'b', cliente: 'Dopo Due', dataInizio: '2026-10-20', dataFine: '2026-10-22' },
  ]);
  const oggi = within(screen.getByRole('region', { name: 'Da fare oggi' })).getByRole('button', { name: 'Consegna' });
  const dopo = within(screen.getByRole('region', { name: 'Prossimi ritiri' })).getByRole('button', { name: 'Consegna' });
  expect(oggi).toHaveClass('ep-btn--pieno');
  expect(dopo).not.toHaveClass('ep-btn--pieno');
  expect(screen.queryByRole('region', { name: 'Auto fuori' })).toBeNull();
  fireEvent.click(oggi);
  expect(azioni.onConsegna).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  // Il pulsante non apre anche i dettagli; il clic sulla riga si'.
  expect(azioni.onDettagli).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Oggi Uno'));
  expect(azioni.onDettagli).toHaveBeenCalledTimes(1);
});

test('sito senza auto: scegli l\'auto, pagata, niente consegna', () => {
  const azioni = monta([{ ...base, id: 's', cliente: 'Dal Sito', origine: 'sito', targa: '', categoria: 'City Car', telefono: '3330000000', paymentIntentId: 'pi_x' }]);
  expect(screen.getByText('Auto da scegliere')).toBeInTheDocument();
  expect(screen.getByText('Pagata')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Consegna' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: "Scegli l'auto" }));
  expect(azioni.onScegli).toHaveBeenCalled();
});

test('auto dal cliente: si riceve; accanto a «Da fare oggi» c\'e il pulsante passato', () => {
  monta(
    [{ ...base, id: 'r', cliente: 'In Ritardo', dataInizio: '2026-10-05', dataFine: '2026-10-10', consegnataIl: '2026-10-05T09:00:00' }],
    { extraOggi: <button type="button">Concludi tutti</button> },
  );
  expect(screen.getByText('In ritardo di 2 giorni')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: "Ricevi l'auto" })).toHaveClass('ep-btn--pieno');
  expect(screen.getByRole('button', { name: 'Concludi tutti' })).toBeInTheDocument();
});

test('oltre dieci righe: pagine, e il numero del gruppo conta tutte', () => {
  const tante = Array.from({ length: 12 }, (_, i) => ({ ...base, id: `p${i}`, cliente: `Cliente ${i}`, dataInizio: '2026-10-20', dataFine: '2026-10-22' }));
  const azioni = monta(tante);
  expect(screen.getAllByRole('listitem')).toHaveLength(10);
  expect(within(screen.getByRole('region', { name: 'Prossimi ritiri' })).getByText('12')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '2' }));
  expect(azioni.onPagina).toHaveBeenCalledWith(2);
});
