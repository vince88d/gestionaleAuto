import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Car, ChevronRight, Clock, Copy, Inbox, Info, Mail, MessageSquare, Phone, Search, TriangleAlert } from 'lucide-react';
import DettaglioRichiesta from './DettaglioRichiesta';
import ConfirmDialog from './ConfirmDialog';
import Aiuto from './Aiuto';
import { calcolaGiorniNoleggio } from '../utils/giorniNoleggio';
import { euro } from '../utils/protezioni';
import {
  contaRichieste, contoRichiesta, filtraRichieste, giornoBreve, RICHIESTE_GRANDI,
  leggiPrezzo, ORE_PREVENTIVO, ORE_PREVENTIVO_DEFAULT, preventivoInviato, richiesteDaGestire, scadenzaPreventivo, tempoRimasto,
} from '../utils/richiesteSito';
import { confermaRichiestaSito, inviaPreventivoRichiesta, messaggioErroreRichiesta, rifiutaRichiestaSito } from '../lib/richiesteSito';
import { useFormuleKm } from '../lib/firestoreChilometri';
import './BookingModal.css';
import './RichiesteSito.css';

// «Richieste dal sito da confermare», in cima a Prenotazioni e Dashboard: i
// clienti che dal sito (modalita' «Solo richieste») hanno chiesto un'auto senza
// pagare. Lo staff li chiama, dice il prezzo e conferma o rifiuta. Ogni
// richiesta tiene l'auto per 24 ore: il tempo rimasto si vede.
// Non mostra nulla se non ce ne sono.
// Mockup: formiarent-documenti/mockup/gestionale-aiuti-e-richieste.html (parte C)
// La piu' urgente sta in grande, le altre nell'elenco compatto. Da ogni
// richiesta un solo pulsante, «Dettagli»: la' si fa il prezzo e si risponde.
// Mockup: formiarent-documenti/mockup/gestionale-richiesta-dettagli.html
export default function RichiesteSito({ prenotazioni, veicoli, holds, oggi }) {
  // Si aggiorna ogni minuto per il conto alla rovescia.
  const [adesso, setAdesso] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAdesso(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const richieste = useMemo(() => richiesteDaGestire(prenotazioni, adesso, oggi), [prenotazioni, adesso, oggi]);

  const [daConfermare, setDaConfermare] = useState(null);
  const [prezzo, setPrezzo] = useState('');
  // Preventivo con link: finestra con prezzo e validita'; dopo l'invio mostra l'esito.
  const [daPreventivare, setDaPreventivare] = useState(null);
  const [ore, setOre] = useState(ORE_PREVENTIVO_DEFAULT);
  const [esitoPreventivo, setEsitoPreventivo] = useState(null);
  const [linkCopiato, setLinkCopiato] = useState(false);
  const [daRifiutare, setDaRifiutare] = useState(null);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState(null);
  // Finestra «Dettagli»: quale richiesta e il prezzo che si sta scrivendo.
  const [dettaglioId, setDettaglioId] = useState(null);
  const [prezzoScheda, setPrezzoScheda] = useState('');
  // Serve al conto: con i km scritti dal cliente anche gli «illimitati» vanno prezzati.
  const { modo: modoKm } = useFormuleKm();
  // Tante richieste: la prima resta grande, le altre sono in un elenco compatto
  // che si apre con «Mostra le altre» (filtri e ricerca).
  const [altreAperte, setAltreAperte] = useState(false);
  const [filtro, setFiltro] = useState('tutte');
  const [cerca, setCerca] = useState('');

  if (richieste.length === 0) return null;

  const grandi = richieste.slice(0, RICHIESTE_GRANDI);
  const altre = richieste.slice(RICHIESTE_GRANDI);
  const conto = contaRichieste(altre, adesso);
  const altreFiltrate = filtraRichieste(altre, filtro, cerca, adesso);
  const FILTRI = [
    { chiave: 'tutte', etichetta: 'Tutte', n: altre.length },
    { chiave: 'urgenti', etichetta: 'Scadono entro 3 ore', n: conto.urgenti, rosso: true },
    { chiave: 'scadute', etichetta: 'Scadute', n: conto.scadute, rosso: true },
  ];
  const avvisoAltre = [
    conto.urgenti > 0 ? `${conto.urgenti} ${conto.urgenti === 1 ? 'scade' : 'scadono'} entro 3 ore` : null,
    conto.scadute > 0 ? `${conto.scadute} ${conto.scadute === 1 ? 'già scaduta' : 'già scadute'}` : null,
  ].filter(Boolean).join(', ');
  const ggmm = (d) => `${String(d || '').slice(8, 10)}/${String(d || '').slice(5, 7)}`;
  const giorniDi = (p) => calcolaGiorniNoleggio(p.dataInizio, p.dataFine, p.oraInizio, p.oraFine, p.tolleranzaMinuti);
  const dettaglio = richieste.find((r) => r.prenotazione.id === dettaglioId) || null;
  const apriDettagli = (p) => {
    const { listino } = contoRichiesta(p, giorniDi(p));
    const proposto = preventivoInviato(p) ?? listino;
    setPrezzoScheda(proposto === null ? '' : String(proposto).replace('.', ','));
    setDettaglioId(p.id);
  };

  const apriConferma = (p) => {
    setDaConfermare(p);
    setPrezzo(prezzoScheda);
    setErrore(null);
  };
  const apriPreventivo = (p) => {
    setDaPreventivare(p);
    setPrezzo(prezzoScheda);
    setOre(ORE_PREVENTIVO_DEFAULT);
    setEsitoPreventivo(null);
    setLinkCopiato(false);
    setErrore(null);
  };
  // inviaEmail false: solo il link, copiato negli appunti per mandarlo a mano (WhatsApp).
  const preventivo = async (inviaEmail) => {
    const totale = leggiPrezzo(prezzo);
    if (totale === null || totale < 1) { setErrore('Scrivi il prezzo concordato, almeno 1 €, ad esempio 285.'); return; }
    setInCorso(true);
    setErrore(null);
    try {
      const esito = await inviaPreventivoRichiesta(daPreventivare.id, totale, ore, inviaEmail);
      let copiato = false;
      if (!inviaEmail) {
        try { await navigator.clipboard.writeText(esito.link); copiato = true; } catch { copiato = false; }
      }
      setLinkCopiato(copiato);
      setDettaglioId(null);
      setEsitoPreventivo({ ...esito, inviaEmail });
    } catch (err) {
      setErrore(messaggioErroreRichiesta(err));
    } finally {
      setInCorso(false);
    }
  };
  const conferma = async () => {
    const totale = leggiPrezzo(prezzo);
    if (totale === null) { setErrore('Scrivi il prezzo che hai detto al cliente, ad esempio 135.'); return; }
    setInCorso(true);
    setErrore(null);
    try {
      await confermaRichiestaSito(daConfermare.id, totale);
      setDettaglioId(null);
      setDaConfermare(null);
    } catch (err) {
      setErrore(messaggioErroreRichiesta(err));
    } finally {
      setInCorso(false);
    }
  };
  const rifiuta = async () => {
    setInCorso(true);
    try {
      await rifiutaRichiestaSito(daRifiutare.id);
      setDettaglioId(null);
      setDaRifiutare(null);
    } catch (err) {
      window.alert(messaggioErroreRichiesta(err));
    } finally {
      setInCorso(false);
    }
  };

  // La richiesta in grande: solo le informazioni per capire chi e' e quando.
  const riga = ({ prenotazione: p, scadeMs, scaduta }) => {
    const tempo = scaduta ? { testo: 'Scaduta', urgente: true } : tempoRimasto(scadeMs, adesso);
    const inviato = preventivoInviato(p);
    const giorni = giorniDi(p);
    const { listino } = contoRichiesta(p, giorni);
    return (
      <article key={p.id} className="ric-scheda">
        <div className="ric-scheda-testa">
          <span className="ric-nome">{p.cliente || 'Cliente'}</span>
          <span className={`ric-tempo ${tempo.urgente ? 'ric-tempo--urgente' : ''}`}>
            <Clock size={15} aria-hidden="true" /> {tempo.testo}
          </span>
        </div>
        <dl className="ric-date">
          <div><dt>Ritiro</dt><dd>{giornoBreve(p.dataInizio)}{p.oraInizio && <span>ore {p.oraInizio}</span>}</dd></div>
          <div><dt>Riconsegna</dt><dd>{giornoBreve(p.dataFine)}{p.oraFine && <span>ore {p.oraFine}</span>}</dd></div>
          <div><dt>Durata</dt><dd>{giorni > 0 ? `${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` : '—'}</dd></div>
        </dl>
        <p className="ric-auto">
          <Car size={20} aria-hidden="true" /> <b>{p.categoria || '—'}</b>
          <span className="ric-listino">{listino === null ? 'prezzo da decidere' : <>da listino <b>{euro(listino)}</b></>}</span>
        </p>
        {scaduta && (
          <p className="ric-segnale ric-segnale--errore">
            <TriangleAlert size={17} aria-hidden="true" /> <span><b>Richiesta scaduta:</b> conferma solo se l'auto è ancora libera.</span>
          </p>
        )}
        {!scaduta && inviato !== null && (
          <p className="ric-segnale ric-segnale--attesa">
            <Mail size={17} aria-hidden="true" /> <span><b>Preventivo di {euro(inviato)} inviato.</b> In attesa che il cliente paghi.</span>
          </p>
        )}
        {p.note && (
          <p className="ric-segnale ric-segnale--info">
            <MessageSquare size={17} aria-hidden="true" /> <span>Ha scritto una nota: la trovi nei dettagli.</span>
          </p>
        )}
        <div className="ric-scheda-piede">
          {p.telefono ? (
            <a className="ric-tel" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}>
              <Phone size={18} aria-hidden="true" /> {p.telefono}
            </a>
          ) : <span />}
          <button type="button" className="ric-det-btn" aria-label={`Dettagli della richiesta di ${p.cliente || 'cliente'}`} onClick={() => apriDettagli(p)}>
            Dettagli <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  };

  // Riga compatta delle altre richieste.
  const rigaCompatta = ({ prenotazione: p, scadeMs, scaduta }) => {
    const tempo = scaduta ? { testo: 'Scaduta', urgente: true } : tempoRimasto(scadeMs, adesso);
    const inviato = preventivoInviato(p);
    return (
      <div key={p.id} className="ric-comp">
        <div className="ric-comp-testi">
          <span className="ric-comp-nome">{p.cliente || 'Cliente'}</span>
          <span className="ric-comp-det">
            {p.categoria || '—'} · {ggmm(p.dataInizio)} → {ggmm(p.dataFine)}{p.telefono ? ` · ${p.telefono}` : ''}
            {inviato !== null && !scaduta ? ` · preventivo ${euro(inviato)} inviato` : ''}
          </span>
        </div>
        <span className={`ric-tempo ${tempo.urgente ? 'ric-tempo--urgente' : ''}`}>{tempo.testo.replace('Scade tra ', '')}</span>
        <button type="button" className="ric-det-btn ric-det-btn--sm" aria-label={`Dettagli della richiesta di ${p.cliente || 'cliente'}`} onClick={() => apriDettagli(p)}>
          Dettagli <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <section className="ric" aria-label="Richieste dal sito da confermare">
      <div className="ric-testa">
        <span className="ric-icona" aria-hidden="true"><Inbox size={22} /></span>
        <h2 className="ric-titolo">
          Richieste dal sito da confermare <span className="ric-conto">{richieste.length}</span>
        </h2>
        <Aiuto titolo="Cosa sono?" esempio="Se non rispondi entro 24 ore la richiesta scade e l'auto torna libera.">
          Clienti che dal sito hanno chiesto un'auto. Non hanno pagato e non sanno il prezzo: chiamali, poi apri «Dettagli» per fare il prezzo e rispondere.
        </Aiuto>
      </div>
      <p className="ric-cosa">
        <Info size={18} aria-hidden="true" />
        <span><b>Cosa fare:</b> chiama il cliente, poi apri «Dettagli» per fare il prezzo e rispondere.</span>
      </p>

      {grandi.map(riga)}

      {altre.length > 0 && !altreAperte && (
        <button type="button" className="ric-mostra" onClick={() => setAltreAperte(true)}>
          Mostra le altre {altre.length}{avvisoAltre && <span className="ric-mostra-avviso"> · {avvisoAltre}</span>}
        </button>
      )}

      {altre.length > 0 && altreAperte && (
        <>
          <div className="ric-altre-titolo">Le altre {altre.length}, dalla più urgente <span>(scorri qui dentro)</span></div>
          <div className="ric-strumenti">
            {FILTRI.map(({ chiave, etichetta, n, rosso }) => (
              <button key={chiave} type="button" aria-pressed={filtro === chiave}
                className={`ric-chip ${filtro === chiave ? 'ric-chip--on' : ''} ${rosso ? 'ric-chip--rosso' : ''}`} onClick={() => setFiltro(chiave)}>
                {etichetta} <b>{n}</b>
              </button>
            ))}
            <label className="ric-cerca">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca per nome o telefono" aria-label="Cerca tra le altre richieste" />
            </label>
          </div>
          <div className="ric-scorri" tabIndex={0} role="region" aria-label={`Altre ${altre.length} richieste, scorri per vederle`}>
            {altreFiltrate.length === 0 && <p className="ric-nessuna">Nessuna richiesta corrisponde.</p>}
            {altreFiltrate.map(rigaCompatta)}
          </div>
          <button type="button" className="ric-mostra" onClick={() => setAltreAperte(false)}>Mostra meno</button>
        </>
      )}

      {/* Si nasconde mentre e' aperta una conferma: annullando si torna qui. */}
      <DettaglioRichiesta
        richiesta={daConfermare || daPreventivare || daRifiutare ? null : dettaglio}
        giorni={dettaglio ? giorniDi(dettaglio.prenotazione) : 0}
        veicoli={veicoli}
        prenotazioni={prenotazioni}
        holds={holds}
        adesso={adesso}
        modoKm={modoKm}
        prezzo={prezzoScheda}
        onPrezzo={setPrezzoScheda}
        onChiudi={() => setDettaglioId(null)}
        onConferma={apriConferma}
        onPreventivo={apriPreventivo}
        onRifiuta={setDaRifiutare}
      />

      <Dialog.Root open={daConfermare !== null} onOpenChange={(v) => { if (!v && !inCorso) setDaConfermare(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="DialogOverlay" />
          <Dialog.Content className="DialogContent confirm-dialog">
            <Dialog.Title className="confirm-dialog-title">Conferma la richiesta di {daConfermare?.cliente || 'questo cliente'}</Dialog.Title>
            <Dialog.Description className="confirm-dialog-message">
              Diventa una prenotazione: il cliente riceve un'email con il prezzo, da pagare al ritiro.
            </Dialog.Description>
            <form onSubmit={(e) => { e.preventDefault(); conferma(); }}>
              <label className="ric-campo-etichetta" htmlFor="ric-prezzo">Prezzo concordato</label>
              <p className="ric-campo-aiuto" id="ric-prezzo-aiuto">
                Quello che hai detto al cliente al telefono, per tutto il noleggio.
                {typeof daConfermare?.totaleListino === 'number' && daConfermare.totaleListino > 0 && <> Da listino sarebbe {euro(daConfermare.totaleListino)}.</>}
              </p>
              <div className="ric-campo">
                <input id="ric-prezzo" inputMode="decimal" autoFocus aria-describedby="ric-prezzo-aiuto" value={prezzo}
                  onChange={(e) => setPrezzo(e.target.value)} />
                <span aria-hidden="true">€</span>
              </div>
              {errore && <p className="ric-errore" role="alert">{errore}</p>}
              <div className="confirm-dialog-actions">
                <button type="button" onClick={() => setDaConfermare(null)} disabled={inCorso} className="confirm-dialog-btn confirm-dialog-btn-secondary">Annulla</button>
                <button type="submit" disabled={inCorso} className="confirm-dialog-btn confirm-dialog-btn-primary">
                  {inCorso ? 'Conferma in corso…' : 'Conferma e avvisa il cliente'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={daPreventivare !== null} onOpenChange={(v) => { if (!v && !inCorso) setDaPreventivare(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="DialogOverlay" />
          <Dialog.Content className="DialogContent confirm-dialog">
            <Dialog.Title className="confirm-dialog-title">Preventivo per {daPreventivare?.cliente || 'questo cliente'}</Dialog.Title>
            {esitoPreventivo ? (
              <>
                <Dialog.Description className="confirm-dialog-message">
                  {esitoPreventivo.inviaEmail
                    ? (esitoPreventivo.emailInviata
                      ? 'Email inviata al cliente con il link per accettare e pagare.'
                      : 'Il preventivo è pronto ma l\'email non è partita (manca l\'indirizzo o la posta non risponde): usa «Copia link per WhatsApp» per mandarlo a mano.')
                    : (linkCopiato ? 'Link copiato: incollalo nel messaggio al cliente.' : 'Il preventivo è pronto, ma non riesco a copiare il link: usa «Copia link».')}
                  {' '}L'auto è tenuta fino a <b>{scadenzaPreventivo(0, esitoPreventivo.scadeIl)}</b>. Quando il cliente paga, la prenotazione passa da sola tra quelle attive.
                </Dialog.Description>
                <div className="confirm-dialog-actions">
                  <button type="button" className="confirm-dialog-btn confirm-dialog-btn-secondary"
                    onClick={async () => { try { await navigator.clipboard.writeText(esitoPreventivo.link); setLinkCopiato(true); } catch { setLinkCopiato(false); } }}>
                    <Copy size={16} aria-hidden="true" /> {linkCopiato ? 'Link copiato' : 'Copia link'}
                  </button>
                  <button type="button" className="confirm-dialog-btn confirm-dialog-btn-primary" onClick={() => setDaPreventivare(null)}>Chiudi</button>
                </div>
              </>
            ) : (
              <>
                <Dialog.Description className="confirm-dialog-message">
                  Il cliente riceve un link per vedere il preventivo, accettarlo e pagare online. Fino alla scadenza l'auto resta tenuta per lui.
                </Dialog.Description>
                <form onSubmit={(e) => { e.preventDefault(); preventivo(true); }}>
                  <label className="ric-campo-etichetta" htmlFor="ric-prev-prezzo">Prezzo concordato (tutto compreso)</label>
                  <p className="ric-campo-aiuto" id="ric-prev-aiuto">
                    {daPreventivare?.chilometri?.kmDichiarati ? <>Il cliente ha dichiarato <b>{daPreventivare.chilometri.kmDichiarati} km</b>: il loro prezzo lo scrivi tu nel totale. </> : null}
                    {typeof daPreventivare?.totaleListino === 'number' && daPreventivare.totaleListino > 0 && <>Da listino sarebbe {euro(daPreventivare.totaleListino)}.</>}
                  </p>
                  <div className="ric-campo">
                    <input id="ric-prev-prezzo" inputMode="decimal" autoFocus aria-describedby="ric-prev-aiuto" value={prezzo}
                      onChange={(e) => setPrezzo(e.target.value)} />
                    <span aria-hidden="true">€</span>
                  </div>
                  <span className="ric-campo-etichetta" id="ric-prev-validita">Il preventivo è valido per</span>
                  <div className="ric-seg" role="radiogroup" aria-labelledby="ric-prev-validita">
                    {ORE_PREVENTIVO.map((o) => (
                      <button key={o} type="button" role="radio" aria-checked={ore === o} className={`ric-seg-voce ${ore === o ? 'ric-seg-voce--on' : ''}`} onClick={() => setOre(o)}>
                        {o} ore
                      </button>
                    ))}
                  </div>
                  <p className="ric-campo-aiuto">Scade <b>{scadenzaPreventivo(ore, Date.now())}</b>. Dopo, l'auto torna libera e il cliente non può più pagare.</p>
                  {errore && <p className="ric-errore" role="alert">{errore}</p>}
                  <div className="confirm-dialog-actions">
                    <button type="button" onClick={() => setDaPreventivare(null)} disabled={inCorso} className="confirm-dialog-btn confirm-dialog-btn-secondary">Annulla</button>
                    <button type="button" onClick={() => preventivo(false)} disabled={inCorso} className="confirm-dialog-btn confirm-dialog-btn-secondary">
                      <Copy size={16} aria-hidden="true" /> Copia link per WhatsApp
                    </button>
                    <button type="submit" disabled={inCorso} className="confirm-dialog-btn confirm-dialog-btn-primary">
                      {inCorso ? 'Invio in corso…' : 'Invia email con il link'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmDialog
        open={daRifiutare !== null}
        title={`Rifiutare la richiesta di ${daRifiutare?.cliente || 'questo cliente'}?`}
        message={daRifiutare?.status === 'scaduta'
          ? "L'auto è già libera. La richiesta sparisce dall'elenco."
          : "L'auto torna libera e il cliente riceve un'email gentile: può fare una nuova richiesta quando vuole."}
        cancelLabel="No, aspetta"
        confirmLabel={inCorso ? 'Un momento…' : 'Sì, rifiuta'}
        tone="danger"
        onCancel={() => { if (!inCorso) setDaRifiutare(null); }}
        onConfirm={rifiuta}
      />
    </section>
  );
}
