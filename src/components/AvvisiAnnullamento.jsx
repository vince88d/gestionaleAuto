import React, { useState } from 'react';
import { CalendarX, Check, Phone } from 'lucide-react';
import { toast } from 'react-toastify';
import { aggiornaPrenotazione, messaggioErrorePrenotazione } from '../lib/firestorePrenotazioni';
import { annullamentiDaVedere, testiAvviso } from '../utils/avvisiAnnullamento';
import { euro } from '../utils/protezioni';
import './AvvisiAnnullamento.css';

// In cima a Dashboard e Prenotazioni, quando e' il cliente ad annullare.
// Mockup: formiarent-documenti/mockup/gestionale-annullate-avviso-archivio-v12.png
export default function AvvisiAnnullamento({ prenotazioni }) {
  const [salvando, setSalvando] = useState(null);
  const adesso = Date.now();
  const avvisi = annullamentiDaVedere(prenotazioni, adesso);
  if (avvisi.length === 0) return null;

  const visto = async (p) => {
    setSalvando(p.id);
    try {
      await aggiornaPrenotazione(p.id, { annullamentoVistoIl: new Date().toISOString() }, { statoAtteso: 'annullata' });
    } catch (err) {
      toast.error(messaggioErrorePrenotazione(err));
    } finally {
      setSalvando(null);
    }
  };

  return (
    <ul className="avv-annulli" aria-label="Annullamenti dei clienti">
      {avvisi.map((p) => {
        const { titolo, riga, effetto } = testiAvviso(p, adesso, euro);
        return (
          <li key={p.id} className="avv-annullo">
            <span className="avv-annullo-icona"><CalendarX size={22} strokeWidth={1.75} aria-hidden="true" /></span>
            <p><b>{titolo}</b><span>{riga}</span><small>{effetto}</small></p>
            {p.telefono && (
              <a href={`tel:${String(p.telefono).replace(/\s/g, '')}`}><Phone size={18} strokeWidth={1.75} aria-hidden="true" /> {p.telefono}</a>
            )}
            <button type="button" onClick={() => visto(p)} disabled={salvando === p.id} aria-label={`Ho visto l'annullamento di ${p.cliente || 'cliente'}`}>
              <Check size={18} strokeWidth={1.75} aria-hidden="true" /> Ho visto
            </button>
          </li>
        );
      })}
    </ul>
  );
}
