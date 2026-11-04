import {
  DOCUMENTI_SUGGERITO, REGOLE_DI_PARTENZA, normalizzaRegole, preparaRegole, regolePerSito, validaRegole,
} from './regole';

describe('regole del noleggio', () => {
  test('documento mancante: cauzione e franchigia visibili, il resto vuoto', () => {
    expect(normalizzaRegole(undefined)).toEqual(REGOLE_DI_PARTENZA);
    expect(regolePerSito(undefined)).toEqual({ carburante: null, documenti: null, cauzione: true, franchigia: true });
  });

  test('carburante: tipo sconosciuto diventa non scelto, testo tenuto solo per «Scrivo io»', () => {
    expect(normalizzaRegole({ carburante: { tipo: 'boh' } }).carburante.tipo).toBe('');
    expect(preparaRegole({ carburante: { tipo: 'pienoPieno', testo: 'avanzo' } }).carburante.testo).toBe('');
    expect(preparaRegole({ carburante: { tipo: 'testo', testo: '  Pieno  qui ' } }).carburante.testo).toBe('Pieno qui');
  });

  test('«Scrivo io il testo» senza testo non si salva', () => {
    expect(validaRegole({ carburante: { tipo: 'testo', testo: ' ' } })['carburante.testo']).toBeTruthy();
    expect(validaRegole({ carburante: { tipo: 'pienoPieno' } })).toEqual({});
  });

  test('testi troppo lunghi: errore', () => {
    const lungo = 'a'.repeat(401);
    expect(validaRegole({ documenti: { testo: lungo } })['documenti.testo']).toBeTruthy();
  });

  test('il sito non mostra regole spente o senza testo', () => {
    const base = { carburante: { mostra: true, tipo: 'pienoPieno' }, documenti: { mostra: true, testo: DOCUMENTI_SUGGERITO } };
    expect(regolePerSito(base).carburante).toEqual({ tipo: 'pienoPieno', testo: '' });
    expect(regolePerSito(base).documenti).toBe(DOCUMENTI_SUGGERITO);
    expect(regolePerSito({ ...base, carburante: { mostra: false, tipo: 'pienoPieno' } }).carburante).toBeNull();
    expect(regolePerSito({ ...base, documenti: { mostra: false, testo: 'x' } }).documenti).toBeNull();
    expect(regolePerSito({ documenti: { testo: '' } }).documenti).toBeNull();
    expect(regolePerSito({ carburante: { mostra: true, tipo: 'testo', testo: '' } }).carburante).toBeNull();
  });

  test('cauzione e franchigia si possono spegnere', () => {
    const r = regolePerSito({ cauzione: { mostra: false }, franchigia: { mostra: false } });
    expect(r.cauzione).toBe(false);
    expect(r.franchigia).toBe(false);
  });
});
