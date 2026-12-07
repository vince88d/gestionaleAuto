import { db, auth } from '../components/firebase';
import {
  collection, getDocs, doc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp,
  runTransaction, onSnapshot, query, where,
} from 'firebase/firestore';
import {
  readClienti, aggiungiContrattoCliente, creaCliente, aggiornaCampiCliente, normalizzaCodiceFiscale,
} from './firestoreClienti';
import { clienteDaPrenotazione, normalizzaDocumento, senzaCodiceFiscale } from '../utils/validaCliente';
import { calcolaGiorniNoleggio } from '../utils/giorniNoleggio';
import { senzaUndefined } from '../utils/senzaUndefined';
import { registroControllo } from '../utils/neopatentati';
import { giornoLocale } from '../utils/scadenze';

const PRENOTAZIONI_COLLECTION = 'prenotazioni';

// Stati creati dal sito durante il checkout che non rappresentano una
// prenotazione reale: il cliente ha iniziato il pagamento ma non l'ha mai
// completato (hold ancora in corso, scaduto o pagamento fallito). Restano
// nel documento Firestore (servono alla Cloud Function per gestire l'hold),
// ma vanno esclusi da qualunque lista mostrata allo staff con
// isPrenotazioneVisibile — vedi Dashboard.jsx, Booking.jsx,
// ArchivioPrenotazioni.jsx, Vehicles.jsx.
//
// Non filtrare invece qui in readPrenotazioni(): lo stato Redux deve avere
// tutte le prenotazioni, ogni pagina filtra quello che mostra.
export const STATI_PRENOTAZIONE_NON_CONFERMATE = ['richiesta-sito', 'scaduta', 'pagamento-fallito', 'rifiutata'];

// Le prenotazioni annullate (con l'eventuale rimborso già fatto) restano in
// Firestore come storico, ma non compaiono nelle liste di lavoro dello staff.
// Lo stesso vale per quelle eliminate (soft delete, vedi eliminaPrenotazione):
// restano nel database ma si vedono solo nel Cestino.
export function isPrenotazioneVisibile(prenotazione) {
  return (
    !prenotazione?.eliminato &&
    prenotazione?.status !== 'annullata' &&
    !STATI_PRENOTAZIONE_NON_CONFERMATE.includes(prenotazione?.status)
  );
}

export { isPagataOnline } from '../utils/pagamentoOnline';

export async function readPrenotazioni() {
  const snapshot = await getDocs(collection(db, PRENOTAZIONI_COLLECTION));
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Prenotazioni in tempo reale: `onDati` riceve l'elenco completo a ogni
// cambiamento (anche una prenotazione appena pagata sul sito, un annullamento
// dal link del cliente o una modifica da un'altra postazione).
// Restituisce la funzione per smettere di ascoltare.
export function ascoltaPrenotazioni(onDati, onErrore) {
  return onSnapshot(
    collection(db, PRENOTAZIONI_COLLECTION),
    (snapshot) => onDati(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onErrore,
  );
}

// --- Salvataggi di UNA prenotazione -------------------------------------
// Prima c'era writePrenotazioni, che riscriveva tutta la collezione con la
// copia locale e cancellava i documenti che non vedeva. Il sito pero' crea
// prenotazioni e ne cambia lo stato di continuo (pagamento confermato,
// annullamento dal link del cliente): con la copia vecchia si cancellavano
// prenotazioni pagate o si rimettevano "attive" quelle annullate e rimborsate.

// Errore di una prenotazione cambiata (o sparita) nel frattempo.
export class PrenotazioneCambiata extends Error {
  constructor(messaggio) {
    super(messaggio);
    this.name = 'PrenotazioneCambiata';
  }
}

// Aggiorna solo i campi passati. Con `statoAtteso` prima rilegge il documento
// e si ferma se lo stato non e' piu' quello che lo staff aveva a schermo (es.
// il cliente l'ha annullata dal sito mentre la pagina era aperta).
export async function aggiornaPrenotazione(id, campi, { statoAtteso } = {}) {
  const riferimento = doc(db, PRENOTAZIONI_COLLECTION, id);
  await runTransaction(db, async (transazione) => {
    const attuale = await transazione.get(riferimento);
    if (!attuale.exists()) {
      throw new PrenotazioneCambiata('La prenotazione non esiste più: forse è stata eliminata da un\'altra postazione.');
    }
    const stato = attuale.data().status;
    if (statoAtteso && stato !== statoAtteso) {
      throw new PrenotazioneCambiata(
        stato === 'annullata'
          ? 'La prenotazione è stata annullata nel frattempo (forse dal cliente dal sito): ricarica la pagina.'
          : 'La prenotazione è stata modificata nel frattempo: ricarica la pagina e riprova.'
      );
    }
    transazione.update(riferimento, senzaUndefined(campi));
  });
  return campi;
}

// Non cancella la prenotazione: la nasconde (va nel Cestino), sia che venga
// eliminata dalla tabella attiva (Booking.jsx) sia dall'Archivio. Recuperabile
// con ripristinaPrenotazione entro 6 mesi, poi la pulizia automatica la
// cancella per davvero (vedi Cloud Function pulisciEliminatiScaduti).
export async function eliminaPrenotazione(id) {
  await updateDoc(doc(db, PRENOTAZIONI_COLLECTION, id), {
    eliminato: true,
    eliminatoDa: auth.currentUser?.email || '',
    eliminatoIl: serverTimestamp(),
  });
}

// Toglie la prenotazione dal Cestino: torna visibile come prima (nello stato
// in cui era, attiva o annullata/completata che fosse).
export async function ripristinaPrenotazione(id) {
  await updateDoc(doc(db, PRENOTAZIONI_COLLECTION, id), {
    eliminato: deleteField(),
    eliminatoDa: deleteField(),
    eliminatoIl: deleteField(),
  });
}

// Cancellazione vera, senza ritorno: solo dal Cestino, scelta esplicita dello
// staff (o dalla pulizia automatica dopo 6 mesi).
export async function eliminaPrenotazioneDefinitivo(id) {
  await deleteDoc(doc(db, PRENOTAZIONI_COLLECTION, id));
}

// Solo le prenotazioni nel Cestino (eliminato: true), per la pagina Eliminati.
export function ascoltaPrenotazioniEliminate(onDati, onErrore) {
  return onSnapshot(
    query(collection(db, PRENOTAZIONI_COLLECTION), where('eliminato', '==', true)),
    (snapshot) => onDati(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onErrore,
  );
}

// Messaggio da mostrare allo staff per un errore di salvataggio.
export function messaggioErrorePrenotazione(error, generico = 'Errore durante il salvataggio.') {
  return error instanceof PrenotazioneCambiata ? error.message : generico;
}


// Assegna il veicolo fisico a una prenotazione arrivata dal sito (che riserva
// solo la categoria) e, se disponibile, registra la patente controllata in
// sede. Aggiorna solo questi campi con updateDoc.
// Il sito salva il totale pagato in `totale`, mentre il gestionale legge
// `prezzoTotale`/`prezzoGiornaliero`: li allineiamo qui se mancano, senza
// ricalcolare l'importo che il cliente ha già pagato.
export async function assegnaVeicolo({ prenotazione, veicolo, patente }) {
  const aggiornamenti = {
    targa: veicolo.targa,
    veicolo: veicolo.modello,
    veicoloAssegnatoIl: new Date().toISOString(),
  };

  const patentePulita = (patente || '').trim().toUpperCase();
  if (patentePulita) aggiornamenti.patente = patentePulita;

  if (prenotazione.totale != null && !prenotazione.prezzoTotale) {
    const giorni = calcolaGiorniNoleggio(
      prenotazione.dataInizio, prenotazione.dataFine, prenotazione.oraInizio, prenotazione.oraFine, prenotazione.tolleranzaMinuti,
    ) || 1;
    aggiornamenti.prezzoTotale = prenotazione.totale;
    aggiornamenti.prezzoGiornaliero = Math.round((prenotazione.totale / giorni) * 100) / 100;
  }

  await updateDoc(doc(db, PRENOTAZIONI_COLLECTION, prenotazione.id), aggiornamenti);
  return { ...prenotazione, ...aggiornamenti };
}

// Campi che si scelgono prenotando (finestra "Nuova prenotazione"/"Modifica").
// La scheda del veicolo, il contratto e lo stato si scrivono in altri momenti.
export const CAMPI_PRENOTAZIONE = [
  'cliente', 'telefono', 'codiceFiscale', 'patente', 'emailCliente',
  // Cliente scelto dall'anagrafica (codice interno) e, se straniero senza codice fiscale, i suoi dati.
  'idCliente', 'senzaCodiceFiscale', 'dataNascita', 'luogoNascita', 'tipoDocumento', 'documento', 'nazionalita',
  'veicolo', 'targa', 'dataInizio', 'dataFine', 'prezzoGiornaliero', 'prezzoTotale',
  // Ore "HH:MM" di uscita e rientro e tolleranza usata per contare i giorni (come il sito).
  'oraInizio', 'oraFine', 'tolleranzaMinuti',
  // Protezione ed extra (stessi campi delle prenotazioni del sito, vedi utils/sceltaExtra.js).
  'totaleNoleggio', 'protezione', 'cauzione', 'optional',
  // Eta' dichiarata del conducente (null = senza supplemento) e supplemento
  // giovane conducente calcolato (vedi utils/etaConducenti.js), come il sito.
  'etaConducente', 'giovaneConducente',
  // Formula dei km scelta, con i suoi km e prezzi (utils/chilometri.js).
  'chilometri',
  // Data di rilascio della patente (limiti dei neopatentati, utils/neopatentati.js).
  'rilascioPatente',
];

const soloCampiPrenotazione = (dati) =>
  Object.fromEntries(CAMPI_PRENOTAZIONE.filter((c) => dati[c] !== undefined).map((c) => [c, dati[c]]));

// Salva una prenotazione (senza consegna): nuova se `originale` manca,
// altrimenti aggiorna solo i campi della prenotazione, fermandosi se nel
// frattempo e' cambiata (es. annullata dal cliente sul sito).
// Restituisce la prenotazione come va messa nello stato dell'app.
export async function salvaPrenotazione(dati, originale = null) {
  const campi = soloCampiPrenotazione(dati);
  if (originale?.id) {
    await aggiornaPrenotazione(originale.id, campi, { statoAtteso: originale.status });
    return { ...originale, ...campi };
  }
  const id = crypto.randomUUID();
  const nuova = { ...campi, status: 'attiva', creataIl: new Date().toISOString() };
  await setDoc(doc(db, PRENOTAZIONI_COLLECTION, id), senzaUndefined(nuova));
  return { id, ...nuova };
}

// Consegna del veicolo al cliente: salva la scheda (km, carburante, accessori,
// danni gia' presenti), l'ora della consegna e, se inseriti ora, patente e
// codice fiscale (la prenotazione si puo' fare senza: si completano qui).
// Poi aggiorna l'anagrafica: se il cliente non c'e' (es. prenotazione dal
// sito) lo crea con i dati della prenotazione; se c'e', completa i campi
// vuoti (patente, scadenza, email, telefono) e aggiunge il contratto.
// Restituisce { campi } salvati sulla prenotazione e `cliente`: 'creato',
// 'aggiornato' o null (anagrafica non toccata o non riuscita).
// `cauzioneBloccata` (se la prenotazione ha una cauzione): spunta del
// promemoria "Ho bloccato la cauzione", servira' al rientro.
//
// `identita` (cliente straniero senza codice fiscale): { senzaCodiceFiscale,
// dataNascita, luogoNascita, tipoDocumento, documento, nazionalita }.
// `copiaCartacea`: true se si e' presa copia cartacea dei documenti (si
// registra chi e quando; serve la presa visione nelle Impostazioni).
export async function registraConsegna({ prenotazione, scheda, patente, scadenzaPatente, rilascioPatente, codiceFiscale, identita, copiaCartacea, ip, cauzioneBloccata, veicolo, correzionePatente = false }) {
  const campi = {
    schedaVeicolo: scheda || {},
    consegnataIl: new Date().toISOString(),
    ipConsegna: ip || null,
  };
  if (typeof cauzioneBloccata === 'boolean') campi.cauzioneBloccata = cauzioneBloccata;
  // Registro del controllo neopatentati (dati usati e versione della regola).
  if (veicolo) {
    campi.controlloNeopatentati = registroControllo({
      veicolo, rilascio: rilascioPatente, ritiro: giornoLocale(), operatore: auth.currentUser?.email || '',
    });
  }
  const patentePulita = (patente || '').trim().toUpperCase();
  if (patentePulita) campi.patente = patentePulita;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rilascioPatente || '')) campi.rilascioPatente = rilascioPatente;
  const cfPulito = normalizzaCodiceFiscale(codiceFiscale);
  if (/^[A-Z0-9]{16}$/.test(cfPulito)) campi.codiceFiscale = cfPulito;
  if (identita?.senzaCodiceFiscale === true && !campi.codiceFiscale && !prenotazione.codiceFiscale) {
    campi.senzaCodiceFiscale = true;
    ['dataNascita', 'luogoNascita', 'tipoDocumento', 'documento', 'nazionalita'].forEach((nome) => {
      const valore = String(identita[nome] || '').trim();
      if (valore) campi[nome] = valore;
    });
  }
  if (copiaCartacea === true) {
    campi.copiaCartacea = { registrataIl: new Date().toISOString(), registrataDa: auth?.currentUser?.email || '' };
  }

  await aggiornaPrenotazione(prenotazione.id, campi, { statoAtteso: 'attiva' });

  let cliente = null;
  let campiSalvati = campi;
  try {
    const esito = await aggiornaAnagraficaAllaConsegna(
      { ...prenotazione, ...campi },
      { patente: patentePulita, scadenzaPatente, rilascioPatente: campi.rilascioPatente || '' },
      { correzionePatente },
    );
    cliente = esito?.esito || null;
    // Il codice interno lega la prenotazione al cliente anche senza codice fiscale.
    if (esito?.idCliente && esito.idCliente !== prenotazione.idCliente) {
      campiSalvati = { ...campi, idCliente: esito.idCliente };
      await aggiornaPrenotazione(prenotazione.id, { idCliente: esito.idCliente });
    }
  } catch (error) {
    // La consegna e' salvata: l'anagrafica e' secondaria.
    console.error('Anagrafica cliente non aggiornata alla consegna:', error);
  }

  return { campi: campiSalvati, cliente };
}

// Restituisce { esito: 'creato' | 'aggiornato', idCliente } o null.
// `correzionePatente`: lo staff ha riscritto la patente (rinnovata o sbagliata): i tre campi
// della patente sostituiscono quelli della scheda; per il resto si completa solo quello che manca.
async function aggiornaAnagraficaAllaConsegna(prenotazione, documenti, { correzionePatente = false } = {}) {
  const dati = clienteDaPrenotazione(prenotazione, documenti);
  const senzaCf = senzaCodiceFiscale(dati);
  if (!senzaCf && !/^[A-Z0-9]{16}$/.test(dati.codiceFiscale)) return null;
  const contratto = { contratto: null, data: prenotazione.consegnataIl, targa: prenotazione.targa || '' };

  const clienti = await readClienti();
  const documento = normalizzaDocumento(dati.documento);
  const esistente = senzaCf
    ? clienti.find((c) => (prenotazione.idCliente && c.id === prenotazione.idCliente)
        || (documento && senzaCodiceFiscale(c) && normalizzaDocumento(c.documento) === documento))
    : clienti.find((c) => normalizzaCodiceFiscale(c.codiceFiscale) === dati.codiceFiscale);
  if (!esistente) {
    // Senza codice fiscale e senza numero di documento non si puo' riconoscere
    // un cliente gia' presente: meglio non crearne uno che rischia il doppione.
    if (senzaCf && !documento) return null;
    const nuovo = await creaCliente(dati);
    await aggiungiContrattoCliente(nuovo.id, contratto);
    return { esito: 'creato', idCliente: nuovo.id };
  }
  // Solo i campi vuoti: quello che lo staff ha gia' scritto non si tocca.
  const daCompletare = Object.fromEntries(
    ['patente', 'scadenzaPatente', 'rilascioPatente', 'email', 'telefono',
      ...(senzaCf ? ['dataNascita', 'luogoNascita', 'tipoDocumento', 'documento', 'nazionalita'] : [])]
      .filter((campo) => dati[campo] && (!esistente[campo]
        || (correzionePatente && ['patente', 'scadenzaPatente', 'rilascioPatente'].includes(campo) && dati[campo] !== esistente[campo])))
      .map((campo) => [campo, dati[campo]])
  );
  if (Object.keys(daCompletare).length > 0) await aggiornaCampiCliente(esistente.id, daCompletare);
  await aggiungiContrattoCliente(esistente.id, contratto);
  return { esito: 'aggiornato', idCliente: esistente.id };
}

// Segna come riparato il danno rilevato alla riconsegna di una prenotazione.
// Aggiorna solo quei due campi del documento (prima il cambio restava solo
// nella schermata e si perdeva riaprendo il gestionale).
export async function segnaDannoPrenotazioneRiparato(prenotazioneId, riparatoIn = new Date().toISOString()) {
  await updateDoc(doc(db, PRENOTAZIONI_COLLECTION, prenotazioneId), { daRiparare: false, riparatoIn });
  return { daRiparare: false, riparatoIn };
}
