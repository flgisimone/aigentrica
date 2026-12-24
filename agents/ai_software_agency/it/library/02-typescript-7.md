# TypeScript 7.1

Fonte: typescript · Versione: 7.1 · Verificata il: 2026-12-24 · Da ricontrollare entro: 2027-03-24 · Ruoli: AISA-02, AISA-04, AISA-05, AISA-06, AISA-08, AISA-10, AISA-12

## Nozione
TypeScript 7.1 è stabile dal 17 dicembre 2026 (versione 7.1.2 su npm). TypeScript 7 è il compilatore riscritto in Go, circa dieci volte più veloce della 6.0; si installa sempre come pacchetto typescript e il comando resta tsc. La 6.0 è stata l'ultima versione sul codice JavaScript; per tenerla accanto alla 7 esiste il pacchetto @typescript/typescript6, con il comando tsc6.

Dalla 7.0 alcuni predefiniti sono diversi: strict è attivo, module è esnext, types è un elenco vuoto (si ripristina con il valore «*»), rootDir è la cartella del progetto. Sono errori opzioni già deprecate, fra cui target es5, downlevelIteration, moduleResolution node o node10 e classic, baseUrl, esModuleInterop a false.

La 7.0 non aveva un'API programmatica; la 7.1 ne porta una nuova, divisa in punti di ingresso (typescript/sync, typescript/async, typescript/fs, typescript/ast e altri). Porta anche i content mapper, il punto di estensione che permette a tsc di controllare formati come Vue, Astro e Svelte: si registrano nel tsconfig e alcuni sono ancora versioni preliminari. es2026 diventa un valore stabile di target e lib. Due cambiamenti possono far comparire errori nuovi in una build: i tipi del DOM aggiornati e i controlli più severi sui parametri di tipo distributivi.

## Come si applica
- L'API della 7.1 non è quella della 6.0: non dare per scontato che uno strumento scritto per la vecchia API funzioni sulla 7.1 perché un'API è tornata. L'annuncio non nomina typescript-eslint né Angular: controlla su ogni strumento (lint, editor, framework) quali versioni di TypeScript dichiara e, finché non supporta la 7.1, tieni per quello la 6.0 o il pacchetto typescript6.
- Il percorso consigliato passa dalla 6.0: un progetto che compila pulito sulla 6.0, senza ignoreDeprecations, dovrebbe compilare allo stesso modo sulla 7.0. Dalla 7.0 alla 7.1 esegui un controllo completo dei tipi e leggi gli errori nuovi.
- In un aggiornamento dalla 6.0 o precedenti elenca le opzioni del tsconfig che diventano errori e i predefiniti che cambiano (types, rootDir, strict), con la modifica proposta.
- Un content mapper è codice di terzi eseguito durante la build: valutalo come ogni altra dipendenza.
