# Regole di design del gestionale

Stato: **approvate il 07/12/2026**. Si applicano alle schermate nuove o rifatte,
a partire dalla finestra «Dettagli» di una richiesta. Le schermate vecchie si allineano quando
le rimaneggiamo, non tutte insieme.

## 0. Dove stanno i numeri

Colori, misure del testo, spazi e angoli di questo file sono variabili CSS in `src/styles/tokens.css`
(`--testo`, `--t-base`, `--sp-4`, `--r-campo`…). Le schermate nuove o rifatte usano quelle, non numeri scritti a mano:
se una misura cambia, si cambia lì.

## 1. Colori

| Nome | Valore | Si usa per |
|---|---|---|
| `--testo` | `#1e2a36` | titoli, valori, testo normale |
| `--testo-2` | `#455364` | etichette e spiegazioni |
| `--sfondo` | `#ffffff` | finestre e schede |
| `--sfondo-2` | `#f5f6f8` | colonna di riepilogo, zone di servizio |
| `--linea` | `#e3e8ee` | divisori e bordi di riquadri |
| `--bordo-campo` | `#8794a2` | bordo di campi e pulsanti secondari |
| `--primario` | `#1a6fb0` | l'azione principale e ciò che si clicca |
| `--primario-su` | `#14598d` | passaggio del mouse sul primario |
| `--ok` / `--ok-sfondo` | `#176b40` / `#e7f5ec` | disponibile, andato a buon fine |
| `--attenzione` / `--attenzione-sfondo` | `#7a5000` / `#fff4db` | scadenze, cose da controllare |
| `--errore` / `--errore-sfondo` | `#a93226` / `#fdecea` | rifiuti, blocchi, niente auto |

- **Ritiro e riconsegna** hanno un colore proprio, sull'icona del calendario: viola `#6b3fa0` e
  arancio `#b4530a`. Non si usano per altro.
- **Un solo colore primario.** Verde, giallo e rosso dicono uno stato, non decorano.
- Lo stato non si capisce mai dal solo colore: c'è sempre anche una scritta.
- **Stato in testa a una card** (es. Veicoli): fondo bianco, icona e scritta nel colore dello stato,
  linea sottile `--linea` sotto. Niente fasce colorate né barre sul lato.
- Tutte le coppie testo/sfondo qui sopra superano il contrasto 4,5:1.

## 2. Testo

Carattere di sistema. Solo cinque misure, **mai sotto 14 px**.

| Misura | Peso | Si usa per |
|---|---|---|
| 28 | 700 | il totale, il nome in testa alla finestra, i valori chiave (categoria, date) |
| 22 | 700 | titoli di sezione, telefono, prezzo da scrivere |
| 18 | 700 | la riga del totale, «Ritiro» e «Riconsegna», l'ora |
| 16 | 400 / 600 | testo, valori, pulsanti, campi |
| 14 | 400 | etichette e spiegazioni |

## 3. Spazi, angoli, misure

- Spazi: **4, 8, 12, 16, 24, 32**. Nient'altro.
  Dentro un gruppo 4-8, tra gruppi 16, tra sezioni 24, margine della finestra 24.
- Angoli: **8** per campi e pulsanti, **12** per riquadri e finestre, tondo per le etichette di stato.
- Pulsanti e campi alti almeno **44 px**.
- Su schermi bassi si stringono gli spazi, **mai il testo**.

## 4. Gerarchia e direzione

- Si legge da sinistra a destra e dall'alto in basso: **cosa e quando → chi → soldi → azione**.
- Una finestra ha un titolo; ogni sezione ha il titolo con icona (22 px) su una **fascia azzurra**
  (`#dbe7f3`, scritta `#12314f`).
- Tre livelli che si distinguono a colpo d'occhio: titolo di sezione, poi il dato (le etichette che contano,
  come «Ritiro», 18 px in grassetto scuro), poi il dettaglio (14 px grigio).
- Una disponibilità è una fascia verde o rossa; ciò che si apre ha un pulsante, non solo una scritta.
- **Un solo pulsante pieno per schermata**, in basso a destra. Il secondario ha il bordo,
  quello che elimina ha il bordo rosso, sfondo bianco, icona e scritta rosse (mai pieno); in un elenco, rifiutare resta solo testo rosso.
- Al massimo un riquadro per colonna, mai uno dentro l'altro.
  Dentro una sezione si separa con spazio e linee; la linea scura è solo sopra il totale.
- L'origine di una richiesta («dal sito») è un'etichetta scura sopra il nome, nella testata ferma.
- Un'auto in elenco ha foto, nome e targa.
- Gli elenchi lunghi stanno chiusi e si aprono a richiesta («Vedi veicoli»).
- Gli avvisi stanno vicino a ciò che riguardano.
- Nei conti ogni voce dice il tipo e poi la scelta («Protezione: **Base**»), e le voci sono divise per chi le ha
  decise (scelte del cliente, aggiunte in automatico).
- Nei conti, ciò che è compreso si scrive «0 €» con la spiegazione sotto, non «Inclusa».
- Un prezzo che va deciso a mano si scrive «Da decidere», e il totale dice cosa manca («Totale senza i km»).
- **Riepilogo a destra** (Nuova prenotazione): colonna a tutta altezza con fondo e linea a sinistra, dentro un solo riquadro. Tre gruppi separati da una linea sottile: quando (tipo 14, data 18, ora 14), chi e cosa (etichetta 14, valore 16 in grassetto), il conto. Ogni voce del conto: nome 16, dettaglio 14 grigio sotto, cifra 16 in grassetto a destra; gli avvisi («da controllare») stanno sotto il dettaglio. Valori ancora vuoti: 16 normale grigio, non in grassetto.
- Gli importi fuori dal totale (cauzione, franchigie) stanno in un riquadro dal bordo scuro, con icona,
  scritta a 16 px e importo a 18 px in grassetto: mai in grigio piccolo.

## 5. Icone

Solo lucide, 18 px (22 nei titoli di sezione), tratto 1,75, quando aggiungono un'informazione (scadenza, avviso, apri/chiudi).
