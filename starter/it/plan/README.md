# Piano di {{PROJECT_NAME}}

<!-- Una o due frasi: cos'è il prodotto e per chi. -->

Questo piano raccoglie le decisioni prese e le fasi di lavoro, una per file.

## Come si lavora a una fase

- Le fasi si creano in una sessione di pianificazione, che scrive solo `plan/` e si chiude con la conferma dell'utente e la proposta di `/clear`; poi una fase per sessione, ciascuna in una sessione nuova.
- Ogni fase ha un file `NN-nome.md` con obiettivo, stato, agenzie, backlog, criteri di accettazione e, a fine fase, «Fatto», «Verifiche», «Rilievi aperti» e «Retrospettiva» (modello: [00-base.md](00-base.md)).
- Si lavora su un branch `fase/fN-nome`, partendo da `develop`; le correzioni fuori fase su `fix/nome`.
- Le «proposte da confermare» nei file di fase si decidono con l'utente all'apertura di ciascuna.
- La fase si chiude con la procedura di CONVENTIONS §13.7: piano aggiornato, controlli, **un'unica conferma dell'utente**, poi commit, merge in `develop`, push, `tokensave sync` e `/clear`.
- Il merge in `main` è un rilascio a parte, solo su richiesta dell'utente (CONVENTIONS §13.8).

## Decisioni

| Tema | Decisione | Motivo | Stato |
|---|---|---|---|
| Struttura | Repository creato con `aigentrica-mcp init`: AGENTS, CONVENTIONS, plan, agenzie, audit e docs versionati; il server di AIgentrica e il pannello non stanno nel repository, ognuno li installa una volta sul suo computer con `npx -y @aigentrica/mcp@latest install` | Scelta dell'utente ({{DATE}}) | accettata |
| Agenzie | <!-- quali sono attive, quali tolte --> ; attivate solo quando un'attività lo richiede; ogni decisione finale passa dalla conferma dell'utente | <!-- F0 --> | |
| Stack | <!-- da decidere in F0 --> | | |
| Test | <!-- es. unitari con `node --test` su `src/lib`, e2e con Playwright su dati finti --> | | |
| Rilascio | <!-- solo in locale fino a FN; poi hosting, deploy solo dopo l'approvazione dell'utente --> | | |
| Lingua | Documentazione, piani, convenzioni e testi dell'interfaccia in italiano | Predefinito di `init` | accettata |
| Branch | `develop` per lo sviluppo, `main` per le versioni stabili; una fase = un branch `fase/fN-nome` | Predefinito di `init` | accettata |

<!-- Stato: «accettata», oppure «sostituita da «Tema»» quando una decisione successiva la sostituisce; la riga vecchia resta, e `check` verifica che il tema esista. -->

## Glossario

<!-- I termini dell'interfaccia e del dominio, con le scelte dell'utente e la data. -->

## Fasi

| Fase | File | Contenuto | Stato |
|---|---|---|---|
| F0 | [00-base.md](00-base.md) | Base tecnica: stack, struttura, verify, CI, tokensave, agenzie attive | da fare |

Ordine: F0 → FN in sequenza; ogni fase si apre dopo il merge della precedente.
