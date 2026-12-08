import React from 'react';
import {
  CalendarArrowDown, CalendarArrowUp, CalendarDays, Car, ChevronRight, Clock, Globe, KeyRound, LogIn, TriangleAlert,
} from 'lucide-react';
import './ElencoPrenotazioni.css';
import { puoConcludere, puoConsegnare, origineSito } from '../utils/regolePrenotazione';
import { daAssegnare } from '../utils/assegnazioneVeicolo';
import { autoDaCambiare } from '../utils/cambioAuto';
import { calcolaGiorniNoleggio } from '../utils/giorniNoleggio';
import { prezzoPrenotazione } from '../utils/dashboard';
import { telefonoLeggibile } from '../utils/richiesteSito';
import { GRUPPI, gruppoElenco, quandoPrenotazione } from '../utils/quandoPrenotazione';

const icona = (Icona, size = 18) => <Icona size={size} strokeWidth={1.75} aria-hidden="true" />;

const TITOLI = {
  oggi: [Clock, 'Da fare oggi'],
  fuori: [KeyRound, 'Auto fuori'],
  prossimi: [CalendarDays, 'Prossimi ritiri'],
};
const ICONE_QUANDO = { ritiro: CalendarArrowUp, rientro: CalendarArrowDown, ritardo: TriangleAlert };

function Riga({ p, oggi, veicoli, sospesa, urgente, onDettagli, onScegli, onCambia, onConsegna, onRicevi }) {
  const senzaAuto = daAssegnare(p);
  const cambio = autoDaCambiare(p, veicoli, oggi);
  const sito = origineSito(p);
  const quando = quandoPrenotazione(p, oggi, calcolaGiorniNoleggio(p.dataInizio, p.dataFine, p.oraInizio, p.oraFine, p.tolleranzaMinuti));
  const prezzo = prezzoPrenotazione(p);
  const Evento = ICONE_QUANDO[quando.tipo];

  const azione = (senzaAuto && [Car, "Scegli l'auto", onScegli])
    || (puoConsegnare(p) && (cambio ? [Car, 'Cambia auto', onCambia] : [KeyRound, 'Consegna', onConsegna]))
    || (puoConcludere(p) && [LogIn, "Ricevi l'auto", onRicevi]);

  const avviso = (testo, spiega) => (
    <>
      <span className="ep-avviso">{icona(TriangleAlert, 16)} {testo}</span>
      {spiega && <span className="ep-det">{spiega}</span>}
    </>
  );

  return (
    <li className="ep-riga" onClick={() => onDettagli(p)}>
      <div>
        <b>{p.cliente || '—'}</b>
        {(p.telefono || p.emailCliente) && <span className="ep-det">{p.telefono ? telefonoLeggibile(p.telefono) : p.emailCliente}</span>}
        {sito && <span className="ep-det ep-sito">{icona(Globe, 16)} Dal sito</span>}
      </div>
      <div>
        <span>{(senzaAuto ? p.categoria : p.veicolo) || p.categoria || '—'}</span>
        {p.targa && <span className="ep-targa">{p.targa}</span>}
        {senzaAuto && avviso('Auto da scegliere')}
        {cambio && avviso(
          cambio.esito === 'no' ? 'Auto da cambiare' : 'Auto da verificare',
          cambio.esito === 'no' ? 'Non adatta a un neopatentato' : 'Mancano potenza e tara',
        )}
        {sospesa && avviso('Auto sospesa', 'da riassegnare')}
      </div>
      <div>
        <b className={`ep-quando ep-quando--${quando.tipo}`}>{icona(Evento)} {quando.principale}</b>
        <span className="ep-det">{quando.secondaria}</span>
      </div>
      <div className="ep-prezzo">
        <b>{prezzo ? `${Number(prezzo).toLocaleString('it-IT')} €` : '—'}</b>
        {sito && <span className={sito === 'pagata' ? 'ep-det ep-pagata' : 'ep-det'}>{sito === 'pagata' ? 'Pagata' : 'Al ritiro'}</span>}
      </div>
      <div className="ep-azioni" onClick={(e) => e.stopPropagation()}>
        {azione ? (
          <button type="button" className={`ep-btn ep-btn--azione ${urgente ? 'ep-btn--pieno' : ''}`} onClick={() => azione[2](p)}>
            {icona(azione[0])} {azione[1]}
          </button>
        ) : <span className="ep-btn--azione" />}
        <button type="button" className="ep-btn ep-btn--lieve" onClick={() => onDettagli(p)}>
          Dettagli {icona(ChevronRight)}
        </button>
      </div>
    </li>
  );
}

// `prenotazioni`: gia' filtrate e in ordine (ordinaElenco). `extraOggi`: cosa
// mettere accanto al titolo «Da fare oggi».
export default function ElencoPrenotazioni({
  prenotazioni, pagina, perPagina, onPagina, oggi, veicoli, idSospesi, extraOggi = null, ...azioni
}) {
  const visibili = prenotazioni.slice((pagina - 1) * perPagina, pagina * perPagina);
  const pagine = Math.ceil(prenotazioni.length / perPagina);

  return (
    <>
      {GRUPPI.map((gruppo) => {
        const righe = visibili.filter((p) => gruppoElenco(p, oggi) === gruppo);
        if (righe.length === 0) return null;
        const [Icona, titolo] = TITOLI[gruppo];
        return (
          <section key={gruppo} className="ep-gruppo" aria-label={titolo}>
            <div className="ep-gruppo-testa">
              <h2>{icona(Icona, 22)} {titolo}</h2>
              <span className="ep-conto">{prenotazioni.filter((p) => gruppoElenco(p, oggi) === gruppo).length}</span>
              {gruppo === 'oggi' && extraOggi}
            </div>
            <ul>
              {righe.map((p) => (
                <Riga key={p.id} p={p} oggi={oggi} veicoli={veicoli} sospesa={idSospesi.has(p.id)} urgente={gruppo === 'oggi'} {...azioni} />
              ))}
            </ul>
          </section>
        );
      })}
      {pagine > 1 && (
        <nav className="ep-pagine" aria-label="Pagine">
          {[...Array(pagine)].map((_, i) => (
            <button
              key={i} type="button" className={`ep-btn ${pagina === i + 1 ? 'ep-btn--scelto' : ''}`}
              aria-current={pagina === i + 1 ? 'page' : undefined} onClick={() => onPagina(i + 1)}
            >
              {i + 1}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}
