# Configurazione

Questa pagina serve a scegliere lingua, squadra, pannello e le altre impostazioni, per tutti i progetti o per uno solo.

[English](../../en/reference/configuration.md)

Lingua, squadra, pannello, avviso di versione, il [terminale](../dev-room.md), l'[aggiornamento automatico](installation.md#aggiornamento-automatico) e la sua attesa e la [cronologia delle sessioni](privacy-and-network.md#cronologia-delle-sessioni) si scelgono con un modulo, senza rilanciare `add` o `install`.

- **Quando.** Se il client mostra moduli (elicitation MCP, come Claude Code), il modulo compare alla prima chiamata ad AIgentrica di una sessione, finché non c'è una configurazione salvata. Dopo lo riapri con `/mcp__aigentrica__configure`. Se chiudi il primo modulo senza scegliere, si salvano i valori predefiniti e non ricompare.
- **Dove.** Le scelte si salvano sul tuo computer in `~/.aigentrica/config.json` (su Windows `C:\Users\<nome>\.aigentrica\config.json`), leggibile solo dal tuo utente, e valgono dalla sessione successiva in tutti i progetti senza [impostazioni loro](#impostazioni-di-un-progetto). Contiene solo queste scelte, per esempio `{"version": 1, "lang": "it", "agents": "aisa,aiwda-08", "panel": false, "updateCheck": true, "autoUpdate": true, "updateWaitHours": 24, "history": true}`; niente percorsi, progetti o date. Ad AIgentrica non arriva nulla.
- **Precedenza.** Le opzioni scritte nel comando del server (`--lang`, `--agents`, `--panel`, `--no-panel`, `--no-update-check`, `--no-auto-update`, `--no-history`) vincono sul file, una per una, e non compaiono nel modulo; le impostazioni di un progetto vincono su entrambi. `aigentrica-mcp install --drop <nome>` ne toglie una, per esempio `--drop no-panel`. `--no-ratings`, di una vecchia versione, è ancora accettata ma non cambia nulla.
- **Senza moduli** (anche l'estensione VS Code di Claude Code, che li dichiara ma li chiude senza mostrarli: il server se ne accorge e non salva nulla) `/mcp__aigentrica__configure` mostra la configurazione al modello, che può scrivere il file per te con il tuo permesso; oppure scrivilo a mano o usa le opzioni.
- Un file non valido (formato, chiavi o squadra sbagliati) si ignora, con una riga nei log del client, e il modulo lo riscrive. Per tornare ai predefiniti cancella il file.
- Con i [permessi minimi](installation.md#permessi-minimi) di Node il server non legge né scrive il file: usa le opzioni del comando.

## Impostazioni di un progetto

Un progetto può avere lingua, squadra e pannello suoi, acceso o spento, sopra quelli comuni, e una sua chiave di Stitch; anche «Agenti come subagent». Un progetto senza impostazioni sue segue i valori comuni, anche quando li cambi dopo.

```sh
aigentrica-mcp projects lang <nome o id> <it|en|common>
aigentrica-mcp projects agents <nome o id> <squadra|all|common>
aigentrica-mcp projects panel <nome o id> <on|off|common>
aigentrica-mcp projects subagents <nome o id> <on|off|common>
```

Oppure nel pannello: Sistema › Impostazioni di questo progetto. Valgono dalla prossima sessione di Claude Code in quella cartella. Il progetto deve essere nel [registro](../local-panel.md#più-progetti) (`projects add`).

- **Quale valore vale.** Quello del progetto, poi le opzioni scritte nel comando del server, poi le impostazioni comuni, poi il valore di partenza. Una cartella dentro un progetto registrato segue quel progetto. `status`, `doctor` e il pannello dicono da dove viene ogni valore.
- **Che cosa resta comune.** Aggiornamento automatico, la sua attesa, avviso di versione, terminale e cronologia delle sessioni sono uguali in tutti i progetti.
- **Conversazione nella Dev Room.** Se il pannello mostra la [conversazione con Claude](../dev-room.md#seguire-la-conversazione) si sceglie progetto per progetto, nella Dev Room o in Sistema. Non ha un valore comune: finché non rispondi, è spenta. Vale subito.
- **Dove.** Squadra, pannello, «Agenti come subagent» e conversazione in `~/.aigentrica/project-settings.json`, la lingua nel registro, leggibili solo dal tuo utente. Nella cartella del progetto non si scrive niente, tranne i subagent che aggiungi tu, e nessun file di AIgentrica che vi si trova viene letto per queste impostazioni: un repository clonato non può sceglierle così.
- **Il `.mcp.json` di un repository.** Se registra AIgentrica con opzioni come `--agents` o `--no-panel`, quelle valgono più delle tue impostazioni comuni, dopo che hai approvato quel server in Claude Code. Le impostazioni del progetto vincono comunque; `status` e il pannello lo mostrano e `doctor` avvisa.
- **I file dei subagent.** Con «Agenti come subagent» accesa il pannello dice quanti ne mancano in `.claude/agents/`, li elenca e li aggiunge dopo la tua conferma. Aggiunge solo quelli che mancano: i file che ci sono già non si cambiano né si tolgono. Se `.claude/agents` è un collegamento, dà invece il comando da lanciare.
- **Con il pannello di un progetto spento** le sue domande arrivano in chat; la cronologia continua, se era accesa. `panel --off` e `panel --on` cambiano il valore comune, e nominano i progetti che tengono il loro.
- **Una cartella spostata o un worktree di git** è un altro progetto per AIgentrica: registralo e dagli di nuovo le sue impostazioni.

## Chiave di Stitch

In Sistema › Impostazioni di questo progetto puoi aggiungere una chiave per il progetto, cambiarla o tornare a quella comune. Va solo nella configurazione privata di Claude Code (`~/.claude.json`, ambito local), mai nei file del progetto; AIgentrica non la conserva. In un repository git vale per tutto il repository, con le sottocartelle e i worktree, quindi due progetti nello stesso repository hanno la stessa chiave; senza git, solo per quella cartella. Senza il pannello, dalla cartella del progetto, in bash o zsh (la chiave resta nella cronologia della shell):

```sh
claude mcp add-json stitch '{"type":"http","url":"https://stitch.googleapis.com/mcp","headers":{"X-Goog-Api-Key":"<chiave>"},"timeout":600000}' --scope local
claude mcp remove stitch --scope local
```

Il secondo comando torna alla chiave comune. Se la tua voce comune ha un altro nome, usa quello.

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
