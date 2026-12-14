# AIgentrica MCP

[![AIgentrica MCP su mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[English](README.md)

Il server MCP di AIgentrica: gli agenti IA dei reparti (AIBPD, AICA, AIPCA, AISA, AIWDA) usabili nel tuo progetto da Claude Code o da qualsiasi client MCP.

Ogni agente è un ruolo con un metodo e dei limiti dichiarati, per esempio `AISA-02 · ALTAIR`, Senior Software Architect, o `AIPCA-03 · DUBHE`, Senior Privacy Legal Specialist. Il server dà al modello le regole comuni del reparto e il file di ruolo dell'agente, presi da [`agents/`](https://github.com/flgisimone/aigentrica/tree/main/agents), e il modello lavora nel tuo progetto con quelle istruzioni.

## Cosa fa e cosa non fa

- Il server gira solo in locale: lo avvia il client sul tuo computer e i due comunicano con stdio. Il server non ha una parte remota.
- Come contenuto legge solo i file di `agents/` inclusi nel pacchetto, una volta all'avvio. Il testo che arriva al modello è quello di quei file: puoi leggerlo prima di usarlo.
- Il server scrive la tua [configurazione](#configurazione) in `~/.aigentrica/config.json`, solo dopo che hai risposto al modulo, e da 1.16.0, con il pannello acceso, lo [storico delle sessioni](#storico-delle-sessioni) in `~/.aigentrica/history/`, che non esce dal computer; gli altri file li scrive solo il comando [`init`](#nuovo-progetto), quando lo lanci tu. Non registra e non ha telemetria. Si collega a internet in due casi:
  - verso AIgentrica, quando confermi la [valutazione di un agente](#valutazioni), e invia solo voto, commento e versione, o quando confermi l'invio dei [totali di token](#totali-di-token), e invia solo numeri di token per giorno, agente, modello ed effort, o quando confermi la proposta di un [tuo progetto](#mostra-il-tuo-progetto), e invia solo i campi del modulo; `--no-ratings` spegne tutti e tre;
  - verso il registro npm, all'avvio, per sapere se c'è una [versione nuova](#aggiornare-e-disinstallare): è una richiesta senza dati, npm vede solo indirizzo IP e programma, come quando npx scarica il pacchetto; `--no-update-check` lo spegne.

  Con `--no-ratings --no-update-check` non si collega mai. Apre anche, di predefinito, una pagina solo sul tuo computer: vedi [Pannello locale](#pannello-locale); `--no-panel` la spegne.
- Non esegue niente nel tuo progetto. Dà soltanto istruzioni al modello: quello che il modello fa nel progetto dipende dal client e dai permessi che gli concedi.
- **Dove vanno i dati.** Il testo dell'agente, il compito e i file che il modello legge nel tuo progetto vanno al fornitore del modello attraverso il tuo client, secondo le condizioni di quel fornitore. AIgentrica non li riceve. Nel compito non inserire dati personali, segreti o dati di clienti che non servono.
- Gli agenti sono IA: le loro conclusioni sono proposte da verificare. Gli agenti di privacy e sicurezza non sostituiscono un DPO, un avvocato o un responsabile della sicurezza, e i loro rilievi non sono una certificazione di conformità.

### Cosa fa il server e cosa fa il modello

Il server non chiama modelli, non usa chiavi API e non paga inferenza. Compone i testi degli agenti dal catalogo, tiene lo stato della sessione (agenti in uso, resoconti, domande del pannello) e fa i controlli che non hanno bisogno di un modello. Il ragionamento, cioè leggere il progetto, decidere e scrivere, resta al tuo client e al modello che usi, con il tuo abbonamento o la tua chiave. Un'integrazione facoltativa entra solo se non costa niente e non diventa una dipendenza obbligatoria.

Nei termini di «agente = modello + harness», AIgentrica non è un harness: il ciclo di ragionamento, azione e osservazione, gli strumenti, la sandbox, i permessi e la compattazione del contesto sono del client (Claude Code). AIgentrica è lo strato di metodo e governance sopra quell'harness: i ruoli, l'ordine in cui lavorano, il piano con le fasi, i controlli senza modelli e le conferme che dà l'utente. Dove il client lo permette, le conferme non sono solo testo: `init` scrive [regole di conferma](#conferme) che Claude Code fa rispettare.

Quanto testo restituisce il server, per agente e per componente (regole comuni, ruolo, biblioteca…): `npm run -s agent-text -- --sizes` in un clone del repository. I byte sono misurati, i token stimati (byte / 4).

### Cosa resta sul computer

Per ogni tool, comando e pagina, se resta sul tuo computer o cosa esce, verso chi e quando. Il testo che il modello legge e scrive va comunque al fornitore del modello attraverso il tuo client (vedi sopra).

| Tool, comando o pagina | Cosa esce dal computer, e quando |
|---|---|
| `list_agents`, `agent`, `library` e i prompt degli agenti | niente: leggono `agents/` del pacchetto |
| `check`, tool e comando | niente: leggono `plan/` e `audit/` della cartella del progetto |
| `eval`, tool e comando | niente: copiano un caso di prova del pacchetto in una cartella temporanea e scrivono il risultato in `~/.aigentrica/eval/` |
| `report`, `ask_user`, `open_panel` e il [pannello](#pannello-locale) | niente: memoria del server e pagina su `127.0.0.1`, che legge `plan/`, `audit/`, `git status` e i conteggi di token di Claude Code; da 1.16.0 chiamate, resoconti, domande e risposte vanno anche nello [storico delle sessioni](#storico-delle-sessioni) in `~/.aigentrica/history/` |
| `design` (con il pannello) | niente: scrive `design/<progetto>/` della cartella del progetto (brief, HTML delle schermate, `design.json`) e chiede le tue approvazioni nel pannello. Stitch è un server MCP del tuo client: AIgentrica non lo chiama mai. Nel pannello l'anteprima di una schermata carica la CDN di Tailwind e Google Fonts, che le schermate di Stitch usano (vedi [Design Studio](#design-studio)) |
| `history` | niente: mostra o cancella lo [storico delle sessioni](#storico-delle-sessioni) |
| `doctor`, `status` | niente: leggono l'installazione, `~/.aigentrica/`, `plan/` e `audit/`; `doctor` fa anche il controllo della versione qui sotto, salvo `--no-update-check` |
| `backup` | niente: copia `~/.aigentrica/` in una cartella del tuo computer, o la riporta con `--restore` |
| `/mcp__aigentrica__configure` | niente: scrive solo `~/.aigentrica/config.json` |
| `rate_agent`, `/mcp__aigentrica__rate`, «Valuta» nel pannello | voto, commento e versione, ad AIgentrica, dopo l'anteprima e il tuo sì |
| `share_usage`, «Condividi i totali» nel pannello | totali di token per giorno, agente, modello ed effort, ad AIgentrica, dopo l'anteprima e il codice di conferma |
| `share_usage` con `what: "measurements"`, «Invia le misure» nel pannello | i risultati di `eval`: caso, agente, modello, effort e client da elenchi chiusi, difetti trovati e conteggi, ad AIgentrica, dopo l'anteprima e il codice di conferma |
| `submit_project`, `/mcp__aigentrica__project` | i campi del modulo, ad AIgentrica, dopo la tua conferma |
| controllo della versione | all'avvio una richiesta senza dati al registro npm; `--no-update-check` la spegne |
| `init`, `reminder` e il [promemoria](#promemoria) che scrivono | niente: scrive i file del progetto; l'hook stampa una riga in locale |
| `add`, `install` | `install` scarica il pacchetto da npm (`npm install -g`), come `npx`; poi registrano il server con `claude mcp add` |

`--no-ratings` toglie le righe che inviano ad AIgentrica: con `--no-ratings --no-update-check` non esce niente.

## Installazione

Serve Node 22 o successivo, con npm. I comandi sono gli stessi su Mac, Windows (PowerShell o cmd) e Linux.

**Su tutto il computer (consigliato)**, per Claude Code:

```sh
npx -y @aigentrica/mcp@2.0.0 install
```

Installa il pacchetto con `npm install -g` e lo registra in Claude Code con ambito `user`: ogni progetto che apri ha già AIgentrica. Il server parte con `node` dalla cartella globale di npm: parte in fretta e funziona anche offline. Riavvia Claude Code e controlla con `claude mcp list`.

**Senza installare nulla**, per Claude Code:

```sh
npx -y @aigentrica/mcp@2.0.0 add
```

Registra il server avviato con npx (su Windows `cmd /c npx`), che al primo avvio scarica il pacchetto nella sua cache. L'ambito è `user`, tutti i tuoi progetti; con `--project` scrive `.mcp.json` nella cartella corrente, da condividere con il team (vale per il sistema su cui l'hai creato), con `--local` vale solo per il progetto corrente e solo per te. Per il team, dalla cartella del progetto:

```sh
npx -y @aigentrica/mcp@2.0.0 add --project
```

Le opzioni del server (`--lang`, `--agents`, `--no-panel`, `--no-ratings`, `--no-update-check`) si aggiungono in fondo a `install` e `add`, che le passano al server. Lanciati di nuovo, sostituiscono la registrazione di AIgentrica nello stesso ambito. Se mancano Node 22, npm o il comando `claude`, lo dicono e stampano i comandi da lanciare a mano.

La versione resta quella indicata finché non la cambi tu: un aggiornamento dei ruoli non arriva senza che tu lo scelga. Vedi [Aggiornare e disinstallare](#aggiornare-e-disinstallare).

**A mano in Claude Code**, senza `install` né `add`:

```sh
claude mcp add --scope user aigentrica -- npx -y @aigentrica/mcp@2.0.0
```

Su Windows: `claude mcp add --scope user aigentrica -- cmd /c npx -y @aigentrica/mcp@2.0.0`.

**Altri client MCP**: aggiungi il server alla configurazione del client, di solito un file JSON come questo:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "npx",
      "args": ["-y", "@aigentrica/mcp@2.0.0"]
    }
  }
}
```

Su Windows:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "cmd",
      "args": ["/c", "npx", "-y", "@aigentrica/mcp@2.0.0"]
    }
  }
}
```

**Permessi minimi (consigliato).** Installa il pacchetto in una cartella sua e avvialo con il permission model di Node: il server può solo leggere quella cartella, e Node blocca scritture su file, connessioni di rete e processi figli. Il server non ne ha bisogno, quindi funziona uguale; i permessi limitano i danni di un eventuale difetto futuro. Con questi permessi l'invio di una [valutazione](#valutazioni) fallisce con un messaggio chiaro e il controllo della versione non parte: se vuoi votare gli agenti aggiungi `--allow-net`, altrimenti aggiungi `--no-ratings --no-update-check` in fondo al comando. Il [pannello](#pannello-locale) con questi permessi non parte. Il tool `check` non legge `plan/` e `audit/` e lo dice, invece di rispondere «nessun problema di formato»: per usarlo aggiungi un altro `--allow-fs-read` con la cartella del progetto.

```sh
npm install -g --ignore-scripts @aigentrica/mcp@2.0.0
npm root -g
```

Con la cartella stampata da `npm root -g` al posto di `/cartella/globale`:

```sh
claude mcp add --scope user aigentrica -- node --permission --allow-fs-read=/cartella/globale/@aigentrica/mcp /cartella/globale/@aigentrica/mcp/dist/mcp/src/server.js
```

Su Windows la cartella è di solito `C:\Users\<nome>\AppData\Roaming\npm\node_modules`; se contiene spazi, metti fra virgolette il percorso e l'intera opzione:

```sh
claude mcp add --scope user aigentrica -- node --permission "--allow-fs-read=C:\Users\<nome>\AppData\Roaming\npm\node_modules\@aigentrica\mcp" "C:\Users\<nome>\AppData\Roaming\npm\node_modules\@aigentrica\mcp\dist\mcp\src\server.js"
```

**Provenienza.** Il pacchetto è pubblicato dalla CI del repository con provenance: su npm si vede da quale commit è stato costruito, e `npm audit signatures` nel tuo progetto ne verifica la firma.

**Da un clone**, per lavorare su AIgentrica: `npm ci` nella root del repository, poi al posto del comando npx `node --permission --allow-fs-read=/percorso/di/aigentrica /percorso/di/aigentrica/packages/mcp/src/server.ts` (Node 26, come in `.nvmrc`).

## Uso

**Prompt.** Ogni agente è un prompt con il suo id in minuscolo e il reparto (`aisa-02-software`, `aica-01-cybersecurity`, `aibpd-01-business`, `aipca-02-privacy`, `aiwda-08-design`) e un argomento facoltativo, `task` (il compito). In Claude Code i prompt diventano comandi, e il menu mostra il reparto:

```
/mcp__aigentrica__aisa-02-software "Rivedi i confini fra i moduli di src/"
```

Fino alla 0.5.0 il nome era solo l'id (`aisa-02`).

Metti il compito fra virgolette: Claude Code separa gli argomenti con gli spazi.

**Squadra.** Con `--agents` il server carica solo gli agenti che indichi: id di agenti e sigle di reparti, separati da virgole, senza distinguere maiuscole. Per esempio tutto il reparto software più l'agente dell'accessibilità:

```sh
npx -y @aigentrica/mcp@2.0.0 install --agents aisa,aiwda-08
```

Nel menu dei comandi restano solo i prompt della squadra, e anche `list_agents` e `agent` vedono solo quelli. Senza `--agents` ci sono tutti gli agenti. Un id o una sigla sconosciuti fermano il server con un messaggio che li nomina, nei log del client. In Claude Code i prompt non entrano nel contesto del modello (lo abbiamo verificato con `/context`): la squadra rende il menu più corto, ma non fa risparmiare token.

**Tool**, per i client che non mostrano i prompt, o quando vuoi che sia il modello a scegliere l'agente:

| Tool | Parametri | Cosa restituisce |
|---|---|---|
| `list_agents` | `department` (il reparto) facoltativo (`AIBPD`, `AICA`, `AIPCA`, `AISA`, `AIWDA`) | id, nome in codice, ruolo e reparto di ogni agente, con il modello consigliato dove è stato misurato |
| `agent` | `id` (es. `AISA-02`), `task` (il compito), `full_rules` e, dalla 1.18.0, `task_id` (l'attività del backlog, es. `F3-02`, che collega la chiamata all'attività nel pannello) facoltativi | le istruzioni dell'agente, con le regole comuni e l'indice della biblioteca del reparto (vedi [Regole comuni](#regole-comuni-una-volta-per-reparto)) |
| `library` | `id` dell'agente, `cards` (gli id delle schede, al più 10) | le schede della [biblioteca](#biblioteca) del reparto dell'agente, con fonte, versione e date |
| `check` | nessuno | gli errori di formato e le contraddizioni di `plan/` e `audit/` della cartella del progetto, con file e riga (vedi [Controllo del formato](#controllo-del-formato)) |
| `eval` | `action` (`start`, `submit`, `judge`), `case`, `agent` (il direttore per il compito di reparto; nessuno per `orchestration-newsletter`, che in `judge` prende `session` e `panel`); `report` per `submit` e `judge`; `verdicts` e facoltativi `client`, `model`, `effort`, `tokens` per `judge` | la copia e il testo dell'agente, il compito del valutatore, i conteggi e la soglia di F24 (vedi [Misurare un agente](#misurare-un-agente)) |
| `rate_agent` | `id`, `rating` da 1 a 5, `comment` e `publish` facoltativi; poi `code` | l'anteprima della valutazione e un codice; con il codice, l'invio (vedi [Valutazioni](#valutazioni)) |
| `share_usage` | `what` facoltativo (`totals`, il predefinito, o `measurements`); poi `code` | l'anteprima dei totali di token del progetto, o delle misure di `eval`, e un codice; con il codice, l'invio (vedi [Totali di token](#totali-di-token) e [Inviare le misure](#inviare-le-misure)) |
| `submit_project` | `name`, `url`, `description`, `departments`, `agents` e `author` (gli ultimi due facoltativi), `consent`, `license`; poi `code` | l'anteprima della proposta di un progetto e un codice; con il codice, l'invio (vedi [Mostra il tuo progetto](#mostra-il-tuo-progetto)) |

Per esempio: «Usa list_agents, scegli l'agente di AIgentrica adatto e verifica l'accessibilità del form di login».

**Orchestrazione.** Il numero 01 di ogni reparto è il direttore, e `list_agents` lo segna: per un compito del reparto il modello lo carica per primo, poi carica con `agent` gli specialisti che il direttore sceglie, uno alla volta, ognuno dal passaggio di consegne del precedente (esito, rilievi con il riferimento all'evidenza, domande aperte) invece che dalla sua risposta intera; alla fine il direttore consolida i risultati e te li presenta. Fra reparti l'ordine è business → design → privacy → tua conferma → software → revisioni di design e privacy → Code Reviewer → tua conferma. Le istruzioni del server chiedono al modello di usare `agent` e non i subagent locali, salvo che li chieda tu; il [pannello](#pannello-locale) mostra la catena degli agenti.

#### Regole comuni una volta per reparto

Le regole comuni di un reparto sono più di metà del testo di ogni suo agente e sono uguali per tutti. Dalla 0.14.0 il server ricorda, per la durata della sessione, i reparti di cui ha già inviato regole e indice della biblioteca: il primo agente del reparto li riceve interi, i successivi un riferimento di due righe che dice quali regole valgono e come riaverle, più le schede segnate per il loro ruolo. Il file di ruolo e il compito arrivano sempre interi.

- Con `full_rules` true `agent` restituisce tutto intero: dopo `/compact` o `/clear` (in Claude Code `/clear` apre una conversazione nuova ma il server resta lo stesso), o quando il modello non ha più le regole nel contesto. Lo dicono le istruzioni del server e il riferimento stesso.
- I subagent di `init --subagents` hanno un contesto loro: il loro primo passo chiama `agent` con `full_rules` true. Nei progetti creati con una versione precedente il riferimento dice al subagent di richiamare `agent` con `full_rules` se le regole gli mancano; per avere il primo passo nuovo, cancella `.claude/agents/` e lancia `init --existing --subagents`, che riscrive solo i file mancanti.
- I prompt degli agenti (`/mcp__aigentrica__aisa-04-software`…) restano interi: si invocano a mano, uno alla volta.

La misura è riassunta, in inglese, in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f41-compact-context-2026-11-25): il risparmio è la parte ripetuta, cioè regole e indice da 4 a 5,7 KB per ogni specialista di un reparto già caricato.

**Comandi.** Oltre ai prompt degli agenti ci sono `/mcp__aigentrica__rate`, che apre il modulo di [valutazione](#valutazioni) per l'ultimo agente usato (o per quello che indichi, es. `/mcp__aigentrica__rate AISA-02`), `/mcp__aigentrica__project`, che propone un tuo progetto per il sito senza account GitHub (vedi [Mostra il tuo progetto](#mostra-il-tuo-progetto)), e `/mcp__aigentrica__configure`, che apre il modulo della [configurazione](#configurazione).

**Nomi cambiati nella 0.9.0.** Tool, prompt e argomenti hanno nomi inglesi, senza alias: aggiorna istruzioni o script che usano quelli vecchi.

| Fino alla 0.8.1 | Dalla 0.9.0 |
|---|---|
| tool `elenca_agenti`, argomento `reparto` | `list_agents`, `department` |
| tool `agente`, argomento `compito` | `agent`, `task` |
| argomento `compito` dei prompt degli agenti | `task` |
| comando `valuta`, argomento `agente` | `rate`, `agent` |
| comando `progetto`, argomento `rimuovi` | `project`, `remove` |
| comando `configura` | `configure` |

I nomi dei prompt degli agenti (`aisa-02-software`) non cambiano.

I file degli agenti, i testi del server e il pannello esistono in italiano e in inglese. Il server usa la lingua del sistema (italiano se è l'italiano, altrimenti inglese), oppure quella che scegli con `--lang it` o `--lang en` o nella [configurazione](#configurazione); da 1.21.0 un progetto creato con [`init`](#nuovo-progetto) ha il suo `--lang` in `.mcp.json`, che viene prima. In qualunque lingua siano i testi, l'agente risponde nella lingua in cui gli scrivi. Durante il lavoro l'agente dice chi è, per esempio «AISA-02 · ALTAIR — Senior Software Architect, reparto AISA (AI Software)»: all'inizio, quando passa a un altro agente e nel riepilogo finale.

## Dal terminale

Gli stessi testi di `list_agents`, `agent` e `library` sono anche comandi, da usare fuori da un client MCP: in uno script, o passati alla riga di comando di un altro assistente. Stampano su stdout e terminano, senza avviare il server né inviare nulla:

```sh
npx -y @aigentrica/mcp@2.0.0 list [REPARTO]
npx -y @aigentrica/mcp@2.0.0 agent AISA-12 [--task "Rivedi il diff"]
npx -y @aigentrica/mcp@2.0.0 library AICA-02 owasp-top-10-2025
npx -y @aigentrica/mcp@2.0.0 agent aisa-12 --task "Rivedi il diff" | claude -p
```

`agent` stampa sempre regole comuni e indice della biblioteca interi, perché ogni comando è una sessione a sé; non c'è la valutazione né il resoconto, che restano al server. Il codice d'uscita è 0 se riesce, 1 per un agente, un reparto o una scheda che non esistono, 2 per argomenti sbagliati.

Rispetto al server non risparmiano contesto: il testo dell'agente è lo stesso, ed è quello che pesa. La parte fissa del server sono le istruzioni, circa 2,5 KB, mentre in Claude Code i tool sono rinviati e i prompt restano fuori dal contesto.

### Diagnostica e copia di sicurezza

Da 1.20.0 tre comandi aiutano con l'installazione e i dati locali, senza modelli; lanciali dalla cartella del progetto (o passala come primo argomento):

```sh
npx -y @aigentrica/mcp@2.0.0 doctor [--no-update-check]
npx -y @aigentrica/mcp@2.0.0 status
npx -y @aigentrica/mcp@2.0.0 backup [cartella di destinazione]
npx -y @aigentrica/mcp@2.0.0 backup --restore <cartella> [--force]
```

- **`doctor`** controlla Node (22 o successiva), se è uscita una versione più recente (la stessa richiesta del [controllo della versione](#aggiornare-e-disinstallare), spenta con `--no-update-check` o nella [configurazione](#configurazione)), la registrazione in Claude Code, la [configurazione](#configurazione) e, in una cartella di progetto, `aigentrica.json`, la lingua del progetto (da 1.21.0: `--lang` in `.mcp.json`, altrimenti quella salvata; un avviso se segue il sistema), la versione fissata in `.mcp.json`, le voci di [promemoria](#promemoria), [check alla fine della risposta](#check-alla-fine-della-risposta) e [conferme](#conferme) in `.claude/settings.json` e il [controllo del formato](#controllo-del-formato) di `plan/` e `audit/`. Per ogni voce stampa la causa e il comando o la modifica che la risolve; non scrive e non corregge nulla. Un problema (Node vecchio, server non registrato, configurazione o impostazioni illeggibili, errori o contraddizioni di `check`) dà codice d'uscita 1, per la CI; un avviso (una voce che `init` scrive ma che puoi aver tolto, una versione fissata più vecchia, una versione nuova) no.
- **`status`** stampa versione, lingua, pannello e storico, la fase aperta con le attività fatte sul totale (da 1.21.0 la fase dell'ultimo `task_id` delle sessioni salvate, e le altre fasi in corso), l'esito di `check` e l'ultima sessione salvata nello [storico delle sessioni](#storico-delle-sessioni). Non scrive nulla e non fa richieste.
- **`backup`** copia i dati di AIgentrica, `~/.aigentrica/` (configurazione, risultati di `eval`, storico delle sessioni), in `aigentrica-backup-<data>-<ora>/` nella cartella che indichi, di predefinito la tua cartella home, leggibile solo dal tuo utente (0700, file 0600); elenca cosa ha copiato. Si spostano solo i file di AIgentrica, mai i collegamenti, e la destinazione non può stare dentro `~/.aigentrica/`. `backup --restore <cartella>` li riporta; rifiuta se `~/.aigentrica/` ha già dati, salvo `--force`, che sovrascrive i file con lo stesso nome e lascia gli altri. La copia contiene ciò che hai scritto in compiti e note: custodiscila come lo storico.

## Configurazione

Lingua, squadra, pannello, valutazioni, avviso di versione e, da 1.16.0, lo [storico delle sessioni](#storico-delle-sessioni) si scelgono con un modulo, senza rilanciare `add` o `install`.

- **Quando.** Se il client mostra moduli (elicitation MCP, come Claude Code), il modulo compare alla prima chiamata ad AIgentrica di una sessione, finché non c'è una configurazione salvata. Dopo lo riapri con `/mcp__aigentrica__configure`. Se chiudi il primo modulo senza scegliere, si salvano i valori predefiniti e non ricompare.
- **Dove.** Le scelte si salvano sul tuo computer in `~/.aigentrica/config.json` (su Windows `C:\Users\<nome>\.aigentrica\config.json`), leggibile solo dal tuo utente, e valgono dalla sessione successiva in tutti i progetti. Contiene solo le sei scelte, per esempio `{"version": 1, "lang": "it", "agents": "aisa,aiwda-08", "panel": false, "ratings": true, "updateCheck": true, "history": true}` (`lang` vuota: la lingua del sistema, rimasta solo dalle configurazioni salvate prima di 1.21.0; il modulo offre italiano o inglese); niente percorsi, progetti o date. Ad AIgentrica non arriva nulla.
- **Precedenza.** Le opzioni scritte nel comando del server (`--lang`, `--agents`, `--panel`, `--no-panel`, `--no-ratings`, `--no-update-check`, `--no-history`) vincono sul file, una per una, e non compaiono nel modulo.
- **Valutazioni accese** vuol dire solo che il server può chiederti un voto: ogni invio parte comunque solo dopo la tua conferma.
- **Senza moduli** (anche l'estensione VS Code di Claude Code, che li dichiara ma li chiude senza mostrarli: il server se ne accorge e non salva nulla) `/mcp__aigentrica__configure` mostra la configurazione al modello, che può scrivere il file per te con il tuo permesso; oppure scrivilo a mano o usa le opzioni.
- Un file non valido (formato, chiavi o squadra sbagliati) si ignora, con una riga nei log del client, e il modulo lo riscrive. Per tornare ai predefiniti cancella il file.
- Con i [permessi minimi](#installazione) di Node il server non legge né scrive il file: usa le opzioni del comando.

## Modelli consigliati

Il server non sceglie il modello: lo usa il tuo client. Per alcuni agenti però consigliamo un modello più piccolo di Opus, perché sugli stessi casi di prova trova gli stessi difetti senza falsi in più e costa meno (dei limiti dell'abbonamento, o in dollari con l'API).

| Agente | Modello consigliato | Costo sul compito rispetto a Opus |
|---|---|---|
| AISA-08 · DENEB, QA | Haiku | −96% |
| AISA-09 · REGULUS, Application Security | Sonnet | −52% |
| AICA-04 · ALNILAM, Cloud Security | Sonnet | −52% |
| AIPCA-02 · ALIOTH, GDPR | Sonnet | −52% |
| AIBPD-05 · ALGIEBA, Business Analyst | Sonnet | −52% |
| AIBPD-02 · PROCYON, Market Research | Sonnet | −55% |
| AIBPD-03 · ALPHARD, Product Innovation | Sonnet | −64% |
| AIBPD-04 · HAMAL, Product Manager | Sonnet | −56% |
| AIBPD-06 · DIPHDA, Business & Financial Analyst | Sonnet | −30% |
| AIBPD-07 · MENKENT, Growth & Monetization | Sonnet | −61% |
| AIBPD-08 · MIRACH, Product Marketing | Sonnet | −53% |
| AIBPD-09 · ALPHERATZ, Sales & Revenue | Sonnet | −51% |
| AIBPD-10 · RASALHAGUE, Business Development | Sonnet | −31% |
| AIBPD-11 · KOCHAB, Customer Success & Retention | Sonnet | −56% |
| AIBPD-12 · DENEBOLA, Product Portfolio & Roadmap | Sonnet | −27% |
| AICA-09 · WEZEN, Vulnerability Management | Haiku | −95% |
| AICA-03 · BETELGEUSE, Application Security | Sonnet | −62% |
| AICA-05 · ALNITAK, Network Security | Sonnet | −54% |
| AICA-07 · SAIPH, SOC & Threat Detection | Sonnet | −52% |
| AIPCA-05 · MIZAR, Privacy Security | Sonnet | −58% |
| AIPCA-06 · MERAK, Data Governance & Retention | Sonnet | −49% |
| AIPCA-07 · ALCOR, Third-Party & Vendor Compliance | Sonnet | −61% |
| AIPCA-08 · PHECDA, Data Subject Rights | Sonnet | −54% |
| AISA-05 · SPICA, Frontend | Sonnet | −66% |
| AISA-07 · FOMALHAUT, Database | Sonnet | −56% |
| AISA-10 · CASTOR, DevOps | Sonnet | −62% |
| AISA-11 · BELLATRIX, Performance | Sonnet | −54% |
| AIWDA-04 · ACRUX, Information Architect | Sonnet | −52% |
| AIWDA-05 · MIMOSA, UI Designer | Sonnet | −31% |
| AIWDA-06 · ADHARA, Design System | Sonnet | −51% |
| AIWDA-07 · SHAULA, Dashboard & Data Visualization | Sonnet | −61% |
| AIWDA-08 · GACRUX, Accessibility | Sonnet | −59% |
| AIWDA-10 · AVIOR, UX Writer | Sonnet | −63% |
| AICA-06 · MINTAKA, Identity & Access Management | Sonnet | −56% |
| AICA-08 · ELNATH, Incident Response & Forensics | Sonnet | −64% |
| AICA-12 · NUNKI, Security Awareness | Haiku | −97% |
| AIPCA-03 · DUBHE, Privacy Legal | Sonnet | −62% |
| AISA-03 · ALDEBARAN, Functional Analyst | Sonnet | −52% |
| AISA-06 · POLLUX, Full Stack | Sonnet | −53% |

Gli altri 17 agenti lavorano con il modello della tua sessione: per scelta, perché lì un errore costa caro, i cinque direttori, i ruoli di giudizio (Architect, Security Architect, Code Reviewer, DPIA, Pentest) e i due auditor (AICA-10, AIPCA-10); per misura, perché su Sonnet avevano un falso in più, AIWDA-02, 03, 09, AIPCA-09 e AISA-04. Il costo è la media sui casi di prova di ciascun agente (prezzi API del 2026-11-03); le misure sono riassunte, in inglese, in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#results).

- **Dove si vede.** In `list_agents` e in testa al testo dell'agente («Modello consigliato: Sonnet…»). Il modello della sessione lo scegli tu; i subagent di `init --subagents` lo hanno già.
- **Subagent.** I subagent copiati da [`init --subagents`](#nuovo-progetto) in `.claude/agents/` hanno già `model:` con il modello consigliato (gli altri `inherit`). Per cambiarlo modifica quella riga (`opus`, `sonnet`, `haiku` o `inherit`).
- **Sessione.** In Claude Code il modello della sessione si cambia con `/model`.
- **Riesame.** Le regole dei reparti chiedono a un agente su un modello più piccolo di proporre il riesame su Opus quando trova un rilievo P0 o P1 o non è sicuro.

## Misurare un agente

I modelli consigliati vengono dalle nostre misure. Con `eval` puoi ripeterle nel tuo ambiente (client, modello, effort) su cinque casi di prova inclusi nel pacchetto, uno per reparto: `aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager` e `aiwda-turnio-dashboard`. Il metodo è quello delle nostre misure ([`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#measuring-with-eval), in inglese), in tre passi. Chiedilo al modello, per esempio: «Misura AISA-04 con il tool eval di AIgentrica, su Sonnet».

1. `start` fa una copia nuova del progetto del caso in una cartella temporanea, il cui nome non dice nulla del modello, e restituisce il testo dell'agente con il compito del caso, per un nuovo subagent con il modello e l'effort da misurare.
2. `submit` legge il rapporto del subagent (rilievi in JSON con `file` e `where`), abbina i rilievi ai difetti attesi per file e ancora, senza modello, e restituisce il compito di un valutatore alla cieca: il rapporto anonimo, la scheda del caso e i candidati.
3. `judge` legge i verdetti del valutatore e conta trovati, mancati, falsi ed extra validi, con la nostra soglia: almeno i difetti di Opus meno uno e non più falsi di Opus, sui conteggi di `examples/cases/references.json`. Il risultato si salva in `~/.aigentrica/eval/`, un JSON per esecuzione, e il [pannello](#pannello-locale) lo mostra in «Valutazioni».

Il valutatore gira sul modello del tuo client: il server non chiama modelli e non invia nulla. Client, modello, effort e token sono quelli che dichiari. Lo stesso rapporto con gli stessi verdetti dà sempre gli stessi conteggi. Dal terminale i passi prendono dei file:

```sh
npx -y @aigentrica/mcp@2.0.0 eval start aisa-warehouse-manager AISA-04
npx -y @aigentrica/mcp@2.0.0 eval submit aisa-warehouse-manager AISA-04 rapporto.md
npx -y @aigentrica/mcp@2.0.0 eval judge aisa-warehouse-manager AISA-04 rapporto.md verdetti.json --model sonnet
```

Il codice di uscita è 1 se il rapporto o i verdetti non si possono usare, 2 per argomenti sbagliati.

Due misure in più dalla 1.5.0:

- **La squadra di un reparto.** Con il direttore come `agent` (`AISA-01` su `aisa-warehouse-manager`, `AIBPD-01` su `aibpd-turnio`) il subagent riceve un compito unico di reparto e lavora da direttore: sceglie gli specialisti e li carica con `agent`. Il rapporto elenca gli agenti caricati e, su ogni rilievo, l'agente che l'ha trovato; il valutatore lo giudica su tutte le tabelle della scheda e il risultato aggiunge la squadra e, per ogni agente, i difetti trovati e i falsi. Questi risultati non si inviano con `share_usage`.
- **Orchestrazione.** `eval start orchestration-newsletter` dà la richiesta da provare in un progetto nuovo; `judge` con `session` (il file di sessione di Claude Code, un `.jsonl` in `~/.claude/projects/`) conta i criteri C1–C6 dalle sole chiamate ai tool, senza leggere i testi, e prende C7, il pannello, come lo dichiari (`panel`). Regge se passano tutti e sette. Dal terminale: `eval judge orchestration-newsletter sessione.jsonl --panel`.

I casi sono pubblici e possono finire nei dati di addestramento di un modello: un risultato è un'indicazione, non una certificazione.

### Inviare le misure

Puoi inviare i tuoi risultati ad AIgentrica: il sito li confronta fra modelli, effort e client nella [pagina delle misure](https://aigentrica.it/it/misure) e nella pagina di ogni agente misurato, accanto ai nostri.

- **Come.** Chiedilo all'agente («invia le mie misure di eval ad AIgentrica»): `share_usage` con `what: "measurements"` mostra l'anteprima, risultato per risultato, e un codice valido 10 minuti; il modello invia solo con il codice, esattamente quei risultati. Nel [pannello](#pannello-locale) fa lo stesso il pulsante «Invia le misure» sotto «Misure degli agenti», nella vista Valutazioni: la conferma nella sua finestra vale come sì.
- **Cosa parte.** I risultati degli ultimi 12 mesi, al più 100, i più recenti: giorno, caso, agente, famiglia del modello, effort e client, versione del pacchetto, numero di difetti attesi, id dei difetti trovati, conteggi dei falsi, degli extra validi e degli accettabili. Modello, effort e client sono ricondotti sul tuo computer a elenchi chiusi (modello `opus`, `sonnet`, `haiku`, `fable`, `gpt`, `gemini`; client `claude-code`, `claude-desktop`, `cursor`, `codex`, `copilot`); il resto diventa `altro` e il testo che hai dichiarato non parte. Ogni risultato ha una chiave, lo SHA-256 del nome del suo file (senza la cartella): reinviarlo lo sostituisce. Niente testo del rapporto, token, ora, percorsi né nomi di file.
- **Sul sito** compaiono solo mediane, per agente e configurazione, indicate come dichiarate dagli utenti, da 10 invii in 12 mesi e 3 risultati per configurazione; il sito ricalcola se un risultato regge la soglia. Al più 5 invii al giorno dalla stessa rete. `--no-ratings` toglie anche questo invio.

Come trattiamo le misure: [note legali](https://aigentrica.it/it/note-legali#misure).

## Valutazioni

Puoi dare a un agente un voto da 1 a 5 e un commento su cosa migliorare: servono a correggere i file di ruolo.

- **Il modulo.** Se il client mostra moduli (elicitation MCP, come Claude Code), è il server a chiedertelo, con un modulo: voto, commento e se pubblicarlo. Te lo chiede quando carichi un altro agente, per quello di prima, che ha finito, e dopo 30 minuti d'uso. Una volta per agente per sessione: se rifiuti, per quell'agente non te lo chiede più. Inviare il modulo vale come conferma, e parte solo ciò che c'è nel modulo.
- **Senza modulo.** Con i client che non mostrano moduli te lo propone l'agente quando ha finito il compito, una volta per sessione; se lavora da più di 30 minuti, il server lo ricorda al modello una volta. `rate_agent` prima mostra l'anteprima di ciò che parte e un codice valido 10 minuti; il modello te la mostra e invia solo con il codice, esattamente quel contenuto.
- Puoi anche chiederlo tu, con il comando `/mcp__aigentrica__rate` (l'ultimo agente usato, o quello che indichi) o a parole («valuta AISA-02»), o votare dal [pannello](#pannello-locale), nella vista «Valutazioni» o nel dettaglio dell'agente.
- **Cosa parte.** Id dell'agente, voto, commento, se permetti di pubblicare il commento sul sito (spento per impostazione predefinita), versione del pacchetto e un codice casuale della valutazione. Niente compito, file, percorsi o nome del progetto, niente account. Nel commento non scrivere nomi, dati personali o parti del progetto.
- **Sul sito.** Ogni agente con almeno 5 voti mostra media, numero e distribuzione dei voti, e c'è una classifica quando almeno 5 agenti superano la soglia. Un commento compare solo se hai permesso di pubblicarlo e dopo l'approvazione (criteri nelle [note legali](https://aigentrica.it/note-legali#valutazioni)), con il voto e il mese.
- **Dopo l'invio** ricevi il codice della valutazione: con quello puoi chiedere di cancellarla o di non pubblicare il commento. Un agente si valuta una volta per sessione e una volta al giorno dalla stessa rete.
- **Se l'invio non riesce** (offline, servizio giù) il tool lo dice e il lavoro continua; il voto non resta salvato da nessuna parte.
- **Per non avere il tool**, il modulo né le proposte, aggiungi `--no-ratings` al comando: il server non si collega più ad AIgentrica.

Come trattiamo le valutazioni: [note legali](https://aigentrica.it/note-legali#valutazioni).

## Totali di token

Puoi inviare ad AIgentrica i totali di token del progetto: il sito li somma a quelli degli altri utenti nella pagina [Consumo di token](https://aigentrica.it/consumo), accanto ai risultati misurati nelle nostre prove.

- **Come.** Chiedilo all'agente («invia i totali di token ad AIgentrica»): `share_usage` prima mostra l'anteprima, riga per riga, e un codice valido 10 minuti; il modello te la mostra e invia solo con il codice, esattamente quelle righe. A fine sessione l'agente può proportelo una volta, insieme alla valutazione. Nel [pannello](#pannello-locale) c'è anche il pulsante «Condividi i totali» nella vista Consumo: la conferma nella sua finestra vale come sì.
- **Cosa parte.** Gli ultimi 30 giorni, al più 300 righe: per ogni sessione di Claude Code, giorno, agente, modello ed effort, i token in ingresso, in uscita, letti e scritti in cache, più la versione del pacchetto. L'agente è l'id di AIgentrica (es. `AISA-02`), `sessione` per la conversazione principale o `altro` per i tuoi subagent, di cui non parte il nome; il modello è `opus`, `sonnet`, `haiku` o `altro`. Ogni riga ha una chiave, un'impronta SHA-256 calcolata sul tuo computer: serve al sito per sostituire una riga già inviata invece di contarla due volte. Niente testi, file, percorsi, nome del progetto né id di sessione.
- **Sul sito** compaiono solo somme per mese, modello e agente, quando ci sono almeno 10 invii, indicate come dichiarate dagli utenti. Al più 5 invii al giorno dalla stessa rete.
- **Se l'invio non riesce** il tool lo dice e il lavoro continua; nulla resta salvato. `--no-ratings` toglie anche questo tool.

Come trattiamo i totali: [note legali](https://aigentrica.it/note-legali#consumo).

## Biblioteca

Le conoscenze di un modello si fermano alla sua data di addestramento. Ogni reparto ha una biblioteca di schede con nozioni recenti (standard, norme, versioni), ciascuna verificata su una fonte ammessa di livello 1 (enti di standard, autorità, testi normativi) o 2 (documentazione ufficiale dei produttori), con versione, data di verifica e data entro cui ricontrollarla. Per esempio OWASP Top 10:2025, TypeScript 7.0, le date dell'AI Act dopo l'AI Omnibus, WCAG 2.2.

- Il testo di ogni agente contiene, dopo il file di ruolo, l'indice delle schede del suo reparto; il modello legge quelle che servono al compito con `library` e cita fonte e data. Una scheda oltre la sua data è segnata da ricontrollare.
- Le schede viaggiano nel pacchetto (`agents/<reparto>/biblioteca/`, in inglese in `agents/<reparto>/en/biblioteca/`) e seguono le stesse regole dei file di ruolo: niente link, HTML o comandi. Gli indirizzi delle fonti stanno in `agents/<reparto>/sources.json` e non arrivano mai al modello. Il server resta offline: la biblioteca non apre connessioni.
- Si aggiorna con le versioni del pacchetto: un rilevatore settimanale, senza modello, legge i flussi delle fonti e apre l'elenco delle novità; le schede nuove entrano solo dopo la revisione del titolare.

## Pannello locale

Il server apre anche una pagina sul tuo computer da cui segui il progetto e prendi le scelte che l'agente ti chiede, invece di rispondere nel terminale. Da 0.8.0 è acceso di predefinito: chiedi «apri il pannello di AIgentrica». Da 1.21.0 la pagina si apre nel browser alla prima chiamata di AIgentrica della sessione, una volta sola, se nessuno la sta guardando; prima, alla prima scelta da fare. Per spegnerlo scegli nel modulo della [configurazione](#configurazione) o aggiungi `--no-panel`:

```sh
npx -y @aigentrica/mcp@2.0.0 install --no-panel
```

Poi chiedi all'agente di aprire il pannello (tool `open_panel`): la pagina si apre nel browser. Dalla 1.8.0 è fatta con React e ha l'aspetto del sito. A sinistra una barra (sul telefono un menu in alto) con le viste in cinque gruppi, Sessione, Cowork (dalla 1.19.0), Progetto, Andamento e Sistema, che si aprono e si chiudono (dalla 1.18.0, ricordati nel browser), e che si comprime alle icone; un badge solo dove qualcosa aspetta te (domande, agenti da valutare, rilievi P0–P1); in fondo la fase in corso, le cartelle che il pannello legge con il branch e i file modificati di ciascuna (piano e codice, quando stanno in due cartelle) e lo stato del collegamento con l'ora dell'ultimo aggiornamento. Una barra in alto in ogni vista (dalla 1.13.0) ha dove ti trovi, lo stato del collegamento, **Cerca** (⌘K o Ctrl K: viste, canali della conversazione, agenti, fasi, rilievi e le azioni che funzionano nella sessione), la lingua (italiano o inglese), il tema (scuro o chiaro), «Condividi i totali» e l'attenzione. Lingua e tema sono preferenze del browser, tenute nella sua memoria e mai mandate al server. Una riga di un agente, una chiamata, una fase, un'attività o un rilievo apre l'**inspector**, un pannello laterale tenuto nell'indirizzo che si chiude con Esc o Indietro. Il pulsante **Serve la tua attenzione**, in ogni vista, apre un pannello laterale con le scelte da prendere, con le opzioni e le motivazioni, la cui risposta, con una nota facoltativa, torna all'agente; poi gli agenti da valutare e gli avvisi (versione nuova, `plan/` cambiato senza agenti, piano da creare, errori di formato e contraddizioni, con i punti `file:riga` da copiare). Le viste:

- **Operazioni**: lo stato della sessione in sei numeri (al lavoro sugli agenti usati, aspettano te, senza resoconto, domande aperte, rilievi P0 e P1 aperti, token di oggi e degli ultimi 7 giorni), ciò che serve da te con la sua azione, gli agenti della sessione e l'attività recente; il pannello mostra lo stato e non avvia né ferma agenti;
- **Attività**: ogni chiamata, resoconto e domanda della sessione, dal più recente, con un filtro e, dalla 1.22.0, una ricerca per testo e agente tenuti nell'indirizzo, e «Metti in pausa», che conta le righe nuove e le fa entrare quando riprendi; sotto, da 1.16.0, le **Sessioni precedenti** del progetto dallo [storico delle sessioni](#storico-delle-sessioni), ognuna si apre con chiamate, resoconti, domande e risposte, e una nota che dice se lo storico è acceso, dove e come spegnerlo;
- **Agenti**: lo stato di ogni agente viene solo dalle chiamate della sessione (al lavoro, coordina, resoconto inviato, senza resoconto, aspetta te, mai chiamato), in quattro sotto-viste: **Catalogo** (tutti gli agenti di AIgentrica in schede, con ricerca, filtri per reparto e per stato e ordine nell'indirizzo; con `--agents` segna chi è fuori squadra), **Cronologia** (una riga per chiamata, la più recente in alto), **Grafo** (dalla 1.14.0 al posto della mappa a corsie: una freccia fra due chiamate consecutive, «Nascondi i conclusi» e sotto l'elenco dei passaggi; dalla 1.22.0 una linea del tempo: una riga per reparto e un nodo per ogni turno di un agente, un agente richiamato torna più a destra, così le frecce vanno sempre avanti; un carosello che si apre sugli ultimi turni) e **Subagent di Claude Code** (tipo, descrizione e stato). Una riga apre il dettaglio: il compito intero, il resoconto che l'agente ha mandato con il tool `report`, le chiamate precedenti e «Valuta»;
- **Conversazione** (dalla 1.19.0): la sessione come conversazione, dalla più vecchia: il compito di ogni chiamata, il suo resoconto, le domande con la tua risposta e la nota e gli avvisi del pannello, ognuno con tipo, agente, ruolo, ora e collegamenti all'agente, all'attività del backlog data con `task_id` e alla sua fase. Canali: «Sessione» e uno per reparto usato, con i messaggi nuovi dall'ultima volta che hai guardato (contati nel browser); una domanda aperta ha «Rispondi». Le sessioni precedenti dello [storico delle sessioni](#storico-delle-sessioni) si aprono nella stessa vista. In sola lettura: da qui si scrive solo la risposta a una domanda, e la pagina dice che gli agenti li esegue il modello del client, quindi nessun «online». Dalla 1.22.0 i messaggi scorrono in un'area loro che si apre sugli ultimi, come una chat: un messaggio nuovo ti tiene in fondo solo se c'eri, altrimenti «Nuovi messaggi» ti porta giù; una ricerca per testo e agente li filtra, con il conteggio, e «Mostra nella conversazione» riporta un risultato nel suo contesto. L'inspector di un agente ha la stessa conversazione, la sua, nella scheda «Conversazione»;
- **Decisioni** (dalla 1.19.0): la tabella «Decisioni» di `plan/README.md` con lo stato scritto (accettata, sostituita con il collegamento a quella che l'ha sostituita, o nessuno), le «Proposte da confermare» della fase in corso e le risposte date nella sessione, con ricerca e filtro per stato; letta solo quando si apre la vista o cambia il piano, da una rotta di sola lettura; da qui non si approva nulla;
- **Piano**: la fase in corso con obiettivo, attività fatte sul totale, i suoi rilievi aperti (ognuno si apre nell'inspector), backlog con l'esito di ogni attività e criteri di accettazione; gli agenti chiamati nella sessione, per reparto; tutte le fasi con quella in corso segnata;
- **Roadmap** (dalla 1.18.0): tutte le fasi del piano con il loro stato, le attività fatte sul totale (senza le annullate), l'issue e la fase in corso in evidenza, in tre sezioni (in corso, da fare e sospese, completate), con la ricerca per id e titolo della fase dalla 1.22.0; nessuna data, il piano non ne ha;
- **Backlog** (dalla 1.18.0): tutte le attività di tutte le fasi in una tabella, con fase, stato, reparto e priorità, ricerca e filtri tenuti nell'indirizzo; un'attività si apre nell'inspector con il suo stato, i criteri e i rilievi della fase, i rilievi che cita per id e le chiamate fatte per lei con `task_id`, da tutte le sessioni dello [storico](#storico-delle-sessioni) (con lo storico spento, da questa sessione), ognuna con il resoconto e le domande poste nel frattempo;
- **Kanban** (dalla 1.18.0): le attività per stato, della fase in corso, di una fase o di tutto il progetto, a corsie per fase o per reparto se vuoi; in sola lettura, come tutto il pannello: lo stato si cambia nel file del piano;
- **Rilievi**: i rilievi aperti delle fasi e degli audit, una tabella per priorità, con ricerca e filtri per reparto, priorità e stato tenuti nell'indirizzo, ogni opzione con il suo conteggio; la fonte apre la sua fase o dà il percorso dell'audit da copiare. Dalla 1.15.0 un rilievo si apre nell'inspector con ciò che dice il suo file d'audit (descrizione, evidenza, motivazione, raccomandazione, luogo, issue, contestazioni), letto solo all'apertura da una rotta di sola lettura che accetta solo i file e gli id che il server elenca da sé;
- **Valutazioni**: una sintesi (misure salvate, l'ultima, agenti valutati nella sessione; nessun punteggio su 100 né media, il pannello non conserva i voti), gli agenti da valutare (con un resoconto o non più attivi), quelli già valutati con il codice della valutazione da copiare (vedi [Valutazioni](#valutazioni)), lo storico delle misure di `eval` per caso e agente con l'ultima contro la precedente, e le misure con «Invia le misure»; una misura si apre nell'inspector; con `--no-ratings` niente valutazioni;
- **Consumo**: i token spesi nel progetto con Claude Code: totale, ingresso e uscita degli ultimi 7 giorni contro i 7 precedenti, un grafico dei 14 giorni e la ripartizione per giorno, agente (subagent), modello e sessione con ingresso, uscita e quota letta dalla cache; ogni grafico è anche una tabella o un elenco. Dalla 1.15.0 niente denaro: i file di Claude Code non hanno prezzi affidabili, quindi il pannello mostra solo i token misurati. «Condividi i totali» apre l'anteprima. Con un client diverso da Claude Code il consumo non è disponibile: il server non lo stima;
- **Sistema**: le preferenze del browser (lingua, tema scuro, chiaro o come il sistema, sidebar compressa, movimento ridotto) e lo stato del pannello in sola lettura (indirizzo, versione, lingua del server, valutazioni accese o spente, storico delle sessioni acceso o spento, cartelle).

Ogni invio apre una finestra con le righe esatte che partono, «Conferma l'invio» e l'esito, con «Riprova» se non riesce. Quando la sessione finisce un banner dice di che ora sono i dati e i moduli si disabilitano. Quando un agente nuovo si mette al lavoro, arriva una domanda o c'è un agente in più da valutare, la pagina lo dice con un avviso breve, e la cronologia segna le chiamate nuove. Con «Attiva le notifiche» lo dice anche con una notifica di sistema quando la scheda del pannello non è in vista; serve il permesso del browser, e la notifica la mostra il browser, senza servizi esterni. La pagina e i suoi caratteri (Inter e JetBrains Mono, con la SIL Open Font License inclusa) vengono dal pacchetto: nessuna risorsa esterna.

Con il pannello il modello ha quattro tool in più:

| Tool | Parametri | Cosa fa |
|---|---|---|
| `open_panel` | nessuno | apre la pagina nel browser e ne restituisce l'URL |
| `ask_user` | `question`, 2–4 `options` (`label`, `description`), `header` e `multiple` facoltativi | mostra la scelta nella pagina e restituisce la risposta |
| `report` | `id` dell'agente, `summary` (al più 4000 caratteri) | salva nel pannello il resoconto di ciò che l'agente ha fatto; il testo di ogni agente chiede di mandarlo a fine compito. Dalla 0.15.0, se nel passaggio di consegne non trova esito, rilievi o domande aperte, lo salva lo stesso e lo dice al modello |
| `design` | `action` (`brief`, `notice`, `store`, `review`, `authorise`), `project` e i campi dell'azione | il [Design Studio](#design-studio): salva brief e schermate in `design/`, chiede nella pagina l'avviso, le revisioni e l'autorizzazione |

Se la pagina non è aperta, `ask_user` la apre. Il client aspetta la risposta finché il server manda notifiche di avanzamento (fino a 4 ore; 25 minuti con un client che non le chiede), poi l'agente chiede nel terminale. Le domande del client, come i permessi dei tool, restano nel client.

**Cosa fa il pannello.** Il server apre una porta casuale solo su `127.0.0.1` (se c'è una versione nuova, la pagina lo dice fra gli avvisi), legge `plan/`, `audit/` e lo stato di git (`git status`) della cartella del progetto e, quando apri Operazioni o «Consumo», i file che Claude Code salva per quel progetto (`~/.claude/projects/<progetto>/`), da cui prende solo conteggi dei token, modello, effort e giorno, mai i testi delle conversazioni (niente link simbolici, file oltre 64 MB saltati). Con la pagina aperta, ogni 5 secondi guarda nella stessa cartella i transcript dei subagent avviati dopo la partenza del server (`<sessione>/subagents/agent-<id>.jsonl`, di cui legge solo l'ora della prima riga) e i loro `.meta.json`, da cui prende solo tipo, descrizione e stato. Il contenuto dei `.meta.json` non è documentato da Claude Code: se cambia, il subagent compare lo stesso, con «formato non riconosciuto». Tiene in memoria le ultime 100 chiamate agli agenti, con il compito e il resoconto, e guarda la data di modifica dei file di `plan/` per l'[avviso](#promemoria) quando cambiano senza agenti. Gli unici file che scrive sono quelli dello [storico delle sessioni](#storico-delle-sessioni), fuori dal progetto; non manda dati fuori dal computer, salvo le valutazioni e i totali di token che invii dalla pagina. La pagina si apre solo con il token casuale contenuto nell'URL, che vale per quella sessione; le richieste da altri siti o con un altro `Host` sono rifiutate. Il pannello ha bisogno della rete locale e di `git`: con il permission model di Node consigliato sopra non parte, e il server funziona senza (con `--panel` esplicito, invece, si ferma con un messaggio).

#### Design Studio

Da 1.30.0 AIBPD e AIWDA progettano le schermate di una funzione prima che AISA la realizzi, in `design/<progetto>/` della cartella del progetto, accanto a `plan/`, versionato in git: `brief.md` (Product Brief e Design Brief), `screens/<schermata>/<n>.html` (un file per revisione, mai sovrascritto) e `design.json` (schema chiuso: stati, avviso, approvazioni). Le schermate possono venire da [Google Stitch](https://stitch.google.com/), configurato come server MCP del tuo client accanto ad AIgentrica, oppure scriverle il modello: Stitch è facoltativo.

- Prima della prima schermata da Stitch di un progetto il tool `design` mostra un avviso nel pannello: prompt e schermate vanno a Google, un campione può essere letto da revisori umani, l'addestramento resta spento salvo che tu lo attivi, il feedback invia i contenuti. Solo dati d'esempio, mai dati veri. `design.json` registra la versione del testo e la data, niente su di te.
- Approvare una revisione e autorizzare l'implementazione sono due domande distinte, che il server fa nel pannello: si registra la tua risposta.
- Progetto › Prototipi nel pannello mostra progetti, schermate e revisioni, in sola lettura, con l'anteprima e il confronto di due revisioni. L'anteprima gira in un riquadro isolato che non può leggere il pannello; carica gli stili da `cdn.tailwindcss.com` e i font da Google Fonts, come chiede l'HTML di Stitch: il tuo browser li contatta, senza il contenuto della schermata e senza referrer.

#### Storico delle sessioni

Da 1.16.0 le chiamate agli agenti (con il compito intero), i resoconti, le domande di `ask_user` e le tue risposte (con la nota) restano sul tuo computer dopo la chiusura del client, così il pannello mostra le sessioni precedenti del progetto in Attività. È acceso di predefinito e il pannello lo dice sempre.

- **Dove.** In `~/.aigentrica/history/<progetto>/` (su Windows `C:\Users\<nome>\.aigentrica\history\`), un file JSON Lines per sessione, cartelle leggibili solo dal tuo utente (0700, file 0600). `<progetto>` è un'impronta del percorso della cartella del progetto: il percorso non si scrive. Nel progetto non si scrive nulla, quindi nulla finisce in git. Con una [cartella d'appoggio](#cartella-dappoggio) il progetto è la cartella in cui gira il server, dove sta `plan/`.
- **Cosa.** Solo ciò che il pannello mostra: ora, agente (id, nome in codice, ruolo, reparto), compito, resoconto, domanda con le opzioni, opzioni scelte e nota. Niente percorsi, variabili d'ambiente, token o dati del client.
- **Per quanto.** 90 giorni e 50 sessioni per progetto, vale il primo limite, più un tetto di dimensione; i file più vecchi si cancellano all'avvio del server, anche dei progetti che non apri più.
- **Chi lo legge.** Solo il pannello, con rotte di sola lettura protette come il resto della pagina. Nessun tool lo legge: non torna mai al modello, e nulla lo invia ad AIgentrica o ad altri.
- **Spegnerlo.** `--no-history` nel comando del server o «Storico delle sessioni» nella [configurazione](#configurazione); con i [permessi minimi](#installazione) di Node resta spento. Senza pannello non c'è storico.
- **Cancellarlo.** Dalla cartella del progetto: `history` ne mostra lo stato, `history --clear` elenca cosa cancellerebbe e `history --clear --yes` lo cancella; `--all` vale per tutti i progetti.

```sh
npx -y @aigentrica/mcp@2.0.0 history --clear
```

Ciò che scrivi in un compito o in una nota resta com'è: se incolli un segreto per errore, `history --clear --yes` lo toglie.

**Formato di `plan/` e `audit/`.** Il pannello legge il formato dei piani creati da `init`, in italiano o in inglese (qui in italiano, con i nomi inglesi fra parentesi), lo stesso del [`plan/`](https://github.com/flgisimone/aigentrica/tree/main/starter/it/plan) e dell'[`audit/`](https://github.com/flgisimone/aigentrica/tree/main/starter/it/audit) del modello di `init`; se qualcosa manca, la pagina dice cosa. Se manca il piano, o non ha ancora fasi, la pagina lo dice come informazione, con le strade per crearlo ([progetto già avviato](#progetto-già-avviato)).

- `plan/README.md` con una sezione `## Fasi` (`## Phases`) e una tabella `| Fase | File | Contenuto | Stato |`, il file come link (`[14-pannello.md](14-pannello.md)`). Stato: `da fare`, `in corso`, `sospesa` o `completata` (`to do`, `in progress`, `on hold`, `completed`); `sospesa` è per una fase aperta ma in attesa di qualcun altro (da 1.21.0), ed è accettato anche `suspended`. Conta l'inizio dello stato, quindi `completata (0.10.0)` è completata. La fase aperta è quella dell'ultimo `task_id` passato ad `agent` nella sessione, se non è completata o sospesa; altrimenti la prima in corso, altrimenti la prima non completata né sospesa. Più fasi in corso sono ammesse: `check` dà un avviso che nomina quella mostrata, non un errore.
- Facoltativa, in `plan/README.md`: una tabella `## Decisioni` (`## Decisions`) con la colonna `Stato` (`Status`), dove una decisione sostituita dice `sostituita da «Tema»` (`superseded by «Topic»`) e tiene la sua riga.
- Nel file della fase: `# Titolo`, una riga `**Obiettivo**: …` (`**Goal**`), `## Backlog` con la tabella `| # | Attività | Priorità |`, `## Criteri di accettazione` e `## Fatto` (`## Acceptance criteria`, `## Done`) come elenchi; un'attività è fatta quando il suo id compare in grassetto in «Fatto» (`- **F14-01** …`). `## Rilievi aperti` (`## Open findings`) è un elenco, con la priorità (`P0`–`P3`) nel testo; una voce che dice «risolto» o «chiuso» («resolved», «closed»; es. «Risolto in F6.») resta nel piano ma il pannello non la mostra. Facoltativa, sotto l'obiettivo, una riga `**Issue**: #12` o con l'indirizzo completo dell'issue su GitHub (dalla 1.12.0): il pannello la mostra come link, ricavato dal remote `origin` del repository del codice senza chiamare GitHub; `check` segnala un valore in un'altra forma. `## Retrospettiva` (`## Retrospective`), dalla 1.10.0 nel template, dice cosa cambiare nel modo di lavorare: «nessun cambiamento», una riga di «Decisioni» o un'attività di una fase futura.
- Facoltative nel backlog, dalla 1.18.0, le colonne `Stato` (`Status`) e `Reparto` (`Department`), trovate dall'intestazione in qualsiasi posizione: lo stato è uno fra `da fare`, `in corso`, `bloccata`, `in revisione`, `fatta`, `annullata` (anche al maschile; in inglese `to do`, `in progress`, `blocked`, `in review`, `done`, `cancelled`), il reparto una o più sigle o id di agenti separati da virgola (`AISA, AIWDA-03`). Con la colonna il pannello mostra il suo stato; senza, «fatta» o «da fare» da «Fatto». Un backlog senza le colonne si legge come prima. Esempio: `| # | Attività | Stato | Reparto | Priorità |`.
- Facoltativa nel backlog, dalla 1.24.0, la colonna `Dipende da` (`Depends on`): id di attività `FN-NN` separati da virgola, anche di altre fasi; `—` o la cella vuota vuol dire nessuna. Un'attività in «Fatto» è la riga che la nomina in grassetto (`**F3-02**`) o comincia con `- F3-02:`; in una fase non completata con la colonna `Stato`, un'attività fatta ha nella sua voce un'evidenza: un commit fra backtick (`` `a1b2c3d` ``), un comando fra backtick con il suo esito, o un file in `audit/<id>/evidenze/`.
- `audit/<cartella>/<file>.json` con `agente` (`agent`, es. `"AICA-02 · …"`, da cui il reparto) e un elenco `rilievi` (`findings`, o `observations` nel formato del reparto design) di oggetti con `id`, `titolo`, `priorita` e `stato` facoltativo (`title`, `priority`, `status`); un rilievo con uno `stato` che dice «risolto» o «chiuso» non si mostra.

#### Controllo del formato

Dalla 0.15.0 il server controlla, senza modelli, la forma dei file di `plan/` e `audit/`: tabelle e sezioni del formato qui sopra, campi obbligatori, id univoci, file delle fasi che esistono, priorità `P0`–`P3` dove il backlog ha la colonna «Priorità» e, per un rilievo chiuso, l'evidenza (`evidenza`, `evidence`). Dalla 1.18.0 controlla i valori delle colonne facoltative `Stato` e `Reparto` (uno stato dell'elenco, una sigla o un id di agente del catalogo) e segnala una settima contraddizione: un'attività con `Stato` fatta che non è in «Fatto», o il contrario, confrontati solo quando «Fatto» nomina le attività con l'id in grassetto. Segnala anche sei contraddizioni, con entrambe le posizioni e senza scegliere quale vale: lo stesso id di rilievo in due file con titolo, priorità o stato diversi; un rilievo chiuso senza evidenza; un rilievo chiuso con una contestazione aperta, con l'evidenza di entrambi; una fase `completata` con attività `P0` che non compaiono in «Fatto»; dalla 1.9.0, una fase `completata` con le verifiche assenti, vuote o senza un comando fra backtick con il suo esito sulla stessa riga (`## Verifiche`, `## Checks`, o le forme più vecchie `## Esito`, `## Outcome`, `## Verifica`; es. `` - `npm run verify`: 120/120 ``); dalla 1.10.0, una fase `completata` con la sezione «Retrospettiva» presente ma vuota, o con il solo commento del template (una fase senza la sezione non è segnalata). Se il comando sia stato eseguito davvero non si può sapere dal file. Dalla 1.10.0 una decisione `sostituita da` un tema che non c'è nella tabella «Decisioni» è un errore di formato. Una contestazione (dalla 1.6.0) sta nel rilievo contestato: `contestazioni` (`challenges`), un elenco di `{ da, evidenza, stato, deciso_da, motivo }` con stato `aperta`, `accolta` o `respinta` (`open`, `accepted`, `rejected`); una contestazione decisa senza `deciso_da`, o senza evidenza, è un errore di formato. Controlla la struttura, non il contenuto, e non modifica nulla. Lo stesso controllo si usa in tre modi: il tool `check`, che le istruzioni del server chiedono di usare dopo aver scritto in `plan/` o `audit/`; il pannello, che mostra errori e contraddizioni nella zona degli avvisi, con il conteggio, cosa fare e i punti `file:riga`; il comando, per la CI, che stampa `file:riga: causa` ed esce con 1 se trova qualcosa. Da 1.21.0 dà anche avvisi, che non sono errori e non lo fanno uscire con 1: più fasi in corso, con quella che mostra il pannello:

```sh
npx -y @aigentrica/mcp@2.0.0 check [cartella del progetto]
```

Dalla 1.11.0 `check --hook` è l'hook `Stop` di Claude Code che scrive `init`: blocca la fine di una risposta solo sulle contraddizioni ([Check alla fine della risposta](#check-alla-fine-della-risposta)).

Dalla 1.24.0 controlla le dipendenze e l'evidenza delle attività. Errori di formato: un id di `Dipende da` che non è un'attività del piano, un'attività che dipende da sé, un ciclo. Contraddizioni: un'attività in corso, in revisione o fatta con dipendenze non fatte; in una fase non completata con la colonna `Stato`, un'attività fatta senza evidenza nella sua voce di «Fatto», e lì `Stato` confrontato sempre con «Fatto». Una dipendenza annullata di un'attività non avviata è un avviso. Una fase completata mantiene l'esito che aveva. Un'attività da fare in un backlog con la colonna è *pronta* quando le sue dipendenze sono fatte, *in attesa* altrimenti: l'output di `check` le elenca e il pannello le mostra, dalla stessa lettura, in Piano, Backlog, Kanban e nell'inspector. L'evidenza è *dichiarata*: `check` ne legge la forma, non se il comando sia stato eseguito.

#### Cosa blocca e cosa consiglia

Ogni controllo dice chi lo impone e se è un blocco tecnico (dalla 1.24.0 anche nella vista Sistema del pannello):

| Controllo | Chi lo impone | Tipo |
|---|---|---|
| `check` nella CI, quando il ruleset di `main` lo richiede | GitHub, con l'uscita 1 | blocco tecnico: blocca il merge |
| Conferma di push, merge, rilasci e deploy (`permissions.ask` scritto da `init`) | Claude Code; l'utente può modificare `.claude/settings.json` | blocco revocabile: chiede il client |
| Stop hook `check --hook` | Claude Code; ferma una volta sola, e se fallisce non blocca | consultivo forte: un richiamo a fine risposta |
| `check` a mano, il pannello, le regole su dipendenze ed evidenza fuori dalla CI | nessuno: segnalano | consultivo |
| Una domanda con `ask_user` | nessuno: il testo lo scrive il modello e non lega l'operazione | consultivo: non vale come approvazione |

## Nuovo progetto

`init` crea un progetto con il metodo di lavoro di AIgentrica, pronto per Claude Code:

```sh
npx -y @aigentrica/mcp@2.0.0 init mio-progetto --name "Mio progetto" --lang it
```

Senza cartella usa quella corrente; senza `--name` il nome è quello della cartella. Scrive nella lingua del progetto: da 1.21.0 `init` la chiede (italiano o inglese) in un terminale; senza, come quando lo lancia Claude Code, serve `--lang it` o `--lang en`, e la lingua del sistema non si usa mai in modo implicito. La lingua va in `.mcp.json` (`--lang` fra gli argomenti del server, così server, agenti e pannello restano in quella) e in una riga di `AGENTS.md` che chiede al modello di rispondere in quella. Scrive:

- `AGENTS.md` e `CLAUDE.md` (regole per gli agenti: tokensave, scala Ponytail, efficienza, verifica, agenzie) e `CONVENTIONS.md` (codice, test, fasi, chiusura e rilascio), con le parti dello stack marcate «da compilare»;
- `plan/` con `README.md` (decisioni, glossario, fasi) e `00-base.md`, la fase F0 da cui si parte; `audit/` e `docs/`;
- `agents/`: i 56 ruoli di questa versione, nelle due lingue (l'inglese nella cartella `en/` di ogni agenzia), che il modello carica dal server con `agent`;
- solo con `--subagents`, `.claude/agents/`: un subagent di Claude Code per ruolo nella lingua scelta, con il nome del progetto, che come primo passo carica il suo agente dal server (così compare nel pannello). Dalla 0.10.0 senza il flag non si copiano: gli agenti si consultano dal server uno alla volta, e i subagent si avviano solo se li chiedi o per un audit in parallelo;
- `.github/workflows/ci.yml` (`npm run verify` e `verify:e2e`, saltati finché F0 non li crea), `.gitignore`, `.nvmrc`, `.env.example`;
- `.mcp.json` con questo server a versione esatta e il `--lang` del progetto (il pannello è acceso di predefinito e legge subito il piano) (su Windows con `cmd /c npx`);
- `.claude/settings.json` con il [promemoria](#promemoria) a ogni richiesta, salvo `--no-reminder`, le [regole di conferma](#conferme) per push, merge, pubblicazioni e deploy, salvo `--no-confirm`, e il [check alla fine della risposta](#check-alla-fine-della-risposta), salvo `--no-stop-check`.

Se anche un solo file esiste già, `init` non scrive nulla e dice quali sono. Fuori da un repository git fa il primo commit su `main` e lascia attivo `develop`; dentro un repository non fa commit. Poi apri Claude Code nella cartella e chiedi di aprire la fase F0. `init` e [`reminder`](#promemoria) sono gli unici comandi che scrivono file nel progetto: il server scrive solo la sua [configurazione](#configurazione) e le [misure](#misurare-un-agente). Prende il posto di agentic-starter, che non si aggiorna più.

### Promemoria

Le istruzioni del server arrivano al modello una volta, all'avvio della sessione. Perché a ogni richiesta nuova si ricordi di caricare un agente, `init` (anche con `--existing`) scrive `.claude/settings.json` con un hook `UserPromptSubmit` di Claude Code: a ogni richiesta stampa una riga, che Claude Code aggiunge al contesto (una quarantina di token). Il comando usa `node`, che c'è già perché avvia il server, ed è lo stesso su Mac, Windows e Linux. Non manda niente fuori dal computer.

- `--no-reminder` lascia fuori l'hook (con anche `--no-confirm` il file non si scrive); per toglierlo dopo, cancella l'hook da `.claude/settings.json`.
- Se `.claude/settings.json` esiste già, `init --existing` non aggiunge l'hook (aggiunge solo le [regole di conferma](#conferme)) e lo dice. Con [`add`](#installazione) o `install`, senza `init`, il promemoria non c'è. In entrambi i casi lo aggiunge `reminder`, dalla cartella del progetto:

```sh
npx -y @aigentrica/mcp@2.0.0 reminder [cartella del progetto]
```

  Crea `.claude/settings.json` se manca; se c'è, aggiunge l'hook a `hooks.UserPromptSubmit` e lascia com'è tutto il resto, rientro e fine riga compresi. Se il promemoria c'è già (in italiano o in inglese) non lo ripete; se il file non è un JSON nella forma di Claude Code non lo tocca e lo dice. La lingua è quella del server (`--lang`). A mano, la parte `hooks` è questa (la riga in inglese è nel README inglese):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node -e \"console.log('AIgentrica: se questa richiesta \\u00e8 un lavoro sul progetto, carica prima l\\u2019agente adatto con il tool agent di AIgentrica (sceglilo con list_agents); senza agenti solo se l\\u2019utente lo chiede.')\""
          }
        ]
      }
    ]
  }
}
```

Con il [pannello](#pannello-locale) aperto, se un file di `plan/` cambia dopo l'avvio del server e nella sessione non è stato caricato nessun agente, la pagina Sessione lo dice in alto; l'avviso sparisce al primo agente caricato.

### Conferme

Le regole dicono che push, merge, pubblicazioni e deploy aspettano il sì dell'utente. Dalla 1.9.0 `init` lo scrive anche dove il modello non può dimenticarlo: regole `permissions.ask` di Claude Code in `.claude/settings.json`, così Claude Code ti chiede conferma prima di lanciare questi comandi, anche quando una regola `allow` più larga li copre:

```json
{
  "permissions": {
    "ask": ["Bash(git push:*)", "Bash(git merge:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(vercel:*)"]
  }
}
```

- `--no-confirm` le lascia fuori; per toglierle dopo, cancellale da `permissions.ask`.
- Con `--existing` e un `.claude/settings.json` già presente, `init` aggiunge solo le regole mancanti in fondo a `permissions.ask` e lascia il resto com'è, rientri e fine riga compresi; se il file non è JSON nella forma di Claude Code, non lo tocca e lo dice.
- Sono regole di Claude Code: gli altri client non le leggono, e una modalità che salta le richieste di permesso può saltare anche queste.

### Check alla fine della risposta

Le regole chiedono di lanciare [`check`](#pannello-locale) dopo aver scritto in `plan/` o `audit/`; il modello può dimenticarlo. Dalla 1.11.0 `init` scrive anche un hook `Stop` di Claude Code in `.claude/settings.json`, che lancia `check --hook` ogni volta che una risposta sta per chiudersi:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "npx -y --prefer-offline @aigentrica/mcp@2.0.0 check --hook", "timeout": 30 }]
      }
    ]
  }
}
```

- Con una contraddizione in `plan/` o `audit/` (per esempio una fase `completata` senza verifiche) la risposta non si chiude: il modello riceve le contraddizioni con `file:riga` (al massimo dieci) e deve risolverle o dirti quali restano e perché. Blocca una volta sola per risposta: se il modello prosegue e la contraddizione c'è ancora, la risposta si chiude. Gli errori di formato non bloccano mai: li segnalano `check` a mano e la CI.
- Non chiama modelli e non manda nulla: `npx` prende il pacchetto dalla sua cache (circa 0,6 s per risposta, misurati su un piano di 70 fasi; circa 3,5 s la prima volta, quando lo scarica). Un guasto (cartella o input illeggibili) non blocca mai la risposta.
- `--no-stop-check` lo lascia fuori; per toglierlo dopo, cancellalo da `hooks.Stop`. Con `--existing` o `--for` e un `.claude/settings.json` già presente, `init` lo aggiunge a `hooks.Stop` tenendo i tuoi hook e il resto del file; non lo ripete se c'è già, a qualsiasi versione.
- Claude Code segna la risposta bloccata con l'avviso «stop hook problem»: è il blocco che funziona, non un guasto.
- È un hook di Claude Code: gli altri client non lo eseguono.

### Progetto già avviato

In un progetto che esiste già (per esempio installato con [`add`](#installazione)) `init --existing` aggiunge le regole di AIgentrica senza toccare i tuoi file:

```sh
npx -y @aigentrica/mcp@2.0.0 init --existing
```

Scrive solo i file che mancano e salta quelli presenti, con l'elenco nell'output: un tuo `AGENTS.md` o `CLAUDE.md` resta com'è (se hai già `CLAUDE.md`, aggiungi una riga `@AGENTS.md`). Non fa commit e non copia la base tecnica di un progetto nuovo: niente F0 «base tecnica», CI, `.nvmrc` ed `.env.example`. Il `plan/README.md` parte senza fasi: chiedi a Claude «Crea le fasi del progetto dal codice esistente». Anche senza `init --existing` le istruzioni del server descrivono il formato di `plan/` e, se il piano manca, Claude propone di crearlo.

**Sessioni per fase.** Pianificare è una sessione a sé: Claude scrive solo `plan/` (fasi con backlog e criteri), te lo fa confermare e propone `/clear` senza cominciare a sviluppare. Poi una fase per sessione, ciascuna in una sessione nuova, e alla chiusura di nuovo `/clear`. La regola sta nelle istruzioni del server e in `AGENTS.md` e `CONVENTIONS.md` di `init`.

### Cartella d'appoggio

Per tenere il metodo fuori dal repository del codice, `init --for` crea una cartella d'appoggio accanto al codice, un repository git a sé, e non scrive nulla nella cartella del codice:

```sh
npx -y @aigentrica/mcp@2.0.0 init mio-progetto-piano --for ../mio-progetto
```

La cartella d'appoggio riceve i file di `--existing` (`plan/`, `audit/`, `agents/`, `CONVENTIONS.md`, `AGENTS.md`, `.mcp.json`), un primo commit suo e tre cose in più:

- `aigentrica.json` con il percorso del codice relativo alla cartella, `{ "code": "../mio-progetto" }`: il server lo legge, aggiunge una riga alle sue istruzioni (dove sta il codice, e che regole e sorgenti si leggono lì) e il pannello mostra il git di entrambi i repository, con le etichette «piano» e «codice»;
- un `CLAUDE.md` che importa anche le regole del codice: `@../mio-progetto/AGENTS.md`, altrimenti `@../mio-progetto/CLAUDE.md`, se esistono;
- `.claude/settings.json` con `permissions.additionalDirectories: ["../mio-progetto"]`, così Claude Code aperto nella cartella d'appoggio legge e modifica il codice senza `--add-dir`.

Apri Claude Code nella cartella d'appoggio. Limiti:

- **Team**: piano e audit stanno nel repository della cartella d'appoggio; per condividerli, il team condivide anche quel repository.
- **Import esterno**: al primo avvio Claude Code chiede di approvare l'import del `CLAUDE.md` o dell'`AGENTS.md` del codice.
- **Impostazioni del codice**: `.claude/settings.json`, hook e `.mcp.json` del repository del codice non vengono caricati dalla cartella d'appoggio; copia quello che ti serve.
- **Da `init --existing`**: sposta `plan/`, `audit/` e i file del metodo nella cartella d'appoggio; per tenerne una copia nel codice senza committarla, aggiungi queste righe a `.git/info/exclude` del repository del codice:

  ```
  /plan/
  /audit/
  /agents/
  /AGENTS.md
  /CLAUDE.md
  /CONVENTIONS.md
  /.mcp.json
  /.claude/
  ```

Senza `--name` il nome è quello della cartella del codice. Il percorso di `--for` è relativo alla cartella d'appoggio, come in `aigentrica.json` (va bene anche un percorso assoluto). `--for` e `--existing` non vanno insieme. Il comando `check` funziona dalla cartella d'appoggio come prima: controlla solo `plan/` e `audit/`.

## Mostra il tuo progetto

Hai fatto qualcosa con gli agenti di AIgentrica? Il sito lo può mostrare nella pagina dei progetti, dopo la nostra approvazione, in tre modi:

- apri la issue [«Mostra il tuo progetto»](https://github.com/flgisimone/aigentrica/issues/new?template=progetto.yml): nome, link al repository pubblico, una descrizione breve, reparti e agenti usati, con il consenso a pubblicarli;
- oppure aggiungi al repository pubblico il topic `aigentrica`: vale come richiesta di comparire, e mostriamo solo nome, descrizione, link e proprietario del repository;
- oppure, senza account GitHub, dal server: `/mcp__aigentrica__project` apre un modulo con gli stessi campi e un link `https://` qualsiasi (repository, sito o pagina); senza moduli lo stesso fa il tool `submit_project`, con anteprima e conferma. Ricevi un codice: conservalo, serve per ritirare la proposta con `/mcp__aigentrica__project` e l'argomento `remove`. Senza la tua conferma non parte nulla; `--no-ratings` toglie anche questo.

Descrizione e risultati restano tuoi: non li verifichiamo. Puoi chiedere la rimozione quando vuoi; come trattiamo questi dati è nelle [note legali](https://aigentrica.it/note-legali#progetti). Se vuoi, metti il badge nel README:

```markdown
[![Fatto con AIgentrica](https://img.shields.io/badge/fatto%20con-AIgentrica-0b1020)](https://aigentrica.it)
```

## Aggiornare e disinstallare

Il testo degli agenti viene dai file di `agents/` della versione installata. Quando esce una versione nuova il server te lo dice una volta per sessione, nella risposta di un tool e nel pannello, con il comando giusto per come l'hai installato. Gli id e i nomi in codice non cambiano.

- **Installato con `install`**: rilancia `install` con la versione nuova, es. `npx -y @aigentrica/mcp@<versione> install`, poi riavvia Claude Code.
- **Con `add` o `init`**: rilancia `add` con la versione nuova, o cambia la versione nel comando del server o nel `.mcp.json`, poi riavvia il client.

Se AIgentrica è registrato in più ambiti (per esempio con `install` e poi con `add --local`), `add` e `install` lo dicono dopo la registrazione: Claude Code usa quella più vicina al progetto (local, poi project, poi user), e quella che non ti serve si toglie con `claude mcp remove aigentrica --scope <ambito>`.

### Se usavi Agentrica

Fino alla 0.22.0 AIgentrica si chiamava Agentrica e il pacchetto era `@agentrica/mcp`, che non riceve più aggiornamenti. Per passare al nuovo:

1. Lancia `npx -y @aigentrica/mcp@<versione> add` (o `install`) con l'ambito che usavi: registra `aigentrica` e toglie la vecchia registrazione `agentrica` dallo stesso ambito. Se è registrata anche in un altro ambito, ti dice il comando per toglierla.
2. Nei progetti creati con `init`, in `.mcp.json` cambia `@agentrica/mcp` in `@aigentrica/mcp` e la chiave `agentrica` in `aigentrica`; nei subagent copiati `mcp__agentrica__` diventa `mcp__aigentrica__`.
3. Se avevi usato `install`, togli anche il vecchio pacchetto: `npm uninstall -g @agentrica/mcp`.

La configurazione viene copiata da `~/.agentrica` a `~/.aigentrica` al primo avvio del server; la vecchia cartella resta e puoi cancellarla. Id, nomi in codice, tool e prompt non cambiano.

Per disinstallare:

```sh
claude mcp remove aigentrica --scope user
npm uninstall -g @aigentrica/mcp
```

Il secondo comando serve solo se avevi usato `install`; con `add --project` o `--local` usa quell'ambito al posto di `user`. Se hai salvato una [configurazione](#configurazione), cancella anche la cartella `~/.aigentrica`.

Lo stesso catalogo si legge anche da codice, senza avviare il server: `import { loadCatalog } from "@aigentrica/mcp/catalog"` restituisce reparti e agenti (con i tipi `Department` e `Agent`) dagli `agents/` del pacchetto. È ciò che usa il sito di AIgentrica. Allo stesso modo `import { loadLessons, loadGlossary } from "@aigentrica/mcp/learn"` restituisce lezioni e glossario del percorso «Impara» del sito, in italiano o in inglese, dalla `learn/` del pacchetto.

## Versioni

Le novità di ogni versione, con la data, sono in [CHANGELOG.it.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.it.md). La 0.6.0 cambia il nome dei prompt (`aisa-02` diventa `aisa-02-software`); la 0.9.0 porta in inglese i nomi di tool, comandi e argomenti (tabella in [Uso](#uso)); dalla 0.10.0 `init` non copia i subagent senza `--subagents`; la 1.0.0 è la prima con il nuovo nome (fino alla 0.22.0 `@agentrica/mcp`, vedi [Se usavi Agentrica](#se-usavi-agentrica)); la 1.1.0 aggiunge la CLI di sola lettura ([Dal terminale](#dal-terminale)); 1.3.0 aggiunge `eval` ([Misurare un agente](#misurare-un-agente)); la 1.8.0 rifà il pannello ([Pannello locale](#pannello-locale)); la 1.7.0 aggiunge `init --for` ([Cartella d'appoggio](#cartella-dappoggio)); la 1.20.0 aggiunge `doctor`, `status` e `backup` ([Diagnostica e copia di sicurezza](#diagnostica-e-copia-di-sicurezza)); da 1.21.0 `init` chiede la lingua del progetto e scrive `--lang` in `.mcp.json`.

## Licenza

MIT. AIgentrica è un server MCP con agenti IA organizzati in reparti, da usare nei tuoi progetti: gli agenti sono modelli di IA guidati da file di ruolo, non persone.
