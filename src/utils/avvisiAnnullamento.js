// L'avviso «il cliente ha annullato»: resta finche' lo staff preme «Ho visto».
// Solo gli ultimi giorni, per non riempire lo schermo di cose vecchie.
import { avevaPagato, dataAnnullamento, eAnnullamento } from './archivio';
import { giornoMedio } from './richiesteSito';

export const GIORNI_AVVISO = 7;

export function annullamentiDaVedere(prenotazioni = [], adessoMs) {
  const dopo = adessoMs - GIORNI_AVVISO * 24 * 3600 * 1000;
  return prenotazioni
    .filter((p) => eAnnullamento(p) && p.annullataDa === 'cliente' && !p.eliminato && !p.annullamentoVistoIl)
    .filter((p) => Date.parse(dataAnnullamento(p)) >= dopo)
    .sort((a, b) => dataAnnullamento(b).localeCompare(dataAnnullamento(a)));
}

// «oggi alle 15:20», «ieri alle 18:05», «gio 3 dic alle 09:00».
export function quandoAnnullata(dataIso, adessoMs) {
  const d = new Date(dataIso);
  const ora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const ieri = new Date(adessoMs);
  ieri.setDate(ieri.getDate() - 1);
  const giorno = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const quale = d.toDateString() === new Date(adessoMs).toDateString() ? 'oggi'
    : d.toDateString() === ieri.toDateString() ? 'ieri' : giornoMedio(giorno);
  return `${quale} alle ${ora}`;
}

export function testiAvviso(p, adessoMs, euro) {
  const richiesta = p.richiestaSenzaPagamento && !p.confermataIl;
  const rimborsato = Number(p.rimborsato) || 0;
  const soldi = rimborsato > 0 ? `Rimborsati ${euro(rimborsato)} sulla sua carta.`
    : avevaPagato(p) ? 'Aveva pagato e non è stato rimborsato niente.' : 'Non aveva pagato niente.';
  return {
    titolo: `${p.cliente || 'Un cliente'} ha annullato la ${richiesta ? 'richiesta' : 'prenotazione'}`,
    riga: [
      (p.targa && p.veicolo) || p.categoria,
      p.dataInizio && `ritiro ${giornoMedio(p.dataInizio)}${p.oraInizio ? ` alle ${p.oraInizio}` : ''}`,
      `annullata ${quandoAnnullata(dataAnnullamento(p), adessoMs)}`,
    ].filter(Boolean).join(' · '),
    effetto: `${soldi} L’auto è di nuovo libera.`,
  };
}
