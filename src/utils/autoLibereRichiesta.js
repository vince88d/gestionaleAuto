import { veicoliLiberiPerPrenotazione } from './assegnazioneVeicolo';
import { disponibiliPerCategoria } from './disponibilitaCategoria';

// Quante auto restano per una richiesta dal sito. Le targhe libere non bastano:
// prenotazioni dal sito senza targa e altre richieste in attesa (hold) occupano
// un posto della categoria senza dire quale. L'hold della richiesta stessa non
// conta. Restituisce { quante, auto } (auto = quelle con la targa libera).
export function autoLibereRichiesta(p, veicoli, prenotazioni, holds) {
  const auto = veicoliLiberiPerPrenotazione(p, veicoli, prenotazioni);
  const altriHold = (holds || []).filter((h) => h.prenotazioneId !== p.id);
  const posti = disponibiliPerCategoria(
    p.categoria, p.dataInizio, p.dataFine, veicoli, prenotazioni, altriHold, { escludiPrenotazioneId: p.id },
  );
  return { quante: Math.min(auto.length, posti), auto };
}
