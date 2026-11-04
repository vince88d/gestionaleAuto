import { db, auth } from '../components/firebase';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { preparaRegole } from '../utils/regole';

// «Regole del noleggio» (impostazioni/regole): le legge anche il sito (vedi utils/regole.js).
const REGOLE_DOC = ['impostazioni', 'regole'];

// In tempo reale. `dati` sono quelli grezzi del documento (undefined se mai salvato).
export function ascoltaRegole(onDati, onErrore) {
  return onSnapshot(
    doc(db, ...REGOLE_DOC),
    (snapshot) => onDati({ dati: snapshot.data(), esiste: snapshot.exists() }),
    onErrore,
  );
}

export async function salvaRegole(form) {
  await setDoc(doc(db, ...REGOLE_DOC), {
    ...preparaRegole(form),
    aggiornatoIl: serverTimestamp(),
    aggiornatoDa: auth.currentUser?.email || '',
  });
}
