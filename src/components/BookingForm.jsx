import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { toast } from 'react-toastify';
import DatePicker from 'react-datepicker';
import { it } from 'date-fns/locale';
import 'react-datepicker/dist/react-datepicker.css';
import { Check, Search, UserPlus, Phone, Mail, ShieldCheck, FileWarning, ArrowDown, AlertTriangle, KeyRound, CalendarCheck, ArrowUpRight, ArrowDownLeft, Plus } from 'lucide-react';
import ClienteFormModal from './ClienteFormModal';
import SceltaVeicolo from './SceltaVeicolo';
import { scorriAlPrimoErrore } from '../utils/scorriAlPrimoErrore';
import SceltaProtezioneExtra from './SceltaProtezioneExtra';
import { addCliente, updateCliente } from '../store/clientiSlice';
import { creaCliente, aggiornaCliente, messaggioErroreCliente } from '../lib/firestoreClienti';
import { giorniOccupati, occupantiTranne, pagataSulSito } from '../utils/regolePrenotazione';
import { pezziOccupati, preventivoPrenotazione, scelteIniziali, totaleSceglibile } from '../utils/sceltaExtra';
import { protezioneImpostata, euro as euroTondo } from '../utils/protezioni';
import { normalizzaOptional } from '../utils/optional';
import { haScelteDaFare, testoScelte } from '../utils/riepilogoScelte';
import { ciSonoScelte, nomeFormula } from '../utils/chilometri';
import { prezzoPrenotazione } from '../utils/dashboard';
import { confrontaConListino } from '../utils/prezzoListino';
import { cercaClienti, prenotazioniDelCliente } from '../utils/validaCliente';
import { formattaData, giornoLocale } from '../utils/scadenze';
import {
  DURATE_RAPIDE, dateRapide, giorniDelNoleggio, statoPassi, validaNuovaPrenotazione, datiDaCliente, documentiCompleti,
} from '../utils/nuovaPrenotazione';
import { useOrari } from '../lib/firestoreOrari';
import { controlloAbbinamento, statoPatente, testoDurataPatente, AVVISO_CONTROLLO, statoVelocita, testoVelocita } from '../utils/neopatentati';
import { chiedeEta, opzioniEtaGestionale, normalizzaEtaConducenti, testoSupplemento } from '../utils/etaConducenti';
import { oreDelMenu, oraBreve, oraPerGiorno, oreSelezionabili, avvisoFuoriOrario, avvisoGiornoInPiu } from '../utils/orari';
import './BookingForm.css';
import '../styles/Prenotazione.css';
import './NuovaPrenotazione.css';

// Legame con il cliente in anagrafica e dati dello straniero senza codice fiscale: si svuotano insieme al cliente.
const CAMPI_IDENTITA_VUOTI = {
  idCliente: undefined, senzaCodiceFiscale: undefined, dataNascita: undefined, luogoNascita: undefined,
  tipoDocumento: undefined, documento: undefined, nazionalita: undefined,
};

const CAMPI_VUOTI = {
  cliente: '', telefono: '', emailCliente: '', codiceFiscale: '', patente: '',
  veicolo: '', targa: '', dataInizio: '', dataFine: '', oraInizio: '', oraFine: '', prezzoGiornaliero: '',
  // '' = nella fascia senza supplemento, 'oltre' = oltre l'eta' massima.
  etaConducente: '',
  // Data di rilascio della patente ('AAAA-MM-GG'): per i limiti dei neopatentati.
  rilascioPatente: '',
};
const nomeVeicolo = (v) => [v?.marca, v?.modello].filter(Boolean).join(' ') || v?.targa || '';
const euro = (valore) => `${Number(valore || 0).toFixed(2).replace('.', ',')} €`;
const dataCorta = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const versoData = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`) : null);
const daData = (date) => (date ? giornoLocale(date) : '');

// Ora accanto alla data, ogni 30 minuti, solo nell'arco della giornata di
// lavoro (vedi oreDelMenu). Le ore in cui la sede e' chiusa
// si vedono grigie con "chiuso" e non si scelgono, a meno che lo staff non
// chieda "Orario fuori apertura" (accordo con il cliente: compare l'avviso).
// `aperte`: ore di apertura di quel giorno (null = orari non ancora arrivati).
// "—" solo per le prenotazioni di prima, senza ora.
function SceltaOra({ valore, onChange, etichetta, aperte, fuori, orari }) {
  return (
    <label className="np-campo np-campo--ora">
      <span className="np-etichetta">alle</span>
      <select value={valore} onChange={(e) => onChange(e.target.value)} aria-label={etichetta}>
        {!valore && <option value="">—</option>}
        {oreDelMenu(orari, fuori ? 120 : 0, valore).map((o) => {
          const chiusa = Boolean(aperte) && !aperte.includes(o);
          return (
            <option key={o} value={o} disabled={chiusa && !fuori}>
              {oraBreve(o)}{chiusa ? ' · chiuso' : ''}
            </option>
          );
        })}
      </select>
    </label>
  );
}

// Sotto data e ora: "Orario fuori apertura" per sbloccare le ore chiuse, o
// per tornare alle sole ore di apertura.
function NotaOra({ data, aperte, fuori, onFuori, onSoloApertura }) {
  if (!data || !aperte) return null;
  return (
    <p className="np-ora-nota">
      {fuori ? (
        <>
          Fuori apertura, d&apos;accordo con il cliente ·{' '}
          <button type="button" className="np-link np-link--piccolo" onClick={onSoloApertura}>Solo orari di apertura</button>
        </>
      ) : (
        <>
          {aperte.length === 0 && <><b>Sede chiusa tutto il giorno</b> · </>}
          <button type="button" className="np-link np-link--piccolo" onClick={onFuori}>Orario fuori apertura</button>
        </>
      )}
    </p>
  );
}

// Nomi dei campi per "Manca ancora:" sotto il pulsante.
const NOMI_ERRORI = {
  dataInizio: 'giorno di uscita', dataFine: 'giorno di rientro', targa: 'auto', prezzoGiornaliero: 'prezzo',
  cliente: 'cliente', telefono: 'telefono', emailCliente: 'email', codiceFiscale: 'codice fiscale',
};

// Finestra "Nuova prenotazione" (e "Modifica"). Una sola finestra con tre
// domande nell'ordine in cui le fa chi sta al banco: quando, quale auto, chi.
// A destra il riepilogo sempre visibile con il totale e il pulsante di conferma.
// Codice fiscale, patente ed email si possono lasciare vuoti: si completano
// alla consegna. Da qualunque strada si arrivi (menu, calendario, scheda
// dell'auto, ricerca della Dashboard) quello gia' scelto arriva compilato.
function BookingForm({
  onSubmit,
  initialValues,
  availableVehicles = [],
  veicoli = [],
  holds = [],
  clienti = [],
  prenotazioni = [],
  salvando = false,
  onModificato,
  // Protezioni per categoria e catalogo degli optional (vedi lib/useExtra.js).
  protezioni = {},
  catalogo = [],
  // Eta' minima/massima e supplemento giovane conducente (lib/firestoreEtaConducenti.js).
  etaConducenti = null,
  // Formule dei km (lib/firestoreChilometri.js) e prezzo del km in piu'.
  formuleKm = null,
  euroKmInPiu = 0,
}) {
  const dispatch = useDispatch();
  const bookingId = initialValues?.id;
  const sito = pagataSulSito(initialValues);
  const oggi = giornoLocale();
  const orari = useOrari();
  // Tolleranza al rientro: quella salvata sulla prenotazione, altrimenti quella di Impostazioni.
  const tolleranza = initialValues?.tolleranzaMinuti ?? orari?.tolleranzaMinuti ?? 0;

  const [dati, setDati] = useState(CAMPI_VUOTI);
  const datiIniziali = useRef(CAMPI_VUOTI);
  // 'cerca' (nessun cliente), 'scelto' (scheda del cliente), 'nuovo' (campi da scrivere)
  const [modoCliente, setModoCliente] = useState('cerca');
  const [cerca, setCerca] = useState('');
  const [conDocumenti, setConDocumenti] = useState(false);
  const [cambiaPrezzo, setCambiaPrezzo] = useState(false);
  const [tentato, setTentato] = useState(false);
  const [showAddClient, setShowAddClient] = useState(false);
  // Cliente di cui si apre la scheda in modifica (null = scheda vuota per un cliente nuovo).
  const [clienteDaModificare, setClienteDaModificare] = useState(null);
  const campoCerca = useRef(null);
  const comboRef = useRef(null);
  const [aperta, setAperta] = useState(false);
  const [versoAlto, setVersoAlto] = useState(false);
  const [evidenziato, setEvidenziato] = useState(0);
  // Domanda 4: protezione scelta ed extra (id -> quantita').
  const [scelte, setScelte] = useState(() => scelteIniziali(null));
  // "Orario fuori apertura" chiesto dallo staff per l'uscita o il rientro.
  const [fuori, setFuori] = useState({ inizio: false, fine: false });
  const scelteDiPartenza = useRef(scelte);

  // Si riparte da quello che arriva (nuova vuota, con data/auto, o modifica).
  useEffect(() => {
    const iniziali = { ...CAMPI_VUOTI };
    Object.keys(CAMPI_VUOTI).forEach((k) => {
      if (initialValues?.[k] != null) iniziali[k] = String(initialValues[k]);
    });
    iniziali.dataInizio = iniziali.dataInizio.slice(0, 10);
    iniziali.dataFine = iniziali.dataFine.slice(0, 10);
    if (iniziali.targa && !iniziali.prezzoGiornaliero) {
      const v = veicoli.find((x) => x.targa === iniziali.targa);
      if (v?.prezzo) iniziali.prezzoGiornaliero = String(v.prezzo);
    }
    setDati(iniziali);
    datiIniziali.current = iniziali;
    setModoCliente(iniziali.cliente ? 'scelto' : 'cerca');
    setConDocumenti(Boolean(iniziali.codiceFiscale || iniziali.patente));
    setCerca('');
    setCambiaPrezzo(false);
    setTentato(false);
    setFuori({ inizio: false, fine: false });
    const iniziali4 = scelteIniziali(initialValues);
    setScelte(iniziali4);
    scelteDiPartenza.current = iniziali4;
    // veicoli: solo per il listino iniziale, non deve riazzerare il form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialValues]);

  const aggiorna = (campi) => setDati((d) => ({ ...d, ...campi }));

  // Ore di apertura dei due giorni; un'ora gia' salvata fuori apertura resta sbloccata.
  const aperteInizio = orari && dati.dataInizio ? oreSelezionabili(orari, dati.dataInizio) : null;
  const aperteFine = orari && dati.dataFine ? oreSelezionabili(orari, dati.dataFine) : null;
  const fuoriInizio = fuori.inizio || Boolean(dati.oraInizio && aperteInizio && !aperteInizio.includes(dati.oraInizio));
  const fuoriFine = fuori.fine || Boolean(dati.oraFine && aperteFine && !aperteFine.includes(dati.oraFine));

  // Nuova prenotazione arrivata con le date gia' scelte (calendario, Dashboard):
  // appena ci sono gli orari si propone l'ora, senza contarla come modifica.
  useEffect(() => {
    if (!orari || bookingId) return;
    setDati((d) => {
      const ore = {};
      if (d.dataInizio && !d.oraInizio) ore.oraInizio = oraPerGiorno(orari, d.dataInizio, '');
      if (d.dataFine && !d.oraFine) ore.oraFine = oraPerGiorno(orari, d.dataFine, ore.oraInizio || d.oraInizio);
      Object.keys(ore).forEach((k) => { if (!ore[k]) delete ore[k]; });
      if (!Object.keys(ore).length) return d;
      if (datiIniziali.current.dataInizio === d.dataInizio && datiIniziali.current.dataFine === d.dataFine) {
        datiIniziali.current = { ...datiIniziali.current, ...ore };
      }
      return { ...d, ...ore };
    });
  }, [orari, bookingId, dati.dataInizio, dati.dataFine]);

  // Scegliendo il giorno l'ora resta se quel giorno la sede e' aperta,
  // altrimenti si propone (rientro alla stessa ora dell'uscita).
  const scegliInizio = (data) => aggiorna({
    dataInizio: data,
    ...(dati.dataFine && data > dati.dataFine ? { dataFine: '' } : {}),
    ...(data ? { oraInizio: oraPerGiorno(orari, data, dati.oraInizio, fuori.inizio) } : {}),
  });
  const scegliFine = (data) => aggiorna({
    dataFine: data,
    ...(data ? { oraFine: oraPerGiorno(orari, data, dati.oraFine || dati.oraInizio, fuori.fine) } : {}),
  });
  const scegliRapida = (chiave) => {
    const date = dateRapide(chiave, dati.dataInizio, oggi);
    const oraInizio = oraPerGiorno(orari, date.dataInizio, dati.oraInizio, fuori.inizio);
    aggiorna({ ...date, oraInizio, oraFine: oraPerGiorno(orari, date.dataFine, dati.oraFine || oraInizio, fuori.fine) });
  };
  // Torna alle sole ore di apertura: se l'ora era fuori, si propone quella giusta.
  const soloApertura = (quale) => {
    setFuori((f) => ({ ...f, [quale]: false }));
    if (quale === 'inizio') aggiorna({ oraInizio: oraPerGiorno(orari, dati.dataInizio, dati.oraInizio) });
    else aggiorna({ oraFine: oraPerGiorno(orari, dati.dataFine, dati.oraFine) });
  };

  // Toccato qualcosa rispetto a come si e' aperto? (per chiedere conferma alla chiusura)
  const modificato = Object.keys(CAMPI_VUOTI).some((k) => dati[k] !== datiIniziali.current[k]) || cerca.trim() !== ''
    || JSON.stringify(scelte) !== JSON.stringify(scelteDiPartenza.current);
  useEffect(() => { onModificato?.(modificato); }, [modificato, onModificato]);

  // Veicoli sceglibili: quelli dell'elenco piu' quello gia' assegnato (in modifica).
  const veicoliSelezionabili = useMemo(() => {
    const elenco = availableVehicles.map((v) => veicoli.find((x) => x.targa === v.targa) || v);
    if (initialValues?.targa && !elenco.some((v) => v.targa === initialValues.targa)) {
      elenco.push({ targa: initialValues.targa, modello: initialValues.veicolo || 'Veicolo selezionato', prezzo: initialValues.prezzoGiornaliero || '' });
    }
    return elenco;
  }, [availableVehicles, veicoli, initialValues]);

  const veicoloScelto = veicoliSelezionabili.find((v) => v.targa === dati.targa);
  const giorni = giorniDelNoleggio({ ...dati, tolleranzaMinuti: tolleranza });
  const avvisoUscita = dati.dataInizio ? avvisoFuoriOrario(orari, dati.dataInizio, dati.oraInizio) : null;
  const avvisoRientro = dati.dataFine ? avvisoFuoriOrario(orari, dati.dataFine, dati.oraFine) : null;
  const giornoInPiu = orari ? avvisoGiornoInPiu(dati, tolleranza) : null;
  const passi = statoPassi(dati);
  // Neopatentati: se la patente ha meno di 3 anni l'auto deve rispettare i limiti di legge.
  const abbinamento = controlloAbbinamento({ veicolo: veicoloScelto, rilascio: dati.rilascioPatente, ritiro: dati.dataInizio });
  const patente = statoPatente(dati.rilascioPatente, dati.dataInizio);
  const velocita = statoVelocita(dati.rilascioPatente, dati.dataInizio);
  const motivoNonAdatta = (v) => {
    const c = controlloAbbinamento({ veicolo: v, rilascio: dati.rilascioPatente, ritiro: dati.dataInizio });
    return c.ok ? '' : c.messaggio;
  };
  const errori = {
    ...validaNuovaPrenotazione(dati),
    ...(veicoloScelto && !abbinamento.ok ? { targa: abbinamento.messaggio } : {}),
  };
  const mostraErrore = (campo) => tentato && errori[campo];
  // Protezione della categoria dell'auto scelta ed extra (anche quelli tolti
  // dall'elenco ma gia' salvati su questa prenotazione).
  const categoria = (veicoloScelto && (veicoli.find((x) => x.targa === veicoloScelto.targa) || veicoloScelto).categoria) || '';
  const protezione = categoria ? protezioni[categoria] : undefined;
  const sceltaProtezione = scelte.sceltaProtezione === 'totale' && protezioneImpostata(protezione) && totaleSceglibile(protezione)
    ? 'totale' : 'base';
  const elencoExtra = useMemo(() => {
    const salvati = (Array.isArray(initialValues?.optional) ? initialValues.optional : [])
      .filter((r) => r?.id && !catalogo.some((o) => o.id === r.id))
      .map((r) => ({ ...normalizzaOptional({ ...r, maxPerNoleggio: r.quantita, pezzi: '' }), id: r.id, fuoriElenco: true }));
    return [...catalogo].sort((a, b) => a.nome.localeCompare(b.nome, 'it')).concat(salvati);
  }, [catalogo, initialValues]);
  const conDate = giorni > 0;
  const occupati = useMemo(() => pezziOccupati({
    occupanti: occupantiTranne(prenotazioni, bookingId, oggi),
    holds,
    inizio: dati.dataInizio,
    fine: dati.dataFine,
  }), [prenotazioni, bookingId, oggi, holds, dati.dataInizio, dati.dataFine]);
  const datiPreventivo = {
    prezzoGiornaliero: dati.prezzoGiornaliero,
    giorni,
    protezione,
    sceltaProtezione,
    catalogo,
    sceltaOptional: scelte.sceltaOptional,
    optionalSalvati: initialValues?.optional,
    occupati,
    etaConducenti,
    etaConducente: dati.etaConducente === 'oltre' ? null : dati.etaConducente,
    formuleKm,
    sceltaKm: scelte.sceltaKm,
    kmDichiarati: scelte.kmDichiarati,
    euroKmInPiu,
    chilometriSalvati: initialValues?.chilometri ?? null,
  };
  const preventivo = sito ? null : preventivoPrenotazione(datiPreventivo);
  // Km non ancora scritti: il conto a destra si fa lo stesso (i km dichiarati non
  // cambiano il prezzo), cosi' righe e totale non perdono protezione ed extra.
  const conto = formuleKm && /\bkm\b/i.test(preventivo?.errore || '')
    ? preventivoPrenotazione({ ...datiPreventivo, formuleKm: null })
    : preventivo;
  // Km: si sceglie solo se ci sono almeno due formule (o la prenotazione ne ha gia' una).
  const conKm = !sito && Boolean(formuleKm) && (ciSonoScelte(formuleKm) || Boolean(initialValues?.chilometri));
  const kmScelti = sito ? initialValues?.chilometri : preventivo?.chilometri;
  // Domanda sull'eta': solo se il titolare ha messo delle regole (o se e' gia' salvata).
  const conEta = Boolean(etaConducenti) && (chiedeEta(etaConducenti) || initialValues?.etaConducente != null);
  const etaMassima = etaConducenti ? normalizzaEtaConducenti(etaConducenti).etaMassima : null;
  const cambiaQuantita = (id, q) => setScelte((x) => {
    const sceltaOptional = { ...x.sceltaOptional };
    if (q > 0) sceltaOptional[id] = q; else delete sceltaOptional[id];
    return { ...x, sceltaOptional };
  });
  // Della prenotazione del sito valgono le scelte pagate.
  const protezioneMostrata = sito ? initialValues?.protezione : conto?.protezione;
  const totale = sito ? prezzoPrenotazione(initialValues) : (conto?.prezzoTotale ?? giorni * (parseFloat(dati.prezzoGiornaliero) || 0));
  const confrontoListino = confrontaConListino(dati.prezzoGiornaliero, veicoloScelto?.prezzo);

  // Giorni gia' occupati dall'auto scelta (se si arriva con l'auto gia' decisa).
  const giorniBloccati = giorniOccupati({ targa: dati.targa, prenotazioni, idEscluso: bookingId })
    .map((g) => new Date(`${g}T12:00:00`));

  const scegliVeicolo = (v) => aggiorna({
    targa: v.targa,
    veicolo: v.modello || nomeVeicolo(v),
    // Il listino si applica quando si cambia auto; un prezzo del sito non cambia.
    ...(sito ? {} : { prezzoGiornaliero: v.prezzo ? String(v.prezzo) : dati.prezzoGiornaliero }),
  });

  const scegliCliente = (c) => {
    aggiorna(datiDaCliente(c));
    setModoCliente('scelto');
    setConDocumenti(false);
    setCerca('');
    setAperta(false);
    // Scelto il cliente, si va a protezione ed extra (se ce n'e' da scegliere).
    if (passi.quando && passi.auto && haScelte4) setTimeout(() => vaiA(4), 150);
  };

  const clientiTrovati = useMemo(
    () => (cerca.trim().length >= 2 ? cercaClienti(clienti, cerca, prenotazioni).slice(0, 6) : []),
    [clienti, cerca, prenotazioni],
  );

  const tendinaAperta = aperta && cerca.trim().length >= 2;

  // Si apre verso il basso; verso l'alto se sotto, nella parte visibile della
  // finestra, non c'e' posto (la sezione cliente e' l'ultima).
  const apriTendina = () => {
    const campo = comboRef.current;
    const contenitore = campo?.closest('.np-corpo');
    if (campo && contenitore) {
      const c = campo.getBoundingClientRect();
      const v = contenitore.getBoundingClientRect();
      const sotto = v.bottom - c.bottom;
      setVersoAlto(sotto < 300 && c.top - v.top > sotto);
    }
    setAperta(true);
  };

  const tastiRicerca = (e) => {
    // Invio nella ricerca non deve mai confermare la prenotazione.
    if (e.key === 'Enter') e.preventDefault();
    if (!tendinaAperta) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setEvidenziato((i) => Math.min(i + 1, clientiTrovati.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setEvidenziato((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (clientiTrovati[evidenziato]) scegliCliente(clientiTrovati[evidenziato]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setAperta(false);
    }
  };

  // Modifica la scheda del cliente scelto (non ne crea uno nuovo): per tutte le sue prenotazioni.
  const salvaModificaCliente = async (pronto) => {
    const originale = clienteDaModificare;
    if (!originale?.id) return;
    try {
      // Se cambia il codice fiscale, le prenotazioni del cliente lo seguono.
      const collegate = pronto.codiceFiscale !== (originale.codiceFiscale || '').toUpperCase()
        ? prenotazioniDelCliente(originale, prenotazioni)
        : [];
      const campi = await aggiornaCliente(originale.id, pronto, { prenotazioniDaAggiornare: collegate.map((p) => p.id) });
      dispatch(updateCliente({ id: originale.id, ...campi }));
      toast.success(collegate.length > 0 ? `Cliente salvato; aggiornate anche ${collegate.length} prenotazioni.` : 'Cliente salvato.');
      aggiorna(datiDaCliente({ ...originale, ...campi }));
      setModoCliente('scelto');
      setClienteDaModificare(null);
      setShowAddClient(false);
    } catch (error) {
      console.error('Errore modifica cliente:', error);
      toast.error(messaggioErroreCliente(error, 'Modifiche non salvate, riprova.'));
    }
  };

  // Il cliente scelto e' in anagrafica? (per "documenti completi")
  const clienteInAnagrafica = clienti.find(
    (c) => (dati.idCliente && c.id === dati.idCliente)
      || (dati.codiceFiscale && (c.codiceFiscale || '').toUpperCase() === dati.codiceFiscale.toUpperCase()),
  );
  const documentiOk = documentiCompleti(clienteInAnagrafica || dati);

  const nuovoClienteDaRicerca = () => {
    // Quello scritto nella ricerca diventa il nome, o il telefono se sono numeri.
    const testo = cerca.trim();
    const sonoNumeri = /^[+\d\s]{6,}$/.test(testo);
    aggiorna({
      cliente: sonoNumeri ? '' : testo, telefono: sonoNumeri ? testo : '', emailCliente: '', codiceFiscale: '', patente: '',
      ...CAMPI_IDENTITA_VUOTI,
    });
    setModoCliente('nuovo');
  };

  const salvaNuovoCliente = async (nuovoCliente) => {
    try {
      const salvato = await creaCliente(nuovoCliente);
      dispatch(addCliente(salvato));
      toast.success(`Cliente ${salvato.nome} ${salvato.cognome} aggiunto.`);
      scegliCliente(salvato);
      setShowAddClient(false);
    } catch (error) {
      console.error('Errore salvataggio cliente:', error);
      toast.error(messaggioErroreCliente(error, 'Errore durante il salvataggio del cliente'));
    }
  };

  // «Prenota e consegna ora»: salva e apre subito la consegna (ritiro oggi, auto scelta).
  const consegnaSubitoRef = useRef(false);
  const invia = (e, consegnaSubito = false) => {
    e.preventDefault();
    consegnaSubitoRef.current = consegnaSubito;
    setTentato(true);
    if (Object.keys(errori).length > 0 || preventivo?.errore) {
      // Dal pulsante «Prenota e consegna ora» currentTarget e' il pulsante: si cerca in tutto il modulo.
      scorriAlPrimoErrore(e.currentTarget.form || e.currentTarget);
      return;
    }
    // Mai guardata la sezione 4: un avviso breve, senza bloccare (una sola volta).
    if (haScelte4 && !guardato4) { setChiediConferma(true); return; }
    eseguiInvio();
  };

  const eseguiInvio = () => {
    const consegnaSubito = consegnaSubitoRef.current;
    const prenotazione = {
      // Domanda 4: le scelte (il prezzo lo ricalcola controllaPrenotazione).
      sceltaProtezione,
      sceltaOptional: scelte.sceltaOptional,
      sceltaKm: scelte.sceltaKm,
      kmDichiarati: scelte.kmDichiarati,
      ...dati,
      // Prenotazione del sito: l'eta' e il supplemento pagati non si toccano.
      etaConducente: sito ? undefined : (dati.etaConducente === 'oltre' ? '' : dati.etaConducente),
      // La tolleranza usata per contare i giorni resta sulla prenotazione (come il sito).
      ...(dati.oraInizio && dati.oraFine ? { tolleranzaMinuti: tolleranza } : {}),
      cliente: dati.cliente.trim().replace(/\s+/g, ' '),
      telefono: dati.telefono.trim(),
      emailCliente: dati.emailCliente.trim(),
      codiceFiscale: dati.codiceFiscale.trim().toUpperCase(),
      patente: dati.patente.trim().toUpperCase(),
    };
    if (consegnaSubito) onSubmit(prenotazione, { consegnaSubito: true });
    else onSubmit(prenotazione);
  };

  // Protezione ed extra stanno in fondo alla pagina: si segna se l'operatore li
  // ha guardati (o toccati), cosi' il Riepilogo e il pulsante lo ricordano.
  const corpoRef = useRef(null);
  const sez4Ref = useRef(null);
  const [visto4, setVisto4] = useState(Boolean(bookingId)); // in modifica le scelte ci sono gia'
  const [in4, setIn4] = useState(false);
  const [chiediConferma, setChiediConferma] = useState(false);
  const haScelte4 = !sito && haScelteDaFare({ categoria, protezione, numeroExtra: elencoExtra.length });
  const scelteToccate = JSON.stringify(scelte) !== JSON.stringify(scelteDiPartenza.current);
  const guardato4 = visto4 || scelteToccate;
  useEffect(() => {
    const el = sez4Ref.current;
    if (!el || !haScelte4) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setVisto4(true); return undefined; }
    const osserva = new IntersectionObserver(([voce]) => {
      const altezza = voce.intersectionRect.height;
      setIn4(altezza >= 60);
      if (altezza >= 100) setVisto4(true);
    }, { root: corpoRef.current, threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
    osserva.observe(el);
    return () => osserva.disconnect();
  }, [haScelte4]);
  // Riepilogo piu' alto della finestra: scorre con la pagina fino in fondo e
  // poi resta fermo li' (pulsanti in vista, nessun secondo scorrimento).
  const riepilogoRef = useRef(null);
  useEffect(() => {
    const el = riepilogoRef.current;
    const corpo = corpoRef.current;
    if (!el || !corpo || typeof ResizeObserver === 'undefined') return undefined;
    const osserva = new ResizeObserver(() => {
      const pad = parseFloat(getComputedStyle(el.parentElement).paddingTop) || 0;
      el.style.top = `${Math.min(pad, corpo.clientHeight - 48 - el.offsetHeight)}px`;
    });
    osserva.observe(el);
    osserva.observe(corpo);
    return () => osserva.disconnect();
  }, []);
  // La domanda «Confermi così?» deve comparire dove si vede.
  const chiediRef = useRef(null);
  useEffect(() => {
    if (chiediConferma) chiediRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [chiediConferma]);
  // Seggiolino, catene…: dritti all'elenco degli extra nella sezione 4.
  const vaiAgliExtra = () => {
    (corpoRef.current?.querySelector('.px-extra') || corpoRef.current?.querySelector('#np-sezione-4'))
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };
  const vaiA = (numero) => {
    corpoRef.current?.querySelector(`#np-sezione-${numero}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const sceltoTesto = testoScelte({ protezione, sceltaProtezione, preventivo: conto });

  const Passo = ({ numero, fatto, testo }) => {
    const attivo = passi.attivo === numero && !fatto;
    return (
      <li className={`np-passo ${fatto ? 'np-passo--fatto' : ''} ${attivo ? 'np-passo--attivo' : ''}`}>
        <button type="button" className="np-passo-vai" onClick={() => vaiA(numero)}>
          <span className="np-passo-numero" aria-hidden="true">{fatto ? <Check size={16} strokeWidth={3} /> : numero}</span>
          {testo}
          {fatto && <span className="np-nascosto"> (fatto)</span>}
        </button>
      </li>
    );
  };

  // I km mancanti li segnala il calcolo del prezzo: vanno detti come il resto.
  const mancanoKm = conKm && /\bkm\b/i.test(preventivo?.errore || '');
  const erroriElenco = Object.keys(errori).map((k) => NOMI_ERRORI[k] || k).concat(mancanoKm ? ['chilometri'] : []);
  const tutteLeDomande = passi.quando && passi.auto && passi.chi;
  // Cliente in ufficio: ritiro oggi, prenotazione nuova, auto gia' scelta (non una categoria).
  const consegnaSubitoPossibile = !bookingId && !sito && Boolean(veicoloScelto) && dati.dataInizio === oggi;

  return (
    <form onSubmit={invia} className="pz pz-form np" noValidate>
      <header className="pz-testa np-testa">
        <h2 className="pz-titolo np-titolo">{bookingId ? 'Modifica prenotazione' : 'Nuova prenotazione'}</h2>
        <ol className="np-passi" aria-label="Passaggi">
          <Passo numero={1} fatto={passi.quando} testo="Quando" />
          <li className="np-passi-linea" aria-hidden="true" />
          <Passo numero={2} fatto={passi.auto} testo="Quale auto" />
          <li className="np-passi-linea" aria-hidden="true" />
          <Passo numero={3} fatto={passi.chi && !errori.telefono} testo="Chi la prende" />
          <li className="np-passi-linea" aria-hidden="true" />
          {/* Facoltativa: e' "da fare" solo dopo le prime tre; «da controllare» finche' non la si guarda. */}
          <li className={`np-passo ${passi.quando && passi.auto && passi.chi ? (haScelte4 && !guardato4 ? 'np-passo--attenzione' : guardato4 && haScelte4 ? 'np-passo--fatto' : 'np-passo--attivo') : ''}`}>
            <button type="button" className="np-passo-vai" onClick={() => vaiA(4)}>
              <span className="np-passo-numero" aria-hidden="true">{haScelte4 && guardato4 && passi.chi ? <Check size={16} strokeWidth={3} /> : 4}</span>
              Protezione ed extra
              {haScelte4 && !guardato4 && passi.quando && passi.auto && passi.chi && <span className="np-passo-nota"> · da controllare</span>}
            </button>
          </li>
          {conKm && (
            <>
              <li className="np-passi-linea" aria-hidden="true" />
              <li className={`np-passo ${kmScelti && tutteLeDomande ? 'np-passo--fatto' : tutteLeDomande ? 'np-passo--attivo' : ''}`}>
                <button type="button" className="np-passo-vai" onClick={() => vaiA('km')}>
                  <span className="np-passo-numero" aria-hidden="true">{kmScelti && tutteLeDomande ? <Check size={16} strokeWidth={3} /> : 5}</span>
                  Chilometri
                </button>
              </li>
            </>
          )}
        </ol>
      </header>

      <div className="np-corpo" ref={corpoRef}>
        <div className="np-colonna">
          {/* 1. Quando */}
          <section id="np-sezione-1" className={`np-sezione ${passi.attivo === 1 ? 'np-sezione--attiva' : ''}`}>
            <h3 className="np-sezione-titolo"><span className="np-numero">1.</span> Quando?</h3>
            <div className="np-date">
              <div className="np-ora-blocco">
              <div className="np-ora">
              <label className={`np-campo ${mostraErrore('dataInizio') ? 'np-campo--errore' : ''}`}>
                <span className="np-etichetta">Esce il</span>
                <DatePicker
                  locale={it}
                  selected={versoData(dati.dataInizio)}
                  onChange={(d) => scegliInizio(daData(d))}
                  minDate={bookingId ? null : versoData(oggi)}
                  excludeDates={giorniBloccati}
                  dateFormat="dd/MM/yyyy"
                  placeholderText="gg/mm/aaaa"
                />
                {mostraErrore('dataInizio') && <span className="np-errore" role="alert">{errori.dataInizio}</span>}
              </label>
              <SceltaOra valore={dati.oraInizio} onChange={(o) => aggiorna({ oraInizio: o })} etichetta="Ora di uscita" aperte={aperteInizio} fuori={fuoriInizio} orari={orari} />
              </div>
              <NotaOra data={dati.dataInizio} aperte={aperteInizio} fuori={fuoriInizio} onFuori={() => setFuori((f) => ({ ...f, inizio: true }))} onSoloApertura={() => soloApertura('inizio')} />
              </div>
              <div className="np-ora-blocco">
              <div className="np-ora">
              <label className={`np-campo ${mostraErrore('dataFine') ? 'np-campo--errore' : ''}`}>
                <span className="np-etichetta">Rientra il</span>
                <DatePicker
                  locale={it}
                  selected={versoData(dati.dataFine)}
                  onChange={(d) => scegliFine(daData(d))}
                  minDate={versoData(dati.dataInizio) || (bookingId ? null : versoData(oggi))}
                  excludeDates={giorniBloccati}
                  openToDate={versoData(dati.dataFine) || versoData(dati.dataInizio) || undefined}
                  dateFormat="dd/MM/yyyy"
                  placeholderText="gg/mm/aaaa"
                />
                {mostraErrore('dataFine') && <span className="np-errore" role="alert">{errori.dataFine}</span>}
              </label>
              <SceltaOra valore={dati.oraFine} onChange={(o) => aggiorna({ oraFine: o })} etichetta="Ora di rientro" aperte={aperteFine} fuori={fuoriFine} orari={orari} />
              </div>
              <NotaOra data={dati.dataFine} aperte={aperteFine} fuori={fuoriFine} onFuori={() => setFuori((f) => ({ ...f, fine: true }))} onSoloApertura={() => soloApertura('fine')} />
              </div>
            </div>
            <div className="np-rapide">
              {/* Giorni contati (con l'ora e la tolleranza) accanto alle scelte rapide. */}
              {giorni > 0 && (
                <span className="np-giorni">{giorni} {giorni === 1 ? 'giorno' : 'giorni'}</span>
              )}
              <span>Scelta rapida{dati.dataInizio ? ` dal ${formattaData(dati.dataInizio)}` : ' da oggi'}:</span>
              {DURATE_RAPIDE.map((d) => (
                <button
                  key={d.chiave}
                  type="button"
                  className="np-chip"
                  onClick={() => scegliRapida(d.chiave)}
                >
                  {d.etichetta}
                </button>
              ))}
            </div>
            {(avvisoUscita || avvisoRientro || giornoInPiu) && (
              <div className="np-avviso-ora" role="status">
                {[avvisoUscita, avvisoRientro].filter(Boolean).map((t) => (
                  <p key={t}><b>{t}</b> Puoi lasciarlo se sei d'accordo con il cliente.</p>
                ))}
                {giornoInPiu && (
                  <p>
                    {giornoInPiu.testo}{' '}
                    {!sito && (
                      <button type="button" className="np-link" onClick={() => aggiorna({ oraFine: dati.oraInizio })}>
                        Rientro alle {oraBreve(dati.oraInizio)}
                      </button>
                    )}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* 2. Quale auto */}
          <section id="np-sezione-2" className={`np-sezione ${passi.attivo === 2 ? 'np-sezione--attiva' : ''} ${mostraErrore('targa') ? 'np-sezione--errore' : ''}`}>
            <h3 className="np-sezione-titolo"><span className="np-numero">2.</span> Quale auto?</h3>
            <div className="np-patente">
              <label className="np-campo" htmlFor="np-rilascio-patente">
                <span className="np-etichetta">Patente rilasciata il <span className="np-facoltativo">(facoltativo)</span></span>
                <input id="np-rilascio-patente" type="date" value={dati.rilascioPatente} onChange={(e) => aggiorna({ rilascioPatente: e.target.value })} />
              </label>
              {patente.neopatentato === true && (
                <div className="np-avviso-ora" role="status">
                  <p><b>Neopatentato: patente da {testoDurataPatente(dati.rilascioPatente, dati.dataInizio)}.</b> Fino al {patente.finoAl.split('-').reverse().join('/')} può guidare solo auto fino a 75 kW per tonnellata (e 105 kW per le autovetture). Le auto oltre i limiti non si possono scegliere.</p>
                  <p className="np-aiuto">{AVVISO_CONTROLLO}</p>
                </div>
              )}
              {velocita.soggetto === true && patente.neopatentato !== true && (
                <div className="np-avviso-ora" role="status">
                  <p><b>Patente da meno di 3 anni.</b> Nessun limite sulla potenza dell'auto, ma ricordalo al cliente: {testoVelocita(velocita.finoAl)}</p>
                </div>
              )}
              {velocita.soggetto === true && patente.neopatentato === true && <p className="np-aiuto">{testoVelocita(velocita.finoAl)}</p>}
              {patente.neopatentato === null && <p className="np-aiuto">Se il cliente ha preso la patente da meno di 3 anni, scrivi la data: le auto troppo potenti non si potranno scegliere.</p>}
            </div>
            <SceltaVeicolo
              motivoNonAdatta={motivoNonAdatta}
              veicoli={veicoliSelezionabili}
              targaScelta={dati.targa}
              // Solo una prenotazione che esiste gia' tiene «sua» l'auto; quella
              // proposta dalla scheda va controllata nelle date come le altre.
              targaIniziale={bookingId ? initialValues?.targa : undefined}
              targaProposta={initialValues?.targa}
              onScegli={scegliVeicolo}
              inizio={dati.dataInizio}
              fine={dati.dataFine}
              prenotazioni={prenotazioni}
              holds={holds}
              idEscluso={bookingId}
              giorni={giorni}
            />
            {mostraErrore('targa') && <span className="np-errore" role="alert">{errori.targa}</span>}
          </section>

          {/* 3. Chi la prende */}
          <section id="np-sezione-3" className={`np-sezione ${passi.attivo === 3 && !passi.chi ? 'np-sezione--attiva' : ''} ${mostraErrore('cliente') ? 'np-sezione--errore' : ''}`}>
            <h3 className="np-sezione-titolo"><span className="np-numero">3.</span> Chi la prende?</h3>

            {modoCliente === 'cerca' && (
              <>
                <label className="np-campo" htmlFor="np-cerca-cliente">
                  <span className="np-etichetta">Cerca il cliente per nome, telefono o codice fiscale</span>
                </label>
                {/* Tendina sopra il contenuto (non sposta la finestra), come i
                    suggerimenti di un motore di ricerca: frecce + Invio, Esc chiude. */}
                <div className="np-combo" ref={comboRef}>
                  <span className="np-cerca">
                    <Search size={18} aria-hidden="true" />
                    <input
                      id="np-cerca-cliente"
                      ref={campoCerca}
                      type="search"
                      role="combobox"
                      aria-expanded={tendinaAperta}
                      aria-controls="np-tendina-clienti"
                      aria-autocomplete="list"
                      aria-activedescendant={tendinaAperta && evidenziato >= 0 ? `np-cliente-${evidenziato}` : undefined}
                      value={cerca}
                      onChange={(e) => { setCerca(e.target.value); setEvidenziato(0); apriTendina(); }}
                      onFocus={apriTendina}
                      onBlur={() => setTimeout(() => setAperta(false), 150)}
                      onKeyDown={tastiRicerca}
                      placeholder="Es. Rossi, 333 1234567…"
                      autoComplete="off"
                    />
                  </span>
                  {tendinaAperta && (
                    <ul
                      id="np-tendina-clienti"
                      role="listbox"
                      aria-label="Clienti trovati"
                      className={`np-tendina ${versoAlto ? 'np-tendina--sopra' : ''}`}
                    >
                      {clientiTrovati.map((c, i) => (
                        <li
                          key={c.id || c.codiceFiscale}
                          id={`np-cliente-${i}`}
                          role="option"
                          aria-selected={i === evidenziato}
                          className={`np-opzione ${i === evidenziato ? 'np-opzione--attiva' : ''}`}
                          onMouseDown={(e) => { e.preventDefault(); scegliCliente(c); }}
                          onMouseEnter={() => setEvidenziato(i)}
                        >
                          <span className="np-risultato-nome">{c.nome} {c.cognome}</span>
                          <span className="np-risultato-info">{c.telefono || c.cellulare || c.email || ''}</span>
                          {documentiCompleti(c) && <span className="np-ok"><ShieldCheck size={16} aria-hidden="true" /> Documenti completi</span>}
                        </li>
                      ))}
                      {clientiTrovati.length === 0 && (
                        <li className="np-opzione np-opzione--vuota" role="presentation">
                          Nessun cliente trovato con «{cerca.trim()}».
                        </li>
                      )}
                    </ul>
                  )}
                </div>
                <button type="button" className="np-risultato np-risultato--nuovo" onClick={nuovoClienteDaRicerca}>
                  <UserPlus size={18} aria-hidden="true" />
                  {cerca.trim() && clientiTrovati.length === 0
                    ? `Aggiungi «${cerca.trim()}» come cliente nuovo`
                    : 'È un cliente nuovo: scrivi nome e telefono'}
                </button>
                {mostraErrore('cliente') && <span className="np-errore" role="alert">{errori.cliente}</span>}
              </>
            )}

            {modoCliente === 'scelto' && (
              <div className="np-cliente">
                <div className="np-cliente-testi">
                  <span className="np-cliente-nome">{dati.cliente}</span>
                  <span className="np-cliente-info">
                    {dati.telefono && <span><Phone size={14} aria-hidden="true" /> {dati.telefono}</span>}
                    {dati.emailCliente && <span><Mail size={14} aria-hidden="true" /> {dati.emailCliente}</span>}
                  </span>
                  {documentiOk ? (
                    <span className="np-ok"><ShieldCheck size={16} aria-hidden="true" /> Documenti completi</span>
                  ) : (
                    <span className="np-da-fare"><FileWarning size={16} aria-hidden="true" /> Codice fiscale e patente si completano alla consegna</span>
                  )}
                  {mostraErrore('telefono') && <span className="np-errore" role="alert">{errori.telefono}</span>}
                  {clienteInAnagrafica && (
                    <span className="np-aiuto">
                      «Modifica la scheda» cambia i dati del cliente in anagrafica (patente, telefono…) per tutte le sue prenotazioni;
                      «Correggi per questa prenotazione» cambia solo questa.
                    </span>
                  )}
                </div>
                <div className="np-cliente-azioni">
                  {clienteInAnagrafica && (
                    <button type="button" className="np-link" onClick={() => { setClienteDaModificare(clienteInAnagrafica); setShowAddClient(true); }}>
                      Modifica la scheda del cliente
                    </button>
                  )}
                  <button type="button" className="np-link" onClick={() => setModoCliente('nuovo')}>
                    {clienteInAnagrafica ? 'Correggi per questa prenotazione' : 'Correggi i dati'}
                  </button>
                  <button
                    type="button"
                    className="np-link"
                    onClick={() => {
                      aggiorna({ cliente: '', telefono: '', emailCliente: '', codiceFiscale: '', patente: '', ...CAMPI_IDENTITA_VUOTI });
                      setModoCliente('cerca');
                      setTimeout(() => campoCerca.current?.focus(), 0);
                    }}
                  >
                    Cambia cliente
                  </button>
                </div>
              </div>
            )}

            {modoCliente === 'nuovo' && (
              <div className="np-nuovo">
                <div className="np-griglia">
                  <label className={`np-campo np-intera ${mostraErrore('cliente') ? 'np-campo--errore' : ''}`}>
                    <span className="np-etichetta">Nome e cognome</span>
                    <input value={dati.cliente} onChange={(e) => aggiorna({ cliente: e.target.value })} placeholder="Es. Mario Rossi" autoComplete="off" />
                    {mostraErrore('cliente') && <span className="np-errore" role="alert">{errori.cliente}</span>}
                  </label>
                  <label className={`np-campo ${mostraErrore('telefono') ? 'np-campo--errore' : ''}`}>
                    <span className="np-etichetta">Telefono</span>
                    <input type="tel" value={dati.telefono} onChange={(e) => aggiorna({ telefono: e.target.value })} placeholder="Es. 333 1234567" autoComplete="off" />
                    {mostraErrore('telefono') && <span className="np-errore" role="alert">{errori.telefono}</span>}
                  </label>
                  <label className={`np-campo ${mostraErrore('emailCliente') ? 'np-campo--errore' : ''}`}>
                    <span className="np-etichetta">Email <span className="np-facoltativo">(facoltativa)</span></span>
                    <input type="email" value={dati.emailCliente} onChange={(e) => aggiorna({ emailCliente: e.target.value })} placeholder="nome@esempio.it" autoComplete="off" />
                    {mostraErrore('emailCliente') && <span className="np-errore" role="alert">{errori.emailCliente}</span>}
                  </label>
                  {conDocumenti ? (
                    <>
                      <label className={`np-campo ${mostraErrore('codiceFiscale') ? 'np-campo--errore' : ''}`}>
                        <span className="np-etichetta">Codice fiscale <span className="np-facoltativo">(facoltativo)</span></span>
                        <input value={dati.codiceFiscale} onChange={(e) => aggiorna({ codiceFiscale: e.target.value })} maxLength={16} style={{ textTransform: 'uppercase' }} placeholder="Es. RSSMRA80A01H501U" autoComplete="off" />
                        {mostraErrore('codiceFiscale') && <span className="np-errore" role="alert">{errori.codiceFiscale}</span>}
                      </label>
                      <label className="np-campo">
                        <span className="np-etichetta">Numero patente <span className="np-facoltativo">(facoltativo)</span></span>
                        <input value={dati.patente} onChange={(e) => aggiorna({ patente: e.target.value })} style={{ textTransform: 'uppercase' }} placeholder="Es. AB1234567" autoComplete="off" />
                      </label>
                    </>
                  ) : (
                    <button type="button" className="np-link np-intera" onClick={() => setConDocumenti(true)}>
                      + Hai già codice fiscale e patente? Aggiungili ora
                    </button>
                  )}
                </div>
                <p className="np-aiuto">
                  {clienteInAnagrafica
                    ? 'Stai cambiando solo questa prenotazione: la scheda del cliente in anagrafica resta com’è.'
                    : 'Codice fiscale e patente non servono adesso: li chiede la consegna, e lì il cliente entra in anagrafica.'}
                </p>
                <div className="np-cliente-azioni">
                  <button type="button" className="np-link" onClick={() => setModoCliente('cerca')}>← Cerca tra i clienti</button>
                  {clienteInAnagrafica ? (
                    <button type="button" className="np-link" onClick={() => { setClienteDaModificare(clienteInAnagrafica); setShowAddClient(true); }}>
                      Modifica la scheda del cliente
                    </button>
                  ) : (
                    <button type="button" className="np-link" onClick={() => { setClienteDaModificare(null); setShowAddClient(true); }}>Nuova scheda cliente completa</button>
                  )}
                </div>
              </div>
            )}

            {conEta && (
              <div className="np-eta">
                <label className="np-campo" htmlFor="np-eta">
                  <span className="np-etichetta">Età del conducente</span>
                  <select
                    id="np-eta"
                    value={dati.etaConducente}
                    onChange={(e) => aggiorna({ etaConducente: e.target.value })}
                    disabled={sito}
                  >
                    {opzioniEtaGestionale(etaConducenti, initialValues?.etaConducente).map((o) => (
                      <option key={o.valore} value={o.valore}>{o.testo}</option>
                    ))}
                  </select>
                </label>
                {sito ? (
                  <p className="np-aiuto">{initialValues?.richiestaSenzaPagamento ? 'Dichiarata dal cliente sul sito: il supplemento è nel prezzo concordato.' : 'Dichiarata dal cliente sul sito: il supplemento è già pagato.'}</p>
                ) : dati.etaConducente === 'oltre' ? (
                  <div className="np-avviso-ora" role="status">
                    <p>Oltre l&apos;età massima che hai impostato ({etaMassima} anni): sul sito non potrebbe prenotare. Conferma solo se hai deciso tu di noleggiare.</p>
                  </div>
                ) : dati.etaConducente !== '' && (
                  <p className="np-aiuto">Alla consegna controlla la data di nascita sulla patente.</p>
                )}
              </div>
            )}
          </section>

          {/* 4. Protezione ed extra */}
          <div id="np-sezione-4" ref={sez4Ref}>
            <SceltaProtezioneExtra
              categoria={categoria}
              protezione={protezione}
              sceltaProtezione={sceltaProtezione}
              onProtezione={(tipo) => setScelte((x) => ({ ...x, sceltaProtezione: tipo }))}
              catalogo={elencoExtra}
              quantita={scelte.sceltaOptional}
              onQuantita={cambiaQuantita}
              giorni={giorni}
              occupati={occupati}
              conDate={conDate}
              sito={sito}
              salvata={initialValues}
              attiva={passi.quando && passi.auto && passi.chi}
            />
          </div>
          {conKm && (
            <section id="np-sezione-km" className={`np-sezione np-km ${mancanoKm && tutteLeDomande ? 'np-sezione--attiva' : ''} ${tentato && mancanoKm ? 'np-sezione--errore' : ''}`} aria-labelledby="np-km-titolo">
              <h3 className="np-sezione-titolo" id="np-km-titolo"><span className="np-numero">5.</span> Chilometri</h3>
              {formuleKm.modo === 'dichiarati' ? (
                <>
                  <p className="np-aiuto">
                    Il cliente dichiara quanti km pensa di fare in tutto: il preventivo si fa su quelli.
                    {euroKmInPiu > 0 && ` I km oltre i dichiarati si pagano ${euro(euroKmInPiu)} al km al rientro.`}
                  </p>
                  <div className="np-km-dich">
                    <label htmlFor="np-km-dich" className="np-km-dich-lab">Km dichiarati dal cliente</label>
                    <span className="np-km-dich-campo">
                      <input id="np-km-dich" type="text" inputMode="numeric" placeholder="Es. 1500" value={scelte.kmDichiarati}
                        disabled={scelte.sceltaKm === 'illimitati'}
                        onChange={(e) => setScelte((x) => ({ ...x, sceltaKm: 'dichiarati', kmDichiarati: e.target.value }))} />
                      <span aria-hidden="true">km in tutto</span>
                    </span>
                    {formuleKm.dichiaratiIllimitati && (
                      <label className="np-km-dich-ill">
                        <input type="checkbox" checked={scelte.sceltaKm === 'illimitati'}
                          onChange={(e) => setScelte((x) => ({ ...x, sceltaKm: e.target.checked ? 'illimitati' : 'dichiarati' }))} />
                        Km illimitati
                      </label>
                    )}
                  </div>
                  {tentato && mancanoKm && <span className="np-errore" role="alert">{preventivo.errore}</span>}
                </>
              ) : (
                <>
                  <p className="np-aiuto">
                    Quanti km può fare il cliente{giorni > 0 ? ` in ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` : ''}.
                    {euroKmInPiu > 0 && ` Oltre quelli inclusi si pagano ${euro(euroKmInPiu)} al km al rientro.`}
                  </p>
                  <div className="px-protezioni px-protezioni--km" role="radiogroup" aria-label="Formula dei chilometri">
                    {formuleKm.formule.map((f) => {
                      const scelta = (kmScelti?.formulaId ?? formuleKm.formule[0]?.id) === f.id;
                      const g = Math.max(1, giorni || 1);
                      return (
                        <label key={f.id} className={`px-scheda ${scelta ? 'px-scheda--scelta' : ''}`}>
                          <input type="radio" name="np-km" checked={scelta} onChange={() => setScelte((x) => ({ ...x, sceltaKm: f.id }))} />
                          <span className="px-nome">{nomeFormula(f)}</span>
                          <span className="px-prezzo">
                            {f.km === null ? 'Nessun limite' : `${(f.km * g).toLocaleString('it-IT')} km inclusi`}
                            <span> · {f.supplemento > 0 ? `+${euro(f.supplemento)} al giorno${giorni > 0 ? ` · +${euro(f.supplemento * g)}` : ''}` : 'Incluso'}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}
          {haScelte4 && passi.quando && passi.auto && passi.chi && !guardato4 && !in4 && (
            <button type="button" className="np-pillola" onClick={() => vaiA(4)}>
              <ArrowDown size={16} strokeWidth={2.5} aria-hidden="true" /> Passo 4: protezione ed extra <small>da controllare</small>
            </button>
          )}
        </div>

        {/* Riepilogo sempre visibile */}
        <div className="np-lato">
        <aside className="np-riepilogo" aria-label="Riepilogo" ref={riepilogoRef}>
          <h3 className="np-riepilogo-titolo"><CalendarCheck size={22} aria-hidden="true" /> La prenotazione</h3>
          <div className="np-dentro">
            <div className="np-gruppo">
            <div className="np-quando">
              <div className="np-quando-blocco np-quando--ritiro">
                <span className="np-quando-tipo"><ArrowUpRight size={16} aria-hidden="true" /> Ritiro</span>
                <b className={dati.dataInizio ? '' : 'np-vuoto'}>{dati.dataInizio ? dataCorta(dati.dataInizio) : 'da scegliere'}</b>
                {dati.dataInizio && dati.oraInizio && <span>ore {oraBreve(dati.oraInizio)}</span>}
              </div>
              <div className="np-quando-blocco np-quando--rientro">
                <span className="np-quando-tipo"><ArrowDownLeft size={16} aria-hidden="true" /> Riconsegna</span>
                <b className={dati.dataFine ? '' : 'np-vuoto'}>{dati.dataFine ? dataCorta(dati.dataFine) : 'da scegliere'}</b>
                {dati.dataFine && dati.oraFine && <span>ore {oraBreve(dati.oraFine)}</span>}
              </div>
            </div>

            </div>

            <div className="np-gruppo">
            <div className="np-voce">
              <span>
                <small>Auto</small>
                {veicoloScelto ? <b>{nomeVeicolo(veicoloScelto)}</b> : <span className="np-vuoto">da scegliere</span>}
              </span>
              {veicoloScelto
                ? <span className="np-targa">{veicoloScelto.targa}</span>
                : <button type="button" className="np-link" onClick={() => vaiA(2)}>Scegli</button>}
            </div>
            <div className="np-voce">
              <span>
                <small>Cliente</small>
                {dati.cliente.trim() ? <b className="np-capitalizza">{dati.cliente.trim()}</b> : <span className="np-vuoto">da scegliere</span>}
              </span>
              {!dati.cliente.trim() && <button type="button" className="np-link" onClick={() => vaiA(3)}>Scegli</button>}
            </div>
            </div>

            {/* Lo scontrino: ogni cifra che entra nel totale ha la sua riga, a destra. */}
            <div className="np-conto">
              {sito ? (
                <p className="np-aiuto">{initialValues?.richiestaSenzaPagamento ? 'Richiesta dal sito: il prezzo resta quello concordato al telefono (si paga al ritiro).' : 'Pagata sul sito: il prezzo resta quello pagato.'}{giorni > 0 ? ` ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'} di noleggio.` : ''}</p>
              ) : null}
              <ul className="np-righe">
                {!sito && (
                  <li>
                    <span>
                      Noleggio
                      <small>{`${giorni || '—'} ${giorni === 1 ? 'giorno' : 'giorni'}`}{dati.prezzoGiornaliero ? ` × ${euro(dati.prezzoGiornaliero)}` : ' · manca il prezzo al giorno'}</small>
                    </span>
                    <span className="np-cifra">{dati.prezzoGiornaliero && giorni > 0 ? euro(giorni * (parseFloat(dati.prezzoGiornaliero) || 0)) : '—'}</span>
                  </li>
                )}
                {!sito && conto?.protezione && (
                  <li>
                    <span>
                      <span>
                        Protezione {conto.protezione.tipo === 'totale' ? 'Totale' : 'Base'}
                      </span>
                      <small>
                        {conto.protezione.tipo === 'totale' ? '' : 'inclusa · '}
                        {typeof protezioneMostrata?.danni === 'number' ? (protezioneMostrata.danni === 0 ? 'nessuna franchigia sui danni' : `franchigia danni ${euroTondo(protezioneMostrata.danni)}`) : ''}
                      </small>
                      {(haScelte4 && !guardato4) && <span className="np-da-controllare">da controllare</span>}
                    </span>
                    <span className="np-cifra">{euro(conto.protezione.tipo === 'totale' ? conto.protezione.prezzo : 0)}</span>
                  </li>
                )}
                {!sito && conto?.giovaneConducente && (
                  <li>
                    <span>
                      Giovane conducente
                      <small>{testoSupplemento(conto.giovaneConducente).replace('Giovane conducente · ', '')}</small>
                    </span>
                    <span className="np-cifra np-importo">{euro(conto.giovaneConducente.importo)}</span>
                  </li>
                )}
                {!sito && (conto?.optional || []).map((o) => (
                  <li key={o.id}>
                    <span>{o.nome} × {o.quantita}</span>
                    <span className="np-cifra">{euro(o.totale)}</span>
                  </li>
                ))}
                {mancanoKm ? (
                  <li className="np-riga--manca">
                    <span>
                      Chilometri
                      <small>ancora da scrivere</small>
                    </span>
                    <button type="button" className="np-link" onClick={() => vaiA('km')}>Vai ai km</button>
                  </li>
                ) : (conKm || (sito && kmScelti)) && kmScelti && (
                  <li>
                    <span>
                      Chilometri
                      <small>{kmScelti.nome}{kmScelti.kmInclusi && !kmScelti.kmDichiarati ? ` · ${kmScelti.kmInclusi.toLocaleString('it-IT')} km inclusi` : ''}</small>
                    </span>
                    {!sito && <span className="np-cifra">{euro(kmScelti.importo || 0)}</span>}
                  </li>
                )}
              </ul>

              {!sito && (
                <div className="np-conto-azioni">
                  <button type="button" className="np-link" onClick={() => setCambiaPrezzo((x) => !x)}>
                    {cambiaPrezzo ? 'Fatto' : 'Cambia prezzo'}
                  </button>
                  {haScelte4 && (elencoExtra.length > 0 ? (
                    <button type="button" className="np-link" onClick={vaiAgliExtra}>
                      <Plus size={16} aria-hidden="true" /> {sceltoTesto.extra === 'nessuno' ? 'Aggiungi extra' : 'Cambia extra'}
                    </button>
                  ) : (
                    <button type="button" className="np-link" onClick={() => vaiA(4)}>Cambia protezione</button>
                  ))}
                </div>
              )}
              {!sito && (cambiaPrezzo || mostraErrore('prezzoGiornaliero')) && (
                <label className={`np-campo ${mostraErrore('prezzoGiornaliero') ? 'np-campo--errore' : ''}`}>
                  <span className="np-etichetta">Prezzo concordato al giorno (€)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={dati.prezzoGiornaliero}
                    onChange={(e) => aggiorna({ prezzoGiornaliero: e.target.value })}
                  />
                  {mostraErrore('prezzoGiornaliero') && <span className="np-errore" role="alert">{errori.prezzoGiornaliero}</span>}
                </label>
              )}
              {!sito && confrontoListino.stato !== 'nessuno' && confrontoListino.stato !== 'uguale' && (
                <p className="np-aiuto">
                  Listino {euro(confrontoListino.listino)} al giorno · concordato {confrontoListino.stato === 'sopra' ? '+' : ''}{euro(confrontoListino.differenza)}
                </p>
              )}

              <div className="np-totale">
                <span>Totale</span>
                <span>{euro(totale)}</span>
              </div>
              {conto?.errore && (
                <div className="np-da-scrivere" role="alert">
                  <AlertTriangle size={18} aria-hidden="true" />
                  <span>{conto.errore} Il totale non è completo.</span>
                </div>
              )}
            </div>

            {typeof protezioneMostrata?.cauzione === 'number' && (
              <p className="px-cauzione">
                <span className="px-cauzione-riga">
                  <ShieldCheck size={18} aria-hidden="true" />
                  <b>Cauzione da bloccare al ritiro</b>
                  <b className="px-cifra">{euroTondo(protezioneMostrata.cauzione)}</b>
                </span>
                <span className="px-cauzione-testo"><b>Non è un costo:</b> si sblocca alla riconsegna, salvo addebiti.</span>
              </p>
            )}

            {tentato && erroriElenco.length > 0 && (
              <p className="np-manca" role="alert">Manca ancora: {erroriElenco.join(', ')}.</p>
            )}
            {chiediConferma && !guardato4 ? (
              <div className="np-chiedi" role="status" ref={chiediRef}>
                <b>Confermi così?</b>
                <span>
                  Protezione {sceltoTesto.protezione.split(' · ')[0]}
                  {typeof protezioneMostrata?.cauzione === 'number' ? ` (cauzione ${euroTondo(protezioneMostrata.cauzione)})` : ''}
                  {sceltoTesto.extra === 'nessuno' ? ' e nessun extra' : ` ed extra: ${sceltoTesto.extra}`}. Non hai guardato la sezione 4.
                </span>
                <span className="np-chiedi-pulsanti">
                  <button type="button" className="np-chiedi-controlla" onClick={() => { setChiediConferma(false); vaiA(4); }}>Controlla</button>
                  <button type="button" className="np-chiedi-si" onClick={eseguiInvio} disabled={salvando}>Sì, conferma</button>
                </span>
              </div>
            ) : consegnaSubitoPossibile ? (
              <>
                <button type="button" className="np-conferma" disabled={salvando} onClick={(e) => invia(e, true)}>
                  <KeyRound size={20} aria-hidden="true" />
                  {salvando ? 'Salvataggio…' : 'Prenota e consegna ora'}
                </button>
                <button type="submit" className="np-solo" disabled={salvando}>Solo prenota</button>
              </>
            ) : (
              <button type="submit" className="np-conferma" disabled={salvando}>
                {salvando ? 'Salvataggio…' : bookingId ? 'Salva modifiche' : 'Conferma prenotazione'}
              </button>
            )}
          </div>
        </aside>
        </div>
      </div>

      <ClienteFormModal
        isOpen={showAddClient}
        cliente={clienteDaModificare}
        clienti={clienti}
        onClose={() => { setShowAddClient(false); setClienteDaModificare(null); }}
        onSalva={clienteDaModificare ? salvaModificaCliente : salvaNuovoCliente}
        sopra
      />
    </form>
  );
}

export default BookingForm;
