import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Car, Check, Clock, Mail, MessageSquare, Pencil, Phone, ReceiptEuro, Shield, TriangleAlert, User, X } from 'lucide-react';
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

// Un blocco della finestra, ben staccato dagli altri.
const Parte = ({ Icona, titolo, children }) => (
  <section className="ric-parte">
    <h3><span className="ric-parte-bollo" aria-hidden="true"><Icona size={20} /></span>{titolo}</h3>
    <div className="ric-parte-dentro">{children}</div>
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
  ].filter(Boolean).join(' · ') : '';
  const cauzione = typeof protezione?.cauzione === 'number' ? protezione.cauzione : null;

  return (
    <Dialog.Root open onOpenChange={(v) => { if (!v) onChiudi(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="DialogOverlay" />
        <Dialog.Content className="ric-fin" aria-describedby={undefined}>
          <div className="ric-fin-testa">
            <div>
              <Dialog.Title className="ric-fin-titolo">Richiesta di {p.cliente || 'cliente'}</Dialog.Title>
              <span className={`ric-tempo ${tempo.urgente ? 'ric-tempo--urgente' : ''}`}>
                <Clock size={15} aria-hidden="true" /> {tempo.testo}
              </span>
            </div>
            <button type="button" className="ric-fin-chiudi" aria-label="Chiudi" onClick={onChiudi}><X size={20} aria-hidden="true" /></button>
          </div>

          <div className="ric-fin-corpo">
            <Parte Icona={Car} titolo="Cosa vuole e quando">
              <div className="ric-cat">
                <div><span className="ric-et">Categoria richiesta</span><span className="ric-cat-nome">{p.categoria || '—'}</span></div>
                {libere && (libere.quante === 0 ? (
                  <div className="ric-libere ric-libere--zero">
                    <b><TriangleAlert size={20} aria-hidden="true" /> Nessuna auto libera</b>
                    <span>In queste date la categoria è piena.</span>
                  </div>
                ) : (
                  <div className="ric-libere">
                    <b><Check size={20} aria-hidden="true" /> {libere.quante} {libere.quante === 1 ? 'auto libera' : 'auto libere'}</b>
                    <span>{libere.quante < libere.auto.length ? 'Tra: ' : ''}{libere.auto.map(nomeAuto).join(' · ')}</span>
                    {libere.quante < libere.auto.length && <span>Le altre servono a prenotazioni o richieste ancora senza targa.</span>}
                  </div>
                ))}
              </div>
              <div className="ric-periodo">
                <div className="ric-giorno">
                  <span className="ric-et">Ritiro</span><b>{giornoMedio(p.dataInizio)}</b>{p.oraInizio && <span>ore {p.oraInizio}</span>}
                </div>
                <ArrowRight size={22} className="ric-freccia" aria-hidden="true" />
                <div className="ric-giorno">
                  <span className="ric-et">Riconsegna</span><b>{giornoMedio(p.dataFine)}</b>{p.oraFine && <span>ore {p.oraFine}</span>}
                </div>
                {giorni > 0 && <div className="ric-durata"><b>{giorni}</b><span>{giorni === 1 ? 'giorno' : 'giorni'}</span></div>}
              </div>
            </Parte>

            <Parte Icona={User} titolo="Chi è il cliente">
              <div className="ric-contatti">
                {p.telefono && (
                  <a className="ric-tel ric-tel--grande" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}><Phone size={20} aria-hidden="true" /> {p.telefono}</a>
                )}
                {p.emailCliente && <span className="ric-email"><Mail size={18} aria-hidden="true" /> {p.emailCliente}</span>}
              </div>
              {(typeof p.etaConducente === 'number' || p.rilascioPatente) && (
                <div className="ric-patente">
                  {typeof p.etaConducente === 'number' && <div><span className="ric-et">Età dichiarata</span><b>{p.etaConducente} anni</b></div>}
                  {p.rilascioPatente && (
                    <div>
                      <span className="ric-et">Patente presa il</span><b>{formattaData(p.rilascioPatente)}</b>
                      {neopatentato && <span className="ric-fin-tag"><TriangleAlert size={15} aria-hidden="true" /> Neopatentato</span>}
                    </div>
                  )}
                </div>
              )}
              {p.note && (
                <p className="ric-nota"><MessageSquare size={18} aria-hidden="true" /><span><span className="ric-et">Nota del cliente</span>«{p.note}»</span></p>
              )}
            </Parte>

            <Parte Icona={ReceiptEuro} titolo="Il conto da listino">
              <table className="ric-fin-conto">
                <tbody>
                  {righe.map((r) => (
                    <tr key={r.chiave}>
                      <td><b>{r.titolo}</b>{r.dettaglio && <small>{r.dettaglio}</small>}</td>
                      <td className="ric-fin-importo">{r.importo === null ? 'da decidere' : euro(r.importo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="ric-totale"><span>Totale da listino</span><b>{listino === null ? 'da decidere' : euro(listino)}</b></p>
              {(cauzione !== null || franchigie) && (
                <div className="ric-fuori">
                  {cauzione !== null && (
                    <div><Shield size={20} aria-hidden="true" /><span><span className="ric-et">Cauzione al ritiro (non è nel prezzo)</span><b>{euro(cauzione)}</b></span></div>
                  )}
                  {franchigie && (
                    <div><Shield size={20} aria-hidden="true" /><span><span className="ric-et">Franchigia: il cliente paga al massimo</span><b>{franchigie}</b></span></div>
                  )}
                </div>
              )}
            </Parte>
          </div>

          {/* Fuori dalla parte che scorre: il prezzo si vede sempre, sopra le risposte. */}
          <section className="ric-mio" aria-label="Il tuo prezzo">
            {kmDaPrezzare && (
              <p className="ric-fin-avviso"><b>Attenzione:</b> il listino non comprende i km dichiarati. Aggiungili tu al prezzo.</p>
            )}
            <div className="ric-mio-riga">
              <div className="ric-mio-testi">
                <label htmlFor="ric-scheda-prezzo"><Pencil size={18} aria-hidden="true" /> Quanto proponi al cliente per tutto il noleggio?</label>
                <span className="ric-fin-diff" aria-live="polite">{differenzaListino(prezzo, listino)}</span>
                {listino === null && <span className="ric-et">Il listino non basta a calcolarlo: scrivilo tu.</span>}
                {inviato !== null && <span className="ric-et">Hai già inviato un preventivo di <b>{euro(inviato)}</b>.</span>}
              </div>
              <div className="ric-campo ric-campo--grande">
                <input id="ric-scheda-prezzo" inputMode="decimal" value={prezzo} onChange={(e) => onPrezzo(e.target.value)} />
                <span aria-hidden="true">€</span>
              </div>
            </div>
          </section>

          <div className="ric-fin-piede">
            <button type="button" className="ric-btn ric-btn--no" onClick={() => onRifiuta(p)}><X size={18} aria-hidden="true" /> Rifiuta</button>
            <button type="button" className="ric-btn ric-btn--prev" onClick={() => onPreventivo(p)}>
              <Mail size={18} aria-hidden="true" /> {inviato !== null ? 'Nuovo preventivo con link' : 'Invia preventivo con link'}
            </button>
            <button type="button" className="ric-btn ric-btn--si" onClick={() => onConferma(p)}><Check size={18} aria-hidden="true" /> Conferma, paga al ritiro</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
