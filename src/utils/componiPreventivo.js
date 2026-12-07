// Il preventivo voce per voce: si parte dal conto da listino della richiesta (o
// dal preventivo gia' inviato), lo staff corregge gli importi, aggiunge voci o
// sconti, e il totale si somma da solo. Funzioni pure, testate.
// Il server controlla di nuovo le voci (formiarent/functions/src/preventivo.ts).
import { contoRichiesta, leggiPrezzo } from './richiesteSito';

let contatore = 0;
const nuovoId = () => `v${(contatore += 1)}`;

const testoImporto = (n) => (n === null ? '' : String(n).replace('.', ','));
const maiuscola = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export const nuovaVoce = (tipo, importo = null) => ({
  id: nuovoId(), tipo, nome: tipo === 'sconto' ? 'Sconto' : '', sotto: '', testo: testoImporto(importo), togli: true,
});

// Come il cliente legge la voce del listino.
function nomeVoce(r, p, giorni) {
  if (r.chiave === 'noleggio') return giorni > 0 ? `Noleggio, ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` : 'Noleggio';
  if (r.chiave === 'km') {
    const km = p.chilometri;
    const nome = km.nome.replace(/^Km\s+/i, 'Chilometri ');
    return Number(km.kmInclusi) > 0 && !Number(km.kmDichiarati) ? `${nome} (${km.kmInclusi} km inclusi)` : nome;
  }
  if (r.chiave === 'giovane') return 'Supplemento giovane conducente';
  if (r.chiave === 'protezione') return p.protezione.tipo === 'totale' ? 'Protezione Totale' : 'Protezione Base';
  return r.titolo;
}

function sottoVoce(r) {
  const pezzi = (...p) => p.filter(Boolean).join(' · ');
  if (r.importo === null) return r.chiave === 'noleggio' ? 'Il listino non ha un prezzo: scrivilo tu' : 'Il listino non ha un prezzo: scrivilo tu (0 = compresi)';
  if (r.chiave === 'noleggio') return pezzi(r.dettaglio, 'dal listino');
  if (r.chiave === 'giovane') return pezzi('In automatico', r.dettaglio);
  return pezzi('Scelto dal cliente', maiuscola(r.dettaglio));
}

export function vociIniziali(p, giorni, opzioni) {
  const inviate = p?.preventivo?.voci;
  if (Array.isArray(inviate) && inviate.length > 0) {
    return inviate.map((v) => ({
      id: nuovoId(), tipo: v.importo < 0 ? 'sconto' : 'voce', nome: v.nome, sotto: 'Dal preventivo già inviato',
      testo: testoImporto(Math.abs(v.importo)), togli: true, fissa: true,
    }));
  }
  return contoRichiesta(p, giorni, opzioni).righe.map((r) => ({
    id: nuovoId(), tipo: 'voce', chiave: r.chiave, nome: nomeVoce(r, p, giorni), sotto: sottoVoce(r),
    testo: testoImporto(r.importo), togli: false,
  }));
}

// { voci: quelle da mandare, totale, manca: la prima cosa da sistemare o null }.
export function riepilogoVoci(voci) {
  const pronte = [];
  let manca = null;
  voci.forEach((v) => {
    const nome = v.nome.trim();
    const importo = leggiPrezzo(v.testo);
    const vuota = v.togli && v.testo.trim() === '' && (v.tipo === 'sconto' || !nome);
    if (vuota) return; // riga aggiunta e lasciata in bianco: non conta
    if (!nome) { manca = manca || 'Scrivi il nome della voce che hai aggiunto'; return; }
    if (importo === null) { manca = manca || `Manca il prezzo: ${nome}`; return; }
    pronte.push(v.tipo === 'sconto' ? { nome, importo: -importo, sconto: true } : { nome, importo });
  });
  const totale = pronte.reduce((s, v) => s + Math.round(v.importo * 100), 0) / 100;
  if (!manca && totale < 1) manca = 'Per pagare online il totale deve essere di almeno 1 €';
  return { voci: pronte, totale, manca };
}

// Cauzione, franchigie e prezzo dei km in piu': quello che il cliente legge a
// parte. Stessa regola del server.
export function fuoriDalTotale(p) {
  const righe = [
    ['cauzione', 'Cauzione da lasciare al ritiro'],
    ['danni', "Danni all'auto: paghi al massimo"],
    ['furto', 'Furto: paghi al massimo'],
  ].filter(([chiave]) => typeof p?.protezione?.[chiave] === 'number')
    .map(([chiave, nome]) => ({ nome, importo: p.protezione[chiave] }));
  const oltre = Number(p?.chilometri?.kmInclusi);
  const alKm = Number(p?.chilometri?.euroKmInPiu);
  if (oltre > 0 && alKm > 0) righe.push({ nome: `Ogni km oltre ${oltre}`, importo: alKm });
  return righe;
}
