import React, { useState, useEffect,useRef } from 'react';
import './Booking.css';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import itLocale from '@fullcalendar/core/locales/it';
import BookingForm from '../components/BookingForm';
import SchedaVeicoloModal from '../components/SchedaModalOpen';
import { patenteConsegna } from '../utils/patenteConsegna';
import RiepilogoPrenotazioneModal from '../components/RiepilogoPrenotazioneModal';
import InfoModal from '../components/InfoModal';
import {toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import ConfirmDialog from '../components/ConfirmDialog';
import { setClienti } from '../store/clientiSlice';
import {
  Search, Info, CheckCircle, AlertCircle, KeyRound, List, CalendarDays, Download, Car, Globe, X,
} from 'lucide-react';
import BookingModal from '../components/BookingModal';
import "../components/BookingForm.css";
import { useDispatch,useSelector } from 'react-redux';
import RientroModal from '../components/RientroModal';
import PrenotazioniDaAssegnare from '../components/PrenotazioniDaAssegnare';
import RichiesteSito from '../components/RichiesteSito';
import AvvisiAnnullamento from '../components/AvvisiAnnullamento';
import SceltaAutoModal from '../components/SceltaAutoModal';
import AnnullaConPenaleModal from '../components/AnnullaConPenaleModal';
import { calcolaGiorniNoleggio } from '../utils/giorniNoleggio';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  isPrenotazioneVisibile, isPagataOnline,
  aggiornaPrenotazione, eliminaPrenotazione, messaggioErrorePrenotazione, salvaPrenotazione, assegnaVeicolo,
} from '../lib/firestorePrenotazioni';
import { annullaConRimborso, messaggioErroreRimborso } from '../lib/annullamento';
import { readVeicoli } from '../lib/firestoreVeicoli';
import { useHolds } from '../lib/firestoreHolds';
import { useExtra } from '../lib/useExtra';
import { useFormuleKm } from '../lib/firestoreChilometri';
import { dotazioneIniziale, dotazioneDaSalvare } from '../utils/dotazione';
import { aggiornaDotazioneVeicolo } from '../lib/firestoreVeicoli';
import { useAddebiti } from '../lib/firestoreAddebiti';
import { useOrari } from '../lib/firestoreOrari';
import { useEtaConducenti } from '../lib/firestoreEtaConducenti';
import { useCopiaCartacea } from '../lib/firestoreCopiaCartacea';
import { identitaConsegna } from '../utils/controlloConsegna';
import { costruisciRientro, istanteRientro, dotazioneDopoRientro } from '../utils/rientro';
import { aggiungiDannoCliente } from '../lib/firestoreClienti';
import { fotoIncorporataSuStorage } from '../lib/storageFoto';
import {
  controllaPrenotazione, puoConcludere, puoConsegnare, daConcludereInBlocco, faseLavoro, ritiroEntroOggi, eConsegnata, origineSito,
} from '../utils/regolePrenotazione';
import { prezzoPrenotazione } from '../utils/dashboard';
import { colonneProtezioneExtra, INTESTAZIONI_PROTEZIONE_EXTRA } from '../utils/archivio';
import { daAssegnare, veicoliLiberiPerPrenotazione } from '../utils/assegnazioneVeicolo';
import { autoLibereRichiesta } from '../utils/autoLibereRichiesta';
import { autoDaCambiare, categoriaPrenotazione } from '../utils/cambioAuto';
import { prenotazioniSuVeicoloSospeso } from '../utils/disponibilitaCategoria';
import { giornoLocale, formattaData } from '../utils/scadenze';
import { testoAnnullamento } from '../utils/annullamentoPrenotazione';
import ConsegnaNonCompletataDialog from '../components/ConsegnaNonCompletataDialog';
import { quandoPrenotazione } from '../utils/quandoPrenotazione';
import{
  addPrenotazione,
  updatePrenotazione,
  deletePrenotazione,
} from '../store/prenotazioniSlice';







// Filtri della tabella: a che punto e' il lavoro su ogni prenotazione.
const FILTRI_FASE = [
  { chiave: 'tutte', etichetta: 'Tutte' },
  { chiave: 'da-consegnare', etichetta: 'Da consegnare' },
  { chiave: 'in-corso', etichetta: 'In corso' },
  { chiave: 'da-concludere', etichetta: 'Finiti da concludere' },
];

const ETICHETTA_FASE = {
  'da-consegnare': 'Da consegnare',
  'in-corso': 'In corso',
  'da-concludere': 'Da concludere',
};

// '2026-09-23' -> '2026-09-24'
const giornoDopo = (giorno) => {
  const d = new Date(`${giorno}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return giornoLocale(d);
};

const VISTA_SALVATA = 'prenotazioni-vista';
const leggiVista = () => {
  try {
    return localStorage.getItem(VISTA_SALVATA) === 'calendario' ? 'calendario' : 'elenco';
  } catch {
    return 'elenco';
  }
};

// La dotazione di bordo si prepara dal veicolo all'inizio della consegna
// (utils/dotazione.js, dotazioneIniziale).
const schedaVuota = () => ({
  carburante: '',
  kmIniziali: '',
  danni: '',
});

function Bookings() {
  const prenotazioni = useSelector((state) => state.prenotazioni);
  // Solo per la visualizzazione (calendario, tabella, contatori): esclude anche
  // i tentativi di checkout dal sito non andati a buon fine. Non usare questa
  // lista per scrivere su Firestore, va usato sempre `prenotazioni` (vedi nota
  // in firestorePrenotazioni.js).
  const prenotazioniAttive = prenotazioni.filter(p => p.status !== 'completata' && isPrenotazioneVisibile(p));
  const dispatch = useDispatch();
  const [editingIndex, setEditingIndex] = useState(null);
  const [modalIsOpen, setModalIsOpen] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [dettagliPrenotazione, setDettagliPrenotazione] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const [search, setSearch] = useState('');
  const [riepilogoOpen, setRiepilogoOpen] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState(null);
  const [feedbackType, setFeedbackType] = useState('success');
  const [availableVehicles, setAvailableVehicles] = useState([]);
  // Hold del sito (cliente che sta pagando online), in tempo reale.
  const holds = useHolds();
  // Protezioni per categoria e optional: prezzo, cauzione e pezzi liberi.
  const extra = useExtra();
  // Formule dei km e prezzo del km in piu' (Tariffe e optional).
  const formuleKm = useFormuleKm();
  const [forceRenderKey, setForceRenderKey] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [deleteIndex, setDeleteIndex] = useState(null);
  // Prenotazione pagata online da annullare con rimborso su Stripe.
  const [daRimborsare, setDaRimborsare] = useState(null);
  const [rimborsoInCorso, setRimborsoInCorso] = useState(false);
  const clienti = useSelector((state) => state.clienti);
  const [concludiModalOpen, setConcludiModalOpen] = useState(false);
  const [prenotazioneDaConcludere, setPrenotazioneDaConcludere] = useState(null);
  const prezziAddebiti = useAddebiti();
  const orariSede = useOrari();
  const etaConducenti = useEtaConducenti();
  const copiaCartacea = useCopiaCartacea();
  const [confermaInBlocco, setConfermaInBlocco] = useState(null);
  const [paginaPrenotazioni, setPaginaPrenotazioni] = useState(1);
  const [paginaClienti, setPaginaClienti] = useState(1);
  const [filtroFase, setFiltroFase] = useState('tutte');
  const [soloDalSito, setSoloDalSito] = useState(false);
  // Elenco o calendario: si ricorda l'ultima scelta su questo computer.
  const [vista, setVista] = useState(leggiVista);
  const cambiaVista = (nuova) => {
    setVista(nuova);
    try { localStorage.setItem(VISTA_SALVATA, nuova); } catch { /* niente */ }
  };
  const [salvandoPrenotazione, setSalvandoPrenotazione] = useState(false);
  // Prenotazione che si sta consegnando (scheda veicolo -> riepilogo).
  const [consegnaDi, setConsegnaDi] = useState(null);
  // Patente e sua scadenza inserite alla consegna (se mancano).
  const [documentiConsegna, setDocumentiConsegna] = useState({});
  // Il cliente in anagrafica della prenotazione in consegna (per codice fiscale).
  // Codice fiscale della consegna: quello della prenotazione o, se mancava,
  // quello scritto nella scheda di consegna.
  const cfConsegna = (consegnaDi?.codiceFiscale || documentiConsegna.codiceFiscale || '').trim().toUpperCase();
  // Il cliente si trova dal codice interno (anche senza codice fiscale) o dal codice fiscale.
  const clienteConsegna = consegnaDi
    ? (consegnaDi.idCliente && clienti.find((c) => c.id === consegnaDi.idCliente))
      || (cfConsegna ? clienti.find((c) => (c.codiceFiscale || '').trim().toUpperCase() === cfConsegna) : null)
      || null
    : null;
  const identitaDiConsegna = identitaConsegna({ prenotazione: consegnaDi || {}, cliente: clienteConsegna, documenti: documentiConsegna });
  // Patente della consegna: quella di prima, o quella corretta dallo staff.
  const patenteDiConsegna = patenteConsegna({ prenotazione: consegnaDi, cliente: clienteConsegna, documenti: documentiConsegna });
  const location = useLocation();
  const navigate = useNavigate();
  // Ultima richiesta arrivata da Dashboard o menu gia' eseguita (location.key).
  const azioneEseguita = useRef(null);
  // Pagina da cui si e' arrivati (Dashboard, Veicoli...): chiudendo la
  // finestra aperta da li' (annullando o finendo) si torna li', non al
  // calendario. Vuota se si e' partiti da Prenotazioni.
  const tornaA = useRef(null);
  // Stato da restituire alla pagina d'origine (es. la scheda del veicolo da riaprire).
  const tornaStato = useRef(null);
  const ricordaProvenienza = (da, daStato = null) => {
    tornaA.current = da && da !== location.pathname ? da : null;
    tornaStato.current = tornaA.current ? daStato : null;
  };
  const fineFlusso = () => {
    const destinazione = tornaA.current;
    const stato = tornaStato.current;
    tornaA.current = null;
    tornaStato.current = null;
    if (destinazione) navigate(destinazione, stato ? { state: stato } : undefined);
  };
  // Il modulo dice se e' stato toccato: solo allora si chiede conferma.
  const moduloModificato = useRef(false);
  const righePerPagina = 10;
  const listaRef = useRef(null);
  const searchInputRef = useRef(null);

  const [formData, setFormData] = useState({
    cliente: '',
    codiceFiscale: '',
    patente: '',
    veicolo: '',
    targa: '',
    dataInizio: '',
    dataFine: '',
    prezzoGiornaliero: '', 
    prezzoTotale: '',
    emailCliente:'',
  });

   

  const [schedaModalOpen, setSchedaModalOpen] = useState(false);
  const [schedaVeicolo, setSchedaVeicolo] = useState(schedaVuota()); 
  
  
  const showFeedback = (message, type = 'success') => {
    if (type === 'success') {
      toast.success(message);
    } else {
      toast.error(message);
    }
  };
  
  useEffect(() => {
  setPaginaPrenotazioni(1);
}, [search, filtroFase, soloDalSito]);


  useEffect(() => {
    let cleanup;
    if (window.electronAPI?.onEmailStatus) {
      cleanup = window.electronAPI.onEmailStatus(({ success, message }) => {
        showFeedback(message, success ? 'success' : 'error');
      });
    }
  
    return () => {
      if (cleanup) cleanup(); // ✅ Rimuove correttamente il listener
    };
  }, []);

// Arrivo dalla scheda di un'auto ("Prenota questa auto" o clic su un giorno
// del suo calendario): modulo con auto, prezzo e date gia' scelte.
useEffect(() => {
  if (!location.state?.targaSelezionata) return;
  const { targaSelezionata, modelloSelezionato, prezzoSelezionato, dataSelezionata, dataFineSelezionata, da } = location.state;
  ricordaProvenienza(da);
  apriNuovaPrenotazione({
    targa: targaSelezionata,
    veicolo: modelloSelezionato || '',
    prezzoGiornaliero: prezzoSelezionato ? String(prezzoSelezionato) : '',
    dataInizio: dataSelezionata || '',
    dataFine: dataFineSelezionata || '',
  });
  navigate(location.pathname, { replace: true, state: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [location.state]);
  
  // Richieste da Dashboard e menu laterale (state della navigazione):
  //  - nuova: apre il modulo vuoto;
  //  - consegna / concludi / dettagli: apre quella finestra per quella prenotazione;
  //  - filtro / vista: mostra subito l'elenco filtrato o il calendario.
  // Si aspetta che prenotazioni e veicoli siano arrivati; poi si toglie lo
  // state, cosi' tornando indietro o ricaricando non si riapre la finestra.
  useEffect(() => {
    const { azione, id, filtro, vista: vistaRichiesta, da, daStato } = location.state || {};
    if (!azione && !filtro && !vistaRichiesta) return;
    if (azioneEseguita.current === location.key) return;

    let prenotazione = null;
    if (id) {
      prenotazione = prenotazioni.find((p) => p.id === id);
      if (!prenotazione || ((azione === 'consegna' || azione === 'assegna' || azione === 'cambia') && availableVehicles.length === 0)) return; // dati in arrivo
    }
    azioneEseguita.current = location.key;
    ricordaProvenienza(azione ? da : null, azione ? daStato : null);

    if (filtro) setFiltroFase(filtro);
    if (vistaRichiesta) cambiaVista(vistaRichiesta);
    if (azione === 'nuova') apriNuovaPrenotazione();
    if (azione === 'consegna') avviaConsegna(prenotazione);
    if (azione === 'dettagli') openInfoModal(prenotazione);
    if (azione === 'assegna') apriSceltaAuto(prenotazione);
    if (azione === 'cambia') cambiaAuto(prenotazione);
    if (azione === 'concludi') {
      setInfoModalOpen(false);
      setModalIsOpen(false);
      setPrenotazioneDaConcludere(prenotazione);
      setConcludiModalOpen(true);
    }
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, location.state, prenotazioni, availableVehicles]);

  // Clienti e prenotazioni arrivano in tempo reale da App.js.
  

  // Le prenotazioni arrivano in tempo reale da App.js (ascoltaPrenotazioni).
  
  useEffect(() => {
    const caricaVeicoli = async () => {
      try {
        // Usa lo stesso nome usato nell'API (qui usiamo readVeicoli per coerenza)
        const datiVeicoli = await readVeicoli();
        
        if (!Array.isArray(datiVeicoli)) {
          console.error("Dati veicoli non sono un array:", datiVeicoli);
          showFeedback("Formato dati veicoli non valido", "error");
          return;
        }
        
        setAvailableVehicles(datiVeicoli);
        console.log("Veicoli caricati:", datiVeicoli); // Debug
      } catch (error) {
        console.error("Errore lettura veicoli:", error);
        showFeedback("Errore nel caricamento dei veicoli", "error");
      }
    };

    caricaVeicoli();
  }, []);


  const handleRicerca = (e) => {
  e.preventDefault(); // evita il submit classico
  setPaginaPrenotazioni(1)

  // Scroll dopo un leggero delay
  setTimeout(() => {
    if (listaRef.current) {
      listaRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, 100);
};





  const resetModal = () => {
    setModalIsOpen(false);
    fineFlusso();
    setSchedaModalOpen(false);
    setRiepilogoOpen(false);
  
    setTimeout(() => {
      const root = document.getElementById('root');
      if (root) root.removeAttribute('aria-hidden');
      if (searchInputRef.current) searchInputRef.current.focus();
    }, 50);
  
    setFormData({
      cliente: '',
      codiceFiscale: '',
      patente: '',
      veicolo: '',
      targa: '',
      dataInizio: selectedDate || '',
      dataFine: selectedDate || '',
      prezzoGiornaliero: '',
      prezzoTotale: '',
      emailCliente: '',
    });
  
    setSchedaVeicolo(schedaVuota());
  };

  // Si chiede conferma solo se nel modulo e' stato scritto o cambiato qualcosa.
  const hasDraftBooking = () => moduloModificato.current;

  const handleRequestCancelBooking = () => {
    if (!hasDraftBooking()) {
      resetModal();
      return;
    }

    setCancelConfirmOpen(true);
  };

  const handleConfirmCancelBooking = () => {
    setCancelConfirmOpen(false);
    resetModal();
  };

  
  const exportToCSV = () => {
    const header = [
      "Cliente", "Codice Fiscale", "Patente", "Veicolo", "Targa",
      "Data Inizio", "Data Fine", "Prezzo Giornaliero", "Prezzo Totale", ...INTESTAZIONI_PROTEZIONE_EXTRA
    ];
    const rows = prenotazioniAttive.map(p => [
      p.cliente, p.codiceFiscale, p.patente, p.veicolo, p.targa,
      p.dataInizio, p.dataFine, p.prezzoGiornaliero, prezzoPrenotazione(p), ...colonneProtezioneExtra(p)
    ]);
    const csvContent = [header, ...rows].map(e => e.map(v => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "prenotazioni.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showFeedback("Esportazione completata!");
  };

  const calcGiorni = calcolaGiorniNoleggio;

  const openInfoModal = (prenotazione) => {
    setDettagliPrenotazione(prenotazione);
    setInfoModalOpen(true);
  };

  const closeInfoModal = () => {
    setDettagliPrenotazione(null);
    setInfoModalOpen(false);
    fineFlusso();
  };

  const handleDelete = (index) => {
    // Una prenotazione pagata online non si elimina: il cliente resterebbe
    // addebitato. Si annulla con rimborso su Stripe.
    if (isPagataOnline(prenotazioni[index])) {
      setDaRimborsare(prenotazioni[index]);
      return;
    }
    setDeleteIndex(index);
    setConfirmOpen(true);
  };

  // `penale` (facoltativa): { percentuale } o { importo } da trattenere.
  const confermaRimborso = async (penale) => {
    const prenotazione = daRimborsare;
    if (!prenotazione || rimborsoInCorso) return;
    setRimborsoInCorso(true);
    try {
      const { rimborsato, trattenuto, giaRimborsato } = await annullaConRimborso(prenotazione.id, penale);
      dispatch(updatePrenotazione({
        ...prenotazione,
        status: 'annullata',
        ...(rimborsato > 0 ? { rimborsato } : {}),
        ...(trattenuto > 0 ? { penaleTrattenuta: trattenuto } : {}),
      }));
      setDaRimborsare(null);
      setInfoModalOpen(false);
      showFeedback(
        giaRimborsato
          ? 'Prenotazione annullata (il pagamento risultava già rimborsato su Stripe).'
          : trattenuto > 0
            ? `Prenotazione annullata. Rimborsati ${rimborsato.toFixed(2)} € al cliente, trattenuti ${trattenuto.toFixed(2)} € di penale.`
            : `Prenotazione annullata. Rimborsati ${rimborsato.toFixed(2)} € al cliente.`,
        'success',
      );
    } catch (error) {
      console.error('Errore annullamento con rimborso:', error);
      // La prenotazione resta attiva: nessun rimborso è stato registrato.
      showFeedback(messaggioErroreRimborso(error), 'error');
    } finally {
      setRimborsoInCorso(false);
    }
  };

  
  // Salva subito la prenotazione (nuova o modificata). Km, carburante,
  // accessori e contratto si fanno dopo, il giorno del ritiro, con "Consegna".
  const handleBookingSubmit = async (data, { consegnaSubito = false } = {}) => {
    if (salvandoPrenotazione) return;
    // Senza protezioni e optional la prenotazione resterebbe senza cauzione.
    if (!extra.pronti || !etaConducenti) {
      showFeedback('Sto ancora caricando protezioni ed extra: riprova tra un attimo.', 'error');
      return;
    }
    const prenotazioneCorrente = editingIndex !== null ? prenotazioni[editingIndex] : null;

    // Date, veicolo libero (stessa regola di Veicoli e Dashboard: le annullate e
    // le richieste del sito non pagate non bloccano, la categoria piena si') e
    // prezzo: quello pagato sul sito non si ricalcola.
    const esito = controllaPrenotazione({
      dati: data,
      originale: prenotazioneCorrente,
      veicoli: availableVehicles,
      prenotazioni,
      holds,
      oggi: giornoLocale(),
      protezioni: extra.protezioni,
      catalogo: extra.catalogo,
      etaConducenti,
      formuleKm,
      euroKmInPiu: prezziAddebiti.kmInPiu,
    });
    if (esito.errore) {
      showFeedback(esito.errore, "error");
      return;
    }

    setSalvandoPrenotazione(true);
    try {
      const salvata = await salvaPrenotazione(
        {
          ...data,
          codiceFiscale: data.codiceFiscale?.toUpperCase() || '',
          // Prezzo, e per quelle del gestionale protezione, cauzione ed extra.
          ...esito,
        },
        prenotazioneCorrente,
      );
      dispatch(prenotazioneCorrente ? updatePrenotazione(salvata) : addPrenotazione(salvata));
      // Cliente in ufficio: «Prenota e consegna ora» apre subito la consegna,
      // senza passare dalla Dashboard. Chiusa la consegna si torna da dove si e' partiti.
      if (consegnaSubito && !prenotazioneCorrente && puoConsegnare(salvata)) {
        showFeedback('Prenotazione salvata. Ora la consegna dell\'auto.');
        setEditingIndex(null);
        moduloModificato.current = false;
        setConsegnaAppenaCreata(salvata.id);
        avviaConsegna(salvata);
        return;
      }
      showFeedback(prenotazioneCorrente
        ? "Prenotazione modificata."
        : `Prenotazione salvata. Il ${formattaData(data.dataInizio)} la trovi in Dashboard, sotto «Da consegnare al cliente».`);
      setEditingIndex(null);
      resetModal();
    } catch (error) {
      console.error("Errore salvataggio prenotazione:", error);
      showFeedback(messaggioErrorePrenotazione(error, "Prenotazione non salvata, riprova."), "error");
    } finally {
      setSalvandoPrenotazione(false);
    }
  };

  // Modulo nuovo, con quello che e' gia' stato scelto altrove (giorno dal
  // calendario, auto dalla sua scheda, date dalla ricerca in Dashboard).
  const apriNuovaPrenotazione = (giaScelto = {}) => {
    setFormData({
      cliente: '', telefono: '', codiceFiscale: '', patente: '', veicolo: '', targa: '',
      dataInizio: '', dataFine: '', prezzoGiornaliero: '', prezzoTotale: '', emailCliente: '',
      ...giaScelto,
    });
    setSelectedDate(giaScelto.dataInizio || null);
    setEditingIndex(null);
    setModalIsOpen(true);
  };

  // Apre il form con una prenotazione esistente.
  const apriModifica = (prenotazione) => {
    setFormData({ ...prenotazione });
    setEditingIndex(prenotazioni.findIndex((p) => p.id === prenotazione.id));
    setSelectedDate(prenotazione.dataInizio);
    setInfoModalOpen(false);
    setModalIsOpen(true);
  };


  // --- Consegna: scheda del veicolo, poi riepilogo con contratto e PDF ---
  const avviaConsegna = (prenotazione) => {
    const veicolo = availableVehicles.find((v) => v.targa === prenotazione.targa);
    setConsegnaDi(prenotazione);
    setDocumentiConsegna({});
    // I km partono da quelli segnati sul veicolo: si correggono se diversi.
    setSchedaVeicolo({ ...schedaVuota(), kmIniziali: veicolo?.km ?? '', dotazione: dotazioneIniziale(veicolo) });
    setInfoModalOpen(false);
    setModalIsOpen(false);
    setSchedaModalOpen(true);
  };

  // Scelta dell'auto per una prenotazione del sito (ha pagato solo la
  // categoria). Aperta dai dettagli: chiudendo si torna ai dettagli.
  const [sceltaAutoDi, setSceltaAutoDi] = useState(null);
  const sceltaDaDettagli = useRef(false);

  const apriSceltaAuto = (prenotazione, { daDettagli = false } = {}) => {
    if (!daAssegnare(prenotazione)) {
      openInfoModal(prenotazione); // l'auto e' gia' stata scelta (anche da un'altra postazione)
      return;
    }
    sceltaDaDettagli.current = daDettagli;
    setInfoModalOpen(false);
    setModalIsOpen(false);
    setSceltaAutoDi(prenotazione);
  };

  const fineSceltaAuto = (prenotazione) => {
    setSceltaAutoDi(null);
    if (sceltaDaDettagli.current) openInfoModal(prenotazione);
    else fineFlusso();
  };

  const confermaSceltaAuto = async ({ veicolo, consegna }) => {
    try {
      const aggiornata = await assegnaVeicolo({ prenotazione: sceltaAutoDi, veicolo });
      dispatch(updatePrenotazione(aggiornata));
      toast.success(`Auto scelta: ${[veicolo.marca, veicolo.modello].filter(Boolean).join(' ')} (${veicolo.targa})`);
      if (consegna) {
        setSceltaAutoDi(null);
        avviaConsegna(aggiornata);
      } else {
        fineSceltaAuto(aggiornata);
      }
    } catch (err) {
      console.error('Errore scelta auto:', err);
      toast.error("Impossibile salvare l'auto scelta, riprova.");
    }
  };

  // Cambio dell'auto di una prenotazione (es. neopatentato con un'auto troppo
  // potente): stessa categoria, prezzo invariato. Parte dalla riga, dalla
  // Dashboard, dai dettagli o dalla consegna bloccata.
  const [cambioAutoDi, setCambioAutoDi] = useState(null);
  const cambioDa = useRef(null); // 'consegna' | 'dettagli' | null

  const cambiaAuto = (prenotazione, { da = null } = {}) => {
    cambioDa.current = da;
    setInfoModalOpen(false);
    setModalIsOpen(false);
    setSchedaModalOpen(false);
    setRiepilogoOpen(false);
    setConsegnaDi(null);
    setCambioAutoDi(prenotazione);
  };

  const fineCambioAuto = (prenotazione) => {
    setCambioAutoDi(null);
    if (cambioDa.current === 'consegna') avviaConsegna(prenotazione);
    else if (cambioDa.current === 'dettagli') openInfoModal(prenotazione);
    else fineFlusso();
  };

  const confermaCambioAuto = async ({ veicolo, consegna }) => {
    try {
      const aggiornata = await assegnaVeicolo({ prenotazione: cambioAutoDi, veicolo });
      dispatch(updatePrenotazione(aggiornata));
      toast.success(`Auto cambiata: ${[veicolo.marca, veicolo.modello].filter(Boolean).join(' ')} (${veicolo.targa})`);
      if (consegna || cambioDa.current === 'consegna') {
        setCambioAutoDi(null);
        avviaConsegna(aggiornata);
      } else {
        fineCambioAuto(aggiornata);
      }
    } catch (err) {
      console.error('Errore cambio auto:', err);
      toast.error("Impossibile cambiare l'auto, riprova.");
    }
  };

  // Prenotazione appena creata con «Prenota e consegna ora»: se la consegna si
  // chiude senza essere finita, si chiede cosa fare (l'auto risulta occupata).
  const [consegnaAppenaCreata, setConsegnaAppenaCreata] = useState(null);
  const [consegnaNonCompletata, setConsegnaNonCompletata] = useState(false);
  const chiudiConsegna = () => {
    if (consegnaDi && consegnaAppenaCreata === consegnaDi.id && !eConsegnata(consegnaDi)) {
      setConsegnaNonCompletata(true);
      return;
    }
    terminaConsegna();
  };
  const terminaConsegna = () => {
    setConsegnaAppenaCreata(null);
    setConsegnaNonCompletata(false);
    setSchedaModalOpen(false);
    setRiepilogoOpen(false);
    setConsegnaDi(null);
    fineFlusso();
  };

  const annullaDopoConsegna = async () => {
    const prenotazione = consegnaDi;
    if (!prenotazione) return;
    try {
      await eliminaPrenotazione(prenotazione.id);
      dispatch(deletePrenotazione(prenotazione.id));
      showFeedback("Prenotazione annullata: l'auto è di nuovo libera. La ritrovi nel Cestino per 6 mesi.");
      terminaConsegna();
    } catch (error) {
      console.error('Errore annullamento dopo consegna:', error);
      showFeedback('Non sono riuscito ad annullare la prenotazione, riprova.', 'error');
    }
  };

  const handleSaveSchedaVeicolo = () => {
    setSchedaModalOpen(false);
    setRiepilogoOpen(true);
  };

  // La consegna e' salvata: aggiorna subito la tabella. La finestra del
  // riepilogo resta aperta finche' non si chiude (PDF da rifare, ecc.).
  const handleConsegnaSalvata = (campi) => {
    const aggiornata = { ...consegnaDi, ...campi };
    dispatch(updatePrenotazione(aggiornata));
    setConsegnaDi(aggiornata);
    // "Salva come dotazione di questa auto": la prossima consegna la trova pronta.
    const dotazione = dotazioneDaSalvare(campi.schedaVeicolo);
    const veicolo = availableVehicles.find((v) => v.targa === aggiornata.targa);
    if (dotazione && veicolo?.id) {
      aggiornaDotazioneVeicolo(veicolo.id, dotazione)
        .then(() => setAvailableVehicles((elenco) => elenco.map((v) => (v.id === veicolo.id ? { ...v, ...dotazione } : v))))
        .catch((err) => {
          console.error('Dotazione del veicolo non salvata:', err);
          toast.error('Consegna salvata, ma la dotazione dell\'auto non è stata salvata: impostala dalla scheda del veicolo.');
        });
    }
  };

  // Clic su un giorno del calendario: nuova prenotazione da quel giorno, come
  // in Google Calendar. Il clic su una prenotazione apre invece i suoi dettagli
  // (eventClick). Prima un giorno con prenotazioni apriva un'altra finestra:
  // lo stesso gesto faceva due cose diverse.
  const handleDateClick = (arg) => {
    if (arg.dateStr < giornoLocale()) {
      toast.info('Non si può prenotare un giorno già passato.');
      return;
    }
    apriNuovaPrenotazione({ dataInizio: arg.dateStr });
  };

  useEffect(() => {
    if (modalIsOpen) {
      // Timeout per garantire che il modal sia completamente renderizzato
      setTimeout(() => {
        const input = document.querySelector('.calendar-modal input');
        if (input) input.focus();
      }, 100);
    }
  }, [modalIsOpen]);


  // Elimina solo quel documento (prima si riscriveva tutta la collezione).
  const confermaEliminazione = async () => {
    const index = deleteIndex;
    if (index === null) return;
    setConfirmOpen(false);
    const prenotazioneEliminata = prenotazioni[index];

    try {
      await eliminaPrenotazione(prenotazioneEliminata.id);
      dispatch(deletePrenotazione(prenotazioneEliminata.id));
      resetModal();
      showFeedback("Prenotazione annullata: l'auto è di nuovo libera. La ritrovi nel Cestino per 6 mesi.", "success");
    } catch (error) {
      console.error("Errore durante eliminazione:", error);
      showFeedback("Non sono riuscito ad annullare la prenotazione, riprova.", "error");
    } finally {
      setDeleteIndex(null);
    }
  };

// Conclude un noleggio con il rientro completo (finestra «Ricevi l'auto»).
// - Le foto dei danni vanno su Storage (cartella danni/): prima finivano
//   incorporate nei documenti di prenotazione e veicolo (limite di 1 MB).
// - Il danno resta SOLO sulla prenotazione: la scheda del veicolo lo mostra in
//   "Danni rilevati alle riconsegne" e da li' si segna riparato.
// - `rientro` sulla prenotazione tiene ora, km, carburante, chiavi, cosa non e'
//   tornato, addebiti e cauzione (utils/rientro.js).
// - Si aggiornano la prenotazione, la voce nello storico del cliente e, se
//   serve, i km e la dotazione del veicolo.
// Restituisce false se non e' riuscito (la finestra resta aperta).
const confermaRientro = async (dati) => {
  const prenotazione = prenotazioneDaConcludere;
  if (!prenotazione) return false;
  const { descrizioneDanno, segniDanni, daRiparare, fotoDanni } = dati;

  try {
    const foto = fotoDanni ? await Promise.all([].concat(fotoDanni).map(fotoIncorporataSuStorage)) : null;
    const rientro = costruisciRientro({ ...dati, prenotazione });
    const campi = {
      status: 'completata',
      dataRientroEffettiva: istanteRientro(dati.dataRientro, dati.oraRientro),
      descrizioneDanno: descrizioneDanno || '',
      segniDanni: segniDanni || null,
      daRiparare: Boolean(daRiparare),
      fotoDanni: foto && foto.length > 0 ? foto : null,
      rientro,
    };
    await aggiornaPrenotazione(prenotazione.id, campi, { statoAtteso: 'attiva' });
    dispatch(updatePrenotazione({ ...prenotazione, ...campi }));

    // Km del veicolo dal contachilometri e dotazione senza le voci tolte.
    const veicolo = availableVehicles.find((v) => v.targa === prenotazione.targa);
    if (veicolo?.id) {
      const daAggiornare = { km: rientro.km, ...(dotazioneDopoRientro(veicolo, rientro.dotazioneTolta) || {}) };
      try {
        await aggiornaDotazioneVeicolo(veicolo.id, daAggiornare);
        setAvailableVehicles((elenco) => elenco.map((v) => (v.id === veicolo.id ? { ...v, ...daAggiornare } : v)));
      } catch (error) {
        console.error('Veicolo non aggiornato dopo il rientro:', error);
        showFeedback('Noleggio concluso, ma non sono riuscito ad aggiornare i km e la dotazione del veicolo.', 'error');
      }
    }

    if (descrizioneDanno?.trim()) {
      const clienteDelNoleggio = clienti.find((c) =>
        (prenotazione.codiceFiscale && c.codiceFiscale === prenotazione.codiceFiscale) ||
        (prenotazione.emailCliente && c.email === prenotazione.emailCliente)
      );
      if (clienteDelNoleggio?.id) {
        const voce = {
          data: campi.dataRientroEffettiva,
          descrizioneDanno,
          veicolo: prenotazione.veicolo || '',
          targa: prenotazione.targa || '',
          riferimentoPrenotazione: prenotazione.id,
        };
        try {
          await aggiungiDannoCliente(clienteDelNoleggio.id, voce);
          dispatch(setClienti(clienti.map((c) =>
            c.id === clienteDelNoleggio.id ? { ...c, storicoDanni: [...(c.storicoDanni || []), voce] } : c)));
        } catch (error) {
          console.error("Errore storico danni cliente:", error);
          showFeedback("Noleggio concluso, ma non sono riuscito ad aggiornare lo storico danni del cliente.", "error");
        }
      }
    }

    showFeedback("Auto ricevuta: noleggio concluso.");
    setConcludiModalOpen(false);
    setPrenotazioneDaConcludere(null);
    // Si apre il riepilogo del noleggio concluso, da cui scaricare il verbale di rientro.
    openInfoModal({ ...prenotazione, ...campi });
    return true;
  } catch (error) {
    console.error("Errore conclusione prenotazione:", error);
    showFeedback(messaggioErrorePrenotazione(error, "Errore durante la conclusione del noleggio."), "error");
    return false;
  }
};

// Conclude in blocco i noleggi finiti da ieri o prima (non quelli di oggi: il
// veicolo potrebbe non essere ancora rientrato) e con un veicolo assegnato.
// Chiede conferma e aggiorna le prenotazioni una per una.
const concludiPrenotazioniScadute = () => {
  const daConcludere = daConcludereInBlocco(prenotazioniAttive, giornoLocale());

  if (daConcludere.length === 0) {
    showFeedback("Non ci sono noleggi finiti da concludere.", "error");
    return;
  }

  setConfermaInBlocco(daConcludere);
};

const eseguiConclusioneInBlocco = async () => {
  const daConcludere = confermaInBlocco || [];
  setConfermaInBlocco(null);
  const now = new Date().toISOString();
  const esiti = await Promise.allSettled(
    daConcludere.map(async (p) => {
      const campi = { status: 'completata', dataRientroEffettiva: now };
      await aggiornaPrenotazione(p.id, campi, { statoAtteso: 'attiva' });
      dispatch(updatePrenotazione({ ...p, ...campi }));
    })
  );
  const fallite = esiti.filter((e) => e.status === 'rejected').length;
  if (fallite === 0) {
    showFeedback(`${daConcludere.length} noleggi conclusi.`, "success");
  } else {
    showFeedback(`${daConcludere.length - fallite} noleggi conclusi, ${fallite} non riusciti: ricarica la pagina e riprova.`, "error");
  }
};





const oggi = giornoLocale();
// Prenotazioni ancora da onorare sulla targa di un'auto sospesa dal gestore.
const idSuVeicoloSospeso = new Set(
  prenotazioniSuVeicoloSospeso(availableVehicles, prenotazioni, oggi).map((p) => p.id)
);
// Ricerca su piu' parole (es. "rossi panda"), come in Veicoli. Le prenotazioni
// del sito possono non avere email o targa: niente crash sui campi vuoti.
const paroleCercate = search.toLowerCase().split(/\s+/).filter(Boolean);
const perRicerca = (p) => [p.cliente, p.targa, p.veicolo, p.emailCliente, p.categoria]
  .filter(Boolean).join(' ').toLowerCase();
const cercate = prenotazioniAttive.filter((p) => paroleCercate.every((parola) => perRicerca(p).includes(parola)));
const contaDalSito = cercate.filter((p) => origineSito(p)).length;
const trovate = soloDalSito ? cercate.filter((p) => origineSito(p)) : cercate;
const contaFase = (chiave) => (chiave === 'tutte' ? trovate.length : trovate.filter((p) => faseLavoro(p, oggi) === chiave).length);
const prenotazioniAttiveFiltrate = trovate
  .filter((p) => filtroFase === 'tutte' || faseLavoro(p, oggi) === filtroFase)
  .sort((a, b) => String(a.dataInizio).localeCompare(String(b.dataInizio)));
const ricercaAttiva = search.trim();
const prenotazioniDaConcludereOggi = daConcludereInBlocco(prenotazioniAttive, oggi);
// Calendario: una barra per prenotazione, dal ritiro alla riconsegna (FullCalendar
// vuole la fine esclusa: il giorno dopo), colorata secondo la fase.
const eventiCalendario = trovate
  .filter((p) => filtroFase === 'tutte' || faseLavoro(p, oggi) === filtroFase)
  .filter((p) => p.dataInizio && p.dataFine)
  .map((p) => ({
    id: p.id,
    title: `${p.cliente || 'Cliente'} · ${p.targa || p.categoria || ''}`,
    start: String(p.dataInizio).slice(0, 10),
    end: giornoDopo(String(p.dataFine).slice(0, 10)),
    allDay: true,
    classNames: ['bk-evento', `fase--${faseLavoro(p, oggi)}`],
    extendedProps: { prenotazione: p },
  }));
const numeroPagine = Math.ceil(prenotazioniAttiveFiltrate.length / righePerPagina);


return (
  <div
    className="bookings-container"
    // Un clic nella pagina (non nelle finestre, che stanno fuori da questo
    // elemento) vuol dire che si lavora qui: chiudendo non si torna altrove.
    onClickCapture={(e) => { if (e.currentTarget.contains(e.target)) tornaA.current = null; }}
  >
  {feedbackMessage && (
      <div className={`feedback ${feedbackType}`}>
        {feedbackType === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
        <span>{feedbackMessage}</span>
      </div>
    )}
  <div className="bk-toolbar">
    <div>
      <h1 className="bk-titolo">Prenotazioni</h1>
      <span className="bk-conteggio">
        {prenotazioniAttive.length} {prenotazioniAttive.length === 1 ? 'noleggio attivo' : 'noleggi attivi'}
      </span>
    </div>
    <div className="bk-azioni">
      <form onSubmit={handleRicerca} className="bk-cerca" role="search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          placeholder="Cerca cliente, targa, veicolo…"
          aria-label="Cerca prenotazioni"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </form>
      <div className="bk-vista" role="tablist" aria-label="Vista">
        <button type="button" role="tab" aria-selected={vista === 'elenco'}
          className={vista === 'elenco' ? 'bk-vista--attiva' : ''} onClick={() => cambiaVista('elenco')}>
          <List size={16} aria-hidden="true" /> Elenco
        </button>
        <button type="button" role="tab" aria-selected={vista === 'calendario'}
          className={vista === 'calendario' ? 'bk-vista--attiva' : ''} onClick={() => cambiaVista('calendario')}>
          <CalendarDays size={16} aria-hidden="true" /> Calendario
        </button>
      </div>
      <button type="button" className="bk-btn" onClick={exportToCSV} title="Esporta le prenotazioni attive in un file CSV">
        <Download size={16} aria-hidden="true" /> CSV
      </button>
    </div>
  </div>

  <AvvisiAnnullamento prenotazioni={prenotazioni} />
  <RichiesteSito prenotazioni={prenotazioni} veicoli={availableVehicles} holds={holds} oggi={oggi} />
  <PrenotazioniDaAssegnare prenotazioni={prenotazioni} oggi={oggi} onScegli={apriSceltaAuto} />

  <div className="bk-barra">
    <div className="bookings-filtri" role="tablist" aria-label="Filtra per stato">
      {FILTRI_FASE.map(({ chiave, etichetta }) => (
        <button
          key={chiave}
          type="button"
          role="tab"
          aria-selected={filtroFase === chiave}
          className={`bookings-filtro ${filtroFase === chiave ? 'bookings-filtro--attivo' : ''}`}
          onClick={() => setFiltroFase(chiave)}
        >
          {etichetta} <span className="bookings-filtro-conto">{contaFase(chiave)}</span>
        </button>
      ))}
      <span className="bookings-filtri-sep" aria-hidden="true" />
      <button
        type="button"
        aria-pressed={soloDalSito}
        className={`bookings-filtro bookings-filtro--sito ${soloDalSito ? 'bookings-filtro--attivo' : ''}`}
        onClick={() => setSoloDalSito((v) => !v)}
        title="Mostra solo le prenotazioni arrivate dal sito"
      >
        <Globe size={15} aria-hidden="true" /> Dal sito <span className="bookings-filtro-conto">{contaDalSito}</span>
        {soloDalSito && <X size={14} aria-label="Togli il filtro" />}
      </button>
    </div>
    <button
      type="button"
      className="bk-btn"
      onClick={concludiPrenotazioniScadute}
      disabled={prenotazioniDaConcludereOggi.length === 0}
      title="Conclude i noleggi consegnati e finiti da ieri o prima"
    >
      <CheckCircle size={16} aria-hidden="true" /> Concludi i noleggi finiti{prenotazioniDaConcludereOggi.length > 0 ? ` (${prenotazioniDaConcludereOggi.length})` : ''}
    </button>
  </div>

  {vista === 'calendario' ? (
    <div className="bk-calendario">
      <FullCalendar
        plugins={[dayGridPlugin, interactionPlugin]}
        locale={itLocale}
        initialView="dayGridMonth"
        height="auto"
        dayMaxEvents={3}
        moreLinkText={(n) => `+${n} altri`}
        moreLinkClick={(info) => { handleDateClick({ dateStr: giornoLocale(info.date) }); return 'none'; }}
        dateClick={handleDateClick}
        eventClick={(info) => openInfoModal(info.event.extendedProps.prenotazione)}
        events={eventiCalendario}
        eventContent={(arg) => (
          <span className="bk-evento-testo" title={arg.event.title}>{arg.event.title}</span>
        )}
        buttonText={{ today: 'Oggi' }}
      />
      <div className="bk-legenda" aria-label="Legenda">
        <span><i className="bk-legenda-punto fase--da-consegnare" /> Da consegnare</span>
        <span><i className="bk-legenda-punto fase--in-corso" /> In corso</span>
        <span><i className="bk-legenda-punto fase--da-concludere" /> Da concludere</span>
        <span className="bk-legenda-nota">Clic su un giorno per vederne i noleggi o crearne uno, su un nome per i dettagli.</span>
      </div>
    </div>
  ) : (
    <div className="bk-elenco" ref={listaRef}>
      <table className="bk-tabella bk-tabella--lavoro">
        <thead>
          <tr>
            <th className="bk-fase-cella" aria-hidden="true" />
            <th>Cliente</th>
            <th>Auto</th>
            <th>Quando</th>
            <th>Stato</th>
            <th className="bk-destra">Prezzo</th>
            <th aria-label="Cosa fare" />
          </tr>
        </thead>
        <tbody>
          {prenotazioniAttiveFiltrate.length === 0 ? (
            <tr>
              <td colSpan="7" className="bk-vuoto">
                {ricercaAttiva ? `Nessuna prenotazione trovata per “${ricercaAttiva}”.` : soloDalSito ? (
                  <>Nessuna prenotazione dal sito in questo elenco. <button type="button" className="bk-link" onClick={() => setSoloDalSito(false)}>Togli il filtro «Dal sito»</button></>
                ) : 'Nessuna prenotazione in questo elenco.'}
              </td>
            </tr>
          ) : (
            prenotazioniAttiveFiltrate
              .slice((paginaPrenotazioni - 1) * righePerPagina, paginaPrenotazioni * righePerPagina)
              .map((p) => {
                const fase = faseLavoro(p, oggi);
                const giorniNoleggio = calcGiorni(p.dataInizio, p.dataFine, p.oraInizio, p.oraFine, p.tolleranzaMinuti);
                const quando = quandoPrenotazione(p, oggi, giorniNoleggio);
                const cambio = autoDaCambiare(p, availableVehicles, oggi);
                return (
                  <tr key={p.id} onClick={() => openInfoModal(p)} className={`bk-riga bk-riga--${daAssegnare(p) || cambio ? 'scegli' : fase}`}>
                    <td className="bk-fase-cella" aria-hidden="true" />
                    <td>
                      <span className="bk-principale">{p.cliente || '—'}</span>
                      {p.emailCliente && <span className="bk-secondario">{p.emailCliente}</span>}
                      {origineSito(p) && (
                        <span className={`bk-dal-sito ${origineSito(p) === 'pagata' ? 'bk-dal-sito--pagata' : ''}`}>
                          <Globe size={12} aria-hidden="true" /> {origineSito(p) === 'pagata' ? 'Dal sito · pagata' : 'Dal sito · paga al ritiro'}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="bk-principale">{(daAssegnare(p) ? p.categoria : p.veicolo) || p.categoria || '—'}</span>
                      {daAssegnare(p) && <span className="bk-secondario">auto non ancora scelta</span>}
                      {p.targa && <span className="bk-targa">{p.targa}</span>}
                      {idSuVeicoloSospeso.has(p.id) && (
                        <span className="bk-sospeso">Auto sospesa, da riassegnare</span>
                      )}
                    </td>
                    <td>
                      <span className={`bk-principale bk-quando bk-quando--${quando.livello || 'normale'}`}>{quando.principale}</span>
                      <span className="bk-secondario">{quando.secondaria}</span>
                    </td>
                    <td>
                      <span className={`fase-badge fase-badge--${daAssegnare(p) || cambio ? 'scegli' : fase}`}>
                        {daAssegnare(p) ? 'Auto da scegliere' : cambio ? (cambio.esito === 'no' ? 'Auto da cambiare' : 'Auto da verificare') : ETICHETTA_FASE[fase]}
                      </span>
                      {cambio && (
                        <span className="bk-promemoria bk-promemoria--urgente">
                          {cambio.esito === 'no' ? 'Non adatta a un neopatentato' : 'Mancano potenza e tara'}
                        </span>
                      )}
                    </td>
                    <td className="bk-destra">
                      <span className="bk-principale">
                        {prezzoPrenotazione(p) ? `€ ${Number(prezzoPrenotazione(p)).toLocaleString('it-IT')}` : '—'}
                      </span>
                    </td>
                    <td className="bk-azioni-riga" onClick={(e) => e.stopPropagation()}>
                      {daAssegnare(p) && (
                        <button type="button" className="bk-btn bk-btn--piccolo bk-btn--scegli" onClick={() => apriSceltaAuto(p)} title="Scegli quale auto dare al cliente">
                          <Car size={15} aria-hidden="true" /> <span className="bk-btn-testo">Scegli l&apos;auto</span>
                        </button>
                      )}
                      {cambio && puoConsegnare(p) && (
                        <button type="button" className="bk-btn bk-btn--piccolo bk-btn--scegli" onClick={() => cambiaAuto(p)} title={cambio.messaggio}>
                          <Car size={15} aria-hidden="true" /> <span className="bk-btn-testo">Cambia auto</span>
                        </button>
                      )}
                      {!cambio && puoConsegnare(p) && (
                        <button type="button" className="bk-btn bk-btn--piccolo bk-btn--consegna" onClick={() => avviaConsegna(p)} title="Consegna il veicolo">
                          <KeyRound size={15} aria-hidden="true" /> <span className="bk-btn-testo">Consegna</span>
                        </button>
                      )}
                      {puoConcludere(p) && (
                        <button
                          type="button"
                          className="bk-btn bk-btn--piccolo bk-btn--concludi"
                          title="Concludi il noleggio"
                          onClick={() => {
                            setInfoModalOpen(false);
                            setModalIsOpen(false);
                            setPrenotazioneDaConcludere(p);
                            setConcludiModalOpen(true);
                          }}
                        >
                          <CheckCircle size={15} aria-hidden="true" /> <span className="bk-btn-testo">Concludi</span>
                        </button>
                      )}
                      <button type="button" className="bk-btn bk-btn--piccolo" onClick={() => openInfoModal(p)} aria-label="Dettagli" title="Dettagli">
                        <Info size={16} aria-hidden="true" /> <span className="bk-btn-testo">Dettagli</span>
                      </button>
                    </td>
                  </tr>
                );
              })
          )}
        </tbody>
      </table>
      {numeroPagine > 1 && (
        <div className="bk-pagine">
          {[...Array(numeroPagine)].map((_, i) => (
            <button
              key={i}
              type="button"
              className={paginaPrenotazioni === i + 1 ? 'bk-pagina--attiva' : ''}
              onClick={() => setPaginaPrenotazioni(i + 1)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  )}

    <BookingModal key={forceRenderKey} open={modalIsOpen} onClose={handleRequestCancelBooking} className="pz-dialog np-dialog">
      <BookingForm
        onSubmit={handleBookingSubmit}
        onAnnulla={handleRequestCancelBooking}
        initialValues={formData}
        availableVehicles={availableVehicles}
        veicoli={availableVehicles}
        holds={holds}
        clienti={clienti}
        prenotazioni={prenotazioni}
        salvando={salvandoPrenotazione}
        onModificato={(si) => { moduloModificato.current = si; }}
        protezioni={extra.protezioni}
        catalogo={extra.catalogo}
        etaConducenti={etaConducenti}
        formuleKm={formuleKm}
        euroKmInPiu={prezziAddebiti.kmInPiu}
      />
    </BookingModal>

    {/* Modal info dettagliato */}
   <InfoModal
    isOpen={infoModalOpen}
    onClose={closeInfoModal}
    prenotazione={dettagliPrenotazione}
    onModifica={apriModifica}
    onElimina={(p) => {
      const index = prenotazioni.findIndex(item => item.id === p.id);
      handleDelete(index);
      setInfoModalOpen(false);
    }}
    onConsegna={avviaConsegna}
    onScegliAuto={(p) => apriSceltaAuto(p, { daDettagli: true })}
    daCambiare={dettagliPrenotazione ? autoDaCambiare(dettagliPrenotazione, availableVehicles, giornoLocale()) : null}
    onCambiaAuto={(p) => cambiaAuto(p, { da: 'dettagli' })}
    libere={dettagliPrenotazione && daAssegnare(dettagliPrenotazione)
      ? autoLibereRichiesta(dettagliPrenotazione, availableVehicles, prenotazioni, holds).quante : null}
    onConcludi={(p) => {
     setInfoModalOpen(false);          
    setModalIsOpen(false);            
    setPrenotazioneDaConcludere(p);   
    setConcludiModalOpen(true);      
    setForceRenderKey(prev => prev + 1); 
    }}
      />
    {sceltaAutoDi && (
      <SceltaAutoModal
        key={sceltaAutoDi.id}
        prenotazione={sceltaAutoDi}
        veicoliLiberi={veicoliLiberiPerPrenotazione(sceltaAutoDi, availableVehicles, prenotazioni)}
        consegnaSubito={ritiroEntroOggi(sceltaAutoDi, giornoLocale())}
        onClose={() => fineSceltaAuto(sceltaAutoDi)}
        onConferma={confermaSceltaAuto}
      />
    )}
    {cambioAutoDi && (
      <SceltaAutoModal
        key={`cambio-${cambioAutoDi.id}`}
        cambio
        prenotazione={cambioAutoDi}
        categoria={categoriaPrenotazione(cambioAutoDi, availableVehicles)}
        veicoliLiberi={veicoliLiberiPerPrenotazione(
          { ...cambioAutoDi, categoria: categoriaPrenotazione(cambioAutoDi, availableVehicles) }, availableVehicles, prenotazioni,
        ).filter((v) => v.targa !== cambioAutoDi.targa)}
        consegnaSubito={cambioDa.current === 'consegna' || ritiroEntroOggi(cambioAutoDi, giornoLocale())}
        onClose={() => fineCambioAuto(cambioAutoDi)}
        onConferma={confermaCambioAuto}
        onModifica={() => { const p = cambioAutoDi; setCambioAutoDi(null); apriModifica(p); }}
      />
    )}
    <SchedaVeicoloModal
    isOpen={schedaModalOpen}
    onRequestClose={chiudiConsegna}
    prenotazione={consegnaDi}
    schedaVeicolo={schedaVeicolo}
    setSchedaVeicolo={setSchedaVeicolo}
    cliente={clienteConsegna}
    documenti={documentiConsegna}
    onDocumentiChange={setDocumentiConsegna}
    onSave={handleSaveSchedaVeicolo}
    veicolo={consegnaDi ? availableVehicles.find((v) => v.targa === consegnaDi.targa) : null}
    etaConducenti={etaConducenti}
    onCambiaAuto={() => cambiaAuto(consegnaDi, { da: 'consegna' })}
    onModifica={() => { const p = consegnaDi; setSchedaModalOpen(false); setRiepilogoOpen(false); setConsegnaDi(null); apriModifica(p); }}
    copiaCartaceaAttiva={copiaCartacea.attiva}
  />

  {consegnaDi && (
    <RiepilogoPrenotazioneModal
      isOpen={riepilogoOpen}
      onClose={chiudiConsegna}
      formData={{
        ...consegnaDi,
        patente: patenteDiConsegna.patente,
        codiceFiscale: cfConsegna,
        ...(identitaDiConsegna.senzaCodiceFiscale && !cfConsegna ? {
          senzaCodiceFiscale: true,
          dataNascita: identitaDiConsegna.dataNascita,
          luogoNascita: identitaDiConsegna.luogoNascita,
          tipoDocumento: identitaDiConsegna.tipoDocumento === 'Altro' ? (identitaDiConsegna.tipoDocumentoAltro || 'Altro') : identitaDiConsegna.tipoDocumento,
          documento: identitaDiConsegna.documento,
          nazionalita: identitaDiConsegna.nazionalita,
        } : {}),
        ...(identitaDiConsegna.copiaCartacea ? { copiaCartacea: { registrataIl: new Date().toISOString() } } : {}),
        ...(clienteConsegna ? { idCliente: clienteConsegna.id } : {}),
        rilascioPatente: patenteDiConsegna.rilascioPatente,
      }}
      scadenzaPatente={patenteDiConsegna.scadenzaPatente}
      correzionePatente={patenteDiConsegna.correzione ? { cliente: clienteConsegna } : null}
      schedaVeicolo={schedaVeicolo}
      onConsegnaSalvata={handleConsegnaSalvata}
      veicolo={availableVehicles.find((v) => v.targa === consegnaDi.targa)}
    />
  )}
  
  <ConsegnaNonCompletataDialog
    open={consegnaNonCompletata}
    prenotazione={consegnaDi}
    onRiprendi={() => setConsegnaNonCompletata(false)}
    onPiuTardi={terminaConsegna}
    onAnnulla={annullaDopoConsegna}
  />

  <ConfirmDialog
    open={confirmOpen}
    onCancel={() => setConfirmOpen(false)}
    onConfirm={confermaEliminazione}
    message={testoAnnullamento(deleteIndex !== null ? prenotazioni[deleteIndex] : null)}
    title="Annullare la prenotazione?"
    confirmLabel="Sì, annulla la prenotazione"
    cancelLabel="No, la tengo"
    tone="danger"
  />

  <AnnullaConPenaleModal
    key={daRimborsare?.id || 'nessuna'}
    prenotazione={daRimborsare}
    inCorso={rimborsoInCorso}
    onClose={() => setDaRimborsare(null)}
    onConferma={confermaRimborso}
  />

  <ConfirmDialog
    open={confermaInBlocco !== null}
    onCancel={() => setConfermaInBlocco(null)}
    onConfirm={eseguiConclusioneInBlocco}
    title="Concludere i noleggi finiti?"
    message={confermaInBlocco
      ? `Concludo ${confermaInBlocco.length === 1 ? 'il noleggio finito' : `i ${confermaInBlocco.length} noleggi finiti`} da ieri o prima, senza danni registrati: ${confermaInBlocco.map((p) => `${p.cliente || 'cliente'} (${p.targa})`).join(', ')}. Per un noleggio con danni usa "Concludi" sulla sua riga.`
      : ''}
    confirmLabel="Concludi"
  />

  <ConfirmDialog
    open={cancelConfirmOpen}
    onCancel={() => setCancelConfirmOpen(false)}
    onConfirm={handleConfirmCancelBooking}
    title="Chiudere senza salvare?"
    message="Quello che hai scritto in questa prenotazione non verrà salvato."
    cancelLabel="Continua a scrivere"
    confirmLabel="Chiudi senza salvare"
    tone="danger"
  />

  <RientroModal
  isOpen={concludiModalOpen}
  onClose={() => { setConcludiModalOpen(false); fineFlusso(); }}
  onConferma={confermaRientro}
  prenotazione={prenotazioneDaConcludere}
  veicolo={availableVehicles.find((v) => v.targa === prenotazioneDaConcludere?.targa)}
  prezzi={prezziAddebiti}
  tolleranza={prenotazioneDaConcludere?.tolleranzaMinuti ?? orariSede?.tolleranzaMinuti ?? 0}
/>

  
  </div>
  
  );
}


export default Bookings;
