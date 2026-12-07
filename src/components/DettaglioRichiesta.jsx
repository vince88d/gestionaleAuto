import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Car, Check, Clock, Mail, MessageSquare, Phone, ReceiptEuro, Shield, TriangleAlert, User, X } from 'lucide-react';
import { autoLibereRichiesta } from '../utils/autoLibereRichiesta';
import { statoPatente } from '../utils/neopatentati';
import { euro } from '../utils/protezioni';
import { formattaData } from '../utils/scadenze';
import { contoRichiesta, differenzaListino, giornoMedio, preventivoInviato, tempoRimasto } from '../utils/richiesteSito';

// Tutta la richiesta dal sito: chi e', quando, cosa ha scelto con il prezzo di
// listino, il prezzo da proporre e le tre risposte. Le conferme restano in
// RichiesteSito, che riceve il prezzo scritto qui.
// Mockup: formiarent-documenti/mockup/gestionale-richiesta-dettagli.html
const nomeAuto = (v) => `${[v.marca, v.modello].filter(Boolean).join(' ')} ${v.targa}`;

// Un blocco della finestra.
const Parte = ({ Icona, titolo, children }) => (
  <section className="ric-parte">
    <h3><Icona size={17} aria-hidden="true" /> {titolo}</h3>
    {children}
  </section>
);

export default function DettaglioRichiesta({
  richiesta, giorni, veicoli, prenotazioni, holds, adesso, prezzo, onPrezzo, onChiudi, onConferma, onPreventivo, onRifiuta,
}) {
  if (!richiesta) return null;
  const { prenotazione: p, scadeMs, scaduta } = richiesta;
  const tempo = scaduta ? { testo: 'Scaduta: conferma solo se l\'auto è ancora libera', urgente: true } : tempoRimasto(scadeMs, adesso);
  const { righe, listino } = contoRichiesta(p, giorni);
  const inviato = preventivoInviato(p);
  const neopatentato = statoPatente(p.rilascioPatente, p.dataInizio).neopatentato === true;
  const libere = veicoli ? autoLibereRichiesta(p, veicoli, prenotazioni, holds) : null;
  const protezione = p.protezione;
  const kmDaPrezzare = righe.some((r) => r.chiave === 'km' && r.importo === null);
  const franchigie = protezione ? [
    typeof protezione.danni === 'number' ? `danni ${euro(protezione.danni)}` : null,
    typeof protezione.furto === 'number' ? `furto ${euro(protezione.furto)}` : null,
  ].filter(Boolean).join(', ') : '';
  const cauzione = typeof protezione?.cauzione === 'number' ? protezione.cauzione : null;

  return (
    <Dialog.Root open onOpenChange={(v) => { if (!v) onChiudi(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="DialogOverlay" />
        <Dialog.Content className="ric-fin" aria-describedby={undefined}>
          <div className="ric-fin-testa">
            <Dialog.Title className="ric-fin-titolo">Richiesta di {p.cliente || 'cliente'}</Dialog.Title>
            <span className={`ric-tempo ${tempo.urgente ? 'ric-tempo--urgente' : ''}`}>
              <Clock size={14} aria-hidden="true" /> {tempo.testo}
            </span>
            <button type="button" className="ric-fin-chiudi" aria-label="Chiudi" onClick={onChiudi}><X size={20} aria-hidden="true" /></button>
          </div>

          {/* A sinistra chi e quando, a destra i soldi. */}
          <div className="ric-fin-corpo">
            <div className="ric-colonna">
              <Parte Icona={Car} titolo="Noleggio">
                <div className="ric-cat">
                  <span className="ric-cat-nome">{p.categoria || '—'}</span>
                  {libere && (libere.quante === 0 ? (
                    <span className="ric-libere ric-libere--zero"><TriangleAlert size={16} aria-hidden="true" /> Nessuna auto libera</span>
                  ) : (
                    <span className="ric-libere"><Check size={16} aria-hidden="true" /> {libere.quante} {libere.quante === 1 ? 'auto libera' : 'auto libere'}</span>
                  ))}
                </div>
                {libere && libere.quante > 0 && (
                  <p className="ric-targhe">
                    {libere.quante < libere.auto.length ? 'Tra: ' : ''}{libere.auto.map(nomeAuto).join(' · ')}
                    {libere.quante < libere.auto.length && '. Le altre servono a prenotazioni o richieste ancora senza targa.'}
                  </p>
                )}
                {libere && libere.quante === 0 && <p className="ric-targhe">In queste date la categoria è piena.</p>}
                <dl className="ric-periodo">
                  <div><dt>Ritiro</dt><dd><b>{giornoMedio(p.dataInizio)}</b>{p.oraInizio && <span>ore {p.oraInizio}</span>}</dd></div>
                  <div><dt>Riconsegna</dt><dd><b>{giornoMedio(p.dataFine)}</b>{p.oraFine && <span>ore {p.oraFine}</span>}</dd></div>
                  <div><dt>Durata</dt><dd><b>{giorni > 0 ? `${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` : '—'}</b></dd></div>
                </dl>
              </Parte>

              <Parte Icona={User} titolo="Cliente">
                <div className="ric-contatti">
                  {p.telefono && (
                    <a className="ric-tel ric-tel--grande" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}><Phone size={18} aria-hidden="true" /> {p.telefono}</a>
                  )}
                  {p.emailCliente && <span className="ric-email">{p.emailCliente}</span>}
                </div>
                {(typeof p.etaConducente === 'number' || p.rilascioPatente) && (
                  <p className="ric-patente">
                    {[typeof p.etaConducente === 'number' ? `${p.etaConducente} anni` : null,
                      p.rilascioPatente ? `patente dal ${formattaData(p.rilascioPatente)}` : null].filter(Boolean).join(' · ')}
                    {neopatentato && <span className="ric-fin-tag"><TriangleAlert size={14} aria-hidden="true" /> Neopatentato</span>}
                  </p>
                )}
                {p.note && <p className="ric-nota"><MessageSquare size={16} aria-hidden="true" /><span>«{p.note}»</span></p>}
              </Parte>
            </div>

            <Parte Icona={ReceiptEuro} titolo="Conto da listino">
              <table className="ric-fin-conto">
                <tbody>
                  {righe.map((r) => (
                    <tr key={r.chiave}>
                      <td><b>{r.titolo}</b>{r.dettaglio && <small>{r.dettaglio}</small>}</td>
                      <td className="ric-fin-importo">{r.importo === null ? 'da decidere' : euro(r.importo)}</td>
                    </tr>
                  ))}
                  <tr className="ric-fin-totale">
                    <td>Totale</td>
                    <td className="ric-fin-importo">{listino === null ? 'da decidere' : euro(listino)}</td>
                  </tr>
                </tbody>
              </table>
              {(cauzione !== null || franchigie) && (
                <p className="ric-fuori">
                  <Shield size={15} aria-hidden="true" />
                  <span>
                    {cauzione !== null && <>Non nel prezzo: <b>cauzione {euro(cauzione)}</b>. </>}
                    {franchigie && <>Franchigia massima: {franchigie}.</>}
                  </span>
                </p>
              )}
            </Parte>
          </div>

          {/* Fuori dalla parte che scorre: prezzo e risposte si vedono sempre. */}
          <div className="ric-fin-piede">
            {kmDaPrezzare && (
              <p className="ric-fin-avviso"><b>Attenzione:</b> il listino non comprende i km dichiarati. Aggiungili tu al prezzo.</p>
            )}
            {inviato !== null && <p className="ric-fin-gia">Hai già inviato un preventivo di <b>{euro(inviato)}</b>.</p>}
            <div className="ric-mio">
              <label htmlFor="ric-scheda-prezzo">Il tuo prezzo</label>
              <div className="ric-campo ric-campo--prezzo">
                <input id="ric-scheda-prezzo" inputMode="decimal" value={prezzo} onChange={(e) => onPrezzo(e.target.value)} />
                <span aria-hidden="true">€</span>
              </div>
              <span className="ric-fin-diff" aria-live="polite">
                {listino === null && prezzo ? 'Nessun listino di confronto' : differenzaListino(prezzo, listino)}
              </span>
            </div>
            <div className="ric-risposte">
              <button type="button" className="ric-btn ric-btn--no" onClick={() => onRifiuta(p)}><X size={16} aria-hidden="true" /> Rifiuta</button>
              <button type="button" className="ric-btn" onClick={() => onPreventivo(p)}>
                <Mail size={16} aria-hidden="true" /> {inviato !== null ? 'Nuovo preventivo' : 'Invia preventivo'}
              </button>
              <button type="button" className="ric-btn ric-btn--si" onClick={() => onConferma(p)}><Check size={16} aria-hidden="true" /> Conferma, paga al ritiro</button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
