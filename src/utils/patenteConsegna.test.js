import {
  annullaCorrezionePatente, avviaCorrezionePatente, campiPatenteDaCorreggere, patenteConsegna,
} from './patenteConsegna';

const cliente = { patente: 'FDSAFDA', scadenzaPatente: '2026-10-31', rilascioPatente: '2023-10-01' };

describe('patente alla consegna', () => {
  test('senza correzione valgono prenotazione e scheda del cliente', () => {
    expect(patenteConsegna({ prenotazione: {}, cliente, documenti: {} })).toEqual({
      patente: 'FDSAFDA', scadenzaPatente: '2026-10-31', rilascioPatente: '2023-10-01', correzione: false,
    });
  });

  test('con la correzione valgono i dati scritti nella consegna', () => {
    const documenti = { correzionePatente: true, patente: ' u1a2b3c4d ', scadenzaPatente: '2036-09-12', rilascioPatente: '2026-09-12' };
    expect(patenteConsegna({ prenotazione: { patente: 'VECCHIA' }, cliente, documenti })).toEqual({
      patente: 'U1A2B3C4D', scadenzaPatente: '2036-09-12', rilascioPatente: '2026-09-12', correzione: true,
    });
  });

  test('si parte dai dati di adesso e si annulla senza lasciare tracce', () => {
    const avviati = avviaCorrezionePatente({ prenotazione: {}, cliente, documenti: { codiceFiscale: 'X' } });
    expect(avviati).toMatchObject({ correzionePatente: true, patente: 'FDSAFDA', scadenzaPatente: '2026-10-31', rilascioPatente: '2023-10-01', codiceFiscale: 'X' });
    expect(annullaCorrezionePatente(avviati)).toEqual({ codiceFiscale: 'X' });
  });

  test('nella scheda cambiano solo i campi scritti e diversi', () => {
    expect(campiPatenteDaCorreggere(cliente, { patente: 'FDSAFDA', scadenzaPatente: '2036-09-12', rilascioPatente: '' }))
      .toEqual({ scadenzaPatente: '2036-09-12' });
    expect(campiPatenteDaCorreggere(cliente, {})).toEqual({});
  });
});
