# Quale modello scegliere

Slug: quale-modello · Descrizione: Modelli grandi e piccoli, livello di ragionamento, e come scegliere misurando invece che a intuito.

## In breve
Non tutti i compiti hanno bisogno del [modello linguistico](glossario.md#language-model) più grande. Un modello più piccolo, o lo stesso modello con un [livello di ragionamento](glossario.md#reasoning-effort) più basso, costa meno e spesso basta. Per sapere quando basta si misura su [casi di prova](glossario.md#test-case) con risposte note.

## L'idea
I fornitori offrono famiglie di modelli di taglie diverse. Per Anthropic, nei prezzi del 2026-12-24 usati nella fase F144, sono Fable, il più capace, Opus, Sonnet, intermedio, e Haiku, il più piccolo e veloce. Più il modello è grande, più costa ogni token e più in fretta consuma i limiti di un abbonamento.

Oltre al modello si può scegliere quanto deve ragionare prima di rispondere. Con un livello di ragionamento più alto il modello scrive più passaggi intermedi: sui problemi difficili aiuta, sui compiti meccanici è spesa in più.

La tentazione è usare sempre il modello migliore «per sicurezza». Ma un controllo meccanico, come verificare che ogni funzione abbia il suo test, non diventa più corretto con il modello più caro. Al contrario, un giudizio difficile, come valutare un'architettura, può peggiorare con un modello piccolo in modi che non vedi subito.

Il modo onesto di scegliere è misurare:

1. Prepara casi in cui conosci la risposta: progetti con difetti piantati, documenti con errori noti.
2. Esegui lo stesso compito con lo stesso testo su configurazioni diverse, più volte, perché c'è una parte di caso.
3. Conta i difetti trovati e i [rilievi falsi](glossario.md#false-finding), cioè i difetti inventati.
4. Fissa prima una soglia, per esempio «tutti i difetti del modello grande meno uno, nessun falso in più», e scegli il modello più piccolo che la supera.

Un rilievo falso pesa più di uno mancato: ti fa lavorare su un problema che non c'è e mina la fiducia nel resto del resoconto.

Lo stesso metodo ti dice se un'istruzione vale i token che costa. Tieni uguali il modello e il compito e cambia solo il testo: metà delle esecuzioni con le istruzioni, metà con il solo compito. Chi conta non deve sapere quale rapporto è quale, altrimenti tende a vedere ciò che si aspetta. Se i due gruppi si sovrappongono, la risposta onesta è «nessuna differenza vista», non la media che fa più bella figura.

Infine, la scelta non è per sempre. Escono modelli nuovi, cambiano i prezzi, cambiano i testi dei ruoli: una misura vale per la versione su cui l'hai fatta.

## In AIgentrica
La fase F24 ha fatto la prima misura, con questo metodo: sette casi di prova, quattro configurazioni (Opus con ragionamento medio come riferimento, Opus con ragionamento basso, Sonnet, Haiku), due esecuzioni ciascuna, 56 in tutto. I risultati sono in [examples/README.md](../../examples/README.md#f24-model-comparison-2026-11-19). Rispetto a Opus con ragionamento medio, sul compito finito e a prezzi del 2026-11-03, Sonnet è costato il 52% in meno e Haiku il 96% in meno, pur usando più token.

Ma la soglia decide ruolo per ruolo, e una misura invecchia. A dicembre la fase F144 ha rimisurato tutti i 56 ruoli sui modelli nuovi: cinque configurazioni, 598 esecuzioni, e come riferimento non più Opus ma la configurazione migliore di ogni ruolo. In 52 ruoli i tre modelli più grandi hanno trovato tutti i difetti ogni volta, quindi ha vinto il più economico fra quelli che reggono: Sonnet per 29 ruoli, Haiku per 21. Conta anche il formato: Haiku in molti ruoli ha trovato quanto gli altri, ma spesso ha dimenticato la firma chiesta dal testo, e lì non regge. Vedi [examples/README.md](../../examples/README.md#f144-every-role-on-five-configurations-2026-12-24), in inglese.

Il modello consigliato sta nel catalogo, nel campo `models` di [packages/catalog/src/departments.ts](../../packages/catalog/src/departments.ts), insieme all'effort. Quattro ruoli hanno il modello più caro, Fable: due direttori, perché con gli altri sfuggiva qualche difetto dell'intero reparto, e due ruoli di design, perché agli altri mancava il formato richiesto o avevano un falso. Un ruolo nuovo avrebbe `inherit`, cioè il modello che hai scelto tu, finché non viene misurato. Il server dice il modello consigliato nel testo dell'agente, e la scelta resta a te. Il catalogo [/agenti](/agenti) del sito permette di filtrare per modello.

Dalla fase F60 puoi ripetere la misura nel tuo ambiente con il tool `eval` del server, su cinque casi di prova inclusi nel pacchetto, uno per reparto. Copia il progetto, dà il compito a un subagent sul modello da misurare, abbina i rilievi ai difetti attesi senza modello e fa giudicare la causa alla cieca dal modello del tuo client; poi applica la stessa soglia. Vedi [Measuring an agent](../../packages/mcp/README.md#measuring-an-agent), in inglese.

Dalla fase F133 `eval` può eseguire un caso anche senza AIgentrica: lo stesso modello riceve solo il compito. Il valutatore vede id neutri sui rilievi, così non può distinguere da quelli i due rapporti. Il pannello, in «Misure», mostra i casi vinti, pari e persi, con i token in più. Un caso è vinto solo se ogni esecuzione con il metodo batte ogni esecuzione senza.

## Prova
Scegli un compito ripetitivo che fai spesso con il tuo assistente, per esempio «trova le funzioni senza test in questa cartella». Prepara una cartella di prova in cui sai già la risposta.

Eseguilo due volte con il modello che usi di solito e due volte con uno più piccolo (in Claude Code il comando `/model` lo cambia). Per ogni esecuzione annota:

- quante funzioni giuste ha trovato;
- quante ne ha segnalate per sbaglio;
- quanto ha consumato, se il tuo assistente lo mostra.

Se il modello piccolo supera la soglia che avevi fissato prima, usalo per quel compito.

## Termini
- [Modello linguistico](glossario.md#language-model)
- [Livello di ragionamento](glossario.md#reasoning-effort)
- [Caso di prova](glossario.md#test-case)
- [Rilievo falso](glossario.md#false-finding)
