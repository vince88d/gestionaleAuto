import { httpsCallable } from 'firebase/functions';
import { functions } from '../components/firebase';

// Conferma o rifiuta una richiesta dal sito senza pagamento (Cloud Functions
// riservate allo staff, vedi formiarent/functions/src/richieste.ts). Il server
// manda l'email al cliente e libera l'auto (rifiuto) o la prenota (conferma).
const conferma = httpsCallable(functions, 'confermaRichiestaSito');
const preventivo = httpsCallable(functions, 'inviaPreventivoRichiesta');
const rifiuta = httpsCallable(functions, 'rifiutaRichiestaSito');

export async function confermaRichiestaSito(prenotazioneId, totale) {
  await conferma({ prenotazioneId, totale });
}

// Preventivo con link: il cliente lo accetta entro `ore` ore; `pagamento` dice
// come paga ('online', 'sede' o 'scelta').
// Con inviaEmail false non parte nessuna email: serve solo il link da mandare
// a mano (WhatsApp). Restituisce {link, scadeIl, emailInviata}.
export async function inviaPreventivoRichiesta(prenotazioneId, totale, ore, inviaEmail = true, voci = null, pagamento = 'online') {
  const risposta = await preventivo({ prenotazioneId, totale, ore, inviaEmail, pagamento, ...(voci ? { voci } : {}) });
  return risposta.data;
}

export async function rifiutaRichiestaSito(prenotazioneId) {
  await rifiuta({ prenotazioneId });
}

// Il messaggio del server, senza il " [codice HTTP]" che aggiunge l'SDK.
export function messaggioErroreRichiesta(err) {
  if (err?.code === 'functions/permission-denied' || err?.code === 'functions/unauthenticated') {
    return 'Non hai i permessi: accedi di nuovo come staff.';
  }
  return err?.message?.replace(/\s*\[\d{3}\]$/, '') || 'Operazione non riuscita, riprova.';
}
