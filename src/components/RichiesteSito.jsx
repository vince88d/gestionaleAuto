import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CalendarArrowDown, CalendarArrowUp, ChevronRight, Clock, Copy, Hourglass, Inbox, MessageSquare, Phone, PhoneCall, Search, TriangleAlert } from 'lucide-react';
import DettaglioRichiesta from './DettaglioRichiesta';
import ComponiPreventivo from './ComponiPreventivo';
import ConfirmDialog from './ConfirmDialog';
import Aiuto from './Aiuto';
import { calcolaGiorniNoleggio } from '../utils/giorniNoleggio';
import { euro } from '../utils/protezioni';
import {
  contaRichieste, contoRichiesta, filtraRichieste, giornoMedio, RICHIESTE_VISIBILI,
  leggiPrezzo, modoPagamento, ORE_PREVENTIVO_DEFAULT, preventivoInviato, richiesteDaGestire, scadenzaPreventivo, tempoRimasto,
  millisRitiro, ordinaPerStato, riassuntoStati, scadutaQuando, statoRichiesta, telefonoLeggibile,
} from '../utils/richiesteSito';
import { confermaRichiestaSito, inviaPreventivoRichiesta, messaggioErroreRichiesta, rifiutaRichiestaSito } from '../lib/richiesteSito';
import { useFormuleKm } from '../lib/firestoreChilometri';
import { giornoLocale } from '../utils/scadenze';
import { ascoltaPagamentoInSede } from '../lib/firestoreSito';
import { riepilogoVoci, vociIniziali } from '../utils/componiPreventivo';
import './BookingModal.css';
import './RichiesteSito.css';

// «Richieste dal sito da confermare», in cima a Prenotazioni e Dashboard: i
// clienti che dal sito (modalita' «Solo richieste») hanno chiesto un'auto senza
// pagare. Lo staff li chiama, dice il prezzo e conferma o rifiuta. Ogni
// richiesta tiene l'auto per 24 ore: il tempo rimasto si vede.
// Non mostra nulla se non ce ne sono.
// Mockup: formiarent-documenti/mockup/gestionale-aiuti-e-richieste.html (parte C)
// Una riga per richiesta: a sinistra a che punto e' e cosa fare, a destra un
// solo pulsante, pieno («Rispondi») solo dove tocca allo staff. Prima quelle da
// rispondere; ne restano visibili tre, le altre si aprono a richiesta.
// Mockup: formiarent-documenti/mockup/gestionale-richieste-compatte-v13.html
export default function RichiesteSito({ prenotazioni, veicoli, holds, oggi }) {
  // Si aggiorna ogni minuto per il conto alla rovescia.
  const [adesso, setAdesso] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAdesso(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const richieste = useMemo(() => ordinaPerStato(richiesteDaGestire(prenotazioni, adesso, oggi)), [prenotazioni, adesso, oggi]);

  const [daConfermare, setDaConfermare] = useState(null);
  const [prezzo, setPrezzo] = useState('');
  // Preventivo con link: finestra con le voci e la validita'; dopo l'invio mostra l'esito.
  // La bozza resta se si torna indietro senza cambiare il prezzo nella richiesta.
  const [bozza, setBozza] = useState(null);
  const [daPreventivare, setDaPreventivare] = useState(null);
  const [ore, setOre] = useState(ORE_PREVENTIVO_DEFAULT);
  const [pagamento, setPagamento] = useState('online');
  const [inSede, setInSede] = useState(true);
  useEffect(() => ascoltaPagamentoInSede(setInSede, (err) => console.error('Errore lettura pagamento in sede:', err)), []);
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
  // Tante richieste: oltre le prime tre si aprono con «Mostra le altre» (filtri e ricerca).
  const [altreAperte, setAltreAperte] = useState(false);
  const [filtro, setFiltro] = useState('tutte');
  const [cerca, setCerca] = useState('');

  if (richieste.length === 0) return null;

  const visibili = richieste.slice(0, RICHIESTE_VISIBILI);
  const altre = richieste.slice(RICHIESTE_VISIBILI);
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
  const quando = (data, ora) => `${String(data || '').slice(0, 10) === oggi ? 'oggi' : giornoMedio(data)}${ora ? `, ${ora}` : ''}`;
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
    if (bozza?.id !== p.id || bozza.base !== prezzoScheda) {
      const voci = vociIniziali(p, giorniDi(p), { modoKm });
      const scritto = leggiPrezzo(prezzoScheda);
      setBozza({
        id: p.id,
        base: prezzoScheda,
        voci,
        // Il prezzo della richiesta (scritto o gia' inviato) se le voci danno altro.
        riferimento: scritto !== null && scritto !== riepilogoVoci(voci).totale ? scritto : null,
      });
    }
    setOre(ORE_PREVENTIVO_DEFAULT);
    setPagamento(inSede ? modoPagamento(p).id : 'online');
    setEsitoPreventivo(null);
    setLinkCopiato(false);
    setErrore(null);
  };
  // inviaEmail false: solo il link, copiato negli appunti per mandarlo a mano (WhatsApp).
  const preventivo = async (inviaEmail) => {
    const { voci, totale, manca } = riepilogoVoci(bozza.voci);
    if (manca) { setErrore(manca); return; }
    setInCorso(true);
    setErrore(null);
    try {
      const esito = await inviaPreventivoRichiesta(daPreventivare.id, totale, ore, inviaEmail, voci, inSede ? pagamento : 'online');
      let copiato = false;
      if (!inviaEmail) {
        try { await navigator.clipboard.writeText(esito.link); copiato = true; } catch { copiato = false; }
      }
      setLinkCopiato(copiato);
      setDettaglioId(null);
      setEsitoPreventivo({ ...esito, inviaEmail, pagamento: inSede ? pagamento : 'online' });
      setBozza(null);
    } catch (err) {
      setErrore(messaggioErroreRichiesta(err));
    } finally {
      setInCorso(false);
    }
  };
  // Preventivo ancora valido: «ha accettato al telefono» conferma quella cifra e nessun'altra.
  const preventivoAperto = (p) => richieste.some((r) => r.prenotazione.id === p?.id && statoRichiesta(r) === 'attesa');
  const alTelefono = preventivoAperto(daConfermare);
  // Ritiro passato: con il giorno passato non si conferma, con la sola ora si avvisa (come sul server).
  const oraRitiroPassata = Boolean(daConfermare) && (millisRitiro(daConfermare.dataInizio, daConfermare.oraInizio) ?? Infinity) <= Date.now();
  const giornoRitiroPassato = Boolean(daConfermare) && String(daConfermare.dataInizio || '').slice(0, 10) < giornoLocale();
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

  const STATI = {
    rispondere: { Icona: PhoneCall, titolo: 'Da rispondere', cosa: 'Chiama e fai il prezzo' },
    attesa: { Icona: Hourglass, titolo: 'Attesa cliente', cosa: 'Preventivo inviato: aspetta' },
    scaduta: { Icona: TriangleAlert, titolo: 'Scaduta', cosa: "Controlla se l'auto c'è" },
  };

  const riga = (r) => {
    const { prenotazione: p, scadeMs, scaduta } = r;
    const stato = statoRichiesta(r);
    const { Icona, titolo, cosa } = STATI[stato];
    const tempo = scaduta ? { testo: scadutaQuando(scadeMs, adesso), urgente: true } : tempoRimasto(scadeMs, adesso);
    const inviato = preventivoInviato(p);
    const giorni = giorniDi(p);
    const { listino } = contoRichiesta(p, giorni);
    const prezzoRiga = inviato ?? listino;
    const tocca = stato === 'rispondere';
    const chi = p.cliente || 'cliente';
    return (
      <article key={p.id} className="ric-riga">
        <div className={`ric-stato ric-stato--${stato}`}>
          <b><Icona size={18} strokeWidth={1.75} aria-hidden="true" /> {titolo}</b>
          <span>{cosa}</span>
        </div>
        <div className="ric-chi">
          <span className="ric-nome">{p.cliente || 'Cliente'}</span>
          {p.telefono && (
            <a className="ric-tel" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}>
              <Phone size={18} strokeWidth={1.75} aria-hidden="true" /> {telefonoLeggibile(p.telefono)}
            </a>
          )}
        </div>
        <div className="ric-riga-quando">
          <p>
            <span className="ric-ritiro"><CalendarArrowUp size={18} strokeWidth={1.75} role="img" aria-label="Ritiro" /> {quando(p.dataInizio, p.oraInizio)}</span>
            <span className="ric-riconsegna"><CalendarArrowDown size={18} strokeWidth={1.75} role="img" aria-label="Riconsegna" /> {quando(p.dataFine, p.oraFine)}</span>
          </p>
          <small>
            {p.categoria || '—'}{giorni > 0 && ` · ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}`}
            {p.note && <span className="ric-riga-nota"><MessageSquare size={18} strokeWidth={1.75} aria-hidden="true" /> ha scritto una nota</span>}
          </small>
        </div>
        <div className="ric-soldi">
          {prezzoRiga === null ? <small>prezzo da decidere</small> : (
            <>
              <b>{euro(prezzoRiga)}</b>
              <small>{inviato !== null ? 'preventivo' : 'da listino'}</small>
            </>
          )}
        </div>
        <div className="ric-azione">
          <span className={`ric-scade ${tempo.urgente ? 'ric-scade--urgente' : ''}`}>
            <Clock size={18} strokeWidth={1.75} aria-hidden="true" /> {tempo.testo}
          </span>
          <button type="button" className={`ric-det-btn ${tocca ? '' : 'ric-det-btn--bordo'}`}
            aria-label={tocca ? `Rispondi alla richiesta di ${chi}` : `Dettagli della richiesta di ${chi}`} onClick={() => apriDettagli(p)}>
            {tocca ? 'Rispondi' : 'Dettagli'} <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <section className="ric" aria-label="Richieste dal sito da confermare">
      <div className="ric-testa">
        <Inbox size={22} strokeWidth={1.75} aria-hidden="true" />
        <h2 className="ric-titolo">Richieste dal sito</h2>
        <span className="ric-riassunto">{riassuntoStati(richieste)}</span>
        <Aiuto titolo="Cosa sono?" esempio="Se non rispondi entro 24 ore la richiesta scade e l'auto torna libera.">
          Clienti che dal sito hanno chiesto un'auto. Non hanno pagato e non sanno il prezzo: chiamali, poi premi «Rispondi» per fare il prezzo.
        </Aiuto>
      </div>

      <div className="ric-righe">{visibili.map(riga)}</div>

      {altre.length > 0 && !altreAperte && (
        <button type="button" className="ric-mostra" onClick={() => setAltreAperte(true)}>
          Mostra le altre {altre.length}{avvisoAltre && <span className="ric-mostra-avviso"> · {avvisoAltre}</span>}
        </button>
      )}

      {altre.length > 0 && altreAperte && (
        <>
          <div className="ric-altre-titolo">Le altre {altre.length} <span>(scorri qui dentro)</span></div>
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
            {altreFiltrate.map(riga)}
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
            <Dialog.Title className="confirm-dialog-title">
              {alTelefono ? `${daConfermare?.cliente || 'Il cliente'} ha accettato al telefono?` : `Conferma la richiesta di ${daConfermare?.cliente || 'questo cliente'}`}
            </Dialog.Title>
            <Dialog.Description className="confirm-dialog-message">
              Diventa una prenotazione: il cliente riceve un'email con il prezzo, da pagare al ritiro.
              {alTelefono && ' Il link del preventivo smette di funzionare: non potrà più pagare online.'}
            </Dialog.Description>
            {oraRitiroPassata && (
              <p className="ric-errore" role="alert">
                {giornoRitiroPassato
                  ? 'Il giorno del ritiro è già passato: non si può confermare. Se il cliente viene ancora, inserisci una nuova prenotazione.'
                  : `L’ora del ritiro (${daConfermare.oraInizio}) è già passata: conferma solo se il cliente viene lo stesso.`}
              </p>
            )}
            <form onSubmit={(e) => { e.preventDefault(); conferma(); }}>
              <label className="ric-campo-etichetta" htmlFor="ric-prezzo">Prezzo concordato</label>
              <p className="ric-campo-aiuto" id="ric-prezzo-aiuto">
                {alTelefono ? 'È quello del preventivo inviato. Per cambiarlo torna indietro e usa «Modifica preventivo».' : 'Quello che hai detto al cliente al telefono, per tutto il noleggio.'}
                {!alTelefono && typeof daConfermare?.totaleListino === 'number' && daConfermare.totaleListino > 0 && <> Da listino sarebbe {euro(daConfermare.totaleListino)}.</>}
              </p>
              <div className="ric-campo">
                <input id="ric-prezzo" inputMode="decimal" autoFocus aria-describedby="ric-prezzo-aiuto" value={prezzo} readOnly={alTelefono}
                  onChange={(e) => setPrezzo(e.target.value)} />
                <span aria-hidden="true">€</span>
              </div>
              {errore && <p className="ric-errore" role="alert">{errore}</p>}
              <div className="confirm-dialog-actions">
                <button type="button" onClick={() => setDaConfermare(null)} disabled={inCorso} className="confirm-dialog-btn confirm-dialog-btn-secondary">Annulla</button>
                <button type="submit" disabled={inCorso || giornoRitiroPassato} className="confirm-dialog-btn confirm-dialog-btn-primary">
                  {inCorso ? 'Conferma in corso…' : 'Conferma e avvisa il cliente'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {daPreventivare && !esitoPreventivo && bozza && (
        <ComponiPreventivo
          richiesta={daPreventivare}
          giorni={giorniDi(daPreventivare)}
          voci={bozza.voci}
          onVoci={(voci) => { setErrore(null); setBozza((b) => ({ ...b, voci })); }}
          ore={ore}
          onOre={setOre}
          pagamento={pagamento}
          onPagamento={setPagamento}
          inSede={inSede}
          riferimento={bozza.riferimento}
          errore={errore}
          inCorso={inCorso}
          onIndietro={() => setDaPreventivare(null)}
          onInvia={preventivo}
        />
      )}

      <Dialog.Root open={daPreventivare !== null && esitoPreventivo !== null} onOpenChange={(v) => { if (!v) setDaPreventivare(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="DialogOverlay" />
          <Dialog.Content className="DialogContent confirm-dialog">
            <Dialog.Title className="confirm-dialog-title">Preventivo per {daPreventivare?.cliente || 'questo cliente'}</Dialog.Title>
            {esitoPreventivo && (
              <>
                <Dialog.Description className="confirm-dialog-message">
                  {esitoPreventivo.inviaEmail
                    ? (esitoPreventivo.emailInviata
                      ? 'Email inviata al cliente con il link per accettare.'
                      : 'Il preventivo è pronto ma l\'email non è partita (manca l\'indirizzo o la posta non risponde): usa «Copia link per WhatsApp» per mandarlo a mano.')
                    : (linkCopiato ? 'Link copiato: incollalo nel messaggio al cliente.' : 'Il preventivo è pronto, ma non riesco a copiare il link: usa «Copia link».')}
                  {' '}L'auto è tenuta fino a <b>{scadenzaPreventivo(0, esitoPreventivo.scadeIl)}</b>. Quando il cliente {esitoPreventivo.pagamento === 'online' ? 'paga' : 'accetta'}, la prenotazione passa da sola tra quelle attive.
                </Dialog.Description>
                <div className="confirm-dialog-actions">
                  <button type="button" className="confirm-dialog-btn confirm-dialog-btn-secondary"
                    onClick={async () => { try { await navigator.clipboard.writeText(esitoPreventivo.link); setLinkCopiato(true); } catch { setLinkCopiato(false); } }}>
                    <Copy size={16} aria-hidden="true" /> {linkCopiato ? 'Link copiato' : 'Copia link'}
                  </button>
                  <button type="button" className="confirm-dialog-btn confirm-dialog-btn-primary" onClick={() => setDaPreventivare(null)}>Chiudi</button>
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <ConfirmDialog
        open={daRifiutare !== null}
        title={`${preventivoAperto(daRifiutare) ? 'Annullare' : 'Rifiutare'} la richiesta di ${daRifiutare?.cliente || 'questo cliente'}?`}
        message={daRifiutare?.status === 'scaduta'
          ? "L'auto è già libera. La richiesta sparisce dall'elenco."
          : "L'auto torna libera e il cliente riceve un'email gentile: può fare una nuova richiesta quando vuole."}
        cancelLabel="No, aspetta"
        confirmLabel={inCorso ? 'Un momento…' : preventivoAperto(daRifiutare) ? 'Sì, annulla' : 'Sì, rifiuta'}
        tone="danger"
        onCancel={() => { if (!inCorso) setDaRifiutare(null); }}
        onConfirm={rifiuta}
      />
    </section>
  );
}
