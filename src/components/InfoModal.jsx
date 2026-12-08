import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import Modal from 'react-modal';
import './InfoModal.css';
import './RichiesteSito.css';
import './DettagliPrenotazione.css';
import {
  Ban, CalendarArrowDown, CalendarArrowUp, Car, CarFront, Check, ClipboardCheck, Copy, Download, FileText, Globe, Image as Foto,
  KeyRound, LockKeyhole, LogIn, Mail, Pencil, Printer, ReceiptEuro, TriangleAlert, User, Wallet, X,
} from 'lucide-react';
import '../styles/Prenotazione.css';
import { dataEOra, formattaData } from '../utils/scadenze';
import { descrizioneChilometri } from '../utils/chilometri';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { isPagataOnline } from '../utils/pagamentoOnline';
import { eConsegnata, prossimoPasso } from '../utils/regolePrenotazione';
import { daAssegnare } from '../utils/assegnazioneVeicolo';
import { prezzoPrenotazione } from '../utils/dashboard';
import { salvaPdfConsegna, stampaPdfConsegna } from '../utils/pdfConsegna';
import { toast } from 'react-toastify';
import DotazioneConsegnata from './DotazioneConsegnata';
import { riassuntoDotazione } from '../utils/dotazione';
import RegistroNeopatentati from './RegistroNeopatentati';
import { salvaVerbaleRientro, stampaVerbaleRientro } from '../utils/pdfRientro';
import { bozzaEmail, testoRiepilogo } from '../utils/emailRiepilogo';
import MenuPulsante from './MenuPulsante';
import { useAzienda } from '../lib/firestoreAzienda';
import { clienteDaCompletare, riassuntoCliente } from '../utils/riassuntiPrenotazione';
import { Parte, voceConto, gruppiConto } from './DettaglioRichiesta';
import { contoPrenotazione, pagamentoPrenotazione } from '../utils/contoPrenotazione';
import { calcolaGiorniNoleggio } from '../utils/giorniNoleggio';
import { giornoMedio, telefonoLeggibile } from '../utils/richiesteSito';
import { kmPercorsi, giorniInPiu } from '../utils/rientro';
import { vistaRegistro } from '../utils/registroNeopatentati';
import { statoPatente } from '../utils/neopatentati';
import { COPERTURE, euro } from '../utils/protezioni';
import { testoSupplemento } from '../utils/etaConducenti';

const numero = (n) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('it-IT'));
const icona = (Icona, size = 18) => <Icona size={size} strokeWidth={1.75} aria-hidden="true" />;

// La cosa da fare adesso: un solo pulsante pieno in fondo alla finestra, con
// accanto una riga che dice cosa succede.
const PASSI = {
  scegli: { testo: "Scegli l'auto", Icona: Car, spiega: "Prima scegli l'auto, poi la consegni" },
  cambia: { testo: 'Cambia auto', Icona: Car, spiega: "Prima cambia l'auto, poi la consegni" },
  consegna: { testo: "Consegna l'auto", Icona: KeyRound, spiega: 'Alla consegna segni km, carburante, dotazione e firma' },
  ricevi: { testo: "Ricevi l'auto", Icona: LogIn, spiega: 'Al rientro segni km, carburante, danni e cauzione' },
};

// Il periodo come percorso: ritiro, durata, riconsegna (come nelle richieste dal sito).
function Periodo({ p, giorni, children }) {
  const lato = (Icona, nome, data, ora) => (
    <div className="ric-giorno">
      <span className="ric-et">{icona(Icona)} {nome}</span><b>{giornoMedio(data)}</b>{ora && <span>ore {ora}</span>}
    </div>
  );
  return (
    <div className="ric-quando">
      <div className="ric-periodo">
        {lato(CalendarArrowUp, 'Ritiro', p.dataInizio, p.oraInizio)}
        {giorni > 0 && <span className="ric-durata">{giorni} {giorni === 1 ? 'giorno' : 'giorni'}</span>}
        {lato(CalendarArrowDown, 'Riconsegna', p.dataFine, p.oraFine)}
      </div>
      {children}
    </div>
  );
}

// Una differenza tra consegna e rientro: icona e testo, non solo il colore.
const Diverso = ({ children }) => <span className="pd-diff">{icona(TriangleAlert)} {children}</span>;

// Cosa c'era alla consegna e cosa e' tornato, riga per riga.
function Confronto({ p }) {
  const scheda = p.schedaVeicolo || {};
  const r = p.rientro;
  const percorsi = r ? kmPercorsi(r.kmConsegna ?? scheda.kmIniziali, r.km) : null;
  const ritardo = r ? giorniInPiu({ prenotazione: p, dataRientro: r.dataRientro, oraRientro: r.oraRientro, tolleranza: p.tolleranzaMinuti }) : 0;
  const nonTornato = r ? [...(r.dotazioneNonTornata || []), ...(r.extraNonTornati || [])] : [];
  const dotazione = riassuntoDotazione(scheda);
  const chiavi = r?.chiaviConsegnate ?? dotazione.chiaviConsegnate;
  const completa = dotazione.presenti.length > 0 && dotazione.mancanti.length === 0 && !dotazione.note;
  const formula = p.chilometri?.nome ? descrizioneChilometri(p.chilometri) : null;
  const riga = (nome, prima, dopo) => (
    <tr><th scope="row">{nome}</th><td>{prima}</td>{r && <td>{dopo}</td>}</tr>
  );
  return (
    <table className="pd-confronto">
      <thead>
        <tr>
          <th><span className="pd-nascosto">Voce</span></th>
          <th scope="col">Consegna<small>{p.consegnataIl ? new Date(p.consegnataIl).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</small></th>
          {r && (
            <th scope="col">Rientro
              <small>{dataEOra(r.dataRientro, r.oraRientro)}</small>
              {ritardo > 0 && <small><Diverso>{ritardo} {ritardo === 1 ? 'giorno' : 'giorni'} in più</Diverso></small>}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {riga('Chilometri', scheda.kmIniziali ? numero(scheda.kmIniziali) : '—', r && (
          <>{numero(r.km)}<small>{[percorsi !== null ? `${numero(percorsi)} percorsi` : null, formula].filter(Boolean).join(' · ')}</small></>
        ))}
        {riga('Carburante', scheda.carburante || '—', r && (r.carburante && r.carburante !== (r.carburanteConsegna || scheda.carburante)
          ? <Diverso>{r.carburante}</Diverso> : r.carburante || '—'))}
        {chiavi ? riga('Chiavi', chiavi, r && (r.chiaviTornate < chiavi ? <Diverso>{r.chiaviTornate ?? 0}</Diverso> : r.chiaviTornate ?? '—')) : null}
        {riga('Dotazione', completa
          ? <>Completa<small>{dotazione.presenti.join(', ')}</small></>
          // Le chiavi hanno la loro riga: qui non si ripetono.
          : <DotazioneConsegnata scheda={{ ...scheda, dotazione: scheda.dotazione && { ...scheda.dotazione, chiaviConsegnate: undefined } }} />,
          nonTornato.length > 0 ? <Diverso>Manca: {nonTornato.join(', ')}</Diverso> : 'Tornata tutta')}
        {riga('Danni', scheda.danni || 'Nessuno', p.descrizioneDanno
          ? <><Diverso>{p.descrizioneDanno}</Diverso>{p.daRiparare && <small>Da riparare</small>}</>
          : 'Nessuno')}
      </tbody>
    </table>
  );
}

// Conto: le voci (con gli importi solo se tornano col prezzo), il totale,
// com'e' pagato e cio' che sta fuori dal totale.
function Conto({ p, giorni, consegnata }) {
  const conto = contoPrenotazione(p, giorni);
  const pagamento = pagamentoPrenotazione(p, consegnata, euro);
  const protezione = p.protezione;
  const coperture = protezione?.copre ? COPERTURE.filter(([k]) => protezione.copre[k]).map(([, nome]) => nome.toLowerCase()) : [];
  const righe = conto.tipo === 'preventivo'
    ? conto.righe.map((v, i) => ({ chiave: `voce-${i}`, Icona: ReceiptEuro, tipo: v.nome, valore: '', importo: v.importo }))
    : conto.righe.map((r) => voceConto(r, p));
  if (coperture.length > 0) {
    const voce = righe.find((v) => v.chiave === 'protezione');
    if (voce) voce.dettaglio = `copre anche ${coperture.join(', ')}`;
  }

  // Una riga senza nome, spiegazione ne' importo non dice niente.
  const piene = righe.filter((v) => v.importo !== null || v.valore || v.dettaglio);
  const r = p.rientro;
  const chiusa = ['completata', 'annullata', 'rifiutata', 'scaduta'].includes(p.status);
  // Prenotazione dal sito ancora aperta: si vede cosa ha scelto il cliente.
  const gruppi = p.origine === 'sito' && !r && !chiusa && conto.tipo !== 'preventivo'
    ? gruppiConto(piene) : [{ titolo: null, voci: piene }];
  const alRientro = r ? [
    ...(Array.isArray(r.addebiti) ? r.addebiti : []).map((a, i) => [`a${i}`, ReceiptEuro, `Addebito: ${a.nome}`, a.importo]),
    ...(r.cauzione ? [
      ['trattenuta', Wallet, `Cauzione trattenuta (su ${euro(r.cauzione.importo)})`, r.cauzione.trattenuta],
      ['sbloccata', Check, 'Cauzione sbloccata', r.cauzione.sbloccata],
    ] : []),
    ...(r.cauzione?.restano > 0 ? [['restano', TriangleAlert, 'Restano da pagare', r.cauzione.restano]] : []),
    ...(!r.cauzione && r.totaleAddebiti > 0 ? [['restano', TriangleAlert, 'Restano da pagare', r.restanoDaPagare]] : []),
  ] : [];
  // Prima del rientro: cauzione e franchigie, che il cliente paga solo in certi casi.
  const fuori = r || chiusa ? [] : [
    ['cauzione', Wallet, 'Cauzione da bloccare al ritiro'],
    ['danni', CarFront, "Danni all'auto: paga al massimo"],
    ['furto', LockKeyhole, 'Furto: paga al massimo'],
  ].filter(([chiave]) => typeof protezione?.[chiave] === 'number').map(([chiave, I, nome]) => [chiave, I, nome, protezione[chiave]]);
  const cauzione = consegnata && typeof p.cauzioneBloccata === 'boolean'
    ? (p.cauzioneBloccata ? 'Cauzione bloccata sulla carta alla consegna' : 'Cauzione non segnata come bloccata') : null;

  const riquadro = (titolo, elenco) => elenco.length > 0 && (
    <div className="ric-fuori">
      <p className="ric-fuori-titolo">{titolo}</p>
      <dl>{elenco.map(([chiave, I, nome, importo]) => <div key={chiave}><dt>{icona(I)}{nome}</dt><dd>{euro(importo)}</dd></div>)}</dl>
    </div>
  );

  return (
    <Parte Icona={ReceiptEuro} titolo="Conto">
      <table className="ric-fin-conto">
        {gruppi.map((g) => (
          <tbody key={g.titolo || 'noleggio'}>
            {g.titolo && <tr className="ric-conto-gruppo"><th colSpan={3} scope="rowgroup">{g.titolo}</th></tr>}
            {g.voci.map((v) => (
              <tr key={v.chiave}>
                <td className="ric-conto-icona">{icona(v.Icona, 22)}</td>
                <td>
                  <span className="ric-conto-tipo">{v.tipo}{v.valore && ':'}</span> <b>{v.valore}</b>
                  {v.dettaglio && <small>{v.dettaglio}</small>}
                </td>
                <td className="ric-fin-importo">{v.importo === null ? '' : euro(v.importo)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <p className="ric-totale"><span>{r ? 'Totale noleggio' : 'Totale'}</span><b>{conto.totale ? euro(conto.totale) : '—'}</b></p>
      {pagamento && (
        <div className={`pd-paga pd-paga--${pagamento.tono}`}>
          {icona(pagamento.tono === 'si' ? Check : Wallet, 22)}
          <span><b>{pagamento.titolo}</b>{pagamento.testo}</span>
        </div>
      )}
      {riquadro('Al rientro', alRientro)}
      {riquadro('Da pagare a parte, non nel totale', fuori)}
      {cauzione && <p className="pd-nota">{cauzione}</p>}
    </Parte>
  );
}

function Cliente({ p, consegnata }) {
  const daCompletare = clienteDaCompletare(p);
  const giovane = p.giovaneConducente;
  const eta = typeof p.etaConducente === 'number' ? p.etaConducente : null;
  const dato = (nome, valore) => valore && <div><span className="ric-et">{nome}</span>{valore}</div>;
  return (
    <Parte Icona={User} titolo="Cliente">
      {daCompletare && <p className="pd-completa"><span className="ric-fin-tag">{icona(TriangleAlert)} Da completare</span> {riassuntoCliente(p)}</p>}
      <div className="ric-dati">
        {p.telefono && dato('Telefono', <a className="ric-tel ric-tel--grande" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}>{telefonoLeggibile(p.telefono)}</a>)}
        {dato('Email', p.emailCliente)}
        {dato('Codice fiscale', p.codiceFiscale || (p.senzaCodiceFiscale && 'Senza codice fiscale'))}
        {dato('Patente', p.patente)}
        {p.rilascioPatente && dato('Patente presa il', (
          <>{formattaData(p.rilascioPatente)}{statoPatente(p.rilascioPatente, p.dataInizio).neopatentato === true && <span className="ric-fin-tag">{icona(TriangleAlert)} Neopatentato</span>}</>
        ))}
        {(giovane || eta !== null) && dato(giovane ? 'Giovane conducente' : 'Età del conducente', (
          <>
            {giovane ? testoSupplemento(giovane).replace('Giovane conducente · ', '') : `${eta} anni (nessun supplemento)`}
            {!consegnata && <small className="pd-nota">Dichiarata dal cliente: controlla la patente alla consegna.</small>}
          </>
        ))}
      </div>
      {p.note && <p className="ric-nota"><span className="ric-et">Nota del cliente</span>«{p.note}»</p>}
    </Parte>
  );
}

function InfoModal({ isOpen, onClose, prenotazione, onModifica, onElimina, onConcludi, onConsegna, onScegliAuto, daCambiare = null, onCambiaAuto, libere = null, soloLettura = false }) {
  const printRef = useRef();
  const { dati: azienda } = useAzienda();

  // Qui c'era una sezione "Danni attivi sul veicolo" che leggeva il campo
  // `danniAttivi`, che nessuno scrive piu' (non mostrava mai nulla) e che per
  // segnare un danno riparato riscriveva tutta la flotta. I danni rilevati
  // alla riconsegna si vedono e si segnano riparati nella scheda del veicolo.


  const handleDownloadPDF = async () => {
    const pdf = new jsPDF('p', 'mm', 'a4');
    const page1 = document.getElementById("pdf-page-1");
    const page2 = document.getElementById("pdf-page-2");

    const renderToPDF = async (element, addPage = false) => {
      const canvas = await html2canvas(element, { scale: 2, useCORS: true });
      const imgData = canvas.toDataURL('image/png');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      if (addPage) pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    };

    await renderToPDF(page1);
    await renderToPDF(page2, true);

    pdf.save(`Prenotazione_${prenotazione?.cliente || 'cliente'}.pdf`);
  };

  // Lo stesso PDF della consegna, da riscaricare quando serve.
  const scaricaPdfConsegna = async () => {
    try {
      const esito = await salvaPdfConsegna({ prenotazione, azienda });
      if (esito.success) toast.success('PDF della consegna salvato.');
      else if (!esito.cancelled) toast.error(esito.error || 'PDF non salvato.');
    } catch (error) {
      console.error('Errore PDF consegna:', error);
      toast.error('PDF non salvato.');
    }
  };

  const scaricaVerbaleRientro = async () => {
    try {
      const esito = await salvaVerbaleRientro(prenotazione, azienda);
      if (esito.success) toast.success('Verbale di rientro salvato.');
      else if (!esito.cancelled) toast.error(esito.error || 'Verbale non salvato.');
    } catch (error) {
      console.error('Errore verbale di rientro:', error);
      toast.error('Verbale non salvato.');
    }
  };

  // Stampa senza salvare: il verbale si apre nel lettore PDF, da cui si stampa.
  const stampa = async (fase) => {
    try {
      const esito = fase === 'rientro'
        ? await stampaVerbaleRientro(prenotazione, azienda)
        : await stampaPdfConsegna({ prenotazione, azienda });
      if (!esito?.success) toast.error(esito?.error || 'Non riesco ad aprire il documento.');
      else if (esito.aperto) toast.info('Il documento è aperto: premi Stampa (Cmd/Ctrl+P) nel programma che si è aperto.');
    } catch (error) {
      console.error('Errore stampa:', error);
      toast.error('Non riesco a preparare la stampa.');
    }
  };

  // Salva il PDF, mostra il file nella cartella e apre l'email di riepilogo al
  // cliente: l'allegato si trascina a mano (nessun servizio di invio).
  const inviaEmail = async (fase) => {
    try {
      const esito = fase === 'rientro'
        ? await salvaVerbaleRientro(prenotazione, azienda)
        : await salvaPdfConsegna({ prenotazione, azienda });
      if (!esito.success) {
        if (!esito.cancelled) toast.error(esito.error || 'PDF non salvato.');
        return;
      }
      const risposta = await window.electronAPI.apriBozzaEmail({
        ...bozzaEmail({ fase, prenotazione, azienda }),
        mostraFile: esito.paths?.[0],
      });
      if (risposta?.success) toast.info("Il PDF è selezionato nella cartella: trascinalo nell'email.");
      else toast.error(risposta?.error || 'Impossibile aprire il programma di posta.');
    } catch (error) {
      console.error('Errore email di riepilogo:', error);
      toast.error('Email non preparata.');
    }
  };

  // Lo stesso riepilogo come testo da incollare (WhatsApp, SMS...).
  const copiaTesto = async (fase) => {
    try {
      await navigator.clipboard.writeText(testoRiepilogo({ fase, prenotazione, azienda }));
      toast.success('Testo copiato: incollalo dove vuoi.');
    } catch (error) {
      console.error('Testo non copiato:', error);
      toast.error('Non sono riuscito a copiare il testo.');
    }
  };

  if (!prenotazione) return null;

  const p = prenotazione;
  const conPdf = Boolean(window.electronAPI?.salvaDocumentiPrenotazione);
  const conStampa = Boolean(window.electronAPI?.stampaPdf);
  const conEmail = Boolean(window.electronAPI?.apriBozzaEmail);

  const consegnata = eConsegnata(p);
  const senzaAuto = daAssegnare(p);
  const nonAndata = ['annullata', 'rifiutata', 'scaduta'].includes(p.status);
  const concluso = p.status === 'completata';
  const statoTesto = {
    completata: 'Conclusa',
    annullata: 'Annullata',
    rifiutata: 'Rifiutata',
    scaduta: 'Scaduta',
  }[p.status] || (senzaAuto ? 'Auto da scegliere' : consegnata ? 'Consegnata' : 'Da consegnare');
  const statoTono = nonAndata || (senzaAuto && !concluso) ? 'giallo' : concluso ? 'verde' : 'blu';
  const giorni = calcolaGiorniNoleggio(p.dataInizio, p.dataFine, p.oraInizio, p.oraFine, p.tolleranzaMinuti);

  // Auto non adatta al cliente: prima si cambia l'auto, poi si consegna.
  const base = soloLettura ? null : prossimoPasso(p);
  const nome = daCambiare && base === 'consegna' && onCambiaAuto ? 'cambia' : base;
  const azione = { scegli: onScegliAuto, cambia: onCambiaAuto, consegna: onConsegna, ricevi: onConcludi }[nome];
  const passo = azione ? PASSI[nome] : null;

  const foto = [].concat(p.schedaVeicolo?.fotoDanni || [], p.fotoDanni || []).filter(Boolean);
  const registro = vistaRegistro(p.controlloNeopatentati);
  // Noleggi conclusi prima del rientro completo: restano i danni scritti allora.
  const soloDanni = !p.rientro && (p.descrizioneDanno || p.daRiparare);
  const andata = consegnata || p.rientro || soloDanni || foto.length > 0 || registro;
  const cliente = <Cliente p={p} consegnata={consegnata} />;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onRequestClose={onClose}
        contentLabel="Dettagli prenotazione"
        className="ric-fin pd"
        overlayClassName={{ base: 'Overlay', afterOpen: 'Overlay--after-open', beforeClose: 'Overlay--before-close' }}
        ariaHideApp={false}
      >
        <div className="ric-fin-testa">
          <div className="ric-fin-intesta">
            {p.origine === 'sito' && <span className="ric-fin-origine">{icona(Globe)} Prenotazione dal sito</span>}
            <h2 className="ric-fin-titolo">{p.cliente || 'Prenotazione'}</h2>
          </div>
          <span className={`pd-stato pd-stato--${statoTono}`}>{statoTesto}</span>
          <button type="button" className="ric-fin-chiudi" onClick={onClose} aria-label="Chiudi">{icona(X)}</button>
        </div>

        <div className="ric-fin-corpo">
          <div className="ric-colonna">
            <Parte Icona={Car} titolo="Noleggio">
              {senzaAuto ? (
                <div className="pd-auto pd-auto--manca">
                  <span className="pd-foto">{icona(TriangleAlert, 28)}</span>
                  <div>
                    <span className="ric-et">{p.richiestaSenzaPagamento ? 'Categoria chiesta' : 'Categoria pagata'}</span>
                    <span className="ric-cat-nome">{p.categoria || '—'}</span>
                  </div>
                  <b>Nessuna targa ancora</b>
                </div>
              ) : (
                <div className="pd-auto">
                  <span className="pd-foto">{icona(Car, 28)}</span>
                  <div>
                    <span className="ric-et">{p.categoria || 'Auto'}</span>
                    <span className="ric-cat-nome">{p.veicolo || '—'}</span>
                  </div>
                  {p.targa && <span className="pd-targa">{p.targa}</span>}
                </div>
              )}
              {nome === 'cambia' && (
                <p className="pd-blocco" role="alert">{icona(TriangleAlert)}<span><b>Cambia l&apos;auto prima di consegnare.</b> {daCambiare.messaggio}</span></p>
              )}
              <Periodo p={p} giorni={giorni}>
                {senzaAuto && !concluso && !nonAndata && libere !== null && (libere > 0
                  ? <p className="pd-sotto">{icona(Check)}<b>{libere} {libere === 1 ? 'auto disponibile' : 'auto disponibili'}</b> in queste date</p>
                  : <p className="pd-sotto pd-sotto--no">{icona(TriangleAlert)}<b>Nessuna auto disponibile</b> in queste date</p>)}
              </Periodo>
            </Parte>

            {andata ? (
              <Parte Icona={ClipboardCheck} titolo="Com'è andata">
                {(consegnata || p.rientro) && <Confronto p={p} />}
                {soloDanni && (
                  <p className="pd-danni"><Diverso>{p.descrizioneDanno || 'Danno segnato'}</Diverso>{p.daRiparare && <small className="pd-nota">Da riparare</small>}</p>
                )}
                {foto.length > 0 && (
                  <details className="pd-apri">
                    <summary>{icona(Foto)} Foto ({foto.length})</summary>
                    <div className="pz-foto">{foto.map((src, i) => <img key={src} src={src} alt={`Danno ${i + 1}`} />)}</div>
                  </details>
                )}
                {registro && (
                  <details className="pd-apri" open={registro.esito.tono === 'no'}>
                    <summary>Controllo neopatentati: {registro.esito.titolo}</summary>
                    <RegistroNeopatentati registro={p.controlloNeopatentati} />
                  </details>
                )}
              </Parte>
            ) : cliente}
          </div>

          <div className="ric-fin-lato">
            <Conto p={p} giorni={giorni} consegnata={consegnata} />
            {andata ? cliente : null}
          </div>
        </div>

        <div className="ric-fin-piede pz no-print">
          <MenuPulsante
            etichetta="Documenti" icona={<FileText size={16} aria-hidden="true" />}
            sezioni={[{
              titolo: 'Scarica il PDF',
              voci: [
                { etichetta: 'Dettagli della prenotazione', icona: <Download size={16} aria-hidden="true" />, onClick: handleDownloadPDF },
                { etichetta: 'Verbale di consegna', icona: <FileText size={16} aria-hidden="true" />, disattiva: !consegnata || !conPdf, nota: !consegnata ? 'non ancora avvenuta' : undefined, onClick: scaricaPdfConsegna },
                { etichetta: 'Verbale di rientro', icona: <FileText size={16} aria-hidden="true" />, disattiva: !prenotazione.rientro || !conPdf, nota: !prenotazione.rientro ? 'non ancora avvenuto' : undefined, onClick: scaricaVerbaleRientro },
              ],
            }, {
              titolo: 'Stampa senza salvare',
              voci: [
                { etichetta: 'Verbale di consegna', icona: <Printer size={16} aria-hidden="true" />, disattiva: !consegnata || !conStampa, nota: !consegnata ? 'non ancora avvenuta' : undefined, onClick: () => stampa('consegna') },
                { etichetta: 'Verbale di rientro', icona: <Printer size={16} aria-hidden="true" />, disattiva: !prenotazione.rientro || !conStampa, nota: !prenotazione.rientro ? 'non ancora avvenuto' : undefined, onClick: () => stampa('rientro') },
              ],
            }]}
          />
          {consegnata && (
            <MenuPulsante
              etichetta="Invia riepilogo" icona={<Mail size={16} aria-hidden="true" />} primario={!passo}
              sezioni={[
                {
                  titolo: 'Per email',
                  nota: "Salva il PDF e apre il programma di posta: lo trascini nell'email.",
                  voci: [
                    { etichetta: 'Consegna', icona: <Mail size={16} aria-hidden="true" />, disattiva: !conEmail, onClick: () => inviaEmail('consegna') },
                    { etichetta: 'Rientro', icona: <Mail size={16} aria-hidden="true" />, disattiva: !conEmail || !prenotazione.rientro, nota: !prenotazione.rientro ? 'non ancora avvenuto' : undefined, onClick: () => inviaEmail('rientro') },
                  ],
                },
                {
                  titolo: 'Copia il testo (WhatsApp, SMS…)',
                  voci: [
                    { etichetta: 'Consegna', icona: <Copy size={16} aria-hidden="true" />, onClick: () => copiaTesto('consegna') },
                    { etichetta: 'Rientro', icona: <Copy size={16} aria-hidden="true" />, disattiva: !prenotazione.rientro, nota: !prenotazione.rientro ? 'non ancora avvenuto' : undefined, onClick: () => copiaTesto('rientro') },
                  ],
                },
              ]}
            />
          )}
          {!soloLettura && (
            <button type="button" className="ric-btn" onClick={() => onModifica(p)}>{icona(Pencil)} Modifica</button>
          )}
          <span className="pd-spazio">{passo?.spiega}</span>
          {!soloLettura && (
            <button type="button" className="ric-btn ric-btn--no" onClick={() => onElimina(p)}>
              {icona(Ban)} {isPagataOnline(p) ? 'Annulla e rimborsa' : 'Annulla prenotazione'}
            </button>
          )}
          {passo && (
            <button type="button" className="ric-btn ric-btn--si" onClick={() => azione(p)}>{icona(passo.Icona)} {passo.testo}</button>
          )}
        </div>
      </Modal>

      {/* CONTENUTO NASCOSTO PER IL PDF: fuori dalla finestra, che taglia cio' che esce. */}
      {isOpen && createPortal(
  <div ref={printRef} style={{ position: 'absolute', top: '-9999px', left: '-9999px' }}>
   <div id="pdf-page-1" className="modal-body" style={{ padding: '20px', width: '800px' }}>
  <h2>Dettagli Prenotazione</h2>
  <div className="info-grid">
    <div className="info-item">
      <span className="info-label">Cliente</span>
      <span className="info-value">{prenotazione.cliente}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Email</span>
      <span className="info-value">{prenotazione.emailCliente}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Codice Fiscale</span>
      <span className="info-value">{prenotazione.codiceFiscale}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Patente</span>
      <span className="info-value">{prenotazione.patente}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Veicolo</span>
      <span className="info-value">{prenotazione.veicolo}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Targa</span>
      <span className="info-value">{prenotazione.targa}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Dal</span>
      <span className="info-value">{dataEOra(prenotazione.dataInizio, prenotazione.oraInizio)}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Al</span>
      <span className="info-value">{dataEOra(prenotazione.dataFine, prenotazione.oraFine)}</span>
    </div>
    <div className="info-item">
      <span className="info-label">Prezzo</span>
      <span className="info-value">{prezzoPrenotazione(prenotazione)} €</span>
    </div>
  </div>


{prenotazione.schedaVeicolo && (
  <>
    <h4 style={{ marginTop: '10px' }}>Dotazione a bordo</h4>
    <DotazioneConsegnata scheda={prenotazione.schedaVeicolo} />
  </>
)}


  {prenotazione.daRiparare && (
    <p style={{ color: 'red', fontWeight: 'bold', marginTop: '10px' }}>
      ⚠️ Il danno richiede riparazione
    </p>
  )}
  {prenotazione.descrizioneDanno && (
  <div style={{ marginTop: '10px' }}>
    <h4 style={{ marginBottom: '5px' }}>Descrizione Danno</h4>
    <p>{prenotazione.descrizioneDanno}</p>
  </div>
)}

</div>
        <div id="pdf-page-2" className="modal-body" style={{ padding: '20px', width: '800px' }}>
          <h2>Immagini Danni</h2>
          
          {prenotazione.fotoDanni && (
            Array.isArray(prenotazione.fotoDanni) ? (
              prenotazione.fotoDanni.map((src, idx) => (
<img
  key={idx}
  src={src}
  alt={`Danno ${idx + 1}`}
  style={{ maxWidth: '300px', height: 'auto', marginBottom: '10px' }}
/>              ))
            ) : (
              <img src={prenotazione.fotoDanni} alt="Danno" style={{ width: '100%' }} />
            )
          )}
          {prenotazione.schedaVeicolo?.fotoDanni && (
            <>
              <h3>Foto Veicolo</h3>
              <img src={prenotazione.schedaVeicolo.fotoDanni} alt="Foto Danni" style={{ width: '100%' }} />
            </>
          )}
        </div>
      </div>,
        document.body,
      )}
    </>
  );
}

export default InfoModal;
