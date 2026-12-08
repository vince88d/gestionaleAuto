import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Clock, Copy, ListChecks, Mail, Percent, Plus, Trash2, X } from 'lucide-react';
import { euro } from '../utils/protezioni';
import { fuoriDalTotale, nuovaVoce, riepilogoVoci } from '../utils/componiPreventivo';
import { giornoMedio, millisRitiro, MODI_PAGAMENTO, ORE_PREVENTIVO, scadenzaPreventivo } from '../utils/richiesteSito';

// Il preventivo voce per voce: a sinistra gli importi da controllare, a destra
// quello che riceve il cliente. Il totale si somma da solo.
// Mockup: formiarent-documenti/mockup/gestionale-richiesta-componi-preventivo-v11.html
export default function ComponiPreventivo({
  richiesta: p, giorni, voci, onVoci, ore, onOre, pagamento, onPagamento, inSede, riferimento, errore, inCorso, onIndietro, onInvia,
}) {
  const { voci: pronte, totale, manca } = riepilogoVoci(voci);
  const fuori = fuoriDalTotale(p);
  const ritiroPassato = (millisRitiro(p.dataInizio, p.oraInizio) ?? Infinity) <= Date.now();
  const modi = MODI_PAGAMENTO.filter((m) => inSede || m.id === 'online');
  const scelto = modi.find((m) => m.id === pagamento) || modi[0];
  const cambia = (id, campi) => onVoci(voci.map((v) => (v.id === id ? { ...v, ...campi } : v)));
  // Lo staff aveva scritto un altro prezzo nella richiesta: si offre di pareggiare.
  const differenza = riferimento === null || manca ? 0 : Math.round((riferimento - totale) * 100) / 100;
  const pareggia = () => onVoci([...voci, differenza < 0
    ? nuovaVoce('sconto', -differenza)
    : { ...nuovaVoce('voce', differenza), nome: 'Altri costi' }]);

  return (
    <Dialog.Root open onOpenChange={(v) => { if (!v && !inCorso) onIndietro(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="DialogOverlay" />
        <Dialog.Content className="ric-fin ric-prev">
          <div className="ric-fin-testa">
            <div className="ric-fin-intesta">
              <Dialog.Title className="ric-fin-titolo ric-prev-titolo">Prepara il preventivo</Dialog.Title>
              <Dialog.Description className="ric-et">
                {p.cliente || 'Cliente'}: riceve un link per accettare. Fino alla scadenza l'auto resta tenuta.
              </Dialog.Description>
            </div>
            <button type="button" className="ric-fin-chiudi" aria-label="Chiudi" onClick={onIndietro} disabled={inCorso}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </div>

          <div className="ric-fin-corpo">
            <div className="ric-colonna ric-prev-voci">
              <section className="ric-parte">
                <h3><ListChecks size={22} strokeWidth={1.75} aria-hidden="true" />Le voci</h3>
                <ul>
                  {voci.map((v) => {
                    const daScrivere = !v.togli && v.testo.trim() === '';
                    return (
                      <li key={v.id} className={`ric-prev-voce ${daScrivere ? 'ric-prev-voce--manca' : ''}`}>
                        <div>
                          {v.togli && !v.fissa && v.tipo !== 'sconto' ? (
                            <input className="ric-prev-nome" aria-label="Nome della voce" placeholder="Es. consegna fuori sede"
                              value={v.nome} onChange={(e) => cambia(v.id, { nome: e.target.value })} />
                          ) : <b>{v.nome}</b>}
                          {v.sotto && <small>{v.sotto}</small>}
                        </div>
                        {v.togli && (
                          <button type="button" className="ric-prev-togli" aria-label={`Togli ${v.nome || 'la voce'}`} onClick={() => onVoci(voci.filter((x) => x.id !== v.id))}>
                            <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                        <span className="ric-prev-campo">
                          {v.tipo === 'sconto' && <span aria-hidden="true">−</span>}
                          <input inputMode="decimal" aria-label={`Importo: ${v.nome || 'voce aggiunta'}`} placeholder="scrivi"
                            value={v.testo} onChange={(e) => cambia(v.id, { testo: e.target.value })} />
                          <span aria-hidden="true">€</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="ric-prev-aggiungi">
                  <button type="button" onClick={() => onVoci([...voci, nuovaVoce('voce')])}><Plus size={18} strokeWidth={1.75} aria-hidden="true" /> Aggiungi una voce</button>
                  <button type="button" onClick={() => onVoci([...voci, nuovaVoce('sconto')])}><Percent size={18} strokeWidth={1.75} aria-hidden="true" /> Aggiungi uno sconto</button>
                </p>
              </section>
              <div className="ric-prev-totale">
                <p className="ric-totale">
                  <span>Totale del preventivo</span>
                  <b aria-live="polite">{euro(totale)}</b>
                </p>
                {manca && <p className="ric-prev-manca">{manca}</p>}
                {differenza !== 0 && (
                  <p className="ric-prev-manca">
                    Nella richiesta avevi scritto {euro(riferimento)}.{' '}
                    <button type="button" onClick={pareggia}>
                      {differenza < 0 ? `Aggiungi uno sconto di ${euro(-differenza)}` : `Aggiungi una voce di ${euro(differenza)}`}
                    </button>
                  </p>
                )}
              </div>
            </div>

            <div className="ric-fin-lato">
              <section className="ric-parte" aria-label="Cosa riceve il cliente">
                <h3><Mail size={22} strokeWidth={1.75} aria-hidden="true" />Cosa riceve il cliente</h3>
                <div className="ric-prev-foglio">
                  <p className="ric-prev-chi">
                    {p.categoria || '—'} (o simile)
                    <small>da {giornoMedio(p.dataInizio)}{p.oraInizio && ` ore ${p.oraInizio}`} a {giornoMedio(p.dataFine)}{p.oraFine && ` ore ${p.oraFine}`}{giorni > 0 && ` · ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}`}</small>
                  </p>
                  <ul>
                    {pronte.map((v, i) => <li key={i}><span>{v.nome}</span><b>{euro(v.importo)}</b></li>)}
                    <li className="ric-prev-somma"><span>Totale</span><b>{euro(totale)}</b></li>
                  </ul>
                  <p className="ric-prev-scade"><Clock size={18} strokeWidth={1.75} aria-hidden="true" /> {ritiroPassato
                    ? 'L\u2019ora del ritiro è già passata: il preventivo non si può inviare.'
                    : `Valido fino a ${scadenzaPreventivo(ore, Date.now(), p)}`}</p>
                  {fuori.length > 0 && (
                    <div className="ric-fuori">
                      <p className="ric-fuori-titolo">Non compresi nel totale</p>
                      <dl>{fuori.map((v) => <div key={v.nome}><dt>{v.nome}</dt><dd>{euro(v.importo)}</dd></div>)}</dl>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>

          <div className="ric-fin-piede">
            <div className="ric-prev-scelte">
              {modi.length > 1 && (
                <div className="ric-prev-validita">
                  <span id="ric-prev-pagamento"><b>Come paga il cliente?</b></span>
                  <div className="ric-seg" role="radiogroup" aria-labelledby="ric-prev-pagamento">
                    {modi.map((m) => (
                      <button key={m.id} type="button" role="radio" aria-checked={scelto.id === m.id} className={`ric-seg-voce ${scelto.id === m.id ? 'ric-seg-voce--on' : ''}`} onClick={() => onPagamento(m.id)}>
                        {m.etichetta}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="ric-prev-validita">
                <span id="ric-prev-validita"><b>Valido per</b></span>
                <div className="ric-seg" role="radiogroup" aria-labelledby="ric-prev-validita">
                  {ORE_PREVENTIVO.map((o) => (
                    <button key={o} type="button" role="radio" aria-checked={ore === o} className={`ric-seg-voce ${ore === o ? 'ric-seg-voce--on' : ''}`} onClick={() => onOre(o)}>
                      {o} ore
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {errore && <p className="ric-errore" role="alert">{errore}</p>}
            {modi.length > 1 && <p className="ric-prev-nota" aria-live="polite">{scelto.testo}</p>}
            <div className="ric-risposte">
              <button type="button" className="ric-btn" onClick={onIndietro} disabled={inCorso}>Indietro</button>
              <button type="button" className="ric-btn" onClick={() => onInvia(false)} disabled={inCorso || manca !== null || ritiroPassato}>
                <Copy size={18} strokeWidth={1.75} aria-hidden="true" /> Copia link per WhatsApp
              </button>
              <button type="button" className="ric-btn ric-btn--si" onClick={() => onInvia(true)} disabled={inCorso || manca !== null || ritiroPassato}>
                {inCorso ? 'Invio in corso…' : 'Invia email con il link'}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
