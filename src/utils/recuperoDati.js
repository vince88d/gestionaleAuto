// Recupero dei dati dalla versione precedente del gestionale, che salvava tutto
// in file sul computer (veicoli.json, prenotazioni.json, clienti.json, foto in
// images/, contratti PDF, conferme OTP). Funzioni pure, testate: qui si decide
// COSA recuperare e si elencano i problemi, senza leggere o scrivere nulla.

import { normalizzaTarga } from './validaVeicolo';
import { clienteDaPrenotazione } from './validaCliente';

export const SEGNO_RECUPERO = 'versione-precedente';

const STATI_NOTI = ['attiva', 'completata', 'annullata'];
const DATA_ISO = /^\d{4}-\d{2}-\d{2}/;

const normalizzaCf = (valore) => String(valore || '').trim().toUpperCase();

// ---------- Riferimenti a file ----------

// Che cosa c'e' in una stringa dei vecchi dati:
// - 'file': percorso di un file del vecchio computer (file://C:\...\images\x.jpg,
//   file:///Users/.../images/x.jpg, C:\...\x.pdf);
// - 'incorporata': foto dentro il dato (data:image/...;base64);
// - 'temporanea': blob:, valida solo mentre il vecchio programma era aperto,
//   irrecuperabile;
// - 'online': gia' un indirizzo web.
export function tipoRiferimento(valore) {
  if (typeof valore !== 'string') return null;
  const v = valore.trim();
  if (/^file:/i.test(v) || /^[A-Za-z]:[\\/]/.test(v)) return 'file';
  if (/^data:[a-z]+\/[\w.+-]+;base64,/i.test(v)) return 'incorporata';
  if (/^blob:/i.test(v)) return 'temporanea';
  if (/^https?:\/\//i.test(v)) return 'online';
  return null;
}

// Nome del file (e cartella che lo contiene) da un percorso del vecchio
// computer, con barre di Windows o Mac anche mescolate.
export function nomeFileDaPercorso(percorso) {
  let p = String(percorso || '').trim().replace(/^file:\/*/i, '');
  try { p = decodeURIComponent(p); } catch { /* percorso con % non codificati: lo si usa com'e' */ }
  const parti = p.split(/[\\/]+/).filter(Boolean);
  const nome = parti[parti.length - 1] || '';
  const cartella = parti.length > 1 ? parti[parti.length - 2] : '';
  return { nome, cartella };
}

// Solo gli oggetti semplici si esplorano: le date di Firebase (Timestamp)
// vanno lasciate come sono.
const eOggettoSemplice = (valore) => {
  if (!valore || typeof valore !== 'object') return false;
  const proto = Object.getPrototypeOf(valore);
  return proto === null || Object.getPrototypeOf(proto) === null;
};

// Tutti i riferimenti a file dentro un dato (anche annidati), con il percorso
// del campo, per il resoconto e per sostituirli dopo il caricamento.
export function raccogliRiferimenti(valore, campo = '') {
  const tipo = tipoRiferimento(valore);
  if (tipo && tipo !== 'online') return [{ campo, tipo, valore }];
  if (Array.isArray(valore)) return valore.flatMap((v, i) => raccogliRiferimenti(v, `${campo}[${i}]`));
  if (eOggettoSemplice(valore)) {
    return Object.entries(valore).flatMap(([k, v]) => raccogliRiferimenti(v, campo ? `${campo}.${k}` : k));
  }
  return [];
}

// Sostituisce ogni riferimento con quello indicato da `nuovo(valore)`; se
// `nuovo` restituisce undefined il valore resta com'e'.
export function sostituisciRiferimenti(valore, nuovo) {
  const tipo = tipoRiferimento(valore);
  if (tipo && tipo !== 'online') {
    const sostituto = nuovo(valore, tipo);
    return sostituto === undefined ? valore : sostituto;
  }
  if (Array.isArray(valore)) return valore.map((v) => sostituisciRiferimenti(v, nuovo));
  if (eOggettoSemplice(valore)) {
    return Object.fromEntries(Object.entries(valore).map(([k, v]) => [k, sostituisciRiferimenti(v, nuovo)]));
  }
  return valore;
}

// ---------- Veicoli ----------

const numeroOTesto = (valore) => {
  if (valore === '' || valore === null || valore === undefined) return '';
  const n = Number(String(valore).replace(',', '.'));
  return Number.isFinite(n) ? n : valore;
};

// Un danno della vecchia versione poteva essere solo il percorso della foto:
// diventa un danno come quelli di oggi (descrizione vuota, non da riparare).
function preparaDanno(danno) {
  if (typeof danno === 'string') return { descrizione: '', immagine: danno, daRiparare: false };
  return danno;
}

export function preparaVeicolo(vecchio, indice) {
  const veicolo = { ...vecchio };
  veicolo.id = String(vecchio.id || '').trim() || `recupero-veicolo-${indice + 1}`;
  veicolo.targa = normalizzaTarga(vecchio.targa);
  ['anno', 'km', 'porte', 'prezzo'].forEach((campo) => {
    if (campo in veicolo) veicolo[campo] = numeroOTesto(veicolo[campo]);
  });
  if (Array.isArray(vecchio.danni)) veicolo.danni = vecchio.danni.map(preparaDanno);
  veicolo.scadenze = { assicurazione: '', bollo: '', revisione: '', ...(vecchio.scadenze || {}) };
  // Le prenotazioni stanno nella loro collezione: la vecchia copia sul veicolo
  // non serve (e si disallineerebbe).
  delete veicolo.prenotazioni;
  return veicolo;
}

// ---------- Prenotazioni ----------

export function preparaPrenotazione(vecchia, indice) {
  const prenotazione = { ...vecchia };
  prenotazione.id = String(vecchia.id || '').trim() || `recupero-prenotazione-${indice + 1}`;
  prenotazione.targa = normalizzaTarga(vecchia.targa);
  prenotazione.codiceFiscale = normalizzaCf(vecchia.codiceFiscale);
  prenotazione.status = vecchia.status || 'attiva';
  // fotoDanni: null o assente non servono; una sola foto diventa un elenco.
  if (prenotazione.fotoDanni === null || prenotazione.fotoDanni === undefined) delete prenotazione.fotoDanni;
  else if (typeof prenotazione.fotoDanni === 'string') prenotazione.fotoDanni = [prenotazione.fotoDanni];
  return prenotazione;
}

// Conferma OTP della vecchia versione collegata alla prenotazione con stessa
// targa, data di inizio e codice fiscale.
export function collegaConfermeOtp(prenotazioni, conferme = []) {
  const usate = new Set();
  const collegate = prenotazioni.map((p) => {
    const i = conferme.findIndex((o, idx) => !usate.has(idx)
      && normalizzaTarga(o.targa) === p.targa
      && o.dataInizio === p.dataInizio
      && (!o.codiceFiscale || normalizzaCf(o.codiceFiscale) === p.codiceFiscale));
    if (i === -1) return p;
    usate.add(i);
    const o = conferme[i];
    return { ...p, confermaOtp: { confermatoIl: o.confermatoIl || '', ip: o.ip || '', email: o.email || '' } };
  });
  return { prenotazioni: collegate, nonCollegate: conferme.filter((_, i) => !usate.has(i)) };
}

// ---------- Clienti ----------

// Campi vuoti del primo riempiti con quelli del secondo.
function completa(a, b) {
  const unito = { ...a };
  Object.entries(b).forEach(([k, v]) => {
    if ((unito[k] === undefined || unito[k] === '' || unito[k] === null) && v !== undefined) unito[k] = v;
  });
  return unito;
}

// Clienti da clienti.json piu' quelli che compaiono solo nelle prenotazioni
// (la vecchia versione non li salvava sempre in anagrafica). Una persona = un
// codice fiscale (id del documento, come nel gestionale di oggi). Per i dati
// ricavati dalle prenotazioni vince la piu' recente.
export function preparaClienti(vecchiClienti = [], prenotazioni = []) {
  const perCf = new Map();
  const senzaCf = [];

  vecchiClienti.forEach((c) => {
    const cf = normalizzaCf(c.codiceFiscale);
    if (!cf) { senzaCf.push(c); return; }
    const pulito = { ...c, codiceFiscale: cf };
    delete pulito.id;
    perCf.set(cf, perCf.has(cf) ? completa(perCf.get(cf), pulito) : pulito);
  });
  const daAnagrafica = new Set(perCf.keys());

  [...prenotazioni]
    .filter((p) => p.codiceFiscale)
    .sort((a, b) => String(b.dataInizio || '').localeCompare(String(a.dataInizio || '')))
    .forEach((p) => {
      const ricavato = { ...clienteDaPrenotazione(p), documento: p.documento || '' };
      const cf = ricavato.codiceFiscale;
      perCf.set(cf, perCf.has(cf) ? completa(perCf.get(cf), ricavato) : ricavato);
    });

  const clienti = [...perCf.entries()].map(([cf, c]) => ({
    ...c,
    id: cf,
    ricavatoDaPrenotazioni: !daAnagrafica.has(cf),
  }));
  const doppi = vecchiClienti.length - senzaCf.length - daAnagrafica.size;
  return { clienti, senzaCf, doppi };
}

// ---------- Cio' che c'e' gia' ----------

const comeDocumenti = (elenco = []) => elenco.map((x) => (typeof x === 'string' ? { id: x } : x));

// Documenti gia' su Firebase che corrispondono (stesso id) ai vecchi dati.
export function giaSuFirebase(vecchi, esistenti) {
  const ids = new Set(vecchi.map((d) => d.id));
  return comeDocumenti(esistenti).filter((d) => ids.has(d.id));
}

// Campi di un documento gia' presente in cui un vecchio percorso si puo' ora
// sostituire con la foto caricata. Tutto il resto non viene toccato.
export function campiDaCompletare(documento, indirizzi) {
  const campi = {};
  Object.entries(documento).forEach(([campo, valore]) => {
    let cambiato = false;
    const nuovo = sostituisciRiferimenti(valore, (v) => {
      if (indirizzi.has(v)) cambiato = true;
      return indirizzi.get(v);
    });
    if (cambiato) campi[campo] = nuovo;
  });
  return campi;
}

// ---------- Analisi ----------

const dataValida = (valore) => typeof valore === 'string' && DATA_ISO.test(valore)
  && !Number.isNaN(new Date(valore.slice(0, 10)).getTime());

// Legge i vecchi dati (gia' caricati dai file) e prepara tutto quello che
// verrebbe recuperato, piu' il resoconto con conteggi e problemi.
// `esistenti`: cio' che c'e' gia' su Firebase ({ veicoli, prenotazioni,
// clienti: documenti con id (o solo l'id), archivio: [id] }).
// `fileDisponibili`: { immagini: ['1749.jpg'], contratti: [{ nome, cartella }] }.
export function analizzaRecupero({
  veicoli = [], prenotazioni = [], clienti = [], conferme = [], erroriLettura = [],
}, esistenti = {}, fileDisponibili = {}) {
  const problemi = [];
  const aggiungi = (gravita, messaggio, dettagli = []) => problemi.push({ gravita, messaggio, dettagli });

  erroriLettura.forEach((e) => aggiungi('grave', `Non riesco a leggere ${e.file}: ${e.errore}`));

  // Veicoli
  const veicoliPronti = veicoli.map(preparaVeicolo);
  const perTarga = new Map();
  veicoliPronti.forEach((v) => {
    if (!v.targa) return;
    perTarga.set(v.targa, [...(perTarga.get(v.targa) || []), v]);
  });
  const senzaTarga = veicoliPronti.filter((v) => !v.targa);
  if (senzaTarga.length) {
    aggiungi('attenzione', `${senzaTarga.length} veicoli senza targa: verranno importati, ma nessuna prenotazione potrà collegarsi a loro.`,
      senzaTarga.map((v) => `${v.marca || ''} ${v.modello || ''}`.trim() || v.id));
  }
  const targheDoppie = [...perTarga.entries()].filter(([, lista]) => lista.length > 1);
  if (targheDoppie.length) {
    aggiungi('attenzione', 'Targhe presenti su più veicoli: dopo l\'importazione tienine uno solo per targa.',
      targheDoppie.map(([t, lista]) => `${t} (${lista.length} veicoli)`));
  }

  const veicoliEsistenti = comeDocumenti(esistenti.veicoli);
  const idVeicoliEsistenti = new Set(veicoliEsistenti.map((v) => v.id));
  const targaEsistente = new Map(veicoliEsistenti.map((v) => [normalizzaTarga(v.targa), v.id]));
  const targheInConflitto = veicoliPronti.filter((v) => v.targa && !idVeicoliEsistenti.has(v.id)
    && targaEsistente.has(v.targa) && targaEsistente.get(v.targa) !== v.id);
  if (targheInConflitto.length) {
    aggiungi('attenzione', 'Veicoli con una targa già usata da un altro veicolo del gestionale: non vengono aggiunti.',
      targheInConflitto.map((v) => v.targa));
  }

  // Prenotazioni
  const { prenotazioni: prenotazioniPronte, nonCollegate } = collegaConfermeOtp(prenotazioni.map(preparaPrenotazione), conferme);
  const targheFlotta = new Set([...perTarga.keys(), ...targaEsistente.keys()]);
  const senzaVeicolo = prenotazioniPronte.filter((p) => p.targa && !targheFlotta.has(p.targa));
  if (senzaVeicolo.length) {
    aggiungi('info', `${senzaVeicolo.length} prenotazioni di veicoli che non ci sono più (eliminati o con targa cambiata): verranno importate come storico.`,
      [...new Set(senzaVeicolo.map((p) => p.targa))]);
  }
  const dateSbagliate = prenotazioniPronte.filter((p) => !dataValida(p.dataInizio) || !dataValida(p.dataFine)
    || String(p.dataFine).slice(0, 10) < String(p.dataInizio).slice(0, 10));
  if (dateSbagliate.length) {
    aggiungi('attenzione', `${dateSbagliate.length} prenotazioni con date mancanti o non valide: controllale dopo l’importazione.`,
      dateSbagliate.map((p) => `${p.targa || '?'} ${p.dataInizio || '?'} → ${p.dataFine || '?'}`));
  }
  const statiStrani = prenotazioniPronte.filter((p) => !STATI_NOTI.includes(p.status));
  if (statiStrani.length) {
    aggiungi('attenzione', `${statiStrani.length} prenotazioni con uno stato sconosciuto.`,
      [...new Set(statiStrani.map((p) => p.status))]);
  }
  const prenotazioniSenzaCf = prenotazioniPronte.filter((p) => !p.codiceFiscale);
  if (prenotazioniSenzaCf.length) {
    aggiungi('info', `${prenotazioniSenzaCf.length} prenotazioni senza codice fiscale: il cliente non potrà essere aggiunto in anagrafica.`);
  }
  if (nonCollegate.length) {
    aggiungi('info', `${nonCollegate.length} conferme OTP di prenotazioni che non ci sono più: restano solo tra i vecchi dati.`);
  }

  // Clienti
  const { clienti: clientiPronti, senzaCf, doppi } = preparaClienti(clienti, prenotazioniPronte);
  if (senzaCf.length) {
    aggiungi('attenzione', `${senzaCf.length} clienti senza codice fiscale: non verranno importati (restano solo tra i vecchi dati).`,
      senzaCf.map((c) => `${c.nome || ''} ${c.cognome || ''}`.trim() || '(senza nome)'));
  }
  if (doppi > 0) aggiungi('info', `${doppi} clienti registrati due volte con lo stesso codice fiscale: verranno uniti.`);

  // File
  const immaginiDisponibili = new Set(fileDisponibili.immagini || []);
  const riferimenti = [
    ...veicoliPronti.flatMap((v) => raccogliRiferimenti(v).map((r) => ({ ...r, dove: `veicolo ${v.targa || v.id}` }))),
    ...prenotazioniPronte.flatMap((p) => raccogliRiferimenti(p).map((r) => ({ ...r, dove: `prenotazione ${p.targa || ''} ${p.dataInizio || ''}`.trim() }))),
    ...clientiPronti.flatMap((c) => raccogliRiferimenti(c).map((r) => ({ ...r, dove: `cliente ${c.id}` }))),
  ];
  const fileTrovati = new Set();
  const fileMancanti = [];
  const eDisponibile = (nome) => immaginiDisponibili.has(nome)
    || (fileDisponibili.contratti || []).some((c) => c.nome === nome);
  riferimenti.filter((r) => r.tipo === 'file').forEach((r) => {
    const { nome } = nomeFileDaPercorso(r.valore);
    if (eDisponibile(nome)) fileTrovati.add(nome);
  });

  // Cio' che c'e' gia' su Firebase: i dati non si toccano, ma si completano le
  // foto rimaste col vecchio percorso (importate prima senza foto, o non
  // caricate per un errore di rete).
  const giaPresenti = {
    veicoli: giaSuFirebase(veicoliPronti, esistenti.veicoli),
    prenotazioni: giaSuFirebase(prenotazioniPronte, esistenti.prenotazioni),
    clienti: giaSuFirebase(clientiPronti, esistenti.clienti),
  };
  const idPresenti = (nome) => new Set(giaPresenti[nome].map((d) => d.id));
  const idPrenotazioniEsistenti = idPresenti('prenotazioni');
  const idClientiEsistenti = idPresenti('clienti');
  const veicoliDaScrivere = veicoliPronti.filter((v) => !targheInConflitto.includes(v));
  const nuovi = {
    veicoli: veicoliDaScrivere.filter((v) => !idVeicoliEsistenti.has(v.id)),
    prenotazioni: prenotazioniPronte.filter((p) => !idPrenotazioniEsistenti.has(p.id)),
    clienti: clientiPronti.filter((cl) => !idClientiEsistenti.has(cl.id)),
  };

  // Mancano solo le foto che servirebbero davvero: dei dati nuovi, o di quelli
  // gia' presenti che hanno ancora il vecchio percorso.
  [...nuovi.veicoli, ...nuovi.prenotazioni, ...nuovi.clienti,
    ...giaPresenti.veicoli, ...giaPresenti.prenotazioni, ...giaPresenti.clienti]
    .flatMap((d) => raccogliRiferimenti(d).map((r) => ({ ...r, dove: d.targa || d.id })))
    .filter((r) => r.tipo === 'file')
    .forEach((r) => {
      const { nome } = nomeFileDaPercorso(r.valore);
      if (!eDisponibile(nome)) fileMancanti.push(`${nome} (${r.dove})`);
    });
  const temporanee = riferimenti.filter((r) => r.tipo === 'temporanea');
  if (fileMancanti.length) {
    aggiungi('attenzione', `${fileMancanti.length} foto o documenti non trovati: si possono aggiungere dopo, importando la cartella completa.`, fileMancanti);
  }
  if (temporanee.length) {
    aggiungi('info', `${temporanee.length} foto erano solo temporanee nel vecchio programma e non si possono recuperare.`,
      temporanee.map((r) => r.dove));
  }
  const contrattiCollegati = new Set([...fileTrovati].filter((n) => (fileDisponibili.contratti || []).some((c) => c.nome === n)));
  const contrattiArchivio = (fileDisponibili.contratti || []).filter((c) => !contrattiCollegati.has(c.nome));
  const giaInArchivio = new Set(esistenti.archivio || []);
  const contrattiArchivioNuovi = contrattiArchivio.filter((c) => !giaInArchivio.has(idArchivioContratto(c.nome)));

  // Cio' che c'era gia' ma sta nel Cestino: va detto, o sembra sparito.
  const nelCestino = {
    veicoli: giaPresenti.veicoli.filter((v) => v.eliminato).length
      + targheInConflitto.filter((v) => veicoliEsistenti.some((e) => e.eliminato && normalizzaTarga(e.targa) === v.targa)).length,
    prenotazioni: giaPresenti.prenotazioni.filter((p) => p.eliminato).length,
    clienti: giaPresenti.clienti.filter((c) => c.eliminato).length,
  };
  const conta = (lista, daScrivere) => ({
    totale: lista.length, nuovi: daScrivere.length, giaPresenti: lista.length - daScrivere.length,
  });
  // Foto e file da caricare: dei dati nuovi e di quelli da completare.
  const filePiano = pianificaFile({
    veicoli: [...nuovi.veicoli, ...giaPresenti.veicoli],
    prenotazioni: [...nuovi.prenotazioni, ...giaPresenti.prenotazioni],
    clienti: [...nuovi.clienti, ...giaPresenti.clienti],
  }, fileDisponibili);

  return {
    dati: {
      veicoli: veicoliDaScrivere,
      prenotazioni: prenotazioniPronte,
      clienti: clientiPronti,
      contrattiArchivio,
    },
    nelCestino,
    veicoliStessaTarga: targheInConflitto.length,
    // Per ricalcolare foto e avvisi quando si sceglie cosa importare.
    nuovi,
    conFile: {
      veicoli: [...nuovi.veicoli, ...giaPresenti.veicoli],
      prenotazioni: [...nuovi.prenotazioni, ...giaPresenti.prenotazioni],
      clienti: [...nuovi.clienti, ...giaPresenti.clienti],
    },
    conteggi: {
      veicoli: conta(veicoliPronti, nuovi.veicoli),
      prenotazioni: conta(prenotazioniPronte, nuovi.prenotazioni),
      clienti: conta(clientiPronti, nuovi.clienti),
      clientiRicavati: clientiPronti.filter((c) => c.ricavatoDaPrenotazioni).length,
      confermeOtpCollegate: prenotazioniPronte.filter((p) => p.confermaOtp).length,
      fileDaCaricare: filePiano.length,
      fileMancanti: fileMancanti.length,
      immaginiNonUsate: Math.max(0, immaginiDisponibili.size - [...fileTrovati].filter((n) => immaginiDisponibili.has(n)).length),
      contrattiArchivio: contrattiArchivioNuovi.length,
      contrattiGiaInArchivio: contrattiArchivio.length - contrattiArchivioNuovi.length,
    },
    problemi,
  };
}

// ---------- Scelta di cosa importare ----------

export const TUTTO_SCELTO = {
  veicoli: true, prenotazioni: true, clienti: true, foto: true, contratti: true,
};

const NOMI_SCELTA = {
  veicoli: 'veicoli', prenotazioni: 'prenotazioni', clienti: 'clienti', foto: 'foto e allegati', contratti: 'contratti PDF',
};

export const nonScelti = (scelta) => Object.keys(NOMI_SCELTA).filter((k) => !scelta[k]).map((k) => NOMI_SCELTA[k]);

// Restringe l'analisi e i file letti a quello che e' stato scelto: la schermata
// e l'importazione usano lo stesso risultato, cosi' i numeri coincidono. Cio'
// che non e' scelto non si scrive e non si completa; si puo' importare dopo.
// Le foto incorporate nei dati (data:) viaggiano sempre con la loro voce.
export function applicaScelta(analisi, letti, scelta) {
  const solo = (nome, elenco) => (scelta[nome] ? elenco : []);
  const tutti = { immagini: letti.immagini, contratti: letti.contratti };
  const disponibili = scelta.foto ? tutti : { immagini: [], contratti: [] };
  const conFile = {
    veicoli: solo('veicoli', analisi.conFile.veicoli),
    prenotazioni: solo('prenotazioni', analisi.conFile.prenotazioni),
    clienti: solo('clienti', analisi.conFile.clienti),
  };
  const targheEscluse = new Set(scelta.veicoli ? [] : analisi.nuovi.veicoli.map((v) => v.targa).filter(Boolean));
  const nelCestino = {
    veicoli: scelta.veicoli ? analisi.nelCestino.veicoli : 0,
    prenotazioni: scelta.prenotazioni ? analisi.nelCestino.prenotazioni : 0,
    clienti: scelta.clienti ? analisi.nelCestino.clienti : 0,
  };
  const file = pianificaFile(conFile, disponibili).length;
  const nuovi = ['veicoli', 'prenotazioni', 'clienti'].reduce((n, k) => n + solo(k, analisi.nuovi[k]).length, 0);
  return {
    letti: { ...letti, ...disponibili },
    analisi: {
      ...analisi,
      nelCestino,
      veicoliStessaTarga: scelta.veicoli ? analisi.veicoliStessaTarga : 0,
      dati: {
        veicoli: solo('veicoli', analisi.dati.veicoli),
        prenotazioni: solo('prenotazioni', analisi.dati.prenotazioni),
        clienti: solo('clienti', analisi.dati.clienti),
        contrattiArchivio: solo('contratti', analisi.dati.contrattiArchivio),
      },
    },
    // Foto che entrerebbero con le voci scelte (anche se le foto sono tolte).
    foto: pianificaFile(conFile, tutti).length,
    // Prenotazioni nuove di auto che non entrano perche' si sono tolti i veicoli.
    senzaAuto: solo('prenotazioni', analisi.nuovi.prenotazioni).filter((p) => targheEscluse.has(p.targa)).length,
    vuota: !nuovi && !file && !(scelta.contratti && analisi.conteggi.contrattiArchivio),
  };
}

// Resoconto leggibile, da salvare in un file di testo.
export function testoResoconto({ conteggi, problemi }, { cartella = '', data = new Date() } = {}) {
  const c = conteggi;
  const righe = [
    'RESOCONTO RECUPERO DATI DALLA VERSIONE PRECEDENTE',
    `Data: ${data.toLocaleString('it-IT')}`,
    cartella ? `Cartella: ${cartella}` : null,
    '',
    `Veicoli:      ${c.veicoli.totale} (nuovi ${c.veicoli.nuovi}, gia' presenti ${c.veicoli.giaPresenti})`,
    `Prenotazioni: ${c.prenotazioni.totale} (nuove ${c.prenotazioni.nuovi}, gia' presenti ${c.prenotazioni.giaPresenti})`,
    `Clienti:      ${c.clienti.totale} (nuovi ${c.clienti.nuovi}, gia' presenti ${c.clienti.giaPresenti}; ricavati dalle prenotazioni ${c.clientiRicavati})`,
    `Conferme OTP collegate alle prenotazioni: ${c.confermeOtpCollegate}`,
    `Foto e documenti da caricare online: ${c.fileDaCaricare} (mancanti ${c.fileMancanti})`,
    `Contratti PDF per l'archivio: ${c.contrattiArchivio} (gia' in archivio ${c.contrattiGiaInArchivio || 0})`,
    `Immagini non usate (restano solo nella copia di sicurezza): ${c.immaginiNonUsate}`,
    '',
    problemi.length ? 'DA CONTROLLARE:' : 'Nessun problema trovato.',
    ...problemi.flatMap((p) => [
      `- [${p.gravita.toUpperCase()}] ${p.messaggio}`,
      ...p.dettagli.map((d) => `    · ${d}`),
    ]),
  ];
  return righe.filter((r) => r !== null).join('\n');
}

// ---------- Piano del recupero (Passo 2) ----------

// Impronta breve e stabile di un testo (FNV-1a), per dare un nome fisso alle
// foto incorporate nei dati.
export function impronta(testo) {
  let h = 0x811c9dc5;
  for (let i = 0; i < testo.length; i += 1) {
    h ^= testo.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const nomePulito = (nome) => String(nome).replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80);

// Nome fisso su Storage per un file recuperato (ripetendo il recupero lo
// stesso file finisce nello stesso posto, niente doppioni).
export function nomeStorageRecupero(nomeFile, estensione = 'webp') {
  return `recupero-${nomePulito(nomeFile)}.${estensione}`;
}

// Id fisso del documento d'archivio di un contratto recuperato.
export function idArchivioContratto(nomeFile) {
  return `recupero-${nomePulito(nomeFile)}`;
}

// Elenco dei file da caricare per i dati che verranno scritti: uno per ogni
// riferimento diverso. La foto principale di un veicolo va in veicoli/ (la
// mostra anche il sito), i PDF in contratti/, le altre foto in danni/ (solo
// staff). I file che non ci sono nella cartella non si caricano.
export function pianificaFile({ veicoli = [], prenotazioni = [], clienti = [] }, fileDisponibili = {}) {
  const immagini = new Set(fileDisponibili.immagini || []);
  const contratti = new Map((fileDisponibili.contratti || []).map((c) => [c.nome, c]));
  const piano = new Map();

  const aggiungi = (valore, tipo, fotoVeicolo) => {
    if (tipo === 'file') {
      const { nome } = nomeFileDaPercorso(valore);
      const pdf = /\.pdf$/i.test(nome);
      let sottocartella = null;
      if (pdf && contratti.has(nome)) sottocartella = contratti.get(nome).cartella;
      else if (!pdf && immagini.has(nome)) sottocartella = 'images';
      if (sottocartella === null) return; // mancante: resta il vecchio percorso (segnalato nell'analisi)
      const destinazione = pdf ? 'contratti' : (fotoVeicolo ? 'veicoli' : 'danni');
      const esistente = piano.get(valore);
      if (esistente && esistente.destinazione === 'veicoli') return;
      piano.set(valore, {
        valore, tipo, nome, sottocartella, destinazione,
        nomeStorage: nomeStorageRecupero(nome, pdf ? 'pdf' : 'webp'),
      });
    } else if (tipo === 'incorporata' && !piano.has(valore)) {
      piano.set(valore, {
        valore, tipo, destinazione: fotoVeicolo ? 'veicoli' : 'danni', nomeStorage: `recupero-incorporata-${impronta(valore)}.webp`,
      });
    }
  };

  veicoli.forEach((v) => raccogliRiferimenti(v).forEach((r) => aggiungi(r.valore, r.tipo, r.campo === 'immagine')));
  [...prenotazioni, ...clienti].forEach((d) => raccogliRiferimenti(d).forEach((r) => aggiungi(r.valore, r.tipo, false)));
  return [...piano.values()];
}

// Dati pronti da scrivere: i riferimenti caricati diventano indirizzi web,
// le foto temporanee (blob:, irrecuperabili) vengono tolte, i file mancanti
// restano col vecchio percorso. Ogni documento riceve il segno del recupero.
export function applicaIndirizzi(documento, indirizzi, recuperatoIl) {
  const aggiornato = sostituisciRiferimenti(documento, (valore, tipo) => {
    if (indirizzi.has(valore)) return indirizzi.get(valore);
    if (tipo === 'temporanea') return '';
    return undefined;
  });
  const { ricavatoDaPrenotazioni, ...resto } = aggiornato;
  return {
    ...resto,
    recupero: {
      da: SEGNO_RECUPERO,
      il: recuperatoIl,
      ...(ricavatoDaPrenotazioni ? { ricavatoDaPrenotazioni: true } : {}),
    },
  };
}

export const erroriEsito = (esito) => ['veicoli', 'clienti', 'prenotazioni', 'file', 'archivio']
  .flatMap((chiave) => esito[chiave].errori);

// Resoconto finale del recupero, da salvare in un file di testo.
export function testoEsitoRecupero(esito, { data = new Date() } = {}) {
  const riga = (nome, e) => `${nome.padEnd(13)} scritti ${e.scritti}, gia' presenti ${e.giaPresenti}, errori ${e.errori.length}`;
  const errori = erroriEsito(esito);
  return [
    'ESITO RECUPERO DATI DALLA VERSIONE PRECEDENTE',
    `Data: ${data.toLocaleString('it-IT')}`,
    ...(esito.nonScelti?.length ? [`Non scelti (non importati): ${esito.nonScelti.join(', ')}`] : []),
    '',
    riga('Veicoli:', esito.veicoli),
    riga('Clienti:', esito.clienti),
    riga('Prenotazioni:', esito.prenotazioni),
    `Foto e contratti caricati: ${esito.file.caricati} (errori ${esito.file.errori.length})`,
    `Contratti nell'archivio documenti: ${esito.archivio.scritti} (gia' presenti ${esito.archivio.giaPresenti})`,
    `Dati gia' presenti a cui sono state aggiunte le foto: ${esito.completati || 0}`,
    '',
    errori.length ? 'ERRORI:' : 'Nessun errore.',
    ...errori.map((e) => `- ${e}`),
  ].join('\n');
}
