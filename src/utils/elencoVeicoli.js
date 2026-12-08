// Elenco della pagina Veicoli: in che situazione e' oggi ogni auto e quali
// scadenze segnalare. Funzioni pure (testate).
import { prenotazioniOccupanti } from './dashboard';
import { veicoloLibero } from './disponibilitaCategoria';
import { puoConsegnare, puoConcludere } from './regolePrenotazione';
import { SCADENZE_VEICOLO, formattaData } from './scadenze';
import { oraBreve } from './orari';

const giorno = (valore) => (valore ? String(valore).slice(0, 10) : '');
const giorniTra = (da, a) => Math.round((Date.parse(giorno(a)) - Date.parse(giorno(da))) / 86400000);
const alle = (ora) => (ora ? ` alle ${oraBreve(ora)}` : '');
const chi = (p) => p.cliente || 'Cliente non indicato';

// gruppo: 'fuori' (dal cliente o impegnata oggi), 'libere' o 'sospese'.
// `ordine` mette in cima, tra le impegnate, i ritardi e poi le uscite di oggi.
export function situazioneVeicolo(veicolo, { veicoli = [], prenotazioni = [], holds = [], oggi }) {
  const sue = prenotazioni.filter((p) => veicolo.targa && p.targa === veicolo.targa);
  const fuori = sue.find(puoConcludere);
  if (fuori) {
    const fine = giorno(fuori.dataFine);
    if (fine < oggi) {
      return { gruppo: 'fuori', ordine: 0, etichetta: 'In ritardo', tono: 'rosso', dettaglio: `${chi(fuori)} · doveva rientrare il ${formattaData(fine)}${alle(fuori.oraFine)}` };
    }
    const quando = fine === oggi ? `rientra oggi${alle(fuori.oraFine)}` : `rientra il ${formattaData(fine)}`;
    return { gruppo: 'fuori', ordine: 2, etichetta: 'Dal cliente', tono: 'blu', dettaglio: `${chi(fuori)} · ${quando}` };
  }
  if (veicolo.sospeso) {
    return { gruppo: 'sospese', ordine: 0, etichetta: 'Sospesa', tono: 'grigio', dettaglio: veicolo.sospesoMotivo || 'non prenotabile' };
  }
  const uscita = sue.find((p) => puoConsegnare(p) && giorno(p.dataInizio) <= oggi && giorno(p.dataFine) >= oggi);
  if (uscita) {
    const inizio = giorno(uscita.dataInizio);
    const quando = inizio < oggi ? `doveva uscire il ${formattaData(inizio)}` : `esce oggi${alle(uscita.oraInizio)}`;
    return { gruppo: 'fuori', ordine: 1, etichetta: 'Da consegnare', tono: 'giallo', dettaglio: `${chi(uscita)} · ${quando}` };
  }
  if (!veicoloLibero(veicolo, oggi, oggi, veicoli, prenotazioniOccupanti(prenotazioni, oggi), holds)) {
    return { gruppo: 'fuori', ordine: 3, etichetta: 'Impegnata', tono: 'giallo', dettaglio: 'serve per una prenotazione di questa categoria' };
  }
  const prossima = sue
    .filter((p) => p.status === 'attiva' && !p.eliminato && giorno(p.dataInizio) > oggi)
    .map((p) => giorno(p.dataInizio))
    .sort()[0];
  return { gruppo: 'libere', ordine: 0, etichetta: 'Disponibile', tono: 'verde', dettaglio: prossima ? `esce il ${formattaData(prossima)}` : 'nessuna prenotazione' };
}

// Scadenze passate o entro 30 giorni (anche quelle tolte dagli avvisi della
// Dashboard: qui si guarda l'auto).
export function avvisiScadenze(veicolo, oggi) {
  return SCADENZE_VEICOLO.flatMap(({ chiave, nome }) => {
    const data = veicolo.scadenze?.[chiave];
    if (!data) return [];
    const giorni = giorniTra(oggi, data);
    if (Number.isNaN(giorni) || giorni > 30) return [];
    if (giorni < 0) return [{ chiave, tono: 'rosso', testo: `${nome} ${nome === 'Bollo' ? 'scaduto' : 'scaduta'}` }];
    const quando = giorni === 0 ? 'scade oggi' : `tra ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}`;
    return [{ chiave, tono: 'giallo', testo: `${nome} ${quando}` }];
  });
}
