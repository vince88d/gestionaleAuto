import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { setVeicoli, addVeicolo, updateVeicolo, deleteVeicolo } from '../store/veicoliSlice';
import { toast } from 'react-toastify';
import Modal from 'react-modal';
import VehicleDetailModal from '../components/VehicleDetailModal';
import { setPrenotazioni } from '../store/prenotazioniSlice';
import ConfirmDialog from '../components/ConfirmDialog';
import { Plus, Search, Car, TriangleAlert, ChevronRight, CircleCheck, ClockAlert, KeyRound, UserRound, CalendarClock, CirclePause } from 'lucide-react';
import FiltroCategorie from '../components/FiltroCategorie';
import VehicleForm from '../components/VehicleForm';
import SospendiVeicoloModal from '../components/SospendiVeicoloModal';
import { readVeicoli, salvaVeicolo, eliminaVeicolo, sospendiVeicolo, riattivaVeicolo } from '../lib/firestoreVeicoli';
import { readCategorie } from '../lib/firestoreCategorie';
import { caricaFotoVeicolo, caricaFotoDanno } from '../lib/storageFoto';
import { isPrenotazioneVisibile } from '../lib/firestorePrenotazioni';
import { useHolds } from '../lib/firestoreHolds';
import { situazioneVeicolo, avvisiScadenze } from '../utils/elencoVeicoli';
import { cambiaStatoRiparazione } from '../utils/danniVeicolo';
import { giornoLocale } from '../utils/scadenze';
import { validaVeicolo, preparaVeicolo } from '../utils/validaVeicolo';
import { DOTAZIONE_NUOVO_VEICOLO, CHIAVI_NUOVO_VEICOLO } from '../utils/dotazione';
import { filtraPerCategorie, chipCategorie } from '../utils/filtroCategorie';
import { scorriAlPrimoErrore } from '../utils/scorriAlPrimoErrore';
import './Vehicle.css';

Modal.setAppElement('#root');


const emptyFormData = {
  id: '',
  modello: '',
  marca: '',
  targa: '',
  anno: '',
  prezzo: '',
  colore: '',
  carburante: '',
  km: '',
  porte: '',
  cambio: '',
  categoria: '',
  note: '',
  immagine: '',
  danni: [],
  storicoRiparazioni:[],
  prenotazioni: [],
  scadenze: {
    assicurazione: '',
    bollo: '',
    revisione: '',
  },
  manutenzioni: [], 
  // Dotazione di bordo (vedi utils/dotazione.js): un veicolo nuovo parte con quella minima.
  dotazione: DOTAZIONE_NUOVO_VEICOLO,
  chiavi: CHIAVI_NUOVO_VEICOLO,
  gommeInvernali: false,
};

// Filtri rapidi dell'elenco.
const FILTRI = [
  { id: 'tutte', nome: 'Tutte' },
  { id: 'libere', nome: 'Disponibili oggi' },
  { id: 'fuori', nome: 'Dal cliente o in uscita' },
  { id: 'sospese', nome: 'Sospese' },
  { id: 'scadenze', nome: 'Con scadenze' },
];
// Prima le auto impegnate (ritardi in testa), poi le libere, in fondo le sospese.
const ORDINE_GRUPPI = { fuori: 0, libere: 1, sospese: 2 };
// Icona della fascia di stato in testa alla card.
const ICONE_STATO = {
  'In ritardo': ClockAlert,
  'Da consegnare': KeyRound,
  'Dal cliente': UserRound,
  Impegnata: CalendarClock,
  Disponibile: CircleCheck,
  Sospesa: CirclePause,
};
// Card mostrate prima di «Mostra le altre» (tre file da quattro).
const CARD_ALL_INIZIO = 12;
const nomeAuto = (v) => [v.marca, v.modello].filter(Boolean).join(' ') || 'Veicolo senza nome';

function Vehicles() {
  const veicoli = useSelector((state) => state.veicoli);
  const prenotazioni = useSelector((state) => state.prenotazioni);
  const dispatch = useDispatch();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVeicolo, setEditingVeicolo] = useState(null);
  const [formData, setFormData] = useState(emptyFormData);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedVeicolo, setSelectedVeicolo] = useState(null); 
  const [selectedDamagePhoto, setSelectedDamagePhoto] = useState(null);
  const [damageModalOpen, setDamageModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [categorieScelte, setCategorieScelte] = useState([]);
  const [filtro, setFiltro] = useState('tutte');
  const [mostraTutte, setMostraTutte] = useState(false);
  const [nuovaManutenzione, setNuovaManutenzione] = useState({
    data: '',
    descrizione: '',
    costo: ''
  });
  
   const [confirmDialog, setConfirmDialog] = useState({ open: false, message: '', onConfirm: null });
   const [categorie, setCategorie] = useState([]);
   const holds = useHolds();
   const [erroriForm, setErroriForm] = useState({});
   const [salvandoForm, setSalvandoForm] = useState(false);
   const [schedaIniziale, setSchedaIniziale] = useState('panoramica');
   const location = useLocation();
   const navigate = useNavigate();






  useEffect(() => {
    const caricaVeicoli = async () => {
      try {
        const dati = await readVeicoli();
        dispatch(setVeicoli(dati));
        setCategorie(await readCategorie(dati));
      } catch (error) {
        console.error('Errore nel caricamento veicoli:', error);
      }
    };

    caricaVeicoli();
  }, [dispatch]);


  // Prenotazioni in tempo reale da App.js; hold del sito con useHolds.


  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    // L'errore di un campo sparisce appena lo si corregge.
    setErroriForm((prev) => {
      if (!prev[name]) return prev;
      const { [name]: _tolto, ...resto } = prev;
      return resto;
    });
  };

  const handleOpenModal = (veicolo = null) => {
    if (veicolo) {
      setEditingVeicolo(veicolo);
      setFormData({
        ...emptyFormData,
        ...veicolo,
        scadenze: {
          ...emptyFormData.scadenze,
          ...(veicolo.scadenze || {})
        }
      });
    } else {
      setEditingVeicolo(null);
      setFormData(emptyFormData);
    }
    
    setModalOpen(true);
  };

  // Chiudendo il form di modifica (anche con Annulla) si torna alla scheda del
  // veicolo da cui si era partiti.
  const handleCloseModal = (veicoloDaRiaprire = editingVeicolo) => {
    setModalOpen(false);
    setEditingVeicolo(null);
    setFormData(emptyFormData);
    setErroriForm({});
    if (veicoloDaRiaprire) handleOpenDetailModal(veicoloDaRiaprire);
  };
  const handleOpenDetailModal = (veicolo, scheda = 'panoramica') => {
    setSchedaIniziale(scheda);
    setSelectedVeicolo(veicolo);
    setDetailModalOpen(true);
  };

  // Dalla Dashboard (danni, scadenze) si arriva qui con il veicolo da aprire e
  // la scheda da mostrare. Si pulisce lo stato per non riaprirlo al ritorno.
  useEffect(() => {
    const { apriVeicoloId, scheda } = location.state || {};
    if (!apriVeicoloId || veicoli.length === 0) return;
    const veicolo = veicoli.find((v) => v.id === apriVeicoloId);
    if (veicolo) handleOpenDetailModal(veicolo, scheda);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, veicoli]);

  // Nella scheda ogni azione salva subito, quindi alla chiusura non c'e'
  // nulla da confermare.
  const handleCloseDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedVeicolo(null);
  };


  // Salva solo il veicolo aggiunto o modificato (prima si riscriveva tutta la
  // flotta con la copia locale, cancellando i veicoli aggiunti nel frattempo da
  // un'altra postazione). Lo stato si aggiorna dopo che Firestore ha risposto.
  const salvaForm = async () => {
    const dati = preparaVeicolo(formData);
    const targaPrecedente = editingVeicolo?.targa;
    setSalvandoForm(true);
    try {
      if (editingVeicolo) {
        const salvato = await salvaVeicolo({ ...dati, id: editingVeicolo.id }, { targaPrecedente });
        dispatch(updateVeicolo(salvato));
        if (targaPrecedente && targaPrecedente !== salvato.targa) {
          dispatch(setPrenotazioni(prenotazioni.map((p) =>
            p.targa === targaPrecedente ? { ...p, targa: salvato.targa } : p)));
        }
        toast.success('Veicolo aggiornato!');
        handleCloseModal(salvato);
      } else {
        const salvato = await salvaVeicolo({ ...dati, id: crypto.randomUUID(), danni: [] });
        dispatch(addVeicolo(salvato));
        toast.success('Veicolo aggiunto!');
        handleCloseModal(null);
      }
    } catch (error) {
      console.error('Errore salvataggio:', error);
      toast.error('Errore nel salvataggio.');
    } finally {
      setSalvandoForm(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (salvandoForm) return;

    const errori = validaVeicolo(formData, veicoli, editingVeicolo?.id);
    setErroriForm(errori);
    if (Object.keys(errori).length > 0) {
      toast.error('Controlla i campi segnati in rosso.');
      scorriAlPrimoErrore(e.currentTarget);
      return;
    }

    // Cambio di targa: le prenotazioni sono legate al veicolo solo dalla targa,
    // quindi vengono spostate sulla nuova. Prima si chiede conferma.
    const targaNuova = preparaVeicolo(formData).targa;
    const targaVecchia = editingVeicolo?.targa;
    const daSpostare = targaVecchia && targaVecchia !== targaNuova
      ? prenotazioni.filter((p) => p.targa === targaVecchia).length
      : 0;
    if (daSpostare > 0) {
      setConfirmDialog({
        open: true,
        message: `Cambi la targa da ${targaVecchia} a ${targaNuova}: ${daSpostare === 1 ? 'la sua prenotazione passa' : `le sue ${daSpostare} prenotazioni passano`} alla nuova targa. Continuare?`,
        onConfirm: () => {
          setConfirmDialog({ open: false, message: '', onConfirm: null });
          salvaForm();
        },
      });
      return;
    }
    salvaForm();
  };

const handleDelete = async (id) => {
  try {
    await eliminaVeicolo(id);
    dispatch(deleteVeicolo(id));
    toast.success('Veicolo eliminato!');
    return true; // Indica che l'eliminazione è avvenuta con successo
  } catch (error) {
    console.error('Errore eliminazione:', error);
    toast.error('Errore durante eliminazione.');
    return false;
  }
};

  // La foto del veicolo va su Firebase Storage (non più sul computer), così la vede
  // anche il sito: si salva nel veicolo l'indirizzo web della foto.
  const handleImageSelect = () => {
    const scelta = document.createElement('input');
    scelta.type = 'file';
    scelta.accept = 'image/jpeg,image/png,image/webp';
    scelta.onchange = async () => {
      const file = scelta.files && scelta.files[0];
      if (!file) return;
      const caricamento = toast.loading('Carico la foto…');
      try {
        const indirizzo = await caricaFotoVeicolo(file);
        setFormData((prev) => ({ ...prev, immagine: indirizzo }));
        toast.update(caricamento, { render: 'Foto caricata.', type: 'success', isLoading: false, autoClose: 2500 });
      } catch (error) {
        console.error('Errore caricamento foto:', error);
        toast.update(caricamento, {
          render: error.message || 'Non sono riuscito a caricare la foto. Riprova.',
          type: 'error',
          isLoading: false,
          autoClose: 5000,
        });
      }
    };
    scelta.click();
  };


const handleDeleteDamagePhoto = (index) => {
  if (!selectedVeicolo) return;

  setConfirmDialog({
    open: true,
    message: 'Sei sicuro di voler eliminare questa foto?',
    onConfirm: () => {
      const danniAggiornati = selectedVeicolo.danni.filter((_, i) => i !== index);
      const aggiornato = { ...selectedVeicolo, danni: danniAggiornati };
      setConfirmDialog({ open: false, message: '', onConfirm: null });
      handleUpdate(aggiornato, 'Danno eliminato.');
    }
  });
};



const handleDeleteManutenzione = (index) => {
  setConfirmDialog({
    open: true,
    message: 'Eliminare questa manutenzione?',
    onConfirm: () => {
      setConfirmDialog({ open: false, message: '', onConfirm: null });
      handleUpdate(
        { ...selectedVeicolo, manutenzioni: selectedVeicolo.manutenzioni.filter((_, i) => i !== index) },
        'Manutenzione eliminata.'
      );
    },
  });
};

const handleAddManutenzione = async () => {
  if (
    !nuovaManutenzione.data ||
    !nuovaManutenzione.descrizione ||
    !nuovaManutenzione.costo
  ) {
    toast.error("Compila tutti i campi");
    return;
  }

  const nuova = {
    ...nuovaManutenzione,
    costo: parseFloat(nuovaManutenzione.costo),
  };

  const salvato = await handleUpdate(
    { ...selectedVeicolo, manutenzioni: [...(selectedVeicolo.manutenzioni || []), nuova] },
    'Manutenzione aggiunta.'
  );
  if (salvato) setNuovaManutenzione({ data: '', descrizione: '', costo: '' });
};


const [sospendiAperto, setSospendiAperto] = useState(false);

const handleSospendi = async (motivo) => {
  try {
    const campi = await sospendiVeicolo(selectedVeicolo.id, motivo);
    const aggiornato = { ...selectedVeicolo, ...campi };
    dispatch(updateVeicolo(aggiornato));
    setSelectedVeicolo(aggiornato);
    setSospendiAperto(false);
    toast.success('Veicolo sospeso dal noleggio.');
  } catch (error) {
    console.error('Errore sospensione veicolo:', error);
    toast.error('Non sono riuscito a sospendere il veicolo. Riprova.');
  }
};

const handleRiattiva = async () => {
  try {
    await riattivaVeicolo(selectedVeicolo.id);
    const { sospeso, sospesoMotivo, sospesoDa, sospesoIl, ...resto } = selectedVeicolo;
    dispatch(updateVeicolo(resto));
    setSelectedVeicolo(resto);
    toast.success('Veicolo di nuovo disponibile al noleggio.');
  } catch (error) {
    console.error('Errore riattivazione veicolo:', error);
    toast.error('Non sono riuscito a riattivare il veicolo. Riprova.');
  }
};

const handleEdit = () => {
  handleCloseDetailModal();
  handleOpenModal(selectedVeicolo);
};


// Salva il veicolo aperto nella scheda. Ogni azione della scheda (danni,
// riparazioni, manutenzioni) passa da qui e salva subito: non c'e' piu' un
// pulsante "Salva" da ricordarsi. Restituisce true se il salvataggio e' andato.
const handleUpdate = async (veicoloAggiornato = selectedVeicolo, messaggio = 'Modifiche salvate!') => {
  try {
    // Trova il veicolo originale
    const originale = veicoli.find((v) => v.id === veicoloAggiornato.id);
    if (!originale) throw new Error("Veicolo non trovato");

    // Merge completo: solo le proprietà aggiornate sovrascrivono
    const veicoloCompleto = {
      ...originale,
      ...veicoloAggiornato,
      danni: veicoloAggiornato.danni || originale.danni || [],
      storicoRiparazioni: veicoloAggiornato.storicoRiparazioni || originale.storicoRiparazioni || [],
      manutenzioni: veicoloAggiornato.manutenzioni || originale.manutenzioni || [],
      prenotazioni: veicoloAggiornato.prenotazioni || originale.prenotazioni || [],
      scadenze: {
        ...originale.scadenze,
        ...veicoloAggiornato.scadenze,
      },
    };

    const salvato = await salvaVeicolo(veicoloCompleto);
    dispatch(updateVeicolo(salvato));
    setSelectedVeicolo(salvato);
    toast.success(messaggio);
    return true;
  } catch (error) {
    console.error("Errore durante l'aggiornamento:", error);
    toast.error("Errore salvataggio.");
    return false;
  }
};

// Ricerca per parole: ogni parola scritta deve comparire in almeno uno tra
// marca, modello, targa e categoria. Cosi' "citroen c3" trova la Citroen
// C3 anche se marca e modello sono campi separati. Tollerante ai campi
// mancanti (prima un veicolo senza marca mandava in errore la pagina).
const paroleCercate = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
const veicoliOrdinati = [...veicoli].sort((a, b) => nomeAuto(a).localeCompare(nomeAuto(b), 'it'));
const veicoliCercati = paroleCercate.length
  ? veicoliOrdinati.filter((v) => {
      const testoVeicolo = [v.marca, v.modello, v.targa, v.categoria]
        .map((campo) => (campo || '').toString().toLowerCase())
        .join(' ');
      return paroleCercate.every((parola) => testoVeicolo.includes(parola));
    })
  : veicoliOrdinati;

// Filtro per categoria (selezione multipla), in combinazione con la ricerca.
// I chip sono calcolati su tutta la flotta, cosi' i numeri non cambiano
// mentre si scrive nella ricerca.
const chip = chipCategorie(veicoli, categorie);
const chipAttivi = categorieScelte.filter((c) => chip.some((k) => k.nome === c));
const veicoliFiltrati = filtraPerCategorie(veicoliCercati, chipAttivi);

// Situazione di oggi di ogni auto trovata. I numeri sui filtri seguono ricerca
// e categoria.
const oggi = giornoLocale();
const voci = veicoliFiltrati.map((v) => ({
  v,
  situazione: situazioneVeicolo(v, { veicoli, prenotazioni: prenotazioni.filter(isPrenotazioneVisibile), holds, oggi }),
  avvisi: avvisiScadenze(v, oggi),
}));
const rientra = (voce, id) => id === 'tutte' || (id === 'scadenze' ? voce.avvisi.length > 0 : voce.situazione.gruppo === id);
const mostrate = voci
  .filter((voce) => rientra(voce, filtro))
  .sort((a, b) => ORDINE_GRUPPI[a.situazione.gruppo] - ORDINE_GRUPPI[b.situazione.gruppo]
    || a.situazione.ordine - b.situazione.ordine);
// Cercando o filtrando si vede tutto quello che corrisponde.
const filtrando = filtro !== 'tutte' || paroleCercate.length > 0 || chipAttivi.length > 0;
const nascoste = filtrando ? 0 : Math.max(0, mostrate.length - CARD_ALL_INIZIO);
const visibili = nascoste && !mostraTutte ? mostrate.slice(0, CARD_ALL_INIZIO) : mostrate;

const cardVeicolo = ({ v, situazione, avvisi }) => {
  const Icona = ICONE_STATO[situazione.etichetta];
  return (
    <li key={v.id}>
      <button
        type="button"
        className={`vl-card${situazione.gruppo === 'sospese' ? ' vl-card--sospesa' : ''}`}
        onClick={() => handleOpenDetailModal(v)}
      >
        <span className={`vl-stato vl-stato--${situazione.tono}`}>
          <Icona size={22} aria-hidden="true" />
          <span>
            <b>{situazione.etichetta}</b>
            <small>{situazione.dettaglio}</small>
          </span>
        </span>
        <span className="vl-corpo">
          <span className="vl-foto">
            {v.immagine ? <img src={v.immagine} alt="" /> : <Car size={44} aria-hidden="true" />}
          </span>
          <b className="vl-nome">{nomeAuto(v)}</b>
          <span className="vl-dati">
            {v.targa && <span className="vl-targa">{v.targa}</span>}
            {v.categoria}
          </span>
          {avvisi.map((a) => (
            <span key={a.chiave} className={`vl-avviso vl-avviso--${a.tono}`}>
              <TriangleAlert size={16} aria-hidden="true" /> {a.testo}
            </span>
          ))}
        </span>
        <span className="vl-piede">
          <span>
            {Number(v.prezzo) > 0
              ? <><b className="vl-prezzo">€ {Number(v.prezzo).toLocaleString('it-IT')}</b> al giorno</>
              : 'Prezzo non indicato'}
          </span>
          <span className="vl-apri">Apri <ChevronRight size={18} aria-hidden="true" /></span>
        </span>
      </button>
    </li>
  );
};


// Nuovo danno dalla scheda: la foto va su Storage (cartella danni/), nel
// veicolo resta solo il suo indirizzo. Restituisce true se e' andato tutto bene.
const handleAddManualDamage = async ({ file, ...dati }) => {
  if (!selectedVeicolo) return false;
  const caricamento = toast.loading('Carico la foto del danno…');
  try {
    const immagine = await caricaFotoDanno(file);
    toast.dismiss(caricamento);
    return handleUpdate(
      { ...selectedVeicolo, danni: [...(selectedVeicolo.danni || []), { ...dati, immagine }] },
      'Danno aggiunto.'
    );
  } catch (error) {
    console.error('Errore caricamento foto danno:', error);
    toast.update(caricamento, {
      render: error.message || 'Non sono riuscito a caricare la foto. Riprova.',
      type: 'error',
      isLoading: false,
      autoClose: 5000,
    });
    return false;
  }
};


// Riparato / da riparare: la regola sta in utils/danniVeicolo (testata).
const handleToggleRepairStatus = (index) => {
  const danno = selectedVeicolo.danni?.[index];
  const aggiornato = cambiaStatoRiparazione(selectedVeicolo, index);
  if (!aggiornato) return;
  handleUpdate(
    aggiornato,
    danno.daRiparare ? 'Danno spostato nello storico delle riparazioni.' : 'Danno segnato da riparare.'
  );
};



  return (
    
    <div className="vehicles-wrapper">
      {/* Barra in alto: titolo e conteggio a sinistra, ricerca e bottone a
          destra. Layout flex normale (prima il bottone era position:absolute
          senza coordinate orizzontali e si spostava col ridimensionamento). */}
      <div className="veicoli-toolbar">
        <div className="veicoli-intestazione">
          <h1 className="veicoli-titolo">Veicoli</h1>
          <span className="veicoli-conteggio">
            {veicoli.length} auto in flotta
          </span>
        </div>
        <div className="veicoli-azioni">
          <label className="veicoli-cerca">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Cerca per nome, targa o categoria"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Cerca veicoli"
            />
          </label>
          {veicoli.length > 0 && chip.length > 0 && (
            <FiltroCategorie
              opzioni={chip}
              scelte={chipAttivi}
              onChange={setCategorieScelte}
            />
          )}
          <button type="button" onClick={() => handleOpenModal()} className="veicoli-aggiungi">
            <Plus size={18} aria-hidden="true" /> Aggiungi veicolo
          </button>
        </div>
      </div>

      {veicoli.length > 0 && (
        <div className="vl-filtri" role="group" aria-label="Mostra">
          {FILTRI.map((f) => (
            <button key={f.id} type="button" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
              {f.nome} {voci.filter((voce) => rientra(voce, f.id)).length}
            </button>
          ))}
        </div>
      )}

      {veicoli.length === 0 ? (
        <p className="veicoli-vuoto">Nessun veicolo in flotta. Aggiungi il primo con il bottone qui sopra.</p>
      ) : mostrate.length === 0 ? (
        <p className="veicoli-vuoto">
          {paroleCercate.length
            ? `Nessun veicolo corrisponde a “${search.trim()}”${chipAttivi.length || filtro !== 'tutte' ? ' con i filtri scelti' : ''}.`
            : 'Nessun veicolo con i filtri scelti.'}
        </p>
      ) : (
        <>
          <ul className="vl-griglia">{visibili.map(cardVeicolo)}</ul>
          {nascoste > 0 && (
            <button type="button" className="vl-mostra" onClick={() => setMostraTutte((aperte) => !aperte)}>
              {mostraTutte ? 'Mostra meno' : nascoste === 1 ? 'Mostra l\'altra' : `Mostra le altre ${nascoste}`}
            </button>
          )}
        </>
      )}

<VehicleDetailModal
  isOpen={detailModalOpen}
  onClose={handleCloseDetailModal}
  veicolo={selectedVeicolo}
  prenotazioni={prenotazioni}
  veicoli={veicoli}
  holds={holds}
  schedaIniziale={schedaIniziale}
  onUpdate={handleUpdate}
  onEdit={handleEdit}
  onDelete={handleDelete}
  onAddDamage={handleAddManualDamage}
  onDeleteDamage={handleDeleteDamagePhoto}
  damageModalOpen={damageModalOpen}
  setDamageModalOpen={setDamageModalOpen}
  selectedDamagePhoto={selectedDamagePhoto}
  setSelectedDamagePhoto={setSelectedDamagePhoto}
  nuovaManutenzione={nuovaManutenzione}
  setNuovaManutenzione={setNuovaManutenzione}
  onAddManutenzione={handleAddManutenzione}
  onDeleteManutenzione={handleDeleteManutenzione}
  onToggleRepairStatus={handleToggleRepairStatus}
  onSospendi={() => setSospendiAperto(true)}
  onRiattiva={handleRiattiva}
/>

<SospendiVeicoloModal
  isOpen={sospendiAperto}
  veicolo={selectedVeicolo}
  veicoli={veicoli}
  prenotazioni={prenotazioni}
  holds={holds}
  oggi={giornoLocale()}
  onCancel={() => setSospendiAperto(false)}
  onConfirm={handleSospendi}
/>



      {/* Modal */}
      <Modal
        isOpen={modalOpen}
        onRequestClose={() => handleCloseModal()}
        className={{
          base: 'Modal vf-modal',
          afterOpen: 'Modal--after-open',
          beforeClose: 'Modal--before-close',
        }}
        overlayClassName={{
          base: 'Overlay',
          afterOpen: 'Overlay--after-open',
          beforeClose: 'Overlay--before-close',
        }}
      >      

<VehicleForm
  formData={formData}
  onChange={handleChange}
  onSubmit={handleSubmit}
  onClose={() => handleCloseModal()}
  onImageSelect={handleImageSelect}
  isEditing={!!editingVeicolo}
  setFormData={setFormData}
  dotazioneNonImpostata={Boolean(editingVeicolo) && !Array.isArray(editingVeicolo.dotazione)}
  categorie={categorie}
  errori={erroriForm}
  salvando={salvandoForm}
/>

      </Modal>



      <ConfirmDialog
        open={confirmDialog.open}
        message={confirmDialog.message}
        onCancel={() => setConfirmDialog({ open: false, message: '', onConfirm: null })}
        onConfirm={() => confirmDialog.onConfirm && confirmDialog.onConfirm()}
      />
    </div>    
  );
}

export default Vehicles;
