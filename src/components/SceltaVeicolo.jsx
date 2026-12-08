import React, { useMemo, useState } from 'react';
import { Car, Search, AlertTriangle, CircleCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { statoVeicoloNelPeriodo, rientroInRitardo } from '../utils/regolePrenotazione';
import { giornoLocale, formattaData } from '../utils/scadenze';

const ETICHETTA_STATO = {
  libero: 'Disponibile',
  occupato: 'Occupato',
  'categoria-piena': 'Categoria piena',
  sospeso: 'Sospeso',
  'da-verificare': '',
  'non-adatta': 'Oltre i limiti per neopatentati',
};

// Nel riquadro «Auto scelta» si parla dell'auto, quindi al femminile.
const STATO_AUTO = { occupato: 'Occupata', 'categoria-piena': 'Categoria piena', sospeso: 'Sospesa' };
const NON_SCEGLIBILI = ['occupato', 'categoria-piena', 'sospeso', 'non-adatta'];
const SENZA_CATEGORIA = 'Senza categoria';
const nomeVeicolo = (v) => [v.marca, v.modello].filter(Boolean).join(' ') || v.targa;

// Scelta del veicolo nel form di prenotazione: categorie con quanti veicoli
// sono liberi nelle date scelte, ricerca, e schede con foto, targa, prezzo e
// disponibilita'. Prima era un menu a tendina con tutta la flotta.
function SceltaVeicolo({
  veicoli = [],
  targaScelta,
  onScegli,
  inizio,
  fine,
  prenotazioni = [],
  holds = [],
  idEscluso,
  targaIniziale,
  targaProposta,
  giorni = 0,
  motivoNonAdatta,
}) {
  const oggi = giornoLocale();
  const [cerca, setCerca] = useState('');
  const [mostraTutti, setMostraTutti] = useState(false);
  const [categoria, setCategoria] = useState(
    () => veicoli.find((v) => v.targa === (targaScelta || targaProposta || targaIniziale))?.categoria || 'tutte'
  );
  // Con un'auto gia' scelta (dalla sua scheda, o modificando) la si mette in
  // primo piano e l'elenco si apre solo per cambiarla.
  const [conRiquadro] = useState(() => Boolean(targaScelta || targaProposta || targaIniziale));
  const [elencoAperto, setElencoAperto] = useState(false);

  // Stato di ogni veicolo nelle date scelte. Quello gia' assegnato a questa
  // prenotazione resta sempre sceglibile.
  const conStato = useMemo(() => veicoli.map((v) => {
    const stato = statoVeicoloNelPeriodo({ veicolo: v, inizio, fine, veicoli, prenotazioni, holds, idEscluso, oggi });
    // Limiti di legge per i neopatentati (utils/neopatentati.js): l'auto non adatta non si sceglie.
    const motivo = v.targa !== targaIniziale && !NON_SCEGLIBILI.includes(stato) ? motivoNonAdatta?.(v) : '';
    return { veicolo: v, stato: motivo ? 'non-adatta' : (v.targa === targaIniziale ? 'libero' : stato), motivo };
  }), [veicoli, inizio, fine, prenotazioni, holds, idEscluso, targaIniziale, oggi, motivoNonAdatta]);

  // Auto ancora dal cliente oltre la data di fine (avviso sulla scheda).
  const ritardi = useMemo(() => Object.fromEntries(
    veicoli.map((v) => [v.targa, rientroInRitardo(v.targa, prenotazioni, oggi)]).filter(([, p]) => p),
  ), [veicoli, prenotazioni, oggi]);

  const dateScelte = conStato.length > 0 && conStato[0].stato !== 'da-verificare';
  const categorie = useMemo(() => {
    const perNome = new Map();
    conStato.forEach(({ veicolo, stato }) => {
      const nome = veicolo.categoria || SENZA_CATEGORIA;
      const c = perNome.get(nome) || { nome, totale: 0, liberi: 0 };
      c.totale += 1;
      if (!NON_SCEGLIBILI.includes(stato)) c.liberi += 1;
      perNome.set(nome, c);
    });
    return [...perNome.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  }, [conStato]);

  const parole = cerca.toLowerCase().split(/\s+/).filter(Boolean);
  const inCategoria = conStato.filter(({ veicolo }) =>
    categoria === 'tutte' || (veicolo.categoria || SENZA_CATEGORIA) === categoria);
  const trovati = inCategoria.filter(({ veicolo }) => {
    const testo = [veicolo.marca, veicolo.modello, veicolo.targa, veicolo.colore].filter(Boolean).join(' ').toLowerCase();
    return parole.every((p) => testo.includes(p));
  });
  const nonDisponibili = trovati.filter(({ stato, veicolo }) =>
    NON_SCEGLIBILI.includes(stato) && veicolo.targa !== targaScelta);
  const visibili = (mostraTutti ? trovati : trovati.filter((t) => !nonDisponibili.includes(t)))
    .sort((a, b) => {
      const peso = (s) => (s === 'libero' || s === 'da-verificare' ? 0 : 1);
      return peso(a.stato) - peso(b.stato) || nomeVeicolo(a.veicolo).localeCompare(nomeVeicolo(b.veicolo), 'it');
    });
  const liberiTotali = categorie.reduce((n, c) => n + c.liberi, 0);

  const scelta = conRiquadro ? conStato.find(({ veicolo }) => veicolo.targa === targaScelta) : null;
  const mostraElenco = !scelta || elencoAperto;
  const problema = scelta && NON_SCEGLIBILI.includes(scelta.stato);
  const testoStato = !scelta || !dateScelte ? ''
    : scelta.stato === 'libero' ? 'Disponibile in queste date'
    : scelta.stato === 'non-adatta' ? scelta.motivo
    : `${STATO_AUTO[scelta.stato]} in queste date: scegli un'altra auto`;
  const prezzoScelta = Number(scelta?.veicolo.prezzo) || 0;

  return (
    <div className="sv">
      {scelta && (
        <>
          <div className={`sv-scelta${problema ? ' sv-scelta--problema' : ''}`}>
            <span className="sv-scelta-foto">
              {scelta.veicolo.immagine ? <img src={scelta.veicolo.immagine} alt="" /> : <Car size={44} aria-hidden="true" />}
            </span>
            <span className="sv-scelta-testo">
              <span className="sv-scelta-titolo"><CircleCheck size={18} aria-hidden="true" /> Auto scelta</span>
              <b>{nomeVeicolo(scelta.veicolo)}</b>
              <span className="sv-dettagli">
                <span className="sv-targa">{scelta.veicolo.targa}</span>
                {scelta.veicolo.categoria}
              </span>
              {testoStato && (
                <span className={problema ? 'sv-scelta-no' : 'sv-scelta-ok'}>
                  {problema && <AlertTriangle size={16} aria-hidden="true" />}
                  {testoStato}
                </span>
              )}
              {ritardi[scelta.veicolo.targa] && (
                <span className="sv-ritardo">
                  <AlertTriangle size={14} aria-hidden="true" />
                  Non rientrata (doveva il {formattaData(ritardi[scelta.veicolo.targa].dataFine).slice(0, 5)})
                </span>
              )}
            </span>
            {prezzoScelta > 0 && (
              <span className="sv-scelta-prezzo">
                <b>€ {prezzoScelta.toLocaleString('it-IT')}</b>
                al giorno
                {giorni > 0 && <span className="sv-totale">€ {(prezzoScelta * giorni).toLocaleString('it-IT')} in tutto</span>}
              </span>
            )}
          </div>
          <button type="button" className="sv-cambia" aria-expanded={elencoAperto} onClick={() => setElencoAperto((v) => !v)}>
            {elencoAperto ? 'Chiudi l\'elenco' : 'Cambia auto'}
            {elencoAperto ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>
        </>
      )}

      {mostraElenco && (
        <>
          <div className="sv-categorie" role="tablist" aria-label="Categoria">
            {[{ nome: 'tutte', etichetta: 'Tutte', liberi: liberiTotali, totale: conStato.length }, ...categorie.map((c) => ({ ...c, etichetta: c.nome }))]
              .map((c) => (
                <button
                  key={c.nome}
                  type="button"
                  role="tab"
                  aria-selected={categoria === c.nome}
                  className={`sv-categoria ${categoria === c.nome ? 'sv-categoria--attiva' : ''} ${dateScelte && c.liberi === 0 ? 'sv-categoria--piena' : ''}`}
                  onClick={() => setCategoria(c.nome)}
                >
                  {c.etichetta}
                  <span className="sv-conto">{dateScelte ? `${c.liberi} ${c.liberi === 1 ? 'disponibile' : 'disponibili'}` : c.totale}</span>
                </button>
              ))}
          </div>

          <div className="sv-barra">
            <label className="sv-cerca">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                placeholder="Cerca modello o targa…"
                aria-label="Cerca veicolo"
              />
            </label>
            {nonDisponibili.length > 0 && (
              <button type="button" className="pz-link" onClick={() => setMostraTutti((v) => !v)}>
                {mostraTutti ? 'Nascondi le non disponibili' : nonDisponibili.length === 1 ? 'Mostra anche l\'auto non disponibile' : `Mostra anche le ${nonDisponibili.length} non disponibili`}
              </button>
            )}
          </div>

          {!dateScelte && <p className="pz-aiuto">Scegli prima le date: vedrai quali auto sono disponibili.</p>}

          <div className="sv-lista" role="radiogroup" aria-label="Veicolo">
            {visibili.length === 0 ? (
              <p className="sv-vuoto">
                {trovati.length === 0
                  ? 'Nessun veicolo trovato.'
                  : 'Nessuna auto disponibile in queste date per questa categoria.'}
              </p>
            ) : visibili.map(({ veicolo, stato, motivo }) => {
              const scelto = veicolo.targa === targaScelta;
              const bloccato = NON_SCEGLIBILI.includes(stato) && !scelto;
              return (
                <button
                  key={veicolo.targa}
                  type="button"
                  role="radio"
                  aria-checked={scelto}
                  disabled={bloccato}
                  className={`sv-veicolo ${scelto ? 'sv-veicolo--scelto' : ''}`}
                  onClick={() => { onScegli(veicolo); setElencoAperto(false); }}
                  title={bloccato ? (stato === 'non-adatta' ? motivo : `${nomeVeicolo(veicolo)}: ${ETICHETTA_STATO[stato].toLowerCase()} in queste date`) : nomeVeicolo(veicolo)}
                >
                  <span className="sv-foto">
                    {veicolo.immagine ? <img src={veicolo.immagine} alt="" /> : <Car size={22} aria-hidden="true" />}
                  </span>
                  <span className="sv-testo">
                    <span className="sv-nome">{nomeVeicolo(veicolo)}</span>
                    <span className="sv-dettagli">
                      <span className="sv-targa">{veicolo.targa}</span>
                      {categoria === 'tutte' && veicolo.categoria && <span>{veicolo.categoria}</span>}
                    </span>
                    {stato === 'non-adatta' && <span className="sv-motivo">{motivo}</span>}
                    {ritardi[veicolo.targa] && (
                      <span className="sv-ritardo" title={`Non ancora rientrata: doveva tornare il ${formattaData(ritardi[veicolo.targa].dataFine)}`}>
                        <AlertTriangle size={14} aria-hidden="true" />
                        Non rientrata (doveva il {formattaData(ritardi[veicolo.targa].dataFine).slice(0, 5)})
                      </span>
                    )}
                  </span>
                  <span className="sv-destra">
                    {veicolo.prezzo ? <span className="sv-prezzo">€ {Number(veicolo.prezzo).toLocaleString('it-IT')} <small>al giorno</small></span> : null}
                    {veicolo.prezzo && giorni > 0 ? (
                      <span className="sv-totale">€ {(Number(veicolo.prezzo) * giorni).toLocaleString('it-IT')} in tutto</span>
                    ) : null}
                    {ETICHETTA_STATO[stato] && (stato !== 'libero' || mostraTutti) && <span className={`sv-stato sv-stato--${stato}`}>{stato === 'non-adatta' && /da verificare/i.test(motivo) ? 'Da verificare' : ETICHETTA_STATO[stato]}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export default SceltaVeicolo;
