// Il conto nei Dettagli di una prenotazione. Gli importi voce per voce si
// mostrano solo se sommati danno il prezzo vero della prenotazione (il
// preventivo accettato o il listino salvato): altrimenti restano le scelte,
// senza cifre, e il totale. Cosi' il conto non contraddice mai quanto concordato.
import { prezzoPrenotazione } from './dashboard';
import { contoRichiesta } from './richiesteSito';

const cent = (n) => Math.round((Number(n) || 0) * 100);
const somma = (righe) => righe.reduce((s, r) => s + cent(r.importo), 0);

export function contoPrenotazione(p, giorni) {
  const totale = prezzoPrenotazione(p);
  const voci = p?.preventivo?.voci;
  if (Array.isArray(voci) && voci.length > 0 && somma(voci) === cent(totale)) {
    return { tipo: 'preventivo', righe: voci, totale };
  }
  const { righe } = contoRichiesta(p, giorni);
  if (totale > 0 && righe.every((r) => r.importo !== null) && somma(righe) === cent(totale)) {
    return { tipo: 'listino', righe, totale };
  }
  return { tipo: 'scelte', righe: righe.map((r) => ({ ...r, importo: null, dettaglio: '' })), totale };
}

// Cosa si sa del pagamento (solo da dati registrati), o null.
export function pagamentoPrenotazione(p, consegnata, euro) {
  if (p.status === 'annullata') {
    const righe = [
      Number(p.rimborsato) > 0 ? `Rimborsati ${euro(Number(p.rimborsato))}` : null,
      Number(p.penaleTrattenuta) > 0 ? `Penale trattenuta ${euro(Number(p.penaleTrattenuta))}` : null,
    ].filter(Boolean);
    return righe.length > 0 ? { tono: 'no', titolo: 'Annullata', testo: righe.join(' · ') } : null;
  }
  if (p.paymentIntentId && ['attiva', 'completata'].includes(p.status)) {
    const pagati = Number(p.totale) > 0 ? Number(p.totale) : prezzoPrenotazione(p);
    const diverso = cent(pagati) !== cent(prezzoPrenotazione(p));
    return { tono: 'si', titolo: 'Pagata online', testo: `Incassati ${euro(pagati)}${diverso ? ': il prezzo è cambiato dopo, controlla la differenza' : ''}` };
  }
  if (p.richiestaSenzaPagamento && p.status === 'attiva' && !consegnata) {
    return { tono: 'no', titolo: 'Da pagare al ritiro', testo: 'Non ha pagato online' };
  }
  return null;
}
