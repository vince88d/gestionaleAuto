import React, { useState } from 'react';
import { ListChecks, ScrollText } from 'lucide-react';
import SezioneImpostazioni from '../components/SezioneImpostazioni';
import CosaInclusa from './CosaInclusa';
import RegoleNoleggio from './RegoleNoleggio';
import './CondizioniSito.css';

// Scheda «Condizioni sul sito» di Tariffe e optional: tutto quello che il sito
// scrive nelle condizioni, in due blocchi richiudibili, chiusi all'inizio e con un riassunto, così si vedono
// entrambi senza scorrere e la pagina non diventa lunga.
// Mockup: formiarent-documenti/mockup/gestionale-regole-noleggio.html
function CondizioniSito({ onVaiA }) {
  // Entrambi chiusi all'inizio: si vedono subito tutte e due le voci con il loro
  // riassunto. Se ne apre una alla volta, così l'altra resta sempre in vista.
  // Il contenuto resta nella pagina anche da chiuso: quello che si scrive non si perde.
  const [aperta, setAperta] = useState(null);
  const toggle = (chiave) => () => setAperta((a) => (a === chiave ? null : chiave));
  return (
    <div className="cs">
      <SezioneImpostazioni
        Icona={ListChecks} titolo="Cosa è incluso" aperta={aperta === 'incluso'} onToggle={toggle('incluso')}
        riassunto="Le voci che il sito mostra sotto «Incluso»: es. assicurazione RCA, seconda guida"
      >
        <CosaInclusa />
      </SezioneImpostazioni>
      <SezioneImpostazioni
        Icona={ScrollText} titolo="Regole del noleggio" aperta={aperta === 'regole'} onToggle={toggle('regole')}
        riassunto="Carburante, documenti da portare, e se mostrare cauzione e franchigia"
      >
        <RegoleNoleggio onVaiA={onVaiA} />
      </SezioneImpostazioni>
    </div>
  );
}

export default CondizioniSito;
