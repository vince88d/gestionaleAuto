// Numeri e elenchi della Dashboard. Funzioni pure (testate): ricevono gia'
// solo le prenotazioni "visibili" (niente annullate ne' richieste del sito non
// pagate) e il giorno di oggi come 'YYYY-MM-DD'.
import { daAssegnare } from './assegnazioneVeicolo';
import { SCADENZE_VEICOLO, avvisoNascosto } from './scadenze';
import { veicoloLibero, prenotazioniSuVeicoloSospeso } from './disponibilitaCategoria';
import { puoConsegnare, puoConcludere } from './regolePrenotazione';

const giorno = (valore) => (valore ? String(valore).slice(0, 10) : '');

// Prezzo di una prenotazione: le richieste del sito non ancora assegnate a un
// veicolo hanno il prezzo in `totale` (diventa `prezzoTotale` all'assegnazione).
export function prezzoPrenotazione(p) {
  const valore = parseFloat(p?.prezzoTotale || p?.totale);
  return Number.isFinite(valore) ? valore : 0;
}

const conta = (p) => p.status === 'attiva' || p.status === 'completata';

// Giorni tra oggi e la data (negativo se passata), senza sorprese di fuso orario.
function giorniDa(oggi, data) {
  const [a1, m1, g1] = oggi.split('-').map(Number);
  const [a2, m2, g2] = giorno(data).split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, g2) - Date.UTC(a1, m1 - 1, g1)) / 86400000);
}

// Occupano un veicolo solo le prenotazioni attive: non le concluse, le
// annullate o i pagamenti del sito non andati a buon fine. Un'auto consegnata
// e non ancora riportata resta occupata anche dopo la data di fine: con `oggi`
// la sua fine si allunga fino a oggi (prima risultava "libera" mentre era
// ancora dal cliente).
export const prenotazioniOccupanti = (prenotazioni, oggi) => (prenotazioni || [])
  .filter((p) => p.status === 'attiva' && !p.eliminato)
  .map((p) => (oggi && puoConcludere(p) && giorno(p.dataFine) < oggi ? { ...p, dataFine: oggi } : p));

export function veicoliLiberiNelPeriodo(veicoli, dataInizio, dataFine, prenotazioni, holds, oggi) {
  const occupanti = prenotazioniOccupanti(prenotazioni, oggi);
  return (veicoli || []).filter((v) => veicoloLibero(v, dataInizio, dataFine, veicoli, occupanti, holds));
}

export function riepilogoDashboard({ veicoli = [], prenotazioni = [], holds = [], oggi }) {
  const attive = prenotazioni.filter((p) => p.status === 'attiva');
  const perVeicolo = (p) => veicoli.find((v) => v.targa && v.targa === p.targa);

  // `indice` (posizione nell'elenco danni del veicolo) e `prenotazione`
  // servono alla Dashboard per segnare il danno come riparato.
  const danniDaRiparare = [
    ...veicoli.flatMap((v) =>
      (v.danni || [])
        .map((d, indice) => ({ veicolo: v, descrizione: d.descrizione, origine: 'veicolo', indice, daRiparare: d.daRiparare }))
        .filter((d) => d.daRiparare)
        .map(({ daRiparare, ...d }) => d)
    ),
    ...prenotazioni
      .filter((p) => p.status === 'completata' && p.daRiparare)
      .map((p) => ({ veicolo: perVeicolo(p), descrizione: p.descrizioneDanno, origine: 'riconsegna', prenotazione: p }))
      .filter((d) => d.veicolo),
  ];

  const tutteLeScadenze = veicoli
    .flatMap((v) =>
      SCADENZE_VEICOLO.map(({ chiave, nome }) => {
        const data = v.scadenze?.[chiave];
        if (!data) return null;
        const giorni = giorniDa(oggi, data);
        return giorni <= 30 ? { veicolo: v, chiave, nome, data, giorni } : null;
      })
    )
    .filter(Boolean)
    .sort((a, b) => a.giorni - b.giorni);
  const nascosta = (x) => avvisoNascosto(x.veicolo, x.chiave, oggi);
  const scadenze = tutteLeScadenze.filter((x) => !nascosta(x));

  const mese = oggi.slice(0, 7);
  // Per giorno e, a parita', per ora (dataInizio con oraInizio, dataFine con oraFine).
  const perData = (campo) => {
    const ora = campo === 'dataFine' ? 'oraFine' : 'oraInizio';
    return (a, b) => (giorno(a[campo]) + (a[ora] || '')).localeCompare(giorno(b[campo]) + (b[ora] || ''));
  };

  return {
    flotta: veicoli.length,
    liberiOggi: veicoliLiberiNelPeriodo(veicoli, oggi, oggi, prenotazioni, holds, oggi),
    inCorso: attive.filter((p) => giorno(p.dataInizio) <= oggi && giorno(p.dataFine) >= oggi),
    inArrivo: attive.filter((p) => giorno(p.dataInizio) > oggi),
    ritiriOggi: attive.filter((p) => giorno(p.dataInizio) === oggi),
    riconsegneOggi: attive.filter((p) => giorno(p.dataFine) === oggi),
    // Auto davvero fuori: consegnate al cliente e non ancora riportate.
    fuori: prenotazioni.filter(puoConcludere),
    // Da dare al cliente oggi, o gia' da ieri e non ancora consegnate.
    daConsegnare: prenotazioni.filter((p) => puoConsegnare(p) && giorno(p.dataInizio) <= oggi).sort(perData('dataInizio')),
    // Da riprendere oggi, o che dovevano gia' rientrare e non sono chiuse.
    daRicevere: prenotazioni.filter((p) => puoConcludere(p) && giorno(p.dataFine) <= oggi).sort(perData('dataFine')),
    incassoMese: prenotazioni
      .filter((p) => conta(p) && giorno(p.dataInizio).slice(0, 7) === mese)
      .reduce((totale, p) => totale + prezzoPrenotazione(p), 0),
    suVeicoloSospeso: prenotazioniSuVeicoloSospeso(veicoli, prenotazioni, oggi)
      .sort(perData('dataInizio')),
    daAssegnare: prenotazioni.filter(daAssegnare).sort(perData('dataInizio')),
    danniDaRiparare,
    scadenze,
    scadute: scadenze.filter((x) => x.giorni < 0),
    inScadenza: scadenze.filter((x) => x.giorni >= 0),
    // Messe da parte con «Non ora»: fuori dal conteggio, ma si possono rimettere.
    messeDaParte: tutteLeScadenze.filter(nascosta)
      .map((x) => ({ ...x, fino: x.veicolo.avvisiNascosti[x.chiave].fino || '' })),
  };
}

// «Cerca un'auto libera»: le auto divise per categoria, in ordine di nome.
export function perCategoria(veicoli) {
  const gruppi = new Map();
  (veicoli || []).forEach((v) => {
    const nome = v.categoria || 'Senza categoria';
    if (!gruppi.has(nome)) gruppi.set(nome, []);
    gruppi.get(nome).push(v);
  });
  return [...gruppi].sort(([a], [b]) => a.localeCompare(b, 'it')).map(([nome, auto]) => ({ nome, auto }));
}

// Ricerca per nome o targa: tutte le parole scritte devono esserci. La targa si
// trova anche scritta con gli spazi.
export function cercaAuto(veicoli, testo) {
  const cercato = String(testo || '').toLowerCase().trim();
  if (!cercato) return veicoli || [];
  const unito = cercato.replace(/\s+/g, '');
  return (veicoli || []).filter((v) => {
    const scheda = [v.marca, v.modello, v.targa].filter(Boolean).join(' ').toLowerCase();
    return cercato.split(/\s+/).every((parola) => scheda.includes(parola))
      || String(v.targa || '').toLowerCase().includes(unito);
  });
}

// Ultimi 12 mesi (compreso quello in corso), dal piu' vecchio: numero di
// prenotazioni e incasso per mese di inizio. Prima i grafici sommavano lo
// stesso mese di anni diversi.
export function serieUltimi12Mesi(prenotazioni, oggi) {
  const [anno, meseOggi] = oggi.split('-').map(Number);
  const mesi = Array.from({ length: 12 }, (_, i) => {
    const data = new Date(anno, meseOggi - 1 - (11 - i), 1);
    const chiave = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
    const nome = data.toLocaleString('it-IT', { month: 'short' });
    // `nome` per l'asse del grafico (solo il mese), `mese` con l'anno per il riquadro al passaggio del mouse.
    return { chiave, nome, mese: `${nome} ${data.getFullYear()}`, prenotazioni: 0, incasso: 0 };
  });
  const perChiave = new Map(mesi.map((m) => [m.chiave, m]));
  (prenotazioni || []).filter(conta).forEach((p) => {
    const m = perChiave.get(giorno(p.dataInizio).slice(0, 7));
    if (!m) return;
    m.prenotazioni += 1;
    m.incasso += prezzoPrenotazione(p);
  });
  return mesi;
}

// «Oggi con i clienti»: righe visibili prima di «Mostra le altre» e quante delle
// nascoste sono in ritardo. `elenco` e' gia' in ordine di data (le piu' vecchie,
// cioe' quelle in ritardo, per prime); `inRitardo(p)` dice se una riga lo e'.
export const RIGHE_OGGI_CON_I_CLIENTI = 5;
export const ritardiNascosti = (elenco, limite, inRitardo) => elenco.slice(limite).filter(inRitardo).length;
