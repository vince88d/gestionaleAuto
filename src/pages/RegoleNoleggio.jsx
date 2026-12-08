import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { ascoltaRegole, salvaRegole } from '../lib/firestoreRegole';
import {
  DOCUMENTI_SUGGERITO, MAX_TESTO_REGOLA, TIPI_CARBURANTE, regolePerForm, validaRegole,
} from '../utils/regole';
import { scorriAlPrimoErrore } from '../utils/scorriAlPrimoErrore';
import './CatalogoOptional.css';
import './AddebitiRientro.css';
import './EtaConducenti.css';
import './CosaInclusa.css';
import './RegoleNoleggio.css';

function Interruttore({ acceso, etichetta, onCambia }) {
  return (
    <button
      type="button" role="switch" aria-checked={acceso} aria-label={etichetta}
      className={`inc-interruttore ${acceso ? 'inc-interruttore--on' : ''}`}
      onClick={() => onCambia(!acceso)}
    />
  );
}

// Scheda «Regole del noleggio» di Tariffe e optional: carburante e documenti da
// portare, e la scelta di mostrare sul sito anche cauzione e franchigia.
// Il sito legge il documento pubblico impostazioni/regole.
// Mockup: formiarent-documenti/mockup/gestionale-regole-noleggio.html
function RegoleNoleggio({ onVaiA }) {
  const [salvati, setSalvati] = useState(null);
  const [esiste, setEsiste] = useState(true);
  const [form, setForm] = useState(null);
  const [erroreLettura, setErroreLettura] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [tentato, setTentato] = useState(false);
  const modificatoRef = useRef(false);

  const modificato = Boolean(form && salvati)
    && JSON.stringify(form) !== JSON.stringify(regolePerForm(salvati.dati));
  modificatoRef.current = modificato;

  useEffect(() => ascoltaRegole(({ dati, esiste: c }) => {
    setSalvati({ dati });
    setEsiste(c);
    if (!modificatoRef.current) setForm(regolePerForm(dati));
  }, (e) => {
    console.error('Errore lettura delle regole del noleggio:', e);
    setErroreLettura(true);
  }), []);

  if (erroreLettura) return <p className="opt-errore">Non riesco a leggere le regole. Ricarica la pagina.</p>;
  if (!form) return <p className="opt-nota">Caricamento…</p>;

  const errori = validaRegole(form);
  const cambia = (gruppo, campi) => setForm((f) => ({ ...f, [gruppo]: { ...f[gruppo], ...campi } }));

  const salva = async (e) => {
    e.preventDefault();
    setTentato(true);
    if (Object.keys(errori).length > 0) {
      scorriAlPrimoErrore();
      return;
    }
    setSalvando(true);
    try {
      await salvaRegole(form);
      toast.success('Regole salvate: il sito le usa già.');
      setTentato(false);
    } catch (err) {
      console.error('Errore salvataggio delle regole del noleggio:', err);
      toast.error('Regole non salvate, riprova.');
    } finally {
      setSalvando(false);
    }
  };

  const errCarburante = tentato ? errori['carburante.testo'] : undefined;
  const errDocumenti = tentato ? errori['documenti.testo'] : undefined;

  return (
    <form className="opt" onSubmit={salva} noValidate aria-label="Regole del noleggio">
      <section className="opt-box inc-box">
        <div className="opt-box-testa">
          <h2 className="opt-box-titolo">Regole del noleggio</h2>
        </div>
        <p className="opt-nota inc-intro">
          Quello che il cliente legge nelle condizioni del sito prima di prenotare; i documenti anche nella sua prenotazione e nelle email di conferma. Ogni regola ha un interruttore: spenta, non compare.
        </p>
        {!esiste && (
          <p className="inc-avviso" role="status">
            Non ancora scritte: oggi nelle condizioni del sito non compaiono né il carburante né i documenti. Scrivili e premi «Salva».
          </p>
        )}

        <div className="add-campi">
          <div className="reg-blocco">
            <div className="reg-testa">
              <h3 className="reg-titolo">Carburante</h3>
              <label className="reg-mostra">
                Mostra sul sito
                <Interruttore acceso={form.carburante.mostra} etichetta="Mostra sul sito: carburante" onCambia={(v) => cambia('carburante', { mostra: v })} />
              </label>
            </div>
            <p className="opt-aiuto">Come si riconsegna l’auto. Se non scegli niente, la regola non compare.</p>
            <div className="reg-scelte" role="radiogroup" aria-label="Regola del carburante">
              {TIPI_CARBURANTE.map((t) => {
                const attiva = form.carburante.tipo === t.id;
                return (
                  <button
                    key={t.id} type="button" role="radio" aria-checked={attiva}
                    className={`reg-scelta ${attiva ? 'reg-scelta--attiva' : ''}`}
                    onClick={() => cambia('carburante', { tipo: attiva ? '' : t.id })}
                  >
                    <b>{t.titolo}</b>
                    <span>{t.sotto}</span>
                  </button>
                );
              })}
            </div>
            {form.carburante.tipo === 'testo' && (
              <>
                <textarea
                  className="opt-input reg-testo" rows={3} maxLength={MAX_TESTO_REGOLA + 50}
                  aria-label="Testo della regola del carburante" value={form.carburante.testo}
                  placeholder="Es. Riconsegna con almeno metà serbatoio."
                  aria-invalid={errCarburante ? true : undefined}
                  onChange={(e) => cambia('carburante', { testo: e.target.value })}
                />
                {errCarburante && <span className="opt-errore-campo" role="alert">{errCarburante}</span>}
              </>
            )}
            <p className="opt-aiuto">
              Se manca carburante, il sito aggiunge da solo l’importo del rifornimento.{' '}
              {onVaiA && <button type="button" className="eta-link" onClick={() => onVaiA('addebiti')}>Cambia l’importo in «Penali e addebiti» ›</button>}
            </p>
          </div>

          <div className="reg-blocco">
            <div className="reg-testa">
              <h3 className="reg-titolo">Documenti da portare al ritiro</h3>
              <label className="reg-mostra">
                Mostra sul sito
                <Interruttore acceso={form.documenti.mostra} etichetta="Mostra sul sito: documenti" onCambia={(v) => cambia('documenti', { mostra: v })} />
              </label>
            </div>
            <p className="opt-aiuto">
              Scrivi cosa deve avere il cliente, <b>una cosa per riga</b>: diventa l’avviso «Da portare al ritiro» nella sua prenotazione e nelle email di conferma.
              Se lasci vuoto, l’avviso chiede solo patente e documento d’identità.
            </p>
            <textarea
              className="opt-input reg-testo" rows={4} maxLength={MAX_TESTO_REGOLA + 50}
              aria-label="Testo dei documenti da portare" value={form.documenti.testo}
              aria-invalid={errDocumenti ? true : undefined}
              onChange={(e) => cambia('documenti', { testo: e.target.value })}
            />
            {errDocumenti && <span className="opt-errore-campo" role="alert">{errDocumenti}</span>}
            {form.documenti.testo !== DOCUMENTI_SUGGERITO && (
              <button type="button" className="eta-link" onClick={() => cambia('documenti', { testo: DOCUMENTI_SUGGERITO })}>
                Usa il testo suggerito
              </button>
            )}
          </div>

          <div className="reg-blocco">
            <h3 className="reg-titolo">Cauzione e franchigia</h3>
            <p className="opt-aiuto">
              Gli importi si scrivono in «Protezioni e cauzione»; qui scegli solo se mostrarli nelle condizioni del sito.{' '}
              {onVaiA && <button type="button" className="eta-link" onClick={() => onVaiA('protezioni')}>Vai a «Protezioni e cauzione» ›</button>}
            </p>
            <label className="reg-riga">
              <span>Mostra la cauzione nelle condizioni</span>
              <Interruttore acceso={form.cauzione.mostra} etichetta="Mostra sul sito: cauzione" onCambia={(v) => cambia('cauzione', { mostra: v })} />
            </label>
            <label className="reg-riga">
              <span>Mostra la franchigia (danni e furto) nelle condizioni</span>
              <Interruttore acceso={form.franchigia.mostra} etichetta="Mostra sul sito: franchigia" onCambia={(v) => cambia('franchigia', { mostra: v })} />
            </label>
          </div>
        </div>

        <div className="add-piede">
          {tentato && Object.keys(errori).length > 0 && <span className="opt-errore add-piede-errore">Controlla i campi segnati.</span>}
          {modificato && (
            <button type="button" className="opt-btn" onClick={() => { setForm(regolePerForm(salvati.dati)); setTentato(false); }} disabled={salvando}>
              Annulla modifiche
            </button>
          )}
          <button type="submit" className="opt-btn opt-btn--salva" disabled={(!modificato && esiste) || salvando}>
            {salvando ? 'Salvo…' : 'Salva'}
          </button>
        </div>
      </section>
    </form>
  );
}

export default RegoleNoleggio;
