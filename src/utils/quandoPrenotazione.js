// Elenco prenotazioni: in che gruppo sta una prenotazione, in che ordine e cosa
// dice la colonna «Quando». Conta l'evento di adesso: il ritiro se l'auto non e'
// ancora stata data, il rientro se e' dal cliente. Funzioni pure, testate.

import { eConsegnata } from './regolePrenotazione';

export const GRUPPI = ['oggi', 'fuori', 'prossimi'];

const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const giorno = (valore) => (valore ? String(valore).slice(0, 10) : '');
const ora = (o) => (o ? String(o).replace(/^0(\d)/, '$1') : '');
const distanza = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

// '2026-10-12' -> 'lun 12/10' (con l'anno se non e' quello di oggi)
function dataBreve(iso, oggi) {
  const g = giorno(iso);
  if (!g) return '';
  const [a, m, d] = g.split('-');
  const nome = GIORNI[new Date(`${g}T12:00:00`).getDay()];
  return `${nome} ${Number(d)}/${Number(m)}${a === String(oggi || '').slice(0, 4) ? '' : `/${a}`}`;
}

const evento = (p) => (eConsegnata(p)
  ? { data: giorno(p.dataFine), ora: p.oraFine }
  : { data: giorno(p.dataInizio), ora: p.oraInizio });

// 'oggi' = da fare oggi (compresi i ritardi), 'fuori' = auto dal cliente,
// 'prossimi' = ritiri dei giorni dopo.
export function gruppoElenco(p, oggi) {
  const { data } = evento(p);
  if (data && data <= oggi) return 'oggi';
  return eConsegnata(p) ? 'fuori' : 'prossimi';
}

// Prima i gruppi, dentro ogni gruppo dal momento piu' vecchio.
export function ordinaElenco(prenotazioni, oggi) {
  const chiave = (p) => {
    const e = evento(p);
    return `${GRUPPI.indexOf(gruppoElenco(p, oggi))} ${e.data} ${e.ora || ''}`;
  };
  return [...prenotazioni].sort((a, b) => chiave(a).localeCompare(chiave(b)));
}

// { tipo: 'ritiro' | 'rientro' | 'ritardo', principale, secondaria }
export function quandoPrenotazione(p, oggi, giorniNoleggio = 0) {
  const consegnata = eConsegnata(p);
  const e = evento(p);
  const tra = e.data ? distanza(e.data, oggi) : null;
  const durata = giorniNoleggio > 0 ? `${giorniNoleggio} ${giorniNoleggio === 1 ? 'giorno' : 'giorni'}` : '';

  if (tra !== null && tra < 0) {
    const quanti = `${-tra} ${tra === -1 ? 'giorno' : 'giorni'}`;
    return {
      tipo: 'ritardo',
      principale: consegnata ? `In ritardo di ${quanti}` : `Ritiro passato da ${quanti}`,
      secondaria: `${consegnata ? 'Doveva tornare' : 'Doveva ritirare'} ${dataBreve(e.data, oggi)}`,
    };
  }

  const nomeGiorno = tra === 0 ? 'oggi' : tra === 1 ? 'domani' : dataBreve(e.data, oggi);
  const altra = consegnata ? p.dataInizio : p.dataFine;
  return {
    tipo: consegnata ? 'rientro' : 'ritiro',
    principale: [`${consegnata ? 'Rientra' : 'Ritira'} ${nomeGiorno}`.trim(), ora(e.ora)].filter(Boolean).join(', '),
    secondaria: [altra && `${consegnata ? 'Fuori da' : 'Fino a'} ${dataBreve(altra, oggi)}`, durata].filter(Boolean).join(' · '),
  };
}

// Ricerca nell'elenco: tutte le parole scritte devono esserci. Il telefono si
// trova con o senza spazi, comunque sia stato salvato.
export function corrispondeRicerca(p, cercato) {
  const telefono = String(p.telefono || '');
  const testo = [p.cliente, p.targa, p.veicolo, p.emailCliente, p.categoria, telefono, telefono.replace(/\D/g, '')]
    .filter(Boolean).join(' ').toLowerCase();
  return String(cercato || '').toLowerCase().split(/\s+/).filter(Boolean).every((parola) => testo.includes(parola));
}
