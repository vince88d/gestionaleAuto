import React from "react";
import Modal from "react-modal";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import itLocale from "@fullcalendar/core/locales/it";
import { prenotazioniOccupanti } from '../utils/dashboard';
import { useLocation, useNavigate } from "react-router-dom";
import {
  Car, CalendarPlus, ChevronRight, Pencil, Trash2, X, Plus, ImageOff, AlertTriangle,
  CalendarDays, Gauge, Palette, Fuel, Cog, DoorOpen, Euro, Wrench, PauseCircle, PlayCircle,
  CircleCheck, CircleX, ShieldCheck, List,
} from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";
import SezioneImpostazioni from "./SezioneImpostazioni";
import { useSchedeAperte } from "../utils/useSchedeAperte";
import "../styles/VehicleDetailModal.css";
import { toast } from "react-toastify";
import { useDispatch } from "react-redux";
import { updatePrenotazione } from "../store/prenotazioniSlice";
import { isPrenotazioneVisibile, segnaDannoPrenotazioneRiparato } from "../lib/firestorePrenotazioni";
import { disponibiliPerCategoria, prenotazioniSuVeicoloSospeso } from "../utils/disponibilitaCategoria";
import { SCADENZE_VEICOLO, coloreScadenza, testoScadenza, dettaglioScadenza, formattaData, giornoLocale } from "../utils/scadenze";

// Schede della finestra. Danni e Manutenzioni solo nella versione completa
// (dalla Dashboard la scheda si apre in sola consultazione, `modalLite`).
const SCHEDE = [
  { id: "panoramica", etichetta: "Panoramica" },
  { id: "calendario", etichetta: "Calendario" },
  { id: "danni", etichetta: "Danni", soloCompleta: true },
  { id: "manutenzioni", etichetta: "Manutenzioni", soloCompleta: true },
];

const CLASSI_MODALE = (base) => ({
  base,
  afterOpen: "Modal--after-open",
  beforeClose: "Modal--before-close",
});

const CLASSI_OVERLAY = {
  base: "Overlay",
  afterOpen: "Overlay--after-open",
  beforeClose: "Overlay--before-close",
};

const DANNO_VUOTO = () => ({
  file: null,
  anteprima: "",
  descrizione: "",
  daRiparare: false,
  data: giornoLocale(new Date()),
});

const VehicleDetailModal = ({
  isOpen,
  onClose,
  veicolo,
  onUpdate,
  onEdit,
  onDelete,
  onAddDamage,
  onDeleteDamage,
  damageModalOpen,
  setDamageModalOpen,
  selectedDamagePhoto,
  setSelectedDamagePhoto,
  nuovaManutenzione,
  setNuovaManutenzione,
  onAddManutenzione,
  onDeleteManutenzione,
  onToggleRepairStatus,
  onSospendi,
  onRiattiva,
  modalLite = false,
  // Date gia' scelte altrove (ricerca della Dashboard): passano al modulo.
  periodoScelto = null,
  prenotazioni,
  veicoli = [],
  holds = [],
  schedaIniziale = "panoramica",
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [scheda, setScheda] = React.useState("panoramica");
  const [formDannoAperto, setFormDannoAperto] = React.useState(false);
  const [nuovoDanno, setNuovoDanno] = React.useState(DANNO_VUOTO);
  const [salvandoDanno, setSalvandoDanno] = React.useState(false);
  // Conferma visibile dopo "Rimetti a noleggio" (il toast da solo sparisce
  // e non si capiva cosa fosse cambiato).
  const [appenaRiattivata, setAppenaRiattivata] = React.useState(false);
  const eraSospesa = React.useRef(Boolean(veicolo?.sospeso));
  React.useEffect(() => {
    const ora = Boolean(veicolo?.sospeso);
    if (eraSospesa.current && !ora) setAppenaRiattivata(true);
    if (ora) setAppenaRiattivata(false);
    eraSospesa.current = ora;
  }, [veicolo?.sospeso]);
  React.useEffect(() => {
    if (!isOpen) setAppenaRiattivata(false);
  }, [isOpen, veicolo?.id]);
  const fileInputRef = React.useRef();
  const dispatch = useDispatch();

  // Ogni veicolo si apre sulla scheda richiesta (di solito la Panoramica;
  // dalla Dashboard anche Danni), con il form del danno chiuso.
  React.useEffect(() => {
    setScheda(schedaIniziale);
    setFormDannoAperto(false);
  }, [veicolo?.id, schedaIniziale]);

  // Prima cambiava solo lo stato a schermo e si perdeva riaprendo il
  // gestionale: ora scrive su Firestore e poi aggiorna lo stato.
  const handleTogglePrenotazioneRepair = async (prenotazioneId) => {
    const prenotazione = prenotazioni.find((p) => p.id === prenotazioneId);
    if (!prenotazione) return;

    try {
      const campi = await segnaDannoPrenotazioneRiparato(prenotazioneId);
      dispatch(updatePrenotazione({ ...prenotazione, ...campi }));
      toast.success("Danno della prenotazione segnato come riparato.");
    } catch (error) {
      console.error("Errore salvataggio riparazione:", error);
      toast.error("Non sono riuscito a salvare la riparazione. Riprova.");
    }
  };

  const onRestoreFromRepairHistory = (index) => {
    const danno = veicolo.storicoRiparazioni[index];
    const storicoRestante = veicolo.storicoRiparazioni.filter((_, i) => i !== index);
    const aggiornato = {
      ...veicolo,
      danni: [...(veicolo.danni || []), { ...danno, daRiparare: true }],
      storicoRiparazioni: storicoRestante,
    };
    onUpdate(aggiornato, "Danno riportato tra quelli da riparare.");
  };

  const scegliFotoDanno = (file) => {
    if (!file) return;
    if (nuovoDanno.anteprima) URL.revokeObjectURL(nuovoDanno.anteprima);
    setNuovoDanno((prev) => ({ ...prev, file, anteprima: URL.createObjectURL(file) }));
  };

  const togliFotoDanno = () => {
    if (nuovoDanno.anteprima) URL.revokeObjectURL(nuovoDanno.anteprima);
    setNuovoDanno((prev) => ({ ...prev, file: null, anteprima: "" }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const salvaNuovoDanno = async () => {
    if (!nuovoDanno.file || !nuovoDanno.descrizione || salvandoDanno) return;
    setSalvandoDanno(true);
    const { anteprima, ...dati } = nuovoDanno;
    const ok = await onAddDamage(dati);
    setSalvandoDanno(false);
    if (ok) {
      if (anteprima) URL.revokeObjectURL(anteprima);
      setNuovoDanno(DANNO_VUOTO());
      if (fileInputRef.current) fileInputRef.current.value = "";
      setFormDannoAperto(false);
    }
  };

  const danni = veicolo?.danni || [];
  const storico = veicolo?.storicoRiparazioni || [];
  const danniRiconsegne = (prenotazioni || []).filter(
    (p) => p.targa === veicolo?.targa && p.status === "completata" && (p.descrizioneDanno || p.fotoDanni)
  );
  const danniDaRiparare = danni.filter((d) => d.daRiparare).length;
  const riconsegneDaRiparare = danniRiconsegne.filter((p) => p.daRiparare).length;
  const daRiparare = danniDaRiparare + riconsegneDaRiparare;

  const manutenzioni = veicolo?.manutenzioni || [];
  const totaleManutenzioni = manutenzioni.reduce((acc, m) => acc + parseFloat(m.costo || 0), 0);

  // Schede richiudibili di Danni e Manutenzioni: si ricorda cosa si e' aperto.
  // Di partenza resta aperto cio' che si consulta di piu' (i danni, lo storico
  // delle manutenzioni) e i danni da riparare delle riconsegne.
  const schedeAperte = useSchedeAperte({
    danniVeicolo: true,
    riconsegne: riconsegneDaRiparare > 0,
    storico: false,
    nuovaManutenzione: false,
    storicoManutenzioni: true,
  }, "veicolo-schede-aperte");

  if (!veicolo) return null;

  // Prenotazioni che occupano davvero il veicolo: niente annullate, richieste
  // del sito non pagate/scadute (prima coloravano di rosso giorni liberi) e
  // noleggi gia' conclusi.
  const prenotazioniValide = prenotazioni.filter(
    (p) => p.status !== "completata" && isPrenotazioneVisibile(p)
  );

  // Un'auto non ancora riportata resta occupata fino a oggi.
  const occupanti = prenotazioniOccupanti(prenotazioniValide, giornoLocale(new Date()));

  // Un giorno e' occupato se c'e' una prenotazione su questa targa, oppure se
  // la categoria e' piena quel giorno per hold/prenotazioni del sito non ancora
  // assegnati a un veicolo (stessa regola dell'etichetta sulla card). Il
  // controllo di categoria serve la flotta: senza (es. dalla Dashboard) si
  // guarda solo la targa.
  const isGiornoOccupato = (dateStr) => {
    const perTarga = occupanti.some(
      (p) => p.targa === veicolo.targa && p.dataInizio <= dateStr && p.dataFine >= dateStr
    );
    if (perTarga) return true;
    if (!veicolo.categoria || veicoli.length === 0) return false;
    return disponibiliPerCategoria(veicolo.categoria, dateStr, dateStr, veicoli, occupanti, holds) === 0;
  };

  // Calendario: si colorano le celle del giorno (libero / occupato /
  // passato) invece di sovrapporre blocchi colorati.
  const classiGiorno = (info) => {
    if (info.isOther) return [];
    const giorno = giornoLocale(info.date);
    if (giorno < giornoLocale(new Date())) return ["vd-giorno--passato"];
    return [isGiornoOccupato(giorno) ? "vd-giorno--occupato" : "vd-giorno--libero"];
  };

  // Stessa scheda «Dettagli» della Dashboard e di Prenotazioni; chiudendola si
  // torna qui (alla scheda del veicolo, se la pagina la sa riaprire).
  const apriDettagliPrenotazione = (prenotazione) => {
    navigate("/booking", {
      state: {
        azione: "dettagli",
        id: prenotazione.id,
        da: location.pathname,
        daStato: veicolo.id ? { apriVeicoloId: veicolo.id, scheda } : undefined,
      },
    });
  };

  const apriPrenotazioneDaData = (dateStr) => {
    if (!dateStr) return;

    if (dateStr < giornoLocale(new Date())) {
      toast.info("Non si può prenotare un giorno già passato.");
      return;
    }

    if (isGiornoOccupato(dateStr)) {
      // Giorno occupato da una prenotazione di questa auto: si apre per gestirla.
      const occupante = occupanti.find(
        (p) => p.targa === veicolo.targa
          && String(p.dataInizio).slice(0, 10) <= dateStr && dateStr <= String(p.dataFine).slice(0, 10),
      );
      if (occupante) {
        apriDettagliPrenotazione(occupante);
        return;
      }
      toast.info("Questo giorno non è prenotabile per il veicolo selezionato.");
      return;
    }

    navigate("/booking", {
      state: {
        da: location.pathname,
        targaSelezionata: veicolo.targa,
        modelloSelezionato: veicolo.modello,
        prezzoSelezionato: veicolo.prezzo,
        dataSelezionata: dateStr,
      },
    });
  };

  const handleCalendarDateClick = (info) => {
    apriPrenotazioneDaData(info.dateStr);
  };


  const nuovaPrenotazione = () => {
    navigate("/booking", {
      state: {
        da: location.pathname,
        targaSelezionata: veicolo.targa,
        modelloSelezionato: veicolo.modello,
        prezzoSelezionato: veicolo.prezzo,
        dataSelezionata: periodoScelto?.dataInizio || '',
        dataFineSelezionata: periodoScelto?.dataFine || '',
      },
    });
  };

  const apriFoto = (immagine) => {
    if (!immagine) return;
    setSelectedDamagePhoto(immagine);
    setDamageModalOpen(true);
  };

  const oggi = giornoLocale(new Date());
  const nome = [veicolo.marca, veicolo.modello].filter(Boolean).join(" ") || "Veicolo senza nome";
  const liberoOggi = !isGiornoOccupato(oggi);
  const prenotazioniDaRiassegnare = veicolo.sospeso
    ? prenotazioniSuVeicoloSospeso([veicolo], prenotazioni || [], oggi)
    : [];
  const prezzoDaTariffa = "prezzoVeicolo" in veicolo && veicolo.categoria;

  const prossimePrenotazioni = prenotazioniValide
    .filter((p) => p.targa === veicolo.targa && p.dataFine >= oggi)
    .sort((a, b) => String(a.dataInizio).localeCompare(String(b.dataInizio)));


  const schede = SCHEDE.filter((s) => !modalLite || !s.soloCompleta);

  const datiVeicolo = [
    { etichetta: "Anno", valore: veicolo.anno, Icona: CalendarDays },
    { etichetta: "Km", valore: veicolo.km ? Number(veicolo.km).toLocaleString("it-IT") : "", Icona: Gauge },
    { etichetta: "Colore", valore: veicolo.colore, Icona: Palette },
    { etichetta: "Carburante", valore: veicolo.carburante, Icona: Fuel },
    { etichetta: "Cambio", valore: veicolo.cambio, Icona: Cog },
    { etichetta: "Porte", valore: veicolo.porte, Icona: DoorOpen },
  ];

  const euro = (valore) =>
    `€ ${Number(valore || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const aggiungiManutenzione = (e) => {
    if (e.key && e.key !== "Enter") return;
    e.preventDefault?.();
    onAddManutenzione();
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onRequestClose={onClose}
        className={CLASSI_MODALE("Modal vd-modal")}
        overlayClassName={CLASSI_OVERLAY}
      >
        <div className="vd">
          {/* Intestazione fissa: chi e' il veicolo, com'e' messo oggi e le
              azioni principali, sempre visibili senza scorrere. */}
          <header className="vd-testa">
            <div className="vd-foto">
              {veicolo.immagine ? (
                <img src={veicolo.immagine} alt={nome} />
              ) : (
                <Car size={36} aria-hidden="true" />
              )}
            </div>
            <div className="vd-titoli">
              <h2 className="vd-nome">{nome}</h2>
              <div className="vd-meta">
                {veicolo.targa && <span className="vd-targa">{veicolo.targa}</span>}
                {veicolo.categoria && <span className="vd-categoria">{veicolo.categoria}</span>}
              </div>
              {veicolo.sospeso ? (
                <div className="vd-stato vd-stato--sospeso">
                  <PauseCircle size={18} aria-hidden="true" /> Sospeso dal noleggio
                </div>
              ) : (
                <div className={`vd-stato ${liberoOggi ? "vd-stato--libero" : "vd-stato--occupato"}`}>
                  {liberoOggi ? <CircleCheck size={18} aria-hidden="true" /> : <CircleX size={18} aria-hidden="true" />}
                  {liberoOggi ? "Disponibile oggi" : "Occupato oggi"}
                </div>
              )}
            </div>
            <button type="button" className="vd-chiudi" onClick={onClose} aria-label="Chiudi">
              <X size={22} aria-hidden="true" />
            </button>
            <div className="vd-azioni">
              {/* Un'auto sospesa non si prenota: il pulsante sparisce invece di
                  portare a un modulo che poi rifiuterebbe l'auto. */}
              {!veicolo.sospeso && (
                <button type="button" className="vd-btn vd-btn--primario" onClick={nuovaPrenotazione}>
                  <CalendarPlus size={18} aria-hidden="true" /> Prenota questa auto
                </button>
              )}
              {!modalLite && (
                <>
                  {/* "Rimetti a noleggio" sta nella fascia arancione qui sotto,
                      vicino allo stato che cambia. */}
                  {!veicolo.sospeso && (
                    <button type="button" className="vd-btn" onClick={onSospendi}>
                      <PauseCircle size={18} aria-hidden="true" /> Sospendi dal noleggio
                    </button>
                  )}
                  <button type="button" className="vd-btn" onClick={onEdit}>
                    <Pencil size={18} aria-hidden="true" /> Modifica
                  </button>
                  <button type="button" className="vd-btn vd-btn--pericolo vd-btn--destra" onClick={() => setConfirmDeleteOpen(true)}>
                    <Trash2 size={18} aria-hidden="true" /> Elimina veicolo
                  </button>
                </>
              )}
            </div>
          </header>

          {/* Stato del noleggio sempre visibile, qualunque scheda sia aperta. */}
          {veicolo.sospeso && (
            <div className="vd-fascia vd-fascia--sospesa" role="status">
              <PauseCircle size={22} aria-hidden="true" />
              <div className="vd-fascia-testi">
                <strong>
                  Auto sospesa dal noleggio
                  {veicolo.sospesoIl && ` dal ${formattaData(String(veicolo.sospesoIl).slice(0, 10))}`}
                </strong>
                <span>
                  {veicolo.sospesoMotivo ? `Motivo: ${veicolo.sospesoMotivo}. ` : ''}
                  Non si può prenotare, né qui né sul sito.
                </span>
                {prenotazioniDaRiassegnare.length > 0 && (
                  <ul className="vd-sospeso-lista">
                    {prenotazioniDaRiassegnare.map((p) => (
                      <li key={p.id}>
                        Da riassegnare: {formattaData(p.dataInizio)} → {formattaData(p.dataFine)} · {p.cliente || "Cliente non indicato"}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {!modalLite && (
                <button type="button" className="vd-fascia-btn" onClick={onRiattiva}>
                  <PlayCircle size={18} aria-hidden="true" /> Rimetti a noleggio
                </button>
              )}
            </div>
          )}
          {!veicolo.sospeso && appenaRiattivata && (
            <div className="vd-fascia vd-fascia--riattivata" role="status">
              <PlayCircle size={22} aria-hidden="true" />
              <div className="vd-fascia-testi">
                <strong>Di nuovo a noleggio</strong>
                <span>Da adesso si può prenotare, anche dal sito.</span>
              </div>
              <button type="button" className="vd-fascia-chiudi" onClick={() => setAppenaRiattivata(false)} aria-label="Nascondi avviso">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="vd-schede" role="tablist">
            {schede.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={scheda === s.id}
                className={`vd-scheda ${scheda === s.id ? "attiva" : ""}`}
                onClick={() => setScheda(s.id)}
              >
                {s.etichetta}
                {s.id === "danni" && daRiparare > 0 && (
                  <span className="vd-contatore vd-contatore--allerta">{daRiparare}</span>
                )}
                {s.id === "manutenzioni" && manutenzioni.length > 0 && (
                  <span className="vd-contatore">{manutenzioni.length}</span>
                )}
              </button>
            ))}
          </div>

          <div className="vd-contenuto" role="tabpanel">
            {scheda === "panoramica" && (
              <>
                {!modalLite && daRiparare > 0 && (
                  <button type="button" className="vd-avviso" onClick={() => setScheda("danni")}>
                    <AlertTriangle size={18} aria-hidden="true" />
                    <span>
                      {daRiparare === 1 ? "1 danno da riparare" : `${daRiparare} danni da riparare`}
                    </span>
                    <span className="vd-avviso-link">Vedi danni →</span>
                  </button>
                )}

                <section className="vd-sezione">
                  <h3 className="vd-titolo-sezione"><List size={22} aria-hidden="true" /> Dati del veicolo</h3>
                  <div className="vd-dati">
                    {datiVeicolo.map(({ etichetta, valore }) => (
                      <div key={etichetta} className="vd-dato">
                        <span className="vd-dato-etichetta">{etichetta}</span>
                        <span className={`vd-dato-valore ${valore ? "" : "vd-dato-valore--vuoto"}`}>
                          {valore || "Non indicato"}
                        </span>
                      </div>
                    ))}
                    <div className="vd-dato vd-dato--prezzo">
                      <span className="vd-dato-etichetta">Prezzo al giorno</span>
                      <span className="vd-dato-valore">
                        {veicolo.prezzo ? `€ ${Number(veicolo.prezzo).toLocaleString("it-IT")}` : "Non indicato"}
                        {veicolo.prezzo && <small> al giorno</small>}
                      </span>
                      {prezzoDaTariffa && (
                        <span className="prezzo-da-tariffa">tariffa {veicolo.categoria}</span>
                      )}
                    </div>
                  </div>
                </section>

                <section className="vd-sezione">
                  <h3 className="vd-titolo-sezione"><ShieldCheck size={22} aria-hidden="true" /> Scadenze</h3>
                  <ul className="vd-scadenze">
                    {SCADENZE_VEICOLO.map(({ chiave, nome: nomeScadenza }) => {
                      const data = veicolo.scadenze?.[chiave];
                      const colore = coloreScadenza(data);
                      const Icona = colore === 'verde' ? CircleCheck : AlertTriangle;
                      return (
                        <li key={chiave} className={`vd-scadenza vd-scadenza--${colore}`}>
                          <Icona size={22} aria-hidden="true" className="vd-scadenza-icona" />
                          <span className="vd-scadenza-nome">{nomeScadenza}</span>
                          <span className="vd-scadenza-data">{dettaglioScadenza(data)}</span>
                          <span className="vd-scadenza-stato">{colore === 'grigio' ? 'Da inserire' : testoScadenza(data)}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                {veicolo.note && (
                  <section className="vd-sezione">
                    <h3 className="vd-titolo-sezione">Note</h3>
                    <p className="vd-note">{veicolo.note}</p>
                  </section>
                )}
              </>
            )}

            {scheda === "calendario" && (
              <>
                <section className="vd-sezione">
                  <div className="vd-calendario">
                    <FullCalendar
                      plugins={[dayGridPlugin]}
                      initialView="dayGridMonth"
                      headerToolbar={{ left: "title", center: "", right: "today prev,next" }}
                      locale={itLocale}
                      buttonText={{ today: "Oggi" }}
                      height="auto"
                      fixedWeekCount={false}
                      showNonCurrentDates={true}
                      dayCellClassNames={classiGiorno}
                      dateClick={handleCalendarDateClick}
                    />
                  </div>
                  <div className="vd-legenda">
                    <span><i className="vd-legenda-punto vd-legenda-punto--libero" /> Libero</span>
                    <span><i className="vd-legenda-punto vd-legenda-punto--occupato" /> Occupato</span>
                    <span><i className="vd-legenda-punto vd-legenda-punto--oggi" /> Oggi</span>
                    <span className="vd-legenda-nota">Clicca un giorno libero per prenotare, un giorno occupato per aprire la prenotazione.</span>
                  </div>
                </section>

                <section className="vd-sezione">
                  <h3 className="vd-titolo-sezione">Prossime prenotazioni</h3>
                  {prossimePrenotazioni.length > 0 ? (
                    <ul className="vd-prenotazioni">
                      {prossimePrenotazioni.map((p) => (
                        <li key={p.id}>
                          <span className="vd-periodo">
                            {formattaData(p.dataInizio)} → {formattaData(p.dataFine)}
                          </span>
                          <span className="vd-cliente">{p.cliente || "Cliente non indicato"}</span>
                          {p.dataInizio <= oggi && <span className="vd-etichetta vd-etichetta--info">In corso</span>}
                          <button type="button" className="vd-btn" onClick={() => apriDettagliPrenotazione(p)} aria-label={`Dettagli della prenotazione di ${p.cliente || "cliente non indicato"}`}>
                            Dettagli <ChevronRight size={16} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="vd-vuoto">Nessuna prenotazione in arrivo per questo veicolo.</p>
                  )}
                </section>
              </>
            )}

            {scheda === "danni" && !modalLite && (
              <>
                <SezioneImpostazioni
                  className="imp-acc--compatta" titolo="Danni sul veicolo"
                  riassunto={danni.length > 0 ? `${danni.length} ${danni.length === 1 ? "registrato" : "registrati"}` : "Nessun danno registrato"}
                  stato={danniDaRiparare > 0 ? { testo: `${danniDaRiparare} da riparare`, tono: "attenzione" } : null}
                  aperta={schedeAperte.aperta("danniVeicolo")} onToggle={schedeAperte.toggle("danniVeicolo")}
                >
                  {!formDannoAperto && (
                    <div className="vd-barra-sezione vd-barra-sezione--destra">
                      <button type="button" className="vd-btn" onClick={() => setFormDannoAperto(true)}>
                        <Plus size={16} aria-hidden="true" /> Aggiungi danno
                      </button>
                    </div>
                  )}

                  {formDannoAperto && (
                    <div className="vd-form-danno">
                      <div className="vd-form-danno-foto">
                        {nuovoDanno.anteprima ? (
                          <>
                            <img src={nuovoDanno.anteprima} alt="Anteprima del danno" />
                            <button type="button" className="vd-link vd-link--pericolo" onClick={togliFotoDanno}>
                              Togli foto
                            </button>
                          </>
                        ) : (
                          <button type="button" className="vd-scegli-foto" onClick={() => fileInputRef.current?.click()}>
                            <Plus size={20} aria-hidden="true" />
                            Scegli foto
                          </button>
                        )}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          ref={fileInputRef}
                          hidden
                          onChange={(e) => scegliFotoDanno(e.target.files[0])}
                        />
                      </div>
                      <div className="vd-form-danno-campi">
                        <label className="vd-campo">
                          <span>Descrizione</span>
                          <input
                            type="text"
                            placeholder="Es. graffio sul paraurti posteriore"
                            value={nuovoDanno.descrizione}
                            onChange={(e) => setNuovoDanno((prev) => ({ ...prev, descrizione: e.target.value }))}
                          />
                        </label>
                        <label className="vd-spunta">
                          <input
                            type="checkbox"
                            checked={nuovoDanno.daRiparare}
                            onChange={(e) => setNuovoDanno((prev) => ({ ...prev, daRiparare: e.target.checked }))}
                          />
                          Da riparare (altrimenti resta come danno preesistente)
                        </label>
                        <div className="vd-form-azioni">
                          <button type="button" className="vd-btn" onClick={() => setFormDannoAperto(false)} disabled={salvandoDanno}>
                            Annulla
                          </button>
                          <button
                            type="button"
                            className="vd-btn vd-btn--primario"
                            onClick={salvaNuovoDanno}
                            disabled={!nuovoDanno.file || !nuovoDanno.descrizione || salvandoDanno}
                          >
                            {salvandoDanno ? "Salvataggio…" : "Salva danno"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {danni.length > 0 ? (
                    <div className="vd-griglia-danni">
                      {danni.map((danno, i) => (
                        <article key={i} className="vd-danno">
                          <button
                            type="button"
                            className="vd-danno-foto"
                            onClick={() => apriFoto(danno.immagine)}
                            aria-label="Ingrandisci la foto del danno"
                          >
                            {danno.immagine ? <img src={danno.immagine} alt="" /> : <ImageOff size={22} aria-hidden="true" />}
                          </button>
                          <div className="vd-danno-corpo">
                            <span className={`vd-etichetta ${danno.daRiparare ? "vd-etichetta--allerta" : "vd-etichetta--neutra"}`}>
                              {danno.daRiparare ? "Da riparare" : "Preesistente"}
                            </span>
                            <p className="vd-danno-desc">{danno.descrizione || "—"}</p>
                            {danno.data && <span className="vd-danno-data">{formattaData(danno.data)}</span>}
                            <div className="vd-danno-azioni">
                              <button type="button" className="vd-link" onClick={() => onToggleRepairStatus(i)}>
                                {danno.daRiparare ? "Segna come riparato" : "Segna da riparare"}
                              </button>
                              <button type="button" className="vd-link vd-link--pericolo" onClick={() => onDeleteDamage(i)}>
                                Elimina
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="vd-vuoto">Nessun danno registrato sul veicolo.</p>
                  )}
                </SezioneImpostazioni>

                <SezioneImpostazioni
                  className="imp-acc--compatta" titolo="Danni rilevati alle riconsegne"
                  riassunto={danniRiconsegne.length > 0
                    ? `${danniRiconsegne.length} ${danniRiconsegne.length === 1 ? "segnalato" : "segnalati"}${riconsegneDaRiparare === 0 ? " · nessuno da riparare" : ""}`
                    : "Nessun danno segnalato alla riconsegna"}
                  stato={riconsegneDaRiparare > 0
                    ? { testo: `${riconsegneDaRiparare} da riparare`, tono: "attenzione" }
                    : danniRiconsegne.length > 0 ? { testo: "Tutto a posto", tono: "ok" } : null}
                  aperta={schedeAperte.aperta("riconsegne")} onToggle={schedeAperte.toggle("riconsegne")}
                >
                  {danniRiconsegne.length > 0 ? (
                    <div className="vd-griglia-danni">
                      {danniRiconsegne.map((p) => {
                        const foto = p.fotoDanni ? (Array.isArray(p.fotoDanni) ? p.fotoDanni : [p.fotoDanni]) : [];
                        return (
                          <article key={p.id} className="vd-danno">
                            <button
                              type="button"
                              className="vd-danno-foto"
                              onClick={() => apriFoto(foto[0])}
                              aria-label="Ingrandisci la foto del danno"
                            >
                              {foto[0] ? <img src={foto[0]} alt="" /> : <ImageOff size={22} aria-hidden="true" />}
                              {foto.length > 1 && <span className="vd-danno-altre">+{foto.length - 1}</span>}
                            </button>
                            <div className="vd-danno-corpo">
                              <span className={`vd-etichetta ${p.daRiparare ? "vd-etichetta--allerta" : "vd-etichetta--ok"}`}>
                                {p.daRiparare ? "Da riparare" : "Riparato"}
                              </span>
                              <p className="vd-danno-desc">{p.descrizioneDanno || "Danno senza descrizione"}</p>
                              <span className="vd-danno-data">
                                Noleggio {formattaData(p.dataInizio)} → {formattaData(p.dataFine)}
                                {p.cliente ? ` · ${p.cliente}` : ""}
                              </span>
                              {p.daRiparare && (
                                <div className="vd-danno-azioni">
                                  <button type="button" className="vd-link" onClick={() => handleTogglePrenotazioneRepair(p.id)}>
                                    Segna come riparato
                                  </button>
                                </div>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="vd-vuoto">Nessun danno segnalato alla riconsegna.</p>
                  )}
                </SezioneImpostazioni>

                <SezioneImpostazioni
                  className="imp-acc--compatta" titolo="Storico riparazioni"
                  riassunto={storico.length > 0
                    ? `${storico.length} ${storico.length === 1 ? "riparazione" : "riparazioni"} · l'ultima il ${formattaData(storico.map((d) => d.riparatoIn).filter(Boolean).sort().pop())}`
                    : "Nessuna riparazione registrata"}
                  aperta={schedeAperte.aperta("storico")} onToggle={schedeAperte.toggle("storico")}
                >
                  {storico.length > 0 ? (
                    <div className="vd-griglia-danni">
                      {storico.map((danno, i) => (
                        <article key={i} className="vd-danno">
                          <button
                            type="button"
                            className="vd-danno-foto"
                            onClick={() => apriFoto(danno.immagine)}
                            aria-label="Ingrandisci la foto del danno"
                          >
                            {danno.immagine ? <img src={danno.immagine} alt="" /> : <ImageOff size={22} aria-hidden="true" />}
                          </button>
                          <div className="vd-danno-corpo">
                            <span className="vd-etichetta vd-etichetta--ok">Riparato</span>
                            <p className="vd-danno-desc">{danno.descrizione || "—"}</p>
                            <span className="vd-danno-data">Riparato il {formattaData(danno.riparatoIn)}</span>
                            <div className="vd-danno-azioni">
                              <button type="button" className="vd-link" onClick={() => onRestoreFromRepairHistory(i)}>
                                Riporta tra i danni
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="vd-vuoto">Nessuna riparazione registrata.</p>
                  )}
                </SezioneImpostazioni>
              </>
            )}

            {scheda === "manutenzioni" && !modalLite && (
              <>
                <SezioneImpostazioni
                  className="imp-acc--compatta" titolo="Nuova manutenzione"
                  riassunto="Tagliando, cambio gomme, revisione…"
                  aperta={schedeAperte.aperta("nuovaManutenzione")} onToggle={schedeAperte.toggle("nuovaManutenzione")}
                >
                  {/* Un div e non un <form>: le regole generiche ".Modal form" di
                      schedaModal.css metterebbero tutto in colonna. Invio aggiunge. */}
                  <div className="vd-nuova-manutenzione" onKeyDown={aggiungiManutenzione}>
                    <label className="vd-campo">
                      <span>Data</span>
                      <input
                        type="date"
                        value={nuovaManutenzione.data}
                        onChange={(e) => setNuovaManutenzione((prev) => ({ ...prev, data: e.target.value }))}
                      />
                    </label>
                    <label className="vd-campo">
                      <span>Descrizione</span>
                      <input
                        type="text"
                        placeholder="Es. tagliando, cambio gomme…"
                        value={nuovaManutenzione.descrizione}
                        onChange={(e) => setNuovaManutenzione((prev) => ({ ...prev, descrizione: e.target.value }))}
                      />
                    </label>
                    <label className="vd-campo">
                      <span>Costo (€)</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0,00"
                        value={nuovaManutenzione.costo}
                        onChange={(e) => setNuovaManutenzione((prev) => ({ ...prev, costo: e.target.value }))}
                      />
                    </label>
                    <button type="button" className="vd-btn vd-btn--primario" onClick={aggiungiManutenzione}>
                      <Plus size={16} aria-hidden="true" /> Aggiungi
                    </button>
                  </div>
                </SezioneImpostazioni>

                <SezioneImpostazioni
                  className="imp-acc--compatta" titolo="Storico manutenzioni"
                  riassunto={manutenzioni.length > 0 ? `Totale ${euro(totaleManutenzioni)}` : "Nessuna manutenzione registrata"}
                  stato={manutenzioni.length > 0 ? { testo: `${manutenzioni.length} ${manutenzioni.length === 1 ? "intervento" : "interventi"}`, tono: "neutro" } : null}
                  aperta={schedeAperte.aperta("storicoManutenzioni")} onToggle={schedeAperte.toggle("storicoManutenzioni")}
                >
                  {manutenzioni.length > 0 ? (
                    <table className="vd-tabella">
                      <thead>
                        <tr>
                          <th>Data</th>
                          <th>Descrizione</th>
                          <th className="vd-num">Costo</th>
                          <th aria-label="Azioni" />
                        </tr>
                      </thead>
                      <tbody>
                        {manutenzioni.map((m, i) => (
                          <tr key={i}>
                            <td className="vd-tabella-data">{formattaData(m.data)}</td>
                            <td>{m.descrizione}</td>
                            <td className="vd-num">{euro(m.costo)}</td>
                            <td className="vd-num">
                              <button
                                type="button"
                                className="vd-btn vd-btn--icona vd-btn--pericolo vd-btn--piccolo"
                                onClick={() => onDeleteManutenzione(i)}
                                title="Elimina manutenzione"
                                aria-label="Elimina manutenzione"
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={2}>Totale ({manutenzioni.length})</td>
                          <td className="vd-num">{euro(totaleManutenzioni)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  ) : (
                    <div className="vd-vuoto">
                      <Wrench size={22} aria-hidden="true" />
                      Nessuna manutenzione registrata.
                    </div>
                  )}
                </SezioneImpostazioni>
              </>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={damageModalOpen}
        onRequestClose={() => setDamageModalOpen(false)}
        className={CLASSI_MODALE("Modal vd-modal-foto")}
        overlayClassName={CLASSI_OVERLAY}
      >
        <div className="vd-foto-grande">
          {selectedDamagePhoto && <img src={selectedDamagePhoto} alt="Foto del danno" />}
          <button type="button" className="vd-btn" onClick={() => setDamageModalOpen(false)}>
            Chiudi
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          await onDelete(veicolo.id);
          setConfirmDeleteOpen(false);
          onClose();
        }}
        message={`Sposto ${nome}${veicolo.targa ? ` (${veicolo.targa})` : ""} nel Cestino: sparisce dalla flotta, ma resta recuperabile per 6 mesi con danni e manutenzioni intatti, poi viene cancellato per sempre.`}
        title="Elimina veicolo"
        confirmLabel="Elimina"
        tone="danger"
      />
    </>
  );
};

export default VehicleDetailModal;
