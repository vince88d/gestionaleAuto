import React, { useMemo, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Ban, ChevronRight, Clock, Info, MailX, Trash2, RotateCcw, Search, Download, UserX } from 'lucide-react';
import { toast } from 'react-toastify';
import { aggiornaPrenotazione, eliminaPrenotazione, messaggioErrorePrenotazione } from '../lib/firestorePrenotazioni';
import { togliDanniPrenotazioneCliente } from '../lib/firestoreClienti';
import { updatePrenotazione, deletePrenotazione } from '../store/prenotazioniSlice';
import InfoModal from '../components/InfoModal';
import ConfirmDialog from '../components/ConfirmDialog';
import { Casella, BarraSelezione } from '../components/SelezioneMultipla';
import { alterna, alternaTutti, soloPresenti, statoSelezione } from '../utils/selezione';
import {
  eNonAndata, motivoMancata, avevaPagato, importoMancata, ordinaMancate, puoEliminareDaArchivio, CAMPI_RIPRISTINO, conflittoRipristino,
  cercaArchivio, ordinaPerRecenti, importiArchivio, anniDisponibili, filtraPeriodo, riepilogoConclusi,
  riepilogoAnnullati, righeCsv, testoCsv,
} from '../utils/archivio';
import { formattaData } from '../utils/scadenze';
import '../pages/Booking.css';
import '../styles/ArchivioPrenotazioni.css';

const RIGHE_PER_PAGINA = 15;
const euro = (n) => `€ ${Number(n).toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const SPIEGAZIONE = {
  concluse: 'Noleggi finiti, con il veicolo riconsegnato: sia quelli prenotati sul sito sia quelli fatti in ufficio. Nel periodo contano per il giorno di fine noleggio.',
  annullate: 'Richieste e prenotazioni annullate, rifiutate o scadute. Non occupano nessuna auto. Nel periodo contano per il giorno in cui è successo.',
};

const ICONE_MOTIVO = { cliente: UserX, staff: Ban, rifiutata: Ban, preventivo: MailX, scaduta: Clock };
const oggiLocale = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Scarica il CSV (con BOM, cosi' Excel apre bene le lettere accentate).
function scaricaCsv(nomeFile, testo) {
  const blob = new Blob(['\uFEFF', testo], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeFile;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const periodo = (p) => `${formattaData(p.dataInizio)} → ${formattaData(p.dataFine)}`;

function ArchivioPrenotazioni() {
  const dispatch = useDispatch();
  // Le prenotazioni arrivano in tempo reale da App.js.
  const prenotazioni = useSelector((state) => state.prenotazioni);
  const clienti = useSelector((state) => state.clienti);
  const [scheda, setScheda] = useState('concluse');
  const [cerca, setCerca] = useState('');
  const [pagina, setPagina] = useState(1);
  const [dettaglio, setDettaglio] = useState(null);
  // Periodo: anno '' = tutto, mese '' = tutto l'anno. Parte dall'anno in corso.
  const [anno, setAnno] = useState(() => String(new Date().getFullYear()));
  const [mese, setMese] = useState('');
  const [daRipristinare, setDaRipristinare] = useState(null);
  const [daEliminare, setDaEliminare] = useState(null);
  // Selezione multipla (solo noleggi conclusi eliminabili): id delle prenotazioni.
  const [selezionati, setSelezionati] = useState(() => new Set());
  const [eliminaSelezione, setEliminaSelezione] = useState(false);
  const [inCorso, setInCorso] = useState(false);

  // Le eliminate (soft delete) escono dall'Archivio: si vedono solo nel Cestino.
  const visibili = useMemo(() => prenotazioni.filter((p) => !p.eliminato), [prenotazioni]);
  const concluse = useMemo(() => visibili.filter((p) => p.status === 'completata'), [visibili]);
  const annullate = useMemo(() => visibili.filter((p) => eNonAndata(p, oggiLocale())), [visibili]);
  const anni = useMemo(() => {
    const presenti = anniDisponibili([...concluse, ...annullate]);
    const corrente = String(new Date().getFullYear());
    return presenti.includes(corrente) ? presenti : [corrente, ...presenti];
  }, [concluse, annullate]);
  const periodoScelto = { anno, mese: anno ? mese : '' };
  const conclusePeriodo = filtraPeriodo(concluse, periodoScelto);
  const annullatePeriodo = filtraPeriodo(annullate, periodoScelto);
  const elenco = scheda === 'concluse'
    ? ordinaPerRecenti(cercaArchivio(conclusePeriodo, cerca))
    : ordinaMancate(cercaArchivio(annullatePeriodo, cerca));
  const totConclusi = riepilogoConclusi(elenco);
  const totAnnullati = riepilogoAnnullati(elenco);
  const nomePeriodo = !anno ? 'tutto l\'archivio' : mese ? `${MESI[Number(mese) - 1]} ${anno}` : `tutto il ${anno}`;

  const esporta = () => {
    const tipo = scheda === 'concluse' ? 'conclusi' : 'annullati';
    const parte = !anno ? 'tutto' : mese ? `${anno}-${mese}` : anno;
    scaricaCsv(`archivio-${tipo}-${parte}.csv`, testoCsv(righeCsv(elenco, tipo)));
  };
  // Selezionabili: i conclusi eliminabili di tutto l'elenco mostrato (anche nelle altre pagine).
  const selezionabili = scheda === 'concluse' ? elenco.filter(puoEliminareDaArchivio).map((p) => p.id) : [];
  const scelti = soloPresenti(selezionati, selezionabili);
  const eliminaScelti = async () => {
    setEliminaSelezione(false);
    setInCorso(true);
    const esiti = await Promise.allSettled([...scelti].map(async (id) => {
      await eliminaPrenotazione(id);
      dispatch(deletePrenotazione(id));
    }));
    setInCorso(false);
    setSelezionati(new Set());
    const fallite = esiti.filter((e) => e.status === 'rejected');
    fallite.forEach((e) => console.error('Errore eliminazione prenotazione:', e.reason));
    const ok = esiti.length - fallite.length;
    if (ok > 0) toast.success(ok === 1 ? 'Noleggio eliminato.' : `${ok} noleggi eliminati.`);
    if (fallite.length > 0) toast.error(`${fallite.length} non ${fallite.length === 1 ? 'è stato eliminato' : 'sono stati eliminati'}: riprova.`);
  };
  const numeroPagine = Math.ceil(elenco.length / RIGHE_PER_PAGINA);
  const paginaValida = Math.min(pagina, Math.max(numeroPagine, 1));
  const daMostrare = elenco.slice((paginaValida - 1) * RIGHE_PER_PAGINA, paginaValida * RIGHE_PER_PAGINA);

  const cambiaScheda = (nuova) => { setScheda(nuova); setPagina(1); };

  // Ripristino: prima si controlla che il veicolo sia ancora libero in quelle
  // date, poi si chiede conferma.
  const chiediRipristino = (p) => {
    const conflitto = conflittoRipristino(p, prenotazioni);
    if (conflitto) {
      toast.error(
        `Non si può ripristinare: ${p.targa} è già prenotato da ${conflitto.cliente || 'un altro cliente'} `
        + `(${periodo(conflitto)}). Sposta prima quella prenotazione o cambia veicolo.`
      );
      return;
    }
    setDaRipristinare(p);
  };

  // Rimette attivo un noleggio concluso: toglie i dati della riconsegna dalla
  // prenotazione e le voci di danno dal suo cliente. Solo quei documenti.
  const ripristina = async () => {
    const p = daRipristinare;
    setDaRipristinare(null);
    if (!p) return;
    try {
      await aggiornaPrenotazione(p.id, CAMPI_RIPRISTINO, { statoAtteso: 'completata' });
      dispatch(updatePrenotazione({ ...p, ...CAMPI_RIPRISTINO }));
      const cf = (p.codiceFiscale || '').trim().toUpperCase();
      const cliente = cf && clienti.find((c) => (c.codiceFiscale || '').toUpperCase() === cf);
      if (cliente) {
        await togliDanniPrenotazioneCliente(cliente.id, p.id).catch((error) => {
          console.error('Storico danni del cliente non aggiornato:', error);
        });
      }
      toast.success(`Noleggio di ${p.cliente || 'cliente'} di nuovo attivo: lo trovi in Prenotazioni.`);
    } catch (error) {
      console.error('Errore ripristino prenotazione:', error);
      toast.error(messaggioErrorePrenotazione(error, 'Errore durante il ripristino.'));
    }
  };

  const elimina = async () => {
    const p = daEliminare;
    setDaEliminare(null);
    if (!p || !puoEliminareDaArchivio(p)) return;
    try {
      await eliminaPrenotazione(p.id);
      dispatch(deletePrenotazione(p.id));
      toast.success('Noleggio eliminato.');
    } catch (error) {
      console.error('Errore eliminazione prenotazione:', error);
      toast.error("Errore nell'eliminazione.");
    }
  };

  return (
    <div className="bookings-container">
      <div className="bk-toolbar">
        <div>
          <h1 className="bk-titolo">Archivio</h1>
          <span className="bk-conteggio">
            {concluse.length} {concluse.length === 1 ? 'noleggio concluso' : 'noleggi conclusi'} · {annullate.length} {annullate.length === 1 ? 'non andata' : 'non andate'} a buon fine
          </span>
        </div>
        <div className="bk-azioni">
          <div className="arc-periodo" role="group" aria-label="Periodo">
            <select value={anno} onChange={(e) => { setAnno(e.target.value); setPagina(1); }} aria-label="Anno">
              <option value="">Tutti gli anni</option>
              {anni.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select value={mese} onChange={(e) => { setMese(e.target.value); setPagina(1); }} aria-label="Mese" disabled={!anno}>
              <option value="">Tutto l'anno</option>
              {MESI.map((nome, i) => (
                <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome.charAt(0).toUpperCase() + nome.slice(1)}</option>
              ))}
            </select>
          </div>
          <label className="bk-cerca">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Cerca cliente, targa, veicolo…"
              aria-label="Cerca nell'archivio"
              value={cerca}
              onChange={(e) => { setCerca(e.target.value); setPagina(1); }}
            />
          </label>
          <button type="button" className="bk-btn" onClick={esporta} disabled={elenco.length === 0} title="Scarica l'elenco mostrato, per Excel o il commercialista">
            <Download size={16} aria-hidden="true" /> Esporta CSV
          </button>
        </div>
      </div>

      <div className="bk-barra">
        <div className="bookings-filtri" role="tablist" aria-label="Archivio">
          {[['concluse', 'Noleggi conclusi', conclusePeriodo.length], ['annullate', 'Non andate a buon fine', annullatePeriodo.length]].map(([chiave, etichetta, n]) => (
            <button
              key={chiave}
              type="button"
              role="tab"
              aria-selected={scheda === chiave}
              className={`bookings-filtro ${scheda === chiave ? 'bookings-filtro--attivo' : ''}`}
              onClick={() => cambiaScheda(chiave)}
            >
              {etichetta} <span className="bookings-filtro-conto">{n}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="arc-spiegazione">{SPIEGAZIONE[scheda]}</p>

      <div className="arc-totali" aria-live="polite">
        <span className="arc-totali-periodo">{nomePeriodo.charAt(0).toUpperCase() + nomePeriodo.slice(1)}{cerca.trim() ? ' · con la ricerca' : ''}</span>
        {scheda === 'concluse' ? (
          <>
            <span><strong>{totConclusi.numero}</strong> {totConclusi.numero === 1 ? 'noleggio' : 'noleggi'}</span>
            <span>Incassato <strong>{euro(totConclusi.incassato)}</strong></span>
          </>
        ) : (
          <>
            <span><strong>{totAnnullati.numero}</strong> in tutto</span>
            <span>Pagato <strong>{euro(totAnnullati.pagato)}</strong></span>
            <span>Rimborsato <strong>{euro(totAnnullati.rimborsato)}</strong></span>
            <span>Penali trattenute <strong>{euro(totAnnullati.trattenuto)}</strong></span>
          </>
        )}
      </div>

      {scelti.size > 0 && selezionabili.length > 0 && (
        <p className="sel-info" aria-live="polite">
          Selezionati <b>{scelti.size} di {selezionabili.length}</b> {selezionabili.length === 1 ? 'noleggio' : 'noleggi'} ({nomePeriodo}{cerca.trim() ? ', con la ricerca' : ''}), anche nelle altre pagine.
          {scelti.size < selezionabili.length && (
            <> <button type="button" className="sel-barra-link arc-link" onClick={() => setSelezionati(new Set(selezionabili))}>Seleziona tutti i {selezionabili.length}</button></>
          )}
        </p>
      )}

      <div className="bk-elenco">
        <table className="bk-tabella">
          <thead>
            <tr>
              {scheda === 'concluse' && (
                <th className="arc-sel">
                  <Casella stato={statoSelezione(scelti, selezionabili)} onChange={() => setSelezionati(alternaTutti(scelti, selezionabili))} etichetta="Seleziona tutti i noleggi mostrati" />
                </th>
              )}
              <th>Cliente</th>
              <th>Veicolo</th>
              <th>Periodo</th>
              <th className="bk-destra">Importo</th>
              <th>{scheda === 'concluse' ? 'Rientro' : 'Cosa è successo'}</th>
              <th aria-label="Azioni" />
            </tr>
          </thead>
          <tbody>
            {daMostrare.length === 0 ? (
              <tr>
                <td colSpan={7} className="bk-vuoto">
                  {cerca.trim()
                    ? `Nessun risultato per “${cerca.trim()}”.`
                    : scheda === 'concluse' ? `Nessun noleggio concluso in ${nomePeriodo}.` : `Niente di annullato, rifiutato o scaduto in ${nomePeriodo}.`}
                </td>
              </tr>
            ) : daMostrare.map((p) => {
              const { totale, rimborsato, trattenuto } = importiArchivio(p);
              const mancata = scheda === 'annullate' ? motivoMancata(p) : null;
              const IconaMotivo = mancata && ICONE_MOTIVO[mancata.tipo];
              const importo = mancata ? importoMancata(p) : totale;
              return (
                <tr key={p.id} className={`bk-riga ${scelti.has(p.id) ? 'arc-riga--scelta' : ''}`} onClick={() => setDettaglio(p)}>
                  {scheda === 'concluse' && (
                    <td className="arc-sel" onClick={(e) => e.stopPropagation()}>
                      {puoEliminareDaArchivio(p) && (
                        <Casella stato={scelti.has(p.id) ? 'tutti' : 'nessuno'} onChange={() => setSelezionati(alterna(scelti, p.id))} etichetta={`Seleziona il noleggio di ${p.cliente || 'cliente'}`} />
                      )}
                    </td>
                  )}
                  <td>
                    <span className="bk-principale">{p.cliente || '—'}</span>
                    {mancata && p.telefono
                      ? <span className="bk-secondario">{p.telefono}</span>
                      : p.emailCliente && <span className="bk-secondario">{p.emailCliente}</span>}
                  </td>
                  <td>
                    <span className="bk-principale">{p.veicolo || p.categoria || '—'}</span>
                    {p.targa && <span className="bk-targa">{p.targa}</span>}
                  </td>
                  <td><span className="bk-principale">{periodo(p)}</span></td>
                  <td className="bk-destra">
                    <span className="bk-principale">{importo ? euro(importo) : '—'}</span>
                    {mancata && (
                      <span className="bk-secondario arc-importi">
                        {rimborsato > 0 ? `rimborsati ${euro(rimborsato)}` : avevaPagato(p) ? 'nessun rimborso' : 'mai pagato'}
                        {trattenuto > 0 && ` · penale ${euro(trattenuto)}`}
                      </span>
                    )}
                  </td>
                  <td>
                    {scheda === 'concluse' ? (
                      <>
                        <span className="bk-principale">{p.dataRientroEffettiva ? formattaData(p.dataRientroEffettiva.slice(0, 10)) : '—'}</span>
                        {p.descrizioneDanno && (
                          <span className="bk-secondario arc-danno">{p.daRiparare ? 'Danno da riparare' : 'Danno segnalato'}</span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className={`arc-motivo arc-motivo--${mancata.tono}`}>
                          <IconaMotivo size={16} strokeWidth={1.75} aria-hidden="true" /> {mancata.testo}
                        </span>
                        <span className="bk-secondario">{mancata.data ? formattaData(mancata.data.slice(0, 10)) : '—'}</span>
                      </>
                    )}
                  </td>
                  <td className="bk-azioni-riga" onClick={(e) => e.stopPropagation()}>
                    {scheda === 'concluse' && (
                      <button type="button" className="bk-btn bk-btn--piccolo" onClick={() => chiediRipristino(p)} title="Rimetti tra le prenotazioni attive">
                        <RotateCcw size={15} aria-hidden="true" /> <span className="bk-btn-testo">Ripristina</span>
                      </button>
                    )}
                    {scheda === 'concluse' && puoEliminareDaArchivio(p) && (
                      <button type="button" className="bk-btn bk-btn--piccolo bk-btn--icona arc-elimina" onClick={() => setDaEliminare(p)} title="Elimina" aria-label="Elimina">
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                    {mancata ? (
                      <button type="button" className="bk-btn bk-btn--piccolo" onClick={() => setDettaglio(p)}>
                        Dettagli <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    ) : (
                      <button type="button" className="bk-btn bk-btn--piccolo bk-btn--icona" onClick={() => setDettaglio(p)} title="Dettagli" aria-label="Dettagli">
                        <Info size={16} aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {numeroPagine > 1 && (
          <div className="bk-pagine">
            {[...Array(numeroPagine)].map((_, i) => (
              <button
                key={i}
                type="button"
                className={paginaValida === i + 1 ? 'bk-pagina--attiva' : ''}
                onClick={() => setPagina(i + 1)}
              >
                {i + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <BarraSelezione conteggio={scelti.size} onDeseleziona={() => setSelezionati(new Set())}>
        <button type="button" className="sel-barra-btn sel-barra-btn--pericolo" onClick={() => setEliminaSelezione(true)} disabled={inCorso}>
          <Trash2 size={15} aria-hidden="true" /> Elimina ({scelti.size})
        </button>
      </BarraSelezione>

      <ConfirmDialog
        open={eliminaSelezione}
        onCancel={() => setEliminaSelezione(false)}
        onConfirm={eliminaScelti}
        title={`Eliminare ${scelti.size} ${scelti.size === 1 ? 'noleggio' : 'noleggi'}?`}
        message="Finiscono nel Cestino e restano recuperabili per 6 mesi, poi vengono cancellati per sempre. Spariscono dagli incassi della Dashboard e dallo storico dei clienti."
        confirmLabel={`Elimina ${scelti.size}`}
        tone="danger"
      />

      <InfoModal
        isOpen={dettaglio !== null}
        onClose={() => setDettaglio(null)}
        prenotazione={dettaglio}
        soloLettura
      />

      <ConfirmDialog
        open={daRipristinare !== null}
        onCancel={() => setDaRipristinare(null)}
        onConfirm={ripristina}
        title="Ripristinare il noleggio?"
        message={daRipristinare
          ? `Il noleggio di ${daRipristinare.cliente || 'cliente'} (${daRipristinare.targa}, ${periodo(daRipristinare)}) torna tra le prenotazioni attive. Si cancellano la data di rientro e i danni registrati alla riconsegna${daRipristinare.descrizioneDanno ? ` («${daRipristinare.descrizioneDanno}»)` : ''}: dopo andrà concluso di nuovo.`
          : ''}
        confirmLabel="Ripristina"
      />

      <ConfirmDialog
        open={daEliminare !== null}
        onCancel={() => setDaEliminare(null)}
        onConfirm={elimina}
        title="Eliminare il noleggio?"
        message={daEliminare
          ? `Sposto nel Cestino il noleggio di ${daEliminare.cliente || 'cliente'} (${daEliminare.targa || '—'}, ${periodo(daEliminare)}, ${euro(importiArchivio(daEliminare).totale)}). Sparisce dagli incassi della Dashboard e dallo storico del cliente; resta recuperabile dal Cestino per 6 mesi, poi viene cancellato per sempre.`
          : ''}
        confirmLabel="Elimina"
        tone="danger"
      />
    </div>
  );
}

export default ArchivioPrenotazioni;
