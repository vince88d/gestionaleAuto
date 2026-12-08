import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, Archive, ArrowLeft, ArrowRight, CalendarDays, Car, Check, CheckCircle, ExternalLink, FileArchive,
  FileText, FolderOpen, Image, ListChecks, MonitorCheck, RotateCw, Trash2, Users,
} from 'lucide-react';
import { toast } from 'react-toastify';
import './RecuperoDati.css';
import {
  analizzaRecupero, applicaScelta, nonScelti, testoResoconto, testoEsitoRecupero, erroriEsito, TUTTO_SCELTO,
} from '../utils/recuperoDati';
import {
  leggiEsistentiPerRecupero, leggiMemoriaInterna, eseguiRecupero, ascoltaArchivioDocumenti,
} from '../lib/recuperoDati';

// Importazione dei dati del vecchio gestionale (file sul computer, o il suo
// backup ZIP) in tre passi: Scegli, Controlla, Fatto. I vecchi dati si leggono
// soltanto; quello che c'e' gia' nel gestionale non si sovrascrive.

const conta = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;
const dataLunga = (iso) => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const dueCifre = (n) => String(n).padStart(2, '0');
const nomeConData = (inizio, d) => `${inizio}-${d.getFullYear()}-${dueCifre(d.getMonth() + 1)}-${dueCifre(d.getDate())}.txt`;

const PASSI = ['Scegli', 'Controlla', 'Fatto'];

function Passi({ numero }) {
  return (
    <ol className="imd-passi">
      {PASSI.map((nome, i) => {
        const stato = i + 1 === numero ? 'ora' : i + 1 < numero ? 'fatto' : '';
        return (
          <li key={nome} className={stato} aria-current={stato === 'ora' ? 'step' : undefined}>
            <b>{stato === 'fatto' ? <Check size={16} aria-label="fatto" /> : i + 1}</b>{nome}
          </li>
        );
      })}
    </ol>
  );
}

function Avviso({ tipo = 'attenzione', Icona = AlertTriangle, titolo, children }) {
  return (
    <div className={`imd-avviso imd-avviso--${tipo}`} role={tipo === 'errore' ? 'alert' : 'status'}>
      <Icona size={22} aria-hidden="true" />
      <div><strong>{titolo}</strong>{children}</div>
    </div>
  );
}

// "3 veicoli, 1 prenotazione", saltando gli zeri.
function elencoCestino(nelCestino) {
  return [
    nelCestino.veicoli && conta(nelCestino.veicoli, 'veicolo', 'veicoli'),
    nelCestino.prenotazioni && conta(nelCestino.prenotazioni, 'prenotazione', 'prenotazioni'),
    nelCestino.clienti && conta(nelCestino.clienti, 'cliente', 'clienti'),
  ].filter(Boolean).join(', ');
}

function AvvisoCestino({ nelCestino }) {
  const elenco = elencoCestino(nelCestino);
  if (!elenco) return null;
  return (
    <Avviso Icona={Trash2} titolo={`Nel Cestino: ${elenco}. Per questo non li vedi.`}>
      <span>L&apos;importazione non li rimette a posto: apri il Cestino e premi «Ripristina».</span>
    </Avviso>
  );
}

function RecuperoDati() {
  const navigate = useNavigate();
  const [trovata, setTrovata] = useState(null);
  const [sorgente, setSorgente] = useState(null);
  const [letti, setLetti] = useState(null);
  const [analisi, setAnalisi] = useState(null);
  const [scelta, setScelta] = useState(TUTTO_SCELTO);
  const [progresso, setProgresso] = useState(null);
  const [esito, setEsito] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [errore, setErrore] = useState('');
  const [documenti, setDocumenti] = useState([]);

  useEffect(() => ascoltaArchivioDocumenti(
    setDocumenti,
    (error) => console.error('Errore lettura archivio documenti:', error),
  ), []);

  useEffect(() => {
    window.electronAPI.recuperoTrovaCartella()
      .then((c) => setTrovata(c?.quanti > 0 ? c : null))
      .catch((error) => console.error('Errore ricerca cartella:', error));
  }, []);

  // Legge i vecchi dati e mostra subito cosa entrerebbe (non scrive nulla).
  const apri = async (scegli) => {
    setErrore('');
    setOccupato(true);
    try {
      const scelta = await scegli();
      if (!scelta) return;
      if (scelta.errore || !scelta.haDati) {
        setSorgente(null);
        setErrore(scelta.errore
          || 'In questa cartella non ci sono i dati del vecchio gestionale. Cerca la cartella «react-electron».');
        return;
      }
      const datiLetti = await window.electronAPI.recuperoLeggi(scelta.cartella);
      if (!datiLetti.success) throw new Error(datiLetti.error);
      const esistenti = await leggiEsistentiPerRecupero();
      setSorgente(scelta);
      setLetti(datiLetti);
      setScelta(TUTTO_SCELTO);
      setAnalisi({
        ...analizzaRecupero(datiLetti, esistenti, { immagini: datiLetti.immagini, contratti: datiLetti.contratti }),
        fatta: new Date(),
      });
      setEsito(null);
    } catch (error) {
      console.error('Errore lettura dei vecchi dati:', error);
      setSorgente(null);
      setErrore('Non riesco a leggere i dati: controlla la connessione a internet e riprova.');
    } finally {
      setOccupato(false);
    }
  };

  const scegliCartella = () => apri(() => window.electronAPI.recuperoScegliCartella());
  const scegliZip = () => apri(() => window.electronAPI.recuperoScegliZip());

  const ricomincia = () => {
    setSorgente(null);
    setAnalisi(null);
    setEsito(null);
    setErrore('');
  };

  const importa = async () => {
    setErrore('');
    setProgresso({ fase: 'Preparazione', fatti: 0, totale: 0 });
    try {
      const scelto = applicaScelta(analisi, letti, scelta);
      const risultato = await eseguiRecupero({
        cartella: sorgente.cartella, analisi: scelto.analisi, letti: scelto.letti, onProgresso: setProgresso,
      });
      setEsito({ ...risultato, nonScelti: nonScelti(scelta), finito: new Date() });
    } catch (error) {
      console.error('Errore importazione:', error);
      setEsito(null);
      setErrore('L\'importazione si è interrotta: controlla la connessione e riprova. Non si creano doppioni.');
    } finally {
      setProgresso(null);
    }
  };

  const salvaTesto = async (nomeFile, contenuto) => {
    const res = await window.electronAPI.salvaBackup({ nomeFile, contenuto });
    if (res.success) toast.success('File salvato.');
    else if (!res.annullato) toast.error(`Errore: ${res.error}`);
  };

  const salvaCopia = async () => {
    setOccupato(true);
    try {
      const memoria = sorgente.eQuestoComputer ? leggiMemoriaInterna() : null;
      const extra = memoria ? [{ nome: 'memoria-interna.json', contenuto: JSON.stringify(memoria, null, 2) }] : [];
      const res = await window.electronAPI.recuperoCopiaSicurezza({ cartella: sorgente.cartella, extra });
      if (res.success && res.saltati.length) toast.warn(`Copia salvata, ma ${res.saltati.length} file non si leggono.`);
      else if (res.success) toast.success('Copia salvata. Conservala su una chiavetta.');
      else if (!res.annullato) toast.error(`Copia non riuscita: ${res.error}`);
    } finally {
      setOccupato(false);
    }
  };

  const apriDocumento = async (url) => {
    const res = await window.electronAPI.apriDocumentoOnline(url);
    if (!res.success) toast.error(`Non riesco ad aprire il documento: ${res.error}`);
  };

  const passo = esito ? 3 : analisi && sorgente ? 2 : 1;

  const testa = (
    <div className="imd-testa">
      <h1>Importa i dati del vecchio gestionale</h1>
      <Passi numero={passo} />
    </div>
  );

  if (progresso) {
    return (
      <div className="imd">
        {testa}
        <div className="imd-box" role="status">
          <h2>{progresso.fase}{progresso.totale ? `: ${progresso.fatti} di ${progresso.totale}` : '…'}</h2>
          <div className="imd-barra">
            <div style={{ width: `${progresso.totale ? Math.round((progresso.fatti / progresso.totale) * 100) : 0}%` }} />
          </div>
          <p>Non chiudere il gestionale finché non ha finito.</p>
        </div>
      </div>
    );
  }

  // ---------- 1. Scegli ----------
  if (passo === 1) {
    return (
      <div className="imd">
        {testa}
        {errore && <Avviso tipo="errore" titolo={errore} />}
        {occupato && <p className="imd-nota" role="status">Leggo i dati…</p>}
        {trovata && (
          <div className="imd-box imd-trovata">
            <MonitorCheck size={32} aria-hidden="true" />
            <div>
              <h2>Ho trovato i vecchi dati su questo computer</h2>
              {trovata.modificatoIl && <p>Ultima modifica: {dataLunga(trovata.modificatoIl)}</p>}
            </div>
          </div>
        )}
        <p className="imd-nota">
          {trovata ? 'Oppure prendili da una chiavetta o da un altro posto:' : 'Da dove prendo i vecchi dati?'}
        </p>
        <div className="imd-scelte">
          <div className="imd-box">
            <FolderOpen size={32} aria-hidden="true" />
            <h2>Ho la cartella</h2>
            <p>
              Si chiama «react-electron» e contiene anche foto e contratti. Sul vecchio PC: premi il tasto Windows + R,
              scrivi %APPDATA% e premi Invio.
            </p>
            <button type="button" className="imd-btn" onClick={scegliCartella} disabled={occupato}>Scegli la cartella</button>
          </div>
          <div className="imd-box">
            <FileArchive size={32} aria-hidden="true" />
            <h2>Ho il file di backup (ZIP)</h2>
            <p>Il file fatto con «Esporta Backup» nel vecchio programma.</p>
            <button type="button" className="imd-btn" onClick={scegliZip} disabled={occupato}>Scegli il file</button>
          </div>
        </div>

        {documenti.length > 0 && (
          <details className="imd-box">
            <summary>Documenti del vecchio gestionale ({documenti.length})</summary>
            <ul className="imd-documenti">
              {documenti.map((d) => (
                <li key={d.id}>
                  <span>{d.nome}{d.data && <small> · {new Date(d.data).toLocaleDateString('it-IT')}</small>}</span>
                  <button type="button" className="imd-btn" onClick={() => apriDocumento(d.url)}>
                    <ExternalLink size={16} aria-hidden="true" /> Apri
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="imd-piede">
          <button type="button" className="imd-btn" onClick={() => navigate('/impostazioni-azienda')}>
            <ArrowLeft size={18} aria-hidden="true" /> Impostazioni
          </button>
          <span className="imd-nota">I vecchi dati vengono solo letti.</span>
          {trovata && (
            <button type="button" className="imd-btn imd-btn--pieno" onClick={() => apri(async () => trovata)} disabled={occupato}>
              Usa i dati di questo computer <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------- 2. Controlla ----------
  if (passo === 2) {
    const c = analisi.conteggi;
    const cestinoPieno = Boolean(elencoCestino(analisi.nelCestino));
    const gravi = analisi.problemi.filter((p) => p.gravita === 'grave');
    const altri = analisi.problemi.filter((p) => p.gravita !== 'grave');
    // Il vecchio ZIP non ha le foto, ma puo' avere i contratti.
    const senzaFoto = c.fileMancanti > 0 && letti.immagini.length === 0;
    const senzaContratti = letti.contratti.length === 0;
    const niente = !c.veicoli.nuovi && !c.prenotazioni.nuovi && !c.clienti.nuovi && !c.fileDaCaricare && !c.contrattiArchivio;
    const scelto = applicaScelta(analisi, letti, scelta);
    // [chiave, icona, quanti entrano, nome, c'erano gia', mostrare la riga, spunta spenta]
    const righe = [
      ['veicoli', Car, c.veicoli.nuovi, c.veicoli.nuovi === 1 ? 'veicolo' : 'veicoli', c.veicoli.giaPresenti],
      ['prenotazioni', CalendarDays, c.prenotazioni.nuovi, c.prenotazioni.nuovi === 1 ? 'prenotazione' : 'prenotazioni', c.prenotazioni.giaPresenti],
      ['clienti', Users, c.clienti.nuovi, c.clienti.nuovi === 1 ? 'cliente' : 'clienti', c.clienti.giaPresenti],
      ['foto', Image, scelto.foto, 'foto e allegati', 0, c.fileDaCaricare > 0, scelto.foto === 0],
      ['contratti', FileText, c.contrattiArchivio, c.contrattiArchivio === 1 ? 'contratto PDF' : 'contratti PDF',
        c.contrattiGiaInArchivio, undefined, c.contrattiArchivio === 0],
    ].filter(([, , n, , gia, mostra = n || gia]) => mostra);
    const parziale = righe.some(([chiave]) => !scelta[chiave]);
    const notaRiga = (chiave, gia) => {
      if (!scelta[chiave]) return 'non entrano';
      if (chiave === 'foto') return 'delle voci scelte';
      return gia > 0 ? `${gia} ${gia === 1 ? 'c\'era' : 'c\'erano'} già` : '';
    };

    return (
      <div className="imd">
        {testa}
        {errore && <Avviso tipo="errore" titolo={errore} />}
        {gravi.length > 0 && (
          <Avviso tipo="errore" titolo="Non posso importare: un file dei vecchi dati è rovinato.">
            {gravi.map((p) => <span key={p.messaggio}>{p.messaggio}</span>)}
          </Avviso>
        )}
        {senzaFoto && (
          <Avviso titolo={`In ${sorgente.daZip ? 'questo file' : 'questa cartella'} non ci sono le foto${sorgente.daZip && senzaContratti ? ' e i contratti' : ''}.`}>
            <span>
              {sorgente.daZip && 'Il vecchio programma non le salvava nello ZIP. '}
              Se hai la cartella «react-electron», scegli quella. Altrimenti importa pure: le foto si aggiungono dopo,
              importando la cartella.
            </span>
          </Avviso>
        )}
        {scelto.senzaAuto > 0 && (
          <Avviso titolo="Hai tolto i veicoli.">
            <span>
              {scelto.senzaAuto === 1
                ? '1 prenotazione resterà senza la scheda della sua auto.'
                : `${scelto.senzaAuto} prenotazioni resteranno senza la scheda della loro auto.`}
              {' '}Puoi importare i veicoli anche dopo.
            </span>
          </Avviso>
        )}
        <AvvisoCestino nelCestino={scelto.analisi.nelCestino} />
        {niente && gravi.length === 0 && (
          <Avviso tipo="ok" Icona={CheckCircle} titolo="È già tutto nel gestionale: non c'è niente da aggiungere." />
        )}

        <div className="imd-box">
          <h2 className="imd-fascia">
            <ListChecks size={22} aria-hidden="true" /> {niente ? 'Cosa c\'è nei vecchi dati' : 'Scegli cosa importare'}
          </h2>
          <ul className="imd-conta">
            {righe.map(([chiave, Icona, n, nome, gia, , spenta]) => (
              <li key={chiave} className={scelta[chiave] ? undefined : 'imd-tolta'}>
                <label>
                  <input
                    type="checkbox"
                    checked={scelta[chiave]}
                    disabled={niente || spenta}
                    // Senza niente da aggiungere le spunte non servono: la colonna resta, per l'allineamento.
                    style={niente ? { visibility: 'hidden' } : undefined}
                    onChange={(e) => setScelta({ ...scelta, [chiave]: e.target.checked })}
                  />
                  <Icona size={22} aria-hidden="true" />
                  <strong>{n}</strong>
                  <span>{nome}</span>
                  <em>{notaRiga(chiave, gia)}</em>
                </label>
              </li>
            ))}
          </ul>
        </div>

        {altri.length > 0 && (
          <details className="imd-box">
            <summary>Cose da controllare ({altri.length})</summary>
            <ul className="imd-problemi">
              {altri.map((p) => (
                <li key={p.messaggio}>
                  {p.messaggio}
                  {p.dettagli.length > 0 && <small>{p.dettagli.join(' · ')}</small>}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="imd-btn"
              onClick={() => salvaTesto(
                nomeConData('resoconto-importazione', analisi.fatta),
                testoResoconto(analisi, { cartella: sorgente.file || sorgente.cartella, data: analisi.fatta }),
              )}
            >
              <FileText size={18} aria-hidden="true" /> Salva l&apos;elenco in un file
            </button>
          </details>
        )}

        <p className="imd-nota">Quello che hai già inserito qui non viene cambiato.</p>

        <div className="imd-piede">
          <div className="imd-gruppo">
            <button type="button" className="imd-btn" onClick={ricomincia}>
              <ArrowLeft size={18} aria-hidden="true" /> Indietro
            </button>
            {senzaFoto && (
              <button type="button" className="imd-btn" onClick={scegliCartella} disabled={occupato}>
                <FolderOpen size={18} aria-hidden="true" /> Scegli la cartella
              </button>
            )}
          </div>
          {!niente && gravi.length === 0 && (
            <button type="button" className="imd-btn imd-btn--pieno" onClick={importa} disabled={occupato || scelto.vuota}>
              <Check size={18} aria-hidden="true" />{' '}
              {parziale ? 'Importa le cose scelte' : senzaFoto ? 'Importa senza foto' : 'Importa tutto'}
            </button>
          )}
          {niente && cestinoPieno && (
            <button type="button" className="imd-btn imd-btn--pieno" onClick={() => navigate('/cestino')}>
              <Trash2 size={18} aria-hidden="true" /> Apri il Cestino
            </button>
          )}
          {niente && !cestinoPieno && gravi.length === 0 && (
            <button type="button" className="imd-btn imd-btn--pieno" onClick={() => navigate('/vehicles')}>
              Guarda i veicoli <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------- 3. Fatto ----------
  const errori = erroriEsito(esito);
  const cestinoPieno = Boolean(elencoCestino(esito.nelCestino));
  const righe = [
    scelta.veicoli && ['Veicoli', esito.veicoli.scritti, esito.veicoli.giaPresenti, esito.veicoli.errori.length],
    scelta.prenotazioni && ['Prenotazioni', esito.prenotazioni.scritti, esito.prenotazioni.giaPresenti, esito.prenotazioni.errori.length],
    scelta.clienti && ['Clienti', esito.clienti.scritti, esito.clienti.giaPresenti, esito.clienti.errori.length],
    // Con le foto tolte, quelle incorporate nei dati entrano comunque con la voce: qui solo gli errori.
    (scelta.foto || esito.file.errori.length > 0)
      && ['Foto e allegati', esito.file.caricati, '–', esito.file.errori.length],
    scelta.contratti && ['Contratti PDF', esito.archivio.scritti, esito.archivio.giaPresenti, esito.archivio.errori.length],
  ].filter(Boolean);
  const bottoneCestino = (classe) => (
    <button type="button" className={classe} onClick={() => navigate('/cestino')}>
      <Trash2 size={18} aria-hidden="true" /> Apri il Cestino
    </button>
  );

  return (
    <div className="imd">
      {testa}
      {errori.length === 0 ? (
        <Avviso tipo="ok" Icona={CheckCircle} titolo="Importazione finita, senza errori.">
          <span>
            {esito.completati > 0 && `Ho aggiunto le foto a ${conta(esito.completati, 'voce che c\'era già', 'voci che c\'erano già')}. `}
            Puoi rifarla quando vuoi: non crea doppioni.
          </span>
        </Avviso>
      ) : (
        <Avviso titolo={`Importazione finita, ma ${conta(errori.length, 'cosa non è riuscita', 'cose non sono riuscite')}.`}>
          {/* eslint-disable-next-line react/no-array-index-key */}
          {errori.slice(0, 5).map((e, i) => <span key={i}>{e}</span>)}
          {errori.length > 5 && <span>…e altre {errori.length - 5}: sono tutte nel file dell&apos;esito.</span>}
          <span>Controlla la connessione e premi «Riprova»: il resto non viene duplicato. Se la stessa foto non riesce ancora, il file è rovinato.</span>
        </Avviso>
      )}
      <AvvisoCestino nelCestino={esito.nelCestino} />

      <div className="imd-box">
        <table className="imd-tabella">
          <thead><tr><th aria-label="Cosa" /><th>Aggiunti</th><th>C&apos;erano già</th><th>Non riusciti</th></tr></thead>
          <tbody>
            {righe.map(([nome, ...valori]) => (
              // eslint-disable-next-line react/no-array-index-key
              <tr key={nome}><td>{nome}</td>{valori.map((v, i) => <td key={i}>{v}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>

      {esito.nonScelti.length > 0 && (
        <p className="imd-nota">Non hai scelto: {esito.nonScelti.join(', ')}. Puoi importarli quando vuoi.</p>
      )}

      <div className="imd-piede">
        <div className="imd-gruppo">
          {!sorgente.daZip && (
            <button type="button" className="imd-btn" onClick={salvaCopia} disabled={occupato}>
              <Archive size={18} aria-hidden="true" /> Salva una copia dei vecchi dati
            </button>
          )}
          <button
            type="button"
            className="imd-btn"
            onClick={() => salvaTesto(nomeConData('esito-importazione', esito.finito), testoEsitoRecupero(esito, { data: esito.finito }))}
          >
            <FileText size={18} aria-hidden="true" /> Salva l&apos;esito
          </button>
          {cestinoPieno && errori.length > 0 && bottoneCestino('imd-btn')}
        </div>
        {errori.length > 0 && (
          <button type="button" className="imd-btn imd-btn--pieno" onClick={importa}>
            <RotateCw size={18} aria-hidden="true" /> Riprova
          </button>
        )}
        {errori.length === 0 && cestinoPieno && bottoneCestino('imd-btn imd-btn--pieno')}
        {errori.length === 0 && !cestinoPieno && (
          <button
            type="button"
            className="imd-btn imd-btn--pieno"
            onClick={() => navigate(scelta.veicoli ? '/vehicles' : '/impostazioni-azienda')}
          >
            {scelta.veicoli ? 'Guarda i veicoli' : 'Fine'} <ArrowRight size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export default RecuperoDati;
