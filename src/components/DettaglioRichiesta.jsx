import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Calendar, Check, Clock, Gauge, Mail, Phone, ReceiptEuro, Shield, User, X } from 'lucide-react';
import { autoLibereRichiesta } from '../utils/autoLibereRichiesta';
import { statoPatente } from '../utils/neopatentati';
import { euro } from '../utils/protezioni';
import { formattaData } from '../utils/scadenze';
import { contoRichiesta, differenzaListino, giornoLungo, preventivoInviato, tempoRimasto } from '../utils/richiesteSito';

// Tutta la richiesta dal sito: chi e', quando, cosa ha scelto con il prezzo di
// listino, il prezzo da proporre e le tre risposte. Le conferme restano in
// RichiesteSito, che riceve il prezzo scritto qui.
// Mockup: formiarent-documenti/mockup/gestionale-richiesta-dettagli.html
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
  const km = p.chilometri;
  const kmDaPrezzare = righe.some((r) => r.chiave === 'km' && r.importo === null);
  const franchigie = protezione ? [
    typeof protezione.danni === 'number' ? `danni fino a ${euro(protezione.danni)}` : null,
    typeof protezione.furto === 'number' ? `furto fino a ${euro(protezione.furto)}` : null,
  ].filter(Boolean).join(', ') : '';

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
            <section>
              <h3><User size={18} aria-hidden="true" /> Cliente</h3>
              <dl className="ric-fin-dati">
                {p.telefono && (<><dt>Telefono</dt><dd>
                  <a className="ric-tel" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}><Phone size={18} aria-hidden="true" /> {p.telefono}</a>
                </dd></>)}
                {p.emailCliente && (<><dt>Email</dt><dd>{p.emailCliente}</dd></>)}
                {typeof p.etaConducente === 'number' && (<><dt>Età dichiarata</dt><dd>{p.etaConducente} anni</dd></>)}
                {p.rilascioPatente && (<><dt>Patente presa il</dt><dd>
                  {formattaData(p.rilascioPatente)}{neopatentato && <span className="ric-fin-tag">Neopatentato</span>}
                </dd></>)}
                {p.note && (<><dt>Note del cliente</dt><dd>«{p.note}»</dd></>)}
              </dl>
            </section>

            <section>
              <h3><Calendar size={18} aria-hidden="true" /> Noleggio</h3>
              <dl className="ric-fin-dati">
                <dt>Categoria</dt><dd><b>{p.categoria || '—'}</b></dd>
                <dt>Ritiro</dt><dd>{giornoLungo(p.dataInizio, p.oraInizio)}</dd>
                <dt>Riconsegna</dt><dd>{giornoLungo(p.dataFine, p.oraFine)}</dd>
                <dt>Durata</dt><dd><b>{giorni > 0 ? `${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}` : '—'}</b></dd>
                {libere && (<><dt>Auto libere</dt><dd>
                  {libere.quante === 0 ? <b>Nessuna in queste date</b> : <>
                    <b>{libere.quante}</b>{libere.quante < libere.auto.length ? ' tra: ' : ' · '}
                    {libere.auto.map((v) => `${[v.marca, v.modello].filter(Boolean).join(' ')} ${v.targa}`).join(', ')}
                    {libere.quante < libere.auto.length && <small className="ric-fin-nota">Le altre servono a prenotazioni o richieste ancora senza targa.</small>}
                  </>}
                </dd></>)}
              </dl>
            </section>

            <section>
              <h3><ReceiptEuro size={18} aria-hidden="true" /> Cosa ha scelto, con il prezzo di listino</h3>
              <table className="ric-fin-conto">
                <tbody>
                  {righe.map((r) => (
                    <tr key={r.chiave}>
                      <td><b>{r.titolo}</b>{r.dettaglio && <small>{r.dettaglio}</small>}</td>
                      <td className="ric-fin-importo">{r.importo === null ? 'da decidere' : euro(r.importo)}</td>
                    </tr>
                  ))}
                  <tr className="ric-fin-totale">
                    <td>Totale da listino</td>
                    <td className="ric-fin-importo">{listino === null ? 'da decidere' : euro(listino)}</td>
                  </tr>
                </tbody>
              </table>
              {protezione && (franchigie || typeof protezione.cauzione === 'number') && (
                <p className="ric-fin-info">
                  <Shield size={18} aria-hidden="true" />
                  <span>
                    {franchigie && <><b>Protezione {protezione.tipo === 'totale' ? 'totale' : 'base'}:</b> {franchigie}. </>}
                    {typeof protezione.cauzione === 'number' && <><b>Cauzione {euro(protezione.cauzione)}</b> da bloccare al ritiro (non è nel prezzo).</>}
                  </span>
                </p>
              )}
              {km?.nome && (
                <p className="ric-fin-info">
                  <Gauge size={18} aria-hidden="true" />
                  <span>
                    <b>Chilometri:</b> {km.nome}
                    {Number(km.kmInclusi) > 0 && !km.kmDichiarati ? `, ${km.kmInclusi} km inclusi` : ''}
                    {Number(km.kmInclusi) > 0 && Number(km.euroKmInPiu) > 0 ? `, poi ${euro(km.euroKmInPiu)} al km` : ''}.
                  </span>
                </p>
              )}
            </section>

            <section>
              <label className="ric-campo-etichetta" htmlFor="ric-scheda-prezzo">Prezzo che proponi al cliente</label>
              <p className="ric-campo-aiuto">
                Per tutto il noleggio. {listino === null ? 'Il listino non basta a calcolarlo: scrivilo tu.' : 'Parte dal listino: cambialo se fai uno sconto o aggiungi qualcosa.'}
                {inviato !== null && <> Hai già inviato un preventivo di <b>{euro(inviato)}</b>.</>}
              </p>
              {kmDaPrezzare && (
                <p className="ric-fin-avviso"><b>Attenzione:</b> il listino non comprende i km dichiarati. Aggiungili tu al prezzo.</p>
              )}
              <div className="ric-fin-prezzo">
                <div className="ric-campo">
                  <input id="ric-scheda-prezzo" inputMode="decimal" value={prezzo} onChange={(e) => onPrezzo(e.target.value)} />
                  <span aria-hidden="true">€</span>
                </div>
                <span className="ric-fin-diff" aria-live="polite">{differenzaListino(prezzo, listino)}</span>
              </div>
            </section>
          </div>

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
