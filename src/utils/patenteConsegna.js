// Patente alla consegna: i dati che valgono (numero, scadenza, data di rilascio).
// Di norma sono quelli della prenotazione e della scheda del cliente; se lo staff
// preme «Inserisci i nuovi dati» (patente rinnovata o dati sbagliati) valgono
// quelli scritti nella consegna, e alla conferma sostituiscono quelli del cliente.
// Mockup: formiarent-documenti/mockup/gestionale-correggi-cliente-e-patente.html
const maiuscolo = (t) => String(t || '').trim().toUpperCase();

export const correzionePatenteAttiva = (documenti) => documenti?.correzionePatente === true;

// { patente, scadenzaPatente, rilascioPatente, correzione }
export function patenteConsegna({ prenotazione, cliente, documenti }) {
  const d = documenti || {};
  if (correzionePatenteAttiva(d)) {
    return {
      patente: maiuscolo(d.patente),
      scadenzaPatente: d.scadenzaPatente || '',
      rilascioPatente: d.rilascioPatente || '',
      correzione: true,
    };
  }
  return {
    patente: prenotazione?.patente || cliente?.patente || maiuscolo(d.patente),
    scadenzaPatente: cliente?.scadenzaPatente || d.scadenzaPatente || '',
    rilascioPatente: prenotazione?.rilascioPatente || cliente?.rilascioPatente || d.rilascioPatente || '',
    correzione: false,
  };
}

// Le parti da mettere nei documenti della consegna quando si preme «Inserisci i nuovi dati»:
// partono dai dati di adesso, cosi' si cambia solo quello che serve.
export function avviaCorrezionePatente({ prenotazione, cliente, documenti }) {
  const { patente, scadenzaPatente, rilascioPatente } = patenteConsegna({ prenotazione, cliente, documenti: { ...documenti, correzionePatente: false } });
  return { ...documenti, patente, scadenzaPatente, rilascioPatente, correzionePatente: true };
}

// Torna ai dati di prima: via la correzione e i tre campi scritti.
export function annullaCorrezionePatente(documenti) {
  const { correzionePatente, patente, scadenzaPatente, rilascioPatente, ...resto } = documenti || {};
  return resto;
}

// Quali campi della patente cambiare nella scheda del cliente quando la correzione e' attiva:
// solo quelli scritti e diversi da quelli salvati.
export function campiPatenteDaCorreggere(cliente, nuovi) {
  const campi = {};
  ['patente', 'scadenzaPatente', 'rilascioPatente'].forEach((campo) => {
    if (nuovi?.[campo] && nuovi[campo] !== cliente?.[campo]) campi[campo] = nuovi[campo];
  });
  return campi;
}
