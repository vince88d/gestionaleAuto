import React, { useState } from 'react';
import { ListChecks, ScrollText } from 'lucide-react';
import SezioneImpostazioni from '../components/SezioneImpostazioni';
import CosaInclusa from './CosaInclusa';
import RegoleNoleggio from './RegoleNoleggio';
import './CondizioniSito.css';

// Scheda «Condizioni sul sito» di Tariffe e optional: tutto quello che il sito
// scrive nelle condizioni, in due blocchi richiudibili per non fare una pagina lunga.
// Mockup: formiarent-documenti/mockup/gestionale-regole-noleggio.html
function CondizioniSito({ onVaiA }) {
  const [aperte, setAperte] = useState({ incluso: true, regole: false });
  const toggle = (chiave) => () => setAperte((a) => ({ ...a, [chiave]: !a[chiave] }));
  return (
    <div className="cs">
      <SezioneImpostazioni
        Icona={ListChecks} titolo="Cosa è incluso" aperta={aperte.incluso} onToggle={toggle('incluso')}
        riassunto="Le voci sotto «Incluso» nel «Il tuo noleggio»"
      >
        <CosaInclusa />
      </SezioneImpostazioni>
      <SezioneImpostazioni
        Icona={ScrollText} titolo="Regole del noleggio" aperta={aperte.regole} onToggle={toggle('regole')}
        riassunto="Carburante, documenti da portare, cauzione e franchigia"
      >
        <RegoleNoleggio onVaiA={onVaiA} />
      </SezioneImpostazioni>
    </div>
  );
}

export default CondizioniSito;
