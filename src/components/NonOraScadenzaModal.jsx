import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BellOff } from 'lucide-react';
import { formattaData, traGiorni } from '../utils/scadenze';
import './BookingModal.css';
import './SospendiVeicoloModal.css';

const SCELTE = [
  { valore: 7, testo: 'Ricordamelo tra 7 giorni' },
  { valore: 30, testo: 'Ricordamelo tra 30 giorni' },
  { valore: 0, testo: 'Non avvisarmi più per questa scadenza' },
];

// «Non ora» su una scadenza della Dashboard: per quanto toglierla dalla lista.
function NonOraScadenzaModal({ scadenza, onCancel, onConfirm }) {
  const [giorni, setGiorni] = useState(7);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setGiorni(7);
    setSalvando(false);
  }, [scadenza]);

  if (!scadenza) return null;
  const nomeVeicolo = [scadenza.veicolo.marca, scadenza.veicolo.modello].filter(Boolean).join(' ') || scadenza.veicolo.targa;
  const fino = giorni ? traGiorni(giorni) : '';
  // Il promemoria arriverebbe a scadenza gia' passata: meglio dirlo.
  const scadePrima = scadenza.giorni >= 0 && (!fino || fino > scadenza.data);

  const conferma = async () => {
    setSalvando(true);
    try {
      await onConfirm(fino);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(aperto) => { if (!aperto && !salvando) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="DialogOverlay" />
        <Dialog.Content className="DialogContent confirm-dialog sosp">
          <Dialog.Title className="confirm-dialog-title">
            <BellOff size={20} aria-hidden="true" /> Togli l&apos;avviso dalla lista
          </Dialog.Title>
          <p className="confirm-dialog-message">
            {scadenza.nome} · {nomeVeicolo} · scadenza {formattaData(scadenza.data)}
          </p>

          <fieldset className="nonora-scelte">
            <legend>Per quanto?</legend>
            {SCELTE.map((s) => (
              <label key={s.valore}>
                <input type="radio" name="non-ora" checked={giorni === s.valore} onChange={() => setGiorni(s.valore)} />
                {s.testo}
              </label>
            ))}
          </fieldset>

          {scadePrima && <p className="sosp-avviso">Attenzione: scade il {formattaData(scadenza.data)}, prima che l&apos;avviso torni.</p>}
          <p className="nonora-nota">
            Togliere l&apos;avviso non rinnova niente: la scadenza resta segnata nella scheda dell&apos;auto.
            Se cambi la data, l&apos;avviso torna da solo.
          </p>

          <div className="confirm-dialog-actions">
            <button type="button" onClick={onCancel} disabled={salvando} className="confirm-dialog-btn confirm-dialog-btn-secondary">
              Annulla
            </button>
            <button type="button" onClick={conferma} disabled={salvando} className="confirm-dialog-btn confirm-dialog-btn-primary">
              {salvando ? 'Salvo…' : 'Togli dalla lista'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default NonOraScadenzaModal;
