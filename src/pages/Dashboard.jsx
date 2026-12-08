import './Dashboard.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { toast } from 'react-toastify';
import {
  Car, CalendarCheck, CalendarClock, Euro, BarChart3, CheckCircle2, KeyRound, LogIn, ChevronRight, ChevronLeft, Search, BellOff, Undo2,
} from 'lucide-react';
import { setVeicoli } from '../store/veicoliSlice';
import { updatePrenotazione } from '../store/prenotazioniSlice';
import { isPrenotazioneVisibile, segnaDannoPrenotazioneRiparato } from '../lib/firestorePrenotazioni';
import { readVeicoli, salvaVeicolo, nascondiAvvisoScadenza, rimettiAvvisoScadenza } from '../lib/firestoreVeicoli';
import { useHolds } from '../lib/firestoreHolds';
import { riepilogoDashboard, serieUltimi12Mesi, veicoliLiberiNelPeriodo, ritardiNascosti, RIGHE_OGGI_CON_I_CLIENTI, perCategoria, cercaAuto } from '../utils/dashboard';
import { cambiaStatoRiparazione } from '../utils/danniVeicolo';
import { dataEOra, formattaData, giornoLocale } from '../utils/scadenze';
import { oraBreve } from '../utils/orari';
import { autoDaCambiare } from '../utils/cambioAuto';
import VehicleDetailModal from '../components/VehicleDetailModal';
import RinnovaScadenzaModal from '../components/RinnovaScadenzaModal';
import NonOraScadenzaModal from '../components/NonOraScadenzaModal';
import RichiesteSito from '../components/RichiesteSito';
import AvvisiAnnullamento from '../components/AvvisiAnnullamento';
import { useAzienda } from '../lib/firestoreAzienda';

const euro = (valore) => `€ ${Number(valore || 0).toLocaleString('it-IT', { maximumFractionDigits: 2 })}`;
const nomeVeicolo = (v) => [v?.marca, v?.modello].filter(Boolean).join(' ') || 'Veicolo';
const giorniTra = (da, a) => Math.round((Date.parse(String(a).slice(0, 10)) - Date.parse(String(da).slice(0, 10))) / 86400000);
// Righe mostrate per gruppo in "Da sistemare" prima di "Mostra le altre".
const RIGHE_VISIBILI = 3;
// Auto affiancate in «Cerca un'auto libera»; le altre con «Avanti».
const AUTO_PER_PAGINA = 3;

// Saluto secondo l'ora del giorno.
function saluto(ora = new Date().getHours()) {
  if (ora < 13) return 'Buongiorno';
  if (ora < 18) return 'Buon pomeriggio';
  return 'Buonasera';
}

// Stile comune dei due grafici a barre: sull'asse solo il mese, nel riquadro
// al passaggio del mouse anche l'anno.
const ASSE = { fill: '#5d6b79', fontSize: 12 };
const etichettaMese = (nome, payload) => payload?.[0]?.payload?.mese || nome;

function testoGiorni(giorni, femminile = true) {
  const finale = femminile ? 'a' : 'o';
  if (giorni < 0) return `scadut${finale} da ${-giorni} ${giorni === -1 ? 'giorno' : 'giorni'}`;
  if (giorni === 0) return 'scade oggi';
  return `scade tra ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}`;
}

// Titolo di un gruppo e quante righe ha.
function TitoloGruppo({ children, conto }) {
  return (
    <h3 className="dash-gruppo-titolo">
      {children}
      <span className="dash-conto">{conto}</span>
    </h3>
  );
}

// Riga con testo a sinistra (cliccabile per aprire i dettagli) e un pulsante
// d'azione a destra.
function Riga({ principale, secondaria, secondariaAllerta, nota, onApri, azione, nome = false, senzaDettagli = false }) {
  return (
    <li className="dash-riga">
      <button type="button" className="dash-riga-testi" onClick={onApri}>
        <span className={`dash-riga-principale ${nome ? 'dash-riga-principale--nome' : ''}`}>{principale}</span>
        <span className={`dash-riga-secondaria ${secondariaAllerta ? 'dash-scaduta' : ''}`}>{secondaria}</span>
        {nota && <span className="dash-riga-secondaria dash-scaduta">{nota}</span>}
      </button>
      {!senzaDettagli && (
        <button type="button" className="dash-link" onClick={onApri} aria-label={`Dettagli della prenotazione di ${principale}`}>
          Dettagli <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
      {azione}
    </li>
  );
}

function Dashboard() {
  const veicoli = useSelector((state) => state.veicoli);
  const tuttePrenotazioni = useSelector((state) => state.prenotazioni);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const holds = useHolds();
  const [dataInizioRicerca, setDataInizioRicerca] = useState('');
  const [dataFineRicerca, setDataFineRicerca] = useState('');
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedVeicolo, setSelectedVeicolo] = useState(null);
  const [daRinnovare, setDaRinnovare] = useState(null);
  const [daMettereDaParte, setDaMettereDaParte] = useState(null);
  // «Cerca un'auto libera»: categoria scelta e pagina di auto mostrata.
  const [categoriaScelta, setCategoriaScelta] = useState('');
  const [paginaAuto, setPaginaAuto] = useState(0);
  const ricercaAuto = useRef(null);
  const [testoAuto, setTestoAuto] = useState('');
  const [inSalvataggio, setInSalvataggio] = useState(null);
  // Gruppi di "Da sistemare" aperti per intero.
  const [aperti, setAperti] = useState({});
  // Nome dell'azienda cliente (Impostazioni), come in testa alla sidebar.
  const nomeAzienda = useAzienda().dati.nome;

  // Stessi dati delle altre pagine (store condiviso). Le prenotazioni
  // arrivano in tempo reale da App.js, gli hold del sito da useHolds.
  useEffect(() => {
    readVeicoli()
      .then((datiVeicoli) => dispatch(setVeicoli(datiVeicoli)))
      .catch((err) => {
        console.error('Errore dashboard:', err);
        toast.error('Errore nel caricamento dei veicoli.');
      });
  }, [dispatch]);

  const oggi = giornoLocale();
  // Niente annullate ne' richieste del sito non pagate o scadute.
  const prenotazioni = useMemo(() => tuttePrenotazioni.filter(isPrenotazioneVisibile), [tuttePrenotazioni]);
  const r = useMemo(
    () => riepilogoDashboard({ veicoli, prenotazioni, holds, oggi }),
    [veicoli, prenotazioni, holds, oggi]
  );
  const serie = useMemo(() => serieUltimi12Mesi(prenotazioni, oggi), [prenotazioni, oggi]);

  // Ricerca disponibilita': senza date mostra i liberi di oggi.
  const dateValide = dataInizioRicerca && dataFineRicerca && dataInizioRicerca <= dataFineRicerca;
  const dateInvertite = dataInizioRicerca && dataFineRicerca && dataInizioRicerca > dataFineRicerca;
  const veicoliDaMostrare = dateValide
    ? veicoliLiberiNelPeriodo(veicoli, dataInizioRicerca, dataFineRicerca, prenotazioni, holds, oggi)
    : r.liberiOggi;

  const cercando = testoAuto.trim() !== '';
  const trovate = cercaAuto(veicoliDaMostrare, testoAuto);
  // Cercando un'auto che c'e' ma e' occupata, meglio dirlo che mostrare niente.
  const occupate = cercando ? cercaAuto(veicoli, testoAuto).filter((v) => !veicoliDaMostrare.some((x) => x.id === v.id)) : [];
  const categorie = perCategoria(trovate);
  // Finche' non se ne sceglie una (o se non ha piu' auto libere) si mostra la
  // categoria con piu' auto libere.
  const categoria = categorie.find((c) => c.nome === categoriaScelta)
    || [...categorie].sort((a, b) => b.auto.length - a.auto.length)[0];
  // Cercando si guarda in tutte le categorie, occupate comprese (in coda).
  const elencoAuto = cercando
    ? [...trovate.map((v) => ({ v })), ...occupate.map((v) => ({ v, occupata: true }))]
    : (categoria?.auto || []).map((v) => ({ v }));
  const ultimaPagina = Math.max(0, Math.ceil(elencoAuto.length / AUTO_PER_PAGINA) - 1);
  const pagina = Math.min(paginaAuto, ultimaPagina);
  const primaAuto = pagina * AUTO_PER_PAGINA;

  const cardAuto = ({ v, occupata }) => (
    <li key={v.id}>
      <button
        type="button"
        className="dash-auto"
        onClick={() => {
          setSelectedVeicolo(v);
          setDetailModalOpen(true);
        }}
      >
        <span className="dash-auto-foto">
          {v.immagine ? <img src={v.immagine} alt="" /> : <Car size={32} aria-hidden="true" />}
        </span>
        <b>{nomeVeicolo(v)}</b>
        <small>{v.targa}</small>
        <small>{[v.cambio, v.carburante].filter(Boolean).join(' · ')}</small>
        {occupata && <small className="dash-scaduta">{v.sospeso ? 'Sospesa dal noleggio' : `Non libera ${dateValide ? 'nel periodo scelto' : 'oggi'}`}</small>}
        {Number(v.prezzo) > 0 && (
          <span className="dash-auto-prezzo"><b>{euro(v.prezzo)}</b> al giorno</span>
        )}
      </button>
    </li>
  );

  const veicoloDellaPrenotazione = (p) => {
    const v = veicoli.find((x) => x.targa && x.targa === p.targa);
    return v ? `${nomeVeicolo(v)} · ${v.targa}` : p.veicolo || p.targa || '—';
  };

  const apriVeicolo = (veicolo, scheda = 'panoramica') =>
    navigate('/vehicles', { state: { apriVeicoloId: veicolo.id, scheda } });
  // Apre la pagina Prenotazioni direttamente sulla finestra giusta.
  // Le finestre aperte da qui (consegna, ricevi, dettagli), chiudendosi,
  // riportano alla Dashboard (`da`).
  const vaiAPrenotazioni = (state) => navigate('/booking', { state: { ...state, da: '/' } });

  // Salvataggi dalla Dashboard: si rilegge il veicolo appena prima, cosi' non
  // si sovrascrive con una copia vecchia quello che un'altra postazione ha
  // cambiato nel frattempo.
  const aggiornaVeicolo = async (id, modifica) => {
    const tutti = await readVeicoli();
    const attuale = tutti.find((v) => v.id === id);
    const aggiornato = attuale && modifica(attuale);
    if (!aggiornato) throw new Error('veicolo cambiato');
    await salvaVeicolo(aggiornato);
    dispatch(setVeicoli(tutti.map((v) => (v.id === id ? aggiornato : v))));
  };

  const salvaRinnovo = async (nuovaData) => {
    const s = daRinnovare;
    try {
      await aggiornaVeicolo(s.veicolo.id, (v) => ({ ...v, scadenze: { ...(v.scadenze || {}), [s.chiave]: nuovaData } }));
      toast.success(`${s.nome} di ${nomeVeicolo(s.veicolo)}: nuova scadenza ${formattaData(nuovaData)}.`);
      setDaRinnovare(null);
    } catch (err) {
      console.error('Errore rinnovo scadenza:', err);
      toast.error('Non sono riuscito a salvare la nuova scadenza. Riprova.');
    }
  };

  // Aggiorna la copia locale dell'avviso messo da parte (o rimesso).
  const aggiornaAvviso = (veicolo, chiave, avviso) => {
    const avvisiNascosti = { ...(veicolo.avvisiNascosti || {}), [chiave]: avviso };
    if (!avviso) delete avvisiNascosti[chiave];
    dispatch(setVeicoli(veicoli.map((v) => (v.id === veicolo.id ? { ...v, avvisiNascosti } : v))));
  };

  const mettiDaParte = async (fino) => {
    const s = daMettereDaParte;
    try {
      const avviso = await nascondiAvvisoScadenza(s.veicolo.id, s.chiave, { data: s.data, fino });
      aggiornaAvviso(s.veicolo, s.chiave, avviso);
      toast.success('Avviso tolto: lo ritrovi in «Messe da parte».');
      setDaMettereDaParte(null);
    } catch (err) {
      console.error('Errore avviso scadenza:', err);
      toast.error('Non sono riuscito a togliere l\'avviso. Riprova.');
    }
  };

  const rimetti = async (s) => {
    try {
      await rimettiAvvisoScadenza(s.veicolo.id, s.chiave);
      aggiornaAvviso(s.veicolo, s.chiave, null);
    } catch (err) {
      console.error('Errore avviso scadenza:', err);
      toast.error('Non sono riuscito a rimettere l\'avviso. Riprova.');
    }
  };

  const segnaRiparato = async (d) => {
    const chiave = d.prenotazione ? `p-${d.prenotazione.id}` : `v-${d.veicolo.id}-${d.indice}`;
    setInSalvataggio(chiave);
    try {
      if (d.prenotazione) {
        const campi = await segnaDannoPrenotazioneRiparato(d.prenotazione.id);
        dispatch(updatePrenotazione({ ...d.prenotazione, ...campi }));
      } else {
        // Il danno deve essere ancora quello, nella stessa posizione.
        await aggiornaVeicolo(d.veicolo.id, (v) => {
          const danno = v.danni?.[d.indice];
          if (!danno?.daRiparare || danno.descrizione !== d.descrizione) return null;
          return cambiaStatoRiparazione(v, d.indice);
        });
      }
      toast.success('Danno segnato come riparato: lo trovi nello storico del veicolo.');
    } catch (err) {
      console.error('Errore riparazione:', err);
      toast.error('Non sono riuscito a segnare il danno come riparato. Riprova dalla scheda del veicolo.');
    } finally {
      setInSalvataggio(null);
    }
  };

  const meseCorrente = new Date().toLocaleString('it-IT', { month: 'long' });
  const stats = [
    {
      titolo: 'Auto libere oggi', valore: r.liberiOggi.length, extra: `su ${r.flotta}`,
      link: 'Cerca un\'auto', onClick: () => ricercaAuto.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    },
    {
      titolo: 'Auto noleggiate ora', valore: r.fuori.length,
      link: 'Vedi noleggi', onClick: () => vaiAPrenotazioni({ filtro: 'in-corso', vista: 'elenco' }),
    },
    {
      titolo: 'Prenotazioni in arrivo', valore: r.inArrivo.length,
      link: 'Vedi calendario', onClick: () => vaiAPrenotazioni({ vista: 'calendario' }),
    },
    {
      titolo: `Incasso di ${meseCorrente}`, valore: euro(r.incassoMese),
      link: 'Vedi archivio', onClick: () => navigate('/archivio-prenotazione'),
    },
  ];

  const daSistemare = r.daAssegnare.length + r.suVeicoloSospeso.length + r.danniDaRiparare.length
    + r.scadute.length + r.inScadenza.length;

  // Primi `limite` elementi di un gruppo, o tutti se aperto.
  const visibili = (nome, elenco, limite = RIGHE_VISIBILI) => (aperti[nome] ? elenco : elenco.slice(0, limite));
  // «Mostra le altre N»; `inRitardo` (solo consegne e rientri) aggiunge in rosso
  // quante delle nascoste sono in ritardo.
  const MostraAltre = ({ nome, elenco, limite = RIGHE_VISIBILI, inRitardo }) => {
    if (elenco.length <= limite) return null;
    const aperto = aperti[nome];
    const inRitardoNascoste = inRitardo ? ritardiNascosti(elenco, limite, inRitardo) : 0;
    return (
      <button type="button" className="dash-mostra" onClick={() => setAperti((a) => ({ ...a, [nome]: !aperto }))}>
        {aperto ? 'Mostra meno' : elenco.length - limite === 1 ? 'Mostra l\'altra' : `Mostra le altre ${elenco.length - limite}`}
        {!aperto && inRitardoNascoste > 0 && <span className="dash-mostra-ritardo"> · {inRitardoNascoste} in ritardo</span>}
      </button>
    );
  };
  const consegnaInRitardo = (p) => giorniTra(p.dataInizio, oggi) > 0;
  const rientroInRitardo = (p) => giorniTra(p.dataFine, oggi) > 0;

  const rigaScadenza = (s, tono) => {
    const maschile = s.nome === 'Bollo';
    const finale = maschile ? 'o' : 'a';
    return (
      <li key={`${s.veicolo.id}-${s.chiave}`} className="dash-scadenza">
        <p className="dash-riga-principale">
          {nomeVeicolo(s.veicolo)} <span className="dash-targa">{s.veicolo.targa}</span>
        </p>
        <p className="dash-scadenza-stato">
          <span className={`dash-tipo dash-tipo--${tono}`}>{s.nome}</span>
          {s.giorni < 0 ? `scadut${finale} il ${formattaData(s.data)}, da ${-s.giorni} ${s.giorni === -1 ? 'giorno' : 'giorni'}`
            : `${testoGiorni(s.giorni, !maschile)} (${formattaData(s.data)})`}
        </p>
        <div className="dash-scadenza-azioni">
          <button type="button" className="dash-azione" onClick={() => setDaRinnovare(s)}>
            Segna rinnovat{finale}
          </button>
          <button type="button" className="dash-link" onClick={() => setDaMettereDaParte(s)}>
            <BellOff size={18} aria-hidden="true" /> Non ora
          </button>
          <button type="button" className="dash-link dash-link--fine" onClick={() => apriVeicolo(s.veicolo)}>
            Apri l&apos;auto <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="dash">
      {/* Intestazione: saluto, data e azienda. "Nuova prenotazione" e' in cima
          al menu laterale, uguale su ogni pagina. */}
      <header className="dash-testa">
        <p className="dash-data">
          {new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          {nomeAzienda ? ` · ${nomeAzienda}` : ''}
        </p>
        <h1 className="dash-saluto">{saluto()}</h1>
      </header>

      <AvvisiAnnullamento prenotazioni={tuttePrenotazioni} />
      <RichiesteSito prenotazioni={tuttePrenotazioni} veicoli={veicoli} holds={holds} oggi={oggi} />

      <div className="dash-stat">
        {stats.map(({ titolo, valore, extra, link, onClick }) => (
          <button key={titolo} type="button" className="dash-stat-card" onClick={onClick}>
            <span className="dash-stat-testi">
              <span className="dash-stat-titolo">{titolo}</span>
              <span className="dash-stat-valore">
                {valore}
                {extra && <span className="dash-stat-extra"> {extra}</span>}
              </span>
              <span className="dash-stat-link">{link} <ChevronRight size={15} aria-hidden="true" /></span>
            </span>
          </button>
        ))}
      </div>

      <div className="dash-colonne">
        <div className="dash-pila">
        <section className="dash-box">
          <h2 className="dash-box-titolo">
            <CalendarClock size={22} aria-hidden="true" /> Oggi con i clienti
          </h2>
          <div className="dash-corpo">

          <div className="dash-gruppo">
            <TitoloGruppo conto={r.daConsegnare.length}>Da consegnare al cliente</TitoloGruppo>
            {r.daConsegnare.length > 0 ? (
              <ul className="dash-lista">
                {visibili('consegne', r.daConsegnare, RIGHE_OGGI_CON_I_CLIENTI).map((p) => {
                  const ritardo = giorniTra(p.dataInizio, oggi);
                  const cambio = autoDaCambiare(p, veicoli, oggi);
                  return (
                    <Riga
                      key={p.id}
                      nome
                      principale={p.cliente || 'Cliente non indicato'}
                      secondaria={`${veicoloDellaPrenotazione(p)} · ${
                        ritardo > 0
                          ? `doveva uscire il ${dataEOra(p.dataInizio, p.oraInizio)}`
                          : `${p.oraInizio ? `alle ${oraBreve(p.oraInizio)} · ` : ''}fino al ${dataEOra(p.dataFine, p.oraFine)}`
                      }`}
                      secondariaAllerta={ritardo > 0}
                      nota={cambio ? (cambio.esito === 'no' ? 'Auto non adatta a un neopatentato: va cambiata' : 'Auto da verificare: mancano potenza e tara nella scheda') : undefined}
                      onApri={() => vaiAPrenotazioni({ azione: 'dettagli', id: p.id })}
                      azione={cambio ? (
                        <button type="button" className="dash-azione" onClick={() => vaiAPrenotazioni({ azione: 'cambia', id: p.id })}>
                          <Car size={16} aria-hidden="true" /> Cambia auto
                        </button>
                      ) : (
                        <button type="button" className="dash-azione dash-azione--primaria" onClick={() => vaiAPrenotazioni({ azione: 'consegna', id: p.id })}>
                          <KeyRound size={16} aria-hidden="true" /> Consegna l&apos;auto
                        </button>
                      )}
                    />
                  );
                })}
              </ul>
            ) : (
              <p className="dash-vuoto">Oggi non c&apos;è nessuna auto da consegnare.</p>
            )}
            <MostraAltre nome="consegne" elenco={r.daConsegnare} limite={RIGHE_OGGI_CON_I_CLIENTI} inRitardo={consegnaInRitardo} />
          </div>

          <div className="dash-gruppo">
            <TitoloGruppo conto={r.daRicevere.length}>Da ricevere indietro</TitoloGruppo>
            {r.daRicevere.length > 0 ? (
              <ul className="dash-lista">
                {visibili('rientri', r.daRicevere, RIGHE_OGGI_CON_I_CLIENTI).map((p) => {
                  const ritardo = giorniTra(p.dataFine, oggi);
                  return (
                    <Riga
                      key={p.id}
                      nome
                      principale={p.cliente || 'Cliente non indicato'}
                      secondaria={`${veicoloDellaPrenotazione(p)} · ${
                        ritardo > 0 ? `doveva rientrare il ${dataEOra(p.dataFine, p.oraFine)}` : `rientra oggi${p.oraFine ? ` entro le ${oraBreve(p.oraFine)}` : ''}`
                      }`}
                      secondariaAllerta={ritardo > 0}
                      onApri={() => vaiAPrenotazioni({ azione: 'dettagli', id: p.id })}
                      azione={
                        <button type="button" className="dash-azione dash-azione--primaria" onClick={() => vaiAPrenotazioni({ azione: 'concludi', id: p.id })}>
                          <LogIn size={16} aria-hidden="true" /> Ricevi l&apos;auto
                        </button>
                      }
                    />
                  );
                })}
              </ul>
            ) : (
              <p className="dash-vuoto">Oggi non rientra nessuna auto.</p>
            )}
            <MostraAltre nome="rientri" elenco={r.daRicevere} limite={RIGHE_OGGI_CON_I_CLIENTI} inRitardo={rientroInRitardo} />
          </div>
          </div>
        </section>

        <section className="dash-box" ref={ricercaAuto}>
          <h2 className="dash-box-titolo">
            <Car size={22} aria-hidden="true" />
            {dateValide ? 'Auto libere nel periodo' : 'Cerca un\'auto libera'}
            <span className="dash-contatore">{trovate.length}</span>
          </h2>
          <div className="dash-corpo">
            <div className="dash-date">
              <label className="dash-campo">
                <span>Ritiro</span>
                <input type="date" value={dataInizioRicerca} onChange={(e) => { setDataInizioRicerca(e.target.value); setPaginaAuto(0); }} />
              </label>
              <label className="dash-campo">
                <span>Riconsegna</span>
                <input type="date" value={dataFineRicerca} onChange={(e) => { setDataFineRicerca(e.target.value); setPaginaAuto(0); }} />
              </label>
            </div>
            {(dataInizioRicerca || dataFineRicerca) && (
              <button
                type="button"
                className="dash-mostra"
                onClick={() => {
                  setDataInizioRicerca('');
                  setDataFineRicerca('');
                  setPaginaAuto(0);
                }}
              >
                Torna a oggi
              </button>
            )}
            {dateInvertite && <p className="dash-avviso">La riconsegna è prima del ritiro.</p>}

            <div className="dash-cerca">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                placeholder="Cerca per nome o targa"
                aria-label="Cerca per nome o targa"
                value={testoAuto}
                onChange={(e) => { setTestoAuto(e.target.value); setPaginaAuto(0); }}
              />
            </div>

            {!cercando && categoria && (
              <label className="dash-campo dash-scelta-categoria">
                <span>Categoria</span>
                <select value={categoria.nome} onChange={(e) => { setCategoriaScelta(e.target.value); setPaginaAuto(0); }}>
                  {categorie.map((c) => (
                    <option key={c.nome} value={c.nome}>{c.nome} · {c.auto.length} {c.auto.length === 1 ? 'libera' : 'libere'}</option>
                  ))}
                </select>
              </label>
            )}
            {cercando && elencoAuto.length > 0 && (
              <p className="dash-trovate" role="status">
                {elencoAuto.length} auto con «{testoAuto.trim()}», in tutte le categorie
              </p>
            )}

            {elencoAuto.length === 0 ? (
              <p className="dash-vuoto">
                {cercando ? `Nessuna auto con «${testoAuto.trim()}».` : `Nessun veicolo libero ${dateValide ? 'nel periodo scelto' : 'oggi'}.`}
              </p>
            ) : (
              <ul className="dash-fila">{elencoAuto.slice(primaAuto, primaAuto + AUTO_PER_PAGINA).map(cardAuto)}</ul>
            )}

            {ultimaPagina > 0 && (
              <div className="dash-gira">
                <button type="button" className="dash-azione" disabled={pagina === 0} onClick={() => setPaginaAuto(pagina - 1)}>
                  <ChevronLeft size={18} aria-hidden="true" /> Indietro
                </button>
                <span aria-live="polite">{primaAuto + 1}–{Math.min(primaAuto + AUTO_PER_PAGINA, elencoAuto.length)} di {elencoAuto.length}</span>
                <button type="button" className="dash-azione" disabled={pagina === ultimaPagina} onClick={() => setPaginaAuto(pagina + 1)}>
                  Avanti <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </section>
        </div>

        <section className="dash-box">
          <h2 className="dash-box-titolo">
            <CalendarCheck size={22} aria-hidden="true" /> Da sistemare
            {daSistemare > 0 && <span className="dash-contatore">{daSistemare}</span>}
          </h2>
          <div className="dash-corpo">

          {daSistemare === 0 && (
            <p className="dash-tutto-ok">
              <CheckCircle2 size={18} aria-hidden="true" /> {r.messeDaParte.length > 0 ? 'Nessun altro avviso da sistemare.' : 'Tutto in ordine: nessuna auto da scegliere, riparare o rinnovare.'}
            </p>
          )}

          {r.daAssegnare.length > 0 && (
            <div className="dash-gruppo">
              <TitoloGruppo conto={r.daAssegnare.length}>Auto da scegliere</TitoloGruppo>
              <ul className="dash-lista">
                {visibili('assegnare', r.daAssegnare).map((p) => {
                  const passati = giorniTra(p.dataInizio, oggi);
                  return (
                    <Riga
                      key={p.id}
                      nome
                      principale={p.cliente || 'Cliente non indicato'}
                      secondaria={<>{p.richiestaSenzaPagamento ? 'Confermata dal sito (paga al ritiro)' : 'Ha pagato dal sito'}: <b>{p.categoria || 'categoria non indicata'}</b> · ritiro {dataEOra(p.dataInizio, p.oraInizio)}</>}
                      nota={passati > 0 ? `Il ritiro è già passato da ${passati} ${passati === 1 ? 'giorno' : 'giorni'}` : null}
                      onApri={() => vaiAPrenotazioni({ azione: 'dettagli', id: p.id })}
                      azione={
                        <button type="button" className="dash-azione" onClick={() => vaiAPrenotazioni({ azione: 'assegna', id: p.id })}>
                          <Car size={16} aria-hidden="true" /> Scegli l&apos;auto
                        </button>
                      }
                    />
                  );
                })}
              </ul>
              <MostraAltre nome="assegnare" elenco={r.daAssegnare} />
            </div>
          )}

          {r.suVeicoloSospeso.length > 0 && (
            <div className="dash-gruppo">
              <TitoloGruppo conto={r.suVeicoloSospeso.length}>Prenotazioni su auto sospese</TitoloGruppo>
              <ul className="dash-lista">
                {visibili('sospese', r.suVeicoloSospeso).map((p) => (
                  <Riga
                    key={p.id}
                    nome
                    senzaDettagli
                    principale={p.cliente || 'Cliente non indicato'}
                    secondaria={`${p.veicolo || p.categoria || '—'} · ${p.targa} · dal ${dataEOra(p.dataInizio, p.oraInizio)}`}
                    onApri={() => vaiAPrenotazioni({ azione: 'dettagli', id: p.id })}
                    azione={
                      <button type="button" className="dash-azione" onClick={() => vaiAPrenotazioni({ azione: 'dettagli', id: p.id })}>
                        Cambia auto
                      </button>
                    }
                  />
                ))}
              </ul>
              <MostraAltre nome="sospese" elenco={r.suVeicoloSospeso} />
            </div>
          )}

          {r.scadute.length > 0 && (
            <div className="dash-gruppo">
              <TitoloGruppo conto={r.scadute.length}>Scadenze già passate</TitoloGruppo>
              <ul className="dash-lista">{visibili('scadute', r.scadute).map((s) => rigaScadenza(s, 'rosso'))}</ul>
              <MostraAltre nome="scadute" elenco={r.scadute} />
            </div>
          )}

          {r.danniDaRiparare.length > 0 && (
            <div className="dash-gruppo">
              <TitoloGruppo conto={r.danniDaRiparare.length}>Danni da riparare</TitoloGruppo>
              <ul className="dash-lista">
                {visibili('danni', r.danniDaRiparare).map((d) => {
                  const chiave = d.prenotazione ? `p-${d.prenotazione.id}` : `v-${d.veicolo.id}-${d.indice}`;
                  return (
                    <Riga
                      key={chiave}
                      principale={d.descrizione || 'Danno senza descrizione'}
                      secondaria={`${nomeVeicolo(d.veicolo)} · ${d.veicolo.targa}${d.origine === 'riconsegna' ? ' · visto alla riconsegna' : ''}`}
                      onApri={() => apriVeicolo(d.veicolo, 'danni')}
                      azione={
                        <button type="button" className="dash-azione" disabled={inSalvataggio === chiave} onClick={() => segnaRiparato(d)}>
                          {inSalvataggio === chiave ? 'Salvo…' : 'Segna riparato'}
                        </button>
                      }
                    />
                  );
                })}
              </ul>
              <MostraAltre nome="danni" elenco={r.danniDaRiparare} />
            </div>
          )}

          {r.inScadenza.length > 0 && (
            <div className="dash-gruppo">
              <TitoloGruppo conto={r.inScadenza.length}>In scadenza nei prossimi 30 giorni</TitoloGruppo>
              <ul className="dash-lista">{visibili('inScadenza', r.inScadenza).map((s) => rigaScadenza(s, 'ambra'))}</ul>
              <MostraAltre nome="inScadenza" elenco={r.inScadenza} />
            </div>
          )}
          </div>

          {r.messeDaParte.length > 0 && (
            <div className="dash-parte">
              <TitoloGruppo conto={r.messeDaParte.length}>Messe da parte</TitoloGruppo>
              <p className="dash-riga-secondaria dash-parte-nota">Non ti avvisiamo, ma restano segnate nella scheda dell&apos;auto.</p>
              <ul className="dash-lista">
                {visibili('parte', r.messeDaParte).map((s) => (
                  <li key={`${s.veicolo.id}-${s.chiave}`} className="dash-riga">
                    <button type="button" className="dash-riga-testi" onClick={() => apriVeicolo(s.veicolo)}>
                      <span className="dash-riga-principale">{nomeVeicolo(s.veicolo)} · {s.nome}</span>
                      <span className="dash-riga-secondaria">
                        {testoGiorni(s.giorni, s.nome !== 'Bollo')} ({formattaData(s.data)}) · {s.fino ? `torna il ${formattaData(s.fino)}` : 'non avvisare più'}
                      </span>
                    </button>
                    <button type="button" className="dash-azione" onClick={() => rimetti(s)} aria-label={`Rimetti l'avviso: ${s.nome} di ${nomeVeicolo(s.veicolo)}`}>
                      <Undo2 size={18} aria-hidden="true" /> Rimetti
                    </button>
                  </li>
                ))}
              </ul>
              <MostraAltre nome="parte" elenco={r.messeDaParte} />
            </div>
          )}
        </section>
      </div>

      <div className="dash-grafici">
        <section className="dash-box">
          <h2 className="dash-box-titolo">
            <BarChart3 size={22} aria-hidden="true" /> Prenotazioni, ultimi 12 mesi
          </h2>
          <div className="dash-corpo">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={serie} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef1f5" />
              <XAxis dataKey="nome" tick={ASSE} axisLine={false} tickLine={false} interval={0} />
              <YAxis allowDecimals={false} tick={ASSE} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f4f6f8' }} labelFormatter={etichettaMese} />
              <Bar dataKey="prenotazioni" name="Prenotazioni" fill="#1a6fb0" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
          </div>
        </section>

        <section className="dash-box">
          <h2 className="dash-box-titolo">
            <Euro size={22} aria-hidden="true" /> Incasso, ultimi 12 mesi
          </h2>
          <div className="dash-corpo">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={serie} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef1f5" />
              <XAxis dataKey="nome" tick={ASSE} axisLine={false} tickLine={false} interval={0} />
              <YAxis tick={ASSE} axisLine={false} tickLine={false} tickFormatter={(v) => `€${v}`} />
              <Tooltip cursor={{ fill: '#f4f6f8' }} formatter={(valore) => euro(valore)} labelFormatter={etichettaMese} />
              <Bar dataKey="incasso" name="Incasso" fill="#1a6fb0" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
          </div>
        </section>
      </div>

      <RinnovaScadenzaModal scadenza={daRinnovare} onCancel={() => setDaRinnovare(null)} onConfirm={salvaRinnovo} />
      <NonOraScadenzaModal scadenza={daMettereDaParte} onCancel={() => setDaMettereDaParte(null)} onConfirm={mettiDaParte} />

      <VehicleDetailModal
        isOpen={detailModalOpen}
        onClose={() => {
          setDetailModalOpen(false);
          setSelectedVeicolo(null);
        }}
        veicolo={selectedVeicolo}
        prenotazioni={prenotazioni}
        veicoli={veicoli}
        holds={holds}
        onUpdate={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddDamage={() => {}}
        onDeleteDamage={() => {}}
        damageModalOpen={false}
        setDamageModalOpen={() => {}}
        selectedDamagePhoto={null}
        setSelectedDamagePhoto={() => {}}
        nuovaManutenzione={{ data: '', descrizione: '', costo: '' }}
        setNuovaManutenzione={() => {}}
        onAddManutenzione={() => {}}
        modalLite
        periodoScelto={dateValide ? { dataInizio: dataInizioRicerca, dataFine: dataFineRicerca } : null}
      />
    </div>
  );
}

export default Dashboard;
