// Regole della pagina Prenotazioni (funzioni pure, testate).
import { calcolaGiorniNoleggio } from './giorniNoleggio';
import { veicoloLibero, disponibiliPerCategoria } from './disponibilitaCategoria';
import { daAssegnare } from './assegnazioneVeicolo';
import { prezzoPrenotazione } from './dashboard';
import { pezziOccupati, preventivoPrenotazione } from './sceltaExtra';

const STATI_NON_OCCUPANTI = ['annullata', 'completata', 'richiesta-sito', 'scaduta', 'pagamento-fallito', 'rifiutata'];
const giorno = (valore) => (valore ? String(valore).slice(0, 10) : '');

// Prenotazione nata sul sito: il prezzo e' quello pagato online oppure, per le
// richieste senza pagamento (modalita' «Solo richieste»), quello concordato al
// telefono quando lo staff l'ha confermata. In entrambi i casi non si ricalcola.
export const pagataSulSito = (p) => Boolean(p && (p.paymentIntentId || p.origine === 'sito'));

// Etichetta per le righe dell'elenco: null per le prenotazioni fatte al banco.
// «pagata» se il cliente ha pagato online, «al-ritiro» se e' una richiesta senza
// pagamento confermata dallo staff.
export function origineSito(p) {
  if (!p || !pagataSulSito(p)) return null;
  return p.richiestaSenzaPagamento ? 'al-ritiro' : 'pagata';
}

// Controlli prima di salvare una prenotazione nuova (`originale` assente) o
// modificata. Restituisce { errore } oppure { prezzoTotale } da salvare, con
// totaleNoleggio, protezione, cauzione e optional (vedi sceltaExtra.js) per
// quelle fatte nel gestionale. `protezioni`: per categoria; `catalogo`: gli
// optional. Le scelte arrivano in dati.sceltaProtezione e dati.sceltaOptional.
export function controllaPrenotazione({
  dati, originale = null, veicoli = [], prenotazioni = [], holds = [], oggi, protezioni = {}, catalogo = [], adesso,
  etaConducenti,
  // Formule dei km e prezzo del km in piu' (scelta in dati.sceltaKm).
  formuleKm = null, euroKmInPiu = 0,
}) {
  const inizio = giorno(dati.dataInizio);
  const fine = giorno(dati.dataFine);
  if (!inizio || !fine) return { errore: 'Inserisci la data di inizio e di fine.' };
  if (fine < inizio) return { errore: 'La data di fine è prima di quella di inizio.' };
  if (fine === inizio && dati.oraInizio && dati.oraFine && dati.oraFine <= dati.oraInizio) {
    return { errore: 'Lo stesso giorno il rientro deve essere dopo l\'uscita.' };
  }
  // Una prenotazione nuova non puo' partire nel passato; una esistente gia'
  // iniziata si puo' ancora correggere (es. allungare il rientro).
  const inizioCambiato = !originale || giorno(originale.dataInizio) !== inizio;
  if (inizioCambiato && inizio < oggi) return { errore: 'La data di inizio è già passata.' };

  // Dopo la consegna il cliente ha in mano quel veicolo: km, carburante e
  // contratto sono suoi. Cambiarlo qui lascerebbe una scheda sbagliata.
  if (originale && eConsegnata(originale) && dati.targa !== originale.targa) {
    return { errore: 'Il veicolo è già stato consegnato al cliente: non si può cambiare da qui.' };
  }

  const veicolo = veicoli.find((v) => v.targa && v.targa === dati.targa);
  // Un veicolo sospeso non si puo' scegliere per un noleggio. Una prenotazione
  // che ce l'ha gia' si puo' ancora correggere (date, note) finche' non viene
  // riassegnata: e' il gestore a decidere con che mezzo onorarla.
  const targaInvariata = Boolean(originale) && originale.targa === dati.targa;
  if (veicolo?.sospeso && !targaInvariata) {
    const nome = [veicolo.marca, veicolo.modello].filter(Boolean).join(' ') || veicolo.targa;
    return { errore: `${nome} (${veicolo.targa}) è sospeso dal noleggio: scegli un altro veicolo.` };
  }

  if (veicolo && !(veicolo.sospeso && targaInvariata)) {
    // Contano solo le prenotazioni che occupano davvero: non le annullate, non
    // le richieste del sito non pagate/scadute, non i noleggi conclusi, e non
    // quella che si sta modificando.
    const occupanti = occupantiTranne(prenotazioni, originale?.id, oggi);
    if (!veicoloLibero(veicolo, inizio, fine, veicoli, occupanti, holds)) {
      const nome = [veicolo.marca, veicolo.modello].filter(Boolean).join(' ') || veicolo.targa;
      return {
        errore: `${nome} (${veicolo.targa}) non è libero in quelle date: è già prenotato, oppure la categoria ${veicolo.categoria || ''} è piena per le prenotazioni del sito.`.replace('  ', ' '),
      };
    }
  }

  // Pagata sul sito: prezzo, protezione ed extra sono quelli pagati e non si
  // cambiano da qui.
  if (originale && pagataSulSito(originale)) {
    return { prezzoTotale: prezzoPrenotazione(originale) };
  }
  // Con le ore conta l'orario e la tolleranza salvata (o quella di Impostazioni).
  const giorni = calcolaGiorniNoleggio(inizio, fine, dati.oraInizio, dati.oraFine, dati.tolleranzaMinuti ?? originale?.tolleranzaMinuti);
  const categoria = veicolo?.categoria || veicoli.find((v) => v.targa === originale?.targa)?.categoria;
  return preventivoPrenotazione({
    prezzoGiornaliero: dati.prezzoGiornaliero,
    giorni,
    protezione: categoria ? protezioni[categoria] : undefined,
    sceltaProtezione: dati.sceltaProtezione ?? originale?.protezione?.tipo,
    catalogo,
    sceltaOptional: dati.sceltaOptional ?? Object.fromEntries(
      (Array.isArray(originale?.optional) ? originale.optional : []).filter((r) => r?.id).map((r) => [r.id, r.quantita]),
    ),
    optionalSalvati: originale?.optional,
    formuleKm,
    sceltaKm: dati.sceltaKm ?? null,
    kmDichiarati: dati.kmDichiarati ?? null,
    euroKmInPiu,
    chilometriSalvati: originale?.chilometri ?? null,
    etaConducenti,
    etaConducente: dati.etaConducente !== undefined ? dati.etaConducente : originale?.etaConducente,
    occupati: pezziOccupati({
      occupanti: occupantiTranne(prenotazioni, originale?.id, oggi),
      holds,
      inizio,
      fine,
      ...(adesso !== undefined ? { adesso } : {}),
    }),
  });
}

// Prenotazioni che occupano davvero un veicolo (niente annullate, eliminate (Cestino), pagamenti
// del sito falliti o scaduti, noleggi conclusi), tolta quella in modifica.
// Con `oggi`, un'auto consegnata e non ancora riportata resta occupata fino a
// oggi anche se la data di fine e' passata (e' ancora dal cliente).
export const occupantiTranne = (prenotazioni, idEscluso, oggi) =>
  (prenotazioni || [])
    .filter((p) => !p.eliminato && !STATI_NON_OCCUPANTI.includes(p.status) && (!idEscluso || p.id !== idEscluso))
    .map((p) => (oggi && eConsegnata(p) && giorno(p.dataFine) < oggi ? { ...p, dataFine: oggi } : p));

// Per la scelta del veicolo nel form: 'libero', 'occupato' (la sua targa ha
// gia' un noleggio in quelle date), 'sospeso' (fermo dal gestore) o 'categoria-piena' (hold e prenotazioni del
// sito non ancora assegnate hanno preso tutti i posti della categoria).
// Senza date non si sa: 'da-verificare'.
export function statoVeicoloNelPeriodo({ veicolo, inizio, fine, veicoli, prenotazioni, holds, idEscluso, oggi }) {
  const da = giorno(inizio);
  const a = giorno(fine);
  if (veicolo.sospeso) return 'sospeso';
  if (!da || !a || a < da) return 'da-verificare';
  const occupanti = occupantiTranne(prenotazioni, idEscluso, oggi);
  const occupatoPerTarga = occupanti.some(
    (p) => veicolo.targa && p.targa === veicolo.targa && giorno(p.dataInizio) <= a && giorno(p.dataFine) >= da
  );
  if (occupatoPerTarga) return 'occupato';
  if (veicolo.categoria && disponibiliPerCategoria(veicolo.categoria, da, a, veicoli, occupanti, holds) <= 0) {
    return 'categoria-piena';
  }
  return 'libero';
}

// Giorni ('AAAA-MM-GG') in cui quel veicolo e' gia' noleggiato: nel
// calendario del form non si possono scegliere.
export function giorniOccupati({ targa, prenotazioni, idEscluso }) {
  if (!targa) return [];
  const giorni = [];
  occupantiTranne(prenotazioni, idEscluso)
    .filter((p) => p.targa === targa && p.dataInizio && p.dataFine)
    .forEach((p) => {
      const d = new Date(`${giorno(p.dataInizio)}T12:00:00`);
      const fine = giorno(p.dataFine);
      for (let i = 0; i < 400; i += 1) {
        const g = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (g > fine) break;
        giorni.push(g);
        d.setDate(d.getDate() + 1);
      }
    });
  return giorni;
}

// Consegnata: il veicolo e' stato dato al cliente (scheda con km e carburante
// compilata). Le prenotazioni fatte prima di separare prenotazione e consegna
// hanno la scheda ma non `consegnataIl`: valgono come consegnate.
export const eConsegnata = (p) => Boolean(p?.consegnataIl || p?.schedaVeicolo?.kmIniziali);

// Una prenotazione nel Cestino (eliminato) non c'e' piu': niente consegna, rientro o avvisi.
const conVeicolo = (p) => p?.status === 'attiva' && !p.eliminato && Boolean(p.targa) && !daAssegnare(p);

// Si consegna un noleggio attivo con il veicolo assegnato e non ancora dato.
export const puoConsegnare = (p) => conVeicolo(p) && !eConsegnata(p);

// Si conclude (riconsegna) solo un noleggio gia' consegnato.
export const puoConcludere = (p) => conVeicolo(p) && eConsegnata(p);

// La cosa da fare adesso su una prenotazione (riquadro "Prossimo passo" dei
// dettagli): scegliere l'auto per una prenotazione del sito, consegnarla o
// riceverla indietro. null se non c'e' niente da fare (conclusa, annullata...).
export function prossimoPasso(p) {
  if (daAssegnare(p)) return 'scegli';
  if (puoConsegnare(p)) return 'consegna';
  if (puoConcludere(p)) return 'ricevi';
  return null;
}

// Il ritiro e' oggi o e' gia' passato: dopo aver scelto l'auto conviene
// consegnarla subito.
export const ritiroEntroOggi = (p, oggi) => Boolean(p?.dataInizio && oggi && giorno(p.dataInizio) <= oggi);

// A che punto e' una prenotazione attiva, per i filtri della pagina.
export function faseLavoro(p, oggi) {
  if (!eConsegnata(p)) return 'da-consegnare';
  return giorno(p.dataFine) < oggi ? 'da-concludere' : 'in-corso';
}

// Cosa ricordare sulla riga: il ritiro se non e' ancora consegnata, il
// rientro se il cliente ha il veicolo. `livello` colora la riga.
export function promemoria(p, oggi) {
  const consegnata = eConsegnata(p);
  const data = giorno(consegnata ? p.dataFine : p.dataInizio);
  if (!data || !oggi) return { testo: '—', livello: '' };
  const giorni = Math.round((Date.parse(data) - Date.parse(oggi)) / 86400000);
  const cosa = consegnata ? 'Rientro' : 'Ritiro';
  if (giorni < 0) {
    return {
      testo: consegnata ? `Rientro scaduto da ${-giorni} gg` : `Ritiro passato da ${-giorni} gg`,
      livello: 'urgente',
    };
  }
  if (giorni === 0) return { testo: `${cosa} oggi`, livello: 'urgente' };
  if (giorni === 1) return { testo: `${cosa} domani`, livello: 'domani' };
  return { testo: `${cosa} tra ${giorni} gg`, livello: giorni === 2 ? 'prossima' : '' };
}

// Noleggio ancora aperto su quella targa che doveva gia' finire: l'auto e'
// "non ancora rientrata". Dal giorno dopo risulta libera (non si sa quando
// torna), ma chi prenota deve saperlo. null se non c'e'.
export function rientroInRitardo(targa, prenotazioni, oggi) {
  if (!targa || !oggi) return null;
  return (prenotazioni || [])
    .filter((p) => p.targa === targa && puoConcludere(p) && giorno(p.dataFine) < oggi)
    .sort((a, b) => giorno(a.dataFine).localeCompare(giorno(b.dataFine)))[0] || null;
}

// "Concludi in blocco": solo i noleggi finiti da ieri o prima (quelli che
// finiscono oggi il veicolo magari non e' ancora rientrato).
export function daConcludereInBlocco(prenotazioni, oggi) {
  return (prenotazioni || []).filter((p) => puoConcludere(p) && giorno(p.dataFine) < oggi);
}

export { senzaUndefined } from './senzaUndefined';
