import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CalendarArrowDown, CalendarArrowUp, Car, CarFront, Check, ChevronDown, ChevronRight, ChevronUp, CirclePlus, Clock, Gauge, Globe, Hourglass, LockKeyhole, ReceiptEuro, ShieldCheck, TriangleAlert, User, UserPlus, Wallet, X } from 'lucide-react';
import { autoLibereRichiesta } from '../utils/autoLibereRichiesta';
import { statoPatente } from '../utils/neopatentati';
import { euro } from '../utils/protezioni';
import { formattaData } from '../utils/scadenze';
import { contoRichiesta, differenzaListino, giornoMedio, modoPagamento, preventivoInviato, scadenzaPreventivo, tempoRimasto, telefonoLeggibile } from '../utils/richiesteSito';

// Tutta la richiesta dal sito: chi e', quando, cosa ha scelto con il prezzo di
// listino, il prezzo da proporre e le tre risposte. Le conferme restano in
// RichiesteSito, che riceve il prezzo scritto qui.
// Mockup: formiarent-documenti/mockup/gestionale-richiesta-dettagli-v8.html (B) e gestionale-richiesta-conto-v10.html
const nomeAuto = (v) => [v.marca, v.modello].filter(Boolean).join(' ');

// Una delle auto libere: la foto caricata in Veicoli (o l'icona), nome e targa.
const AutoLibera = ({ v }) => (
  <li>
    <span className="ric-auto-foto">
      {v.immagine ? <img src={v.immagine} alt="" /> : <Car size={22} strokeWidth={1.75} aria-hidden="true" />}
    </span>
    <span><b>{nomeAuto(v)}</b><span className="ric-targa">{v.targa}</span></span>
  </li>
);

// Un blocco della finestra: titolo con icona su fascia azzurra.
export const Parte = ({ Icona, titolo, children }) => (
  <section className="ric-parte">
    <h3><Icona size={22} strokeWidth={1.75} aria-hidden="true" />{titolo}</h3>
    {children}
  </section>
);

// Ogni voce del conto: che tipo e' e, in grassetto, cosa c'e' dentro.
export function voceConto(r, p) {
  const base = { chiave: r.chiave, importo: r.importo, dettaglio: r.dettaglio };
  if (r.chiave === 'noleggio') return { ...base, Icona: Car, tipo: 'Noleggio', valore: p.categoria || '' };
  if (r.chiave === 'protezione') {
    return {
      ...base, Icona: ShieldCheck, tipo: 'Protezione', valore: p.protezione.tipo === 'totale' ? 'Totale' : 'Base',
      dettaglio: r.dettaglio || 'per tutto il noleggio',
    };
  }
  if (r.chiave === 'km') {
    const dichiarati = Number(p.chilometri.kmDichiarati);
    const nome = r.titolo.replace(/^Km\s+/i, '');
    return {
      ...base, Icona: Gauge, tipo: 'Chilometri',
      valore: dichiarati > 0 ? `${dichiarati.toLocaleString('it-IT')} dichiarati` : nome.charAt(0).toUpperCase() + nome.slice(1),
    };
  }
  if (r.chiave === 'giovane') {
    return {
      ...base, Icona: UserPlus, tipo: 'Supplemento', valore: 'giovane conducente',
      dettaglio: p.giovaneConducente.eta ? `perché ha ${r.dettaglio}` : r.dettaglio,
    };
  }
  return { ...base, Icona: CirclePlus, tipo: 'Extra', valore: r.titolo };
}

// Il conto diviso per capire chi ha deciso cosa.
export const gruppiConto = (voci) => [
  { titolo: null, voci: voci.filter((v) => v.chiave === 'noleggio') },
  { titolo: 'Scelto dal cliente sul sito', voci: voci.filter((v) => !['noleggio', 'giovane'].includes(v.chiave)) },
  { titolo: 'Aggiunto in automatico', voci: voci.filter((v) => v.chiave === 'giovane') },
].filter((g) => g.voci.length > 0);

export default function DettaglioRichiesta({
  richiesta, giorni, veicoli, prenotazioni, holds, adesso, modoKm, prezzo, onPrezzo, onChiudi, onConferma, onPreventivo, onRifiuta,
}) {
  if (!richiesta) return null;
  const { prenotazione: p, scadeMs, scaduta } = richiesta;
  const tempo = scaduta ? { testo: 'Scaduta: conferma solo se l\'auto è ancora libera', urgente: true } : tempoRimasto(scadeMs, adesso);
  const { righe, listino } = contoRichiesta(p, giorni, { modoKm });
  const inviato = preventivoInviato(p);
  // Preventivo ancora valido: la mossa tocca al cliente.
  const inAttesa = inviato !== null && !scaduta;
  const neopatentato = statoPatente(p.rilascioPatente, p.dataInizio).neopatentato === true;
  const libere = veicoli ? autoLibereRichiesta(p, veicoli, prenotazioni, holds) : null;
  const protezione = p.protezione;
  const kmDaPrezzare = righe.some((r) => r.chiave === 'km' && r.importo === null);
  const senzaKm = kmDaPrezzare && listino !== null;
  const differenza = differenzaListino(prezzo, listino);
  // Cio' che il cliente paga solo in certi casi: sta fuori dal totale.
  const fuori = [
    ['cauzione', Wallet, 'Cauzione da lasciare al ritiro'],
    ['danni', CarFront, "Danni all'auto: paga al massimo"],
    ['furto', LockKeyhole, 'Furto: paga al massimo'],
  ].filter(([chiave]) => typeof protezione?.[chiave] === 'number');

  return (
    <Dialog.Root open onOpenChange={(v) => { if (!v) onChiudi(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="DialogOverlay" />
        <Dialog.Content className="ric-fin" aria-describedby={undefined}>
          <div className="ric-fin-testa">
            <div className="ric-fin-intesta">
              <span className="ric-fin-origine"><Globe size={18} strokeWidth={1.75} aria-hidden="true" /> Richiesta di noleggio dal sito</span>
              <Dialog.Title className="ric-fin-titolo">{p.cliente || 'Cliente'}</Dialog.Title>
            </div>
            <span className={`ric-tempo ${tempo.urgente ? 'ric-tempo--urgente' : ''}`}>
              <Clock size={18} strokeWidth={1.75} aria-hidden="true" /> {tempo.testo}
            </span>
            <button type="button" className="ric-fin-chiudi" aria-label="Chiudi" onClick={onChiudi}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </div>

          {/* A sinistra noleggio e cliente, a destra i soldi. */}
          <div className="ric-fin-corpo">
            <div className="ric-colonna">
              <Parte Icona={Car} titolo="Noleggio">
                <span className="ric-et">Categoria richiesta</span>
                <span className="ric-cat-nome">{p.categoria || '—'}</span>
                <div className="ric-quando">
                  <div className="ric-periodo">
                    <div className="ric-giorno">
                      <span className="ric-et"><CalendarArrowUp size={18} strokeWidth={1.75} aria-hidden="true" /> Ritiro</span><b>{giornoMedio(p.dataInizio)}</b>{p.oraInizio && <span>ore {p.oraInizio}</span>}
                    </div>
                    {giorni > 0 && <span className="ric-durata">{giorni} {giorni === 1 ? 'giorno' : 'giorni'}</span>}
                    <div className="ric-giorno">
                      <span className="ric-et"><CalendarArrowDown size={18} strokeWidth={1.75} aria-hidden="true" /> Riconsegna</span><b>{giornoMedio(p.dataFine)}</b>{p.oraFine && <span>ore {p.oraFine}</span>}
                    </div>
                  </div>
                  {libere && (libere.quante === 0 ? (
                    <div className="ric-libere ric-libere--zero">
                      <TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
                      <span><b>Nessuna auto disponibile.</b> In queste date la categoria è piena.</span>
                    </div>
                  ) : (
                    <details className="ric-libere">
                      <summary>
                        <b><Check size={18} strokeWidth={1.75} aria-hidden="true" /> {libere.quante} {libere.quante === 1 ? 'auto disponibile' : 'auto disponibili'}</b>
                        <span className="ric-libere-apri ric-chiuso">Vedi veicoli <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" /></span>
                        <span className="ric-libere-apri ric-aperto">Nascondi veicoli <ChevronUp size={18} strokeWidth={1.75} aria-hidden="true" /></span>
                      </summary>
                      <ul>{libere.auto.map((v) => <AutoLibera key={v.targa} v={v} />)}</ul>
                      {libere.quante < libere.auto.length && (
                        <p>Di queste ne restano {libere.quante}: le altre servono a prenotazioni o richieste ancora senza targa.</p>
                      )}
                    </details>
                  ))}
                </div>
              </Parte>

              <Parte Icona={User} titolo="Cliente">
                <div className="ric-dati">
                  {p.telefono && (
                    <div>
                      <span className="ric-et">Telefono</span>
                      <a className="ric-tel ric-tel--grande" href={`tel:${String(p.telefono).replace(/\s/g, '')}`}>{telefonoLeggibile(p.telefono)}</a>
                    </div>
                  )}
                  {p.emailCliente && <div><span className="ric-et">Email</span>{p.emailCliente}</div>}
                  {typeof p.etaConducente === 'number' && <div><span className="ric-et">Età dichiarata</span>{p.etaConducente} anni</div>}
                  {p.rilascioPatente && (
                    <div>
                      <span className="ric-et">Patente presa il</span>{formattaData(p.rilascioPatente)}
                      {neopatentato && <span className="ric-fin-tag"><TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" /> Neopatentato</span>}
                    </div>
                  )}
                </div>
                {p.note && <p className="ric-nota"><span className="ric-et">Nota del cliente</span>«{p.note}»</p>}
              </Parte>
            </div>

            <div className="ric-fin-lato">
              <Parte Icona={ReceiptEuro} titolo="Conto da listino">
                <table className="ric-fin-conto">
                  {gruppiConto(righe.map((r) => voceConto(r, p))).map((g) => (
                    <tbody key={g.titolo || 'noleggio'}>
                      {g.titolo && <tr className="ric-conto-gruppo"><th colSpan={3} scope="rowgroup">{g.titolo}</th></tr>}
                      {g.voci.map((v) => (
                        <tr key={v.chiave}>
                          <td className="ric-conto-icona"><v.Icona size={22} strokeWidth={1.75} aria-hidden="true" /></td>
                          <td>
                            <span className="ric-conto-tipo">{v.tipo}{v.valore && ':'}</span> <b>{v.valore}</b>
                            {v.dettaglio && <small>{v.dettaglio}</small>}
                          </td>
                          <td className={`ric-fin-importo ${v.importo === null ? 'ric-da-decidere' : ''}`}>{v.importo === null ? 'Da decidere' : euro(v.importo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
                <p className="ric-totale">
                  <span>{senzaKm ? 'Totale senza i km' : 'Totale da listino'}</span>
                  <b className={listino === null ? 'ric-da-decidere' : ''}>{listino === null ? 'Da decidere' : euro(listino)}</b>
                </p>
                {fuori.length > 0 && (
                  <div className="ric-fuori">
                    <p className="ric-fuori-titolo">Da pagare a parte, non nel totale</p>
                    <dl>
                      {fuori.map(([chiave, Icona, nome]) => (
                        <div key={chiave}>
                          <dt><Icona size={18} strokeWidth={1.75} aria-hidden="true" />{nome}</dt>
                          <dd>{euro(protezione[chiave])}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </Parte>
            </div>
          </div>

          {/* Fuori dalla parte che scorre: prezzo e risposte si vedono sempre. */}
          <div className="ric-fin-piede">
            {inAttesa ? (
              <>
                <div className="ric-attesa">
                  <Hourglass size={22} strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <b>In attesa del cliente</b>
                    <span>Preventivo di {euro(inviato)}, {modoPagamento(p).breve}{scadeMs ? `. Scade ${scadenzaPreventivo(0, scadeMs)}` : ''}.</span>
                  </div>
                </div>
                <div className="ric-risposte">
                  <button type="button" className="ric-btn ric-btn--no" onClick={() => onRifiuta(p)}>Annulla richiesta</button>
                  <button type="button" className="ric-btn" onClick={() => onPreventivo(p)}>
                    Modifica preventivo <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
                <button type="button" className="ric-telefono" onClick={() => onConferma(p)}>Ha accettato al telefono?</button>
              </>
            ) : (
              <>
              <div className="ric-mio">
                <div>
                  <label htmlFor="ric-scheda-prezzo">Il tuo prezzo</label>
                  <span className="ric-fin-diff" aria-live="polite">
                    {listino === null && prezzo ? 'Nessun listino di confronto' : senzaKm ? differenza.replace('listino', 'listino senza km') : differenza}
                  </span>
                  {inviato !== null && <span className="ric-fin-diff">Hai già inviato {euro(inviato)}</span>}
                </div>
                <div className="ric-campo ric-campo--prezzo">
                  <input id="ric-scheda-prezzo" inputMode="decimal" value={prezzo} onChange={(e) => onPrezzo(e.target.value)} />
                  <span aria-hidden="true">€</span>
                </div>
              </div>
              {kmDaPrezzare && (
                <p className="ric-fin-avviso"><TriangleAlert size={18} strokeWidth={1.75} aria-hidden="true" /> Il listino non comprende i km {Number(p.chilometri.kmDichiarati) > 0 ? 'dichiarati' : 'illimitati'}: aggiungili tu al prezzo.</p>
              )}
              <div className="ric-risposte">
                <button type="button" className="ric-btn ric-btn--no" onClick={() => onRifiuta(p)}>Rifiuta</button>
                <button type="button" className="ric-btn" onClick={() => onPreventivo(p)}>
                  {inviato !== null ? 'Nuovo preventivo' : 'Prepara preventivo'}
                  <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button type="button" className="ric-btn ric-btn--si" onClick={() => onConferma(p)}>Conferma, paga al ritiro</button>
              </div>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
