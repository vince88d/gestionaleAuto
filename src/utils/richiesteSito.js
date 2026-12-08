// Richieste dal sito in modalita' «Solo richieste, senza prezzi» (vedi
// formiarent/functions/src/richieste.ts): il cliente ha chiesto un'auto senza
// pagare, l'auto resta tenuta per 24 ore e lo staff lo richiama con il prezzo.
// Funzioni pure, testate.
import { euro } from './protezioni';

const millis = (t) => {
  if (!t) return null;
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000;
  const n = new Date(t).getTime();
  return Number.isFinite(n) ? n : null;
};

// Le richieste da gestire: quelle in attesa e quelle scadute senza risposta il
// cui ritiro non e' ancora passato (lo staff puo' ancora confermarle se l'auto
// e' libera). Prima quelle che scadono prima, poi le scadute.
export function richiesteDaGestire(prenotazioni, adessoMs, oggi) {
  return (prenotazioni || [])
    .filter((p) => p?.richiestaSenzaPagamento && !p.eliminato)
    .filter((p) => p.status === 'richiesta-sito' || (p.status === 'scaduta' && String(p.dataInizio || '').slice(0, 10) >= oggi))
    .map((p) => {
      const scadeMs = millis(p.scadeIl);
      const scaduta = p.status === 'scaduta' || (scadeMs !== null && scadeMs <= adessoMs);
      return { prenotazione: p, scadeMs, scaduta };
    })
    .sort((a, b) => Number(a.scaduta) - Number(b.scaduta) || (a.scadeMs ?? Infinity) - (b.scadeMs ?? Infinity));
}

// «Scade tra 2 ore», «Scade tra 40 minuti», «Scaduta». urgente: meno di 3 ore.
export function tempoRimasto(scadeMs, adessoMs) {
  if (scadeMs === null || scadeMs === undefined) return { testo: 'In attesa', urgente: false };
  const minuti = Math.floor((scadeMs - adessoMs) / 60000);
  if (minuti <= 0) return { testo: 'Scaduta', urgente: true };
  if (minuti < 60) return { testo: `Scade tra ${minuti} ${minuti === 1 ? 'minuto' : 'minuti'}`, urgente: true };
  const ore = Math.floor(minuti / 60);
  return { testo: `Scade tra ${ore} ${ore === 1 ? 'ora' : 'ore'}`, urgente: ore < 3 };
}

// Il prezzo scritto dallo staff: numero da 0 in su, anche con la virgola.
// null se non e' un prezzo valido.
// Il punto vale come separatore delle migliaia se c'e' anche la virgola o se e'
// seguito da gruppi di 3 cifre (1.200 = milleduecento), altrimenti come decimale.
export function leggiPrezzo(testo) {
  let t = String(testo ?? '').trim().replace(/\s|€/g, '');
  if (t === '') return null;
  if (t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

// Preventivo con link (vedi formiarent/functions/src/preventivo.ts): lo staff
// sceglie per quante ore e' valido; in quel tempo l'auto resta tenuta per il cliente.
export const ORE_PREVENTIVO = [12, 24, 48];
export const ORE_PREVENTIVO_DEFAULT = 24;

// L'ora del ritiro (ora italiana) in millisecondi; senza ora vale la fine di quel giorno.
// Uguale a millisRitiro del sito (formiarent/functions/src/preventivo.ts).
export function millisRitiro(dataInizio, oraInizio) {
  const ora = /^([01]\d|2[0-3]):[0-5]\d$/.test(oraInizio || '') ? oraInizio : '23:59';
  const utc = Date.parse(`${String(dataInizio ?? '').slice(0, 10)}T${ora}:00Z`);
  if (Number.isNaN(utc)) return null;
  const formato = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'medium' });
  const scarto = (ms) => Date.parse(`${formato.format(ms).replace(' ', 'T')}Z`) - ms;
  return utc - scarto(utc - scarto(utc));
}

// «giovedì 29 ottobre alle 15:30»: quando scade un preventivo inviato adesso.
// Con `richiesta` non va oltre l'ora del ritiro, come sul server.
export function scadenzaPreventivo(ore, adessoMs, richiesta) {
  const d = new Date(Math.min(adessoMs + ore * 3600 * 1000, millisRitiro(richiesta?.dataInizio, richiesta?.oraInizio) ?? Infinity));
  const giorno = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome' });
  const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  return `${giorno} alle ${ora}`;
}

// Il preventivo gia' inviato a questa richiesta (importo), o null.
export function preventivoInviato(p) {
  const t = p?.preventivo?.totale;
  return p?.daPreventivo && typeof t === 'number' ? t : null;
}

// Come paga il cliente (vedi formiarent/functions/src/preventivo.ts). I preventivi
// inviati prima di questa scelta non hanno il campo: 'online'.
export const MODI_PAGAMENTO = [
  { id: 'online', etichetta: 'Online', breve: 'pagamento online', testo: 'Paga con la carta dal link. Confermata solo quando ha pagato.' },
  { id: 'sede', etichetta: 'In sede', breve: 'pagamento in sede', testo: 'Accetta dal link e paga al ritiro. Se non si presenta non hai incassato niente.' },
  { id: 'scelta', etichetta: 'Sceglie lui', breve: 'online o in sede, a sua scelta', testo: 'Il cliente decide: paga online, oppure accetta e paga al ritiro.' },
];
export const modoPagamento = (p) => MODI_PAGAMENTO.find((m) => m.id === p?.preventivo?.pagamento) || MODI_PAGAMENTO[0];

// Tante richieste (Dashboard e Prenotazioni): le prime RICHIESTE_VISIBILI si
// vedono sempre, le altre si aprono con filtri e ricerca.
// `elenco` e' quello di richiesteDaGestire.
export const RICHIESTE_VISIBILI = 3;
export const ORE_URGENTE = 3;

const urgente = (r, adessoMs) => !r.scaduta && r.scadeMs !== null && r.scadeMs - adessoMs < ORE_URGENTE * 3600 * 1000;

// Quante scadono entro 3 ore e quante sono gia' scadute.
export function contaRichieste(elenco, adessoMs) {
  return {
    urgenti: elenco.filter((r) => urgente(r, adessoMs)).length,
    scadute: elenco.filter((r) => r.scaduta).length,
  };
}

// filtro: 'tutte' | 'urgenti' | 'scadute'. ricerca: parte del nome o del telefono.
export function filtraRichieste(elenco, filtro, ricerca, adessoMs) {
  const testo = String(ricerca || '').trim().toLowerCase();
  const cifre = testo.replace(/\D/g, '');
  return elenco.filter((r) => {
    if (filtro === 'urgenti' && !urgente(r, adessoMs)) return false;
    if (filtro === 'scadute' && !r.scaduta) return false;
    if (!testo) return true;
    const nome = String(r.prenotazione.cliente || '').toLowerCase();
    const telefono = String(r.prenotazione.telefono || '').replace(/\D/g, '');
    // Il telefono si cerca solo se si scrive un numero (niente falsi risultati cercando un nome).
    const eNumero = /^[\d\s+()-]+$/.test(testo);
    return nome.includes(testo) || (eNumero && cifre.length > 0 && telefono.includes(cifre));
  });
}

// Segnale delle richieste da ogni pagina (menu, avviso, titolo della scheda).
export const MAX_NUMERO_MENU = 99;
export const testoNumeroMenu = (n) => (n > MAX_NUMERO_MENU ? `${MAX_NUMERO_MENU}+` : String(n));

// «(3) Gestionale Auto»: il numero davanti al titolo solo se ci sono richieste.
export const titoloConRichieste = (base, n) => (n > 0 ? `(${testoNumeroMenu(n)}) ${base}` : base);

// Le richieste comparse dopo l'ultima volta (id gia' visti in `viste`).
export const richiesteNuove = (elenco, viste) => elenco.filter((r) => !viste.has(r.prenotazione.id));

const ggmm = (d) => `${String(d || '').slice(8, 10)}/${String(d || '').slice(5, 7)}`;

// Testo dell'avviso per le richieste nuove (una sola o piu' insieme).
export function avvisoNuoveRichieste(nuove) {
  if (nuove.length === 0) return null;
  if (nuove.length > 1) return { titolo: `${nuove.length} nuove richieste dal sito`, dettaglio: 'Rispondi entro 24 ore: l\'auto è tenuta per i clienti.' };
  const p = nuove[0].prenotazione;
  const dettaglio = [p.cliente || 'Cliente', p.categoria, p.dataInizio ? `dal ${ggmm(p.dataInizio)}` : null].filter(Boolean).join(' · ');
  return { titolo: 'Nuova richiesta dal sito', dettaglio };
}

// ---------- Riquadro e finestra «Dettagli» ----------

const dataUtc = (d) => {
  const t = String(d || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(`${t}T00:00:00Z`) : null;
};

// «lun 07/12» nel riquadro.
export function giornoBreve(d) {
  const data = dataUtc(d);
  if (!data) return '—';
  const nome = data.toLocaleDateString('it-IT', { weekday: 'short', timeZone: 'UTC' });
  return `${nome} ${ggmm(d)}`;
}

// «gio 10 dic» nella finestra.
export function giornoMedio(d) {
  const data = dataUtc(d);
  if (!data) return '—';
  const nome = data.toLocaleDateString('it-IT', { weekday: 'short', timeZone: 'UTC' });
  const resto = data.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${nome} ${resto}`;
}

const perGiorni = (giorni) => `${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}`;

// «4 € al giorno × 2 giorni»; se c'e' un tetto che ha abbassato il totale lo dice.
function dettaglioExtra(r, giorni) {
  if (!(Number(r.prezzo) > 0)) return '';
  if (r.modo === 'noleggio') return `${euro(r.prezzo)} a noleggio`;
  const base = `${euro(r.prezzo)} al giorno`;
  if (!(giorni > 0)) return base;
  const alTetto = Number(r.totale) < r.prezzo * giorni * r.quantita;
  return alTetto ? `${base}, importo massimo` : `${base} × ${perGiorni(giorni)}`;
}

// Il conto da listino salvato con la richiesta, una riga per voce.
// listino: il totale, oppure null se la categoria non ha un prezzo al giorno.
// Riga con importo null = prezzo da decidere.
export function contoRichiesta(p, giorni, { modoKm } = {}) {
  const noleggio = Number(p?.totaleNoleggio) > 0 ? Number(p.totaleNoleggio) : null;
  const righe = [{
    chiave: 'noleggio', titolo: 'Noleggio', importo: noleggio,
    dettaglio: noleggio === null ? 'la categoria non ha un prezzo al giorno'
      : giorni > 0 ? `${euro(Math.round((noleggio / giorni) * 100) / 100)} × ${perGiorni(giorni)}` : '',
  }];

  const protezione = p?.protezione;
  if (protezione?.tipo) {
    const prezzo = Number(protezione.prezzo) || 0;
    righe.push({
      chiave: 'protezione', titolo: protezione.tipo === 'totale' ? 'Protezione totale' : 'Protezione base',
      importo: prezzo, dettaglio: prezzo > 0 ? '' : 'compresa nel prezzo',
    });
  }

  const km = p?.chilometri;
  if (km?.nome) {
    const dichiarati = Number(km.kmDichiarati) > 0;
    const importo = Number(km.importo) || 0;
    // Km da prezzare a mano: quelli scritti dal cliente e, quando il cliente li
    // scrive (modoKm), anche i «Km illimitati», che il sito salva a 0.
    const daPrezzare = importo === 0 && (dichiarati || (modoKm === 'dichiarati' && km.formulaId === 'illimitati'));
    const base = daPrezzare ? 'aggiungili tu al prezzo'
      : importo === 0 ? 'compresi nel prezzo'
        // La moltiplicazione si scrive solo se torna con l'importo salvato
        // (i giorni possono essere cambiati dopo il calcolo).
        : giorni > 0 && Math.round(Number(km.supplementoGiorno) * giorni * 100) === Math.round(importo * 100)
          ? `${euro(km.supplementoGiorno)} × ${perGiorni(giorni)}` : '';
    const inclusi = Number(km.kmInclusi) > 0 && !dichiarati ? `${km.kmInclusi} km inclusi` : null;
    const oltre = Number(km.kmInclusi) > 0 && Number(km.euroKmInPiu) > 0 ? `oltre, ${euro(km.euroKmInPiu)} al km` : null;
    righe.push({
      chiave: 'km', titolo: km.nome,
      importo: daPrezzare ? null : importo,
      dettaglio: [base, inclusi, oltre].filter(Boolean).join(' · '),
    });
  }

  (Array.isArray(p?.optional) ? p.optional : [])
    .filter((r) => r?.nome && Number(r.quantita) > 0)
    .forEach((r, i) => righe.push({
      chiave: `extra-${r.id || i}`, titolo: `${r.nome} × ${r.quantita}`, importo: Number(r.totale) || 0,
      dettaglio: dettaglioExtra(r, giorni),
    }));

  const g = p?.giovaneConducente;
  if (Number(g?.importo) > 0) {
    righe.push({
      chiave: 'giovane', titolo: 'Giovane conducente', importo: Number(g.importo),
      dettaglio: [g.eta ? `${g.eta} anni` : null,
        g.alMassimo ? 'importo massimo' : g.euroGiorno ? `${euro(g.euroGiorno)} × ${perGiorni(Number(g.giorni) || giorni)}` : null]
        .filter(Boolean).join(' · '),
    });
  }

  const listino = noleggio !== null && Number(p?.totaleListino) > 0 ? Number(p.totaleListino) : null;
  return { righe, listino };
}

// Quanto si discosta dal listino il prezzo che si sta scrivendo.
export function differenzaListino(testo, listino) {
  const n = leggiPrezzo(testo);
  if (n === null) return 'Scrivi un prezzo';
  if (listino === null) return '';
  const d = Math.round((n - listino) * 100) / 100;
  if (d === 0) return 'Uguale al listino';
  return d < 0 ? `Sconto di ${euro(-d)} sul listino` : `${euro(d)} in più del listino`;
}

// A che punto e' una richiesta: si legge a sinistra della riga.
export function statoRichiesta({ prenotazione, scaduta }) {
  if (scaduta) return 'scaduta';
  return preventivoInviato(prenotazione) === null ? 'rispondere' : 'attesa';
}

// Prima quelle dove tocca allo staff, poi quelle in attesa, poi le scadute.
// Dentro ogni gruppo resta l'ordine per scadenza di richiesteDaGestire.
const ORDINE_STATI = { rispondere: 0, attesa: 1, scaduta: 2 };
export const ordinaPerStato = (elenco) => [...elenco].sort((a, b) => ORDINE_STATI[statoRichiesta(a)] - ORDINE_STATI[statoRichiesta(b)]);

// «1 da rispondere · 2 in attesa · 1 scaduta», nella testata.
export function riassuntoStati(elenco) {
  const n = { rispondere: 0, attesa: 0, scaduta: 0 };
  elenco.forEach((r) => { n[statoRichiesta(r)] += 1; });
  const soloAttesa = n.attesa === elenco.length;
  return [
    n.rispondere > 0 ? `${n.rispondere} da rispondere` : null,
    n.attesa > 0 ? `${n.attesa} in attesa${soloAttesa ? ' del cliente' : ''}` : null,
    n.scaduta > 0 ? `${n.scaduta} ${n.scaduta === 1 ? 'scaduta' : 'scadute'}` : null,
  ].filter(Boolean).join(' · ');
}

// «Scaduta oggi», «Scaduta ieri», «Scaduta il 05/12».
export function scadutaQuando(scadeMs, adessoMs) {
  if (scadeMs === null || scadeMs === undefined || scadeMs > adessoMs) return 'Scaduta';
  const giorno = (ms) => new Date(ms).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const ieri = new Date(adessoMs);
  ieri.setDate(ieri.getDate() - 1);
  if (giorno(scadeMs) === giorno(adessoMs)) return 'Scaduta oggi';
  if (giorno(scadeMs) === giorno(ieri.getTime())) return 'Scaduta ieri';
  return `Scaduta il ${giorno(scadeMs).slice(0, 5)}`;
}

// «+39 333 000 0000»: a gruppi i cellulari italiani, gli altri come scritti.
export const telefonoLeggibile = (t) => {
  const m = String(t).replace(/\s/g, '').match(/^(\+39)?(3\d{2})(\d{3})(\d{3,4})$/);
  return m ? m.slice(1).filter(Boolean).join(' ') : t;
};
