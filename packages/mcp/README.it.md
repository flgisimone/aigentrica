# AIgentrica MCP

[![AIgentrica MCP su mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[English](README.md)

Il server MCP di AIgentrica: gli agenti IA dei reparti (AIBPD, AICA, AIPCA, AISA, AIWDA) usabili nel tuo progetto da Claude Code o da qualsiasi client MCP.

Ogni agente è un ruolo con un metodo e dei limiti dichiarati, per esempio `AISA-02 · ALTAIR`, Senior Software Architect, o `AIPCA-03 · DUBHE`, Senior Privacy Legal Specialist. Il server dà al modello le regole comuni del reparto e il file di ruolo dell'agente, presi da [`agents/`](https://github.com/flgisimone/aigentrica/tree/main/agents), e il modello lavora nel tuo progetto con quelle istruzioni.

## Cosa fa e cosa non fa

- Il server gira solo in locale: lo avvia il client sul tuo computer e i due comunicano con stdio. Il server non ha una parte remota.
- Come contenuto legge solo i file di `agents/` inclusi nel pacchetto, una volta all'avvio. Il testo che arriva al modello è quello di quei file: puoi leggerlo prima di usarlo.
- Il server scrive la tua [configurazione](#configurazione) in `~/.aigentrica/config.json`, solo dopo che hai risposto al modulo, e da 1.16.0 la [cronologia delle sessioni](#cronologia-delle-sessioni) (dalla 2.21.0 anche con il pannello spento, se lo scegli) in `~/.aigentrica/history/`, che non esce dal computer, e dalla 2.8.0 i file del [pannello unico](#un-pannello-per-tutti-i-progetti), sempre in `~/.aigentrica/`: il registro dei tuoi progetti, l'indirizzo del pannello, le sessioni aperte e le domande che aspettano te; gli altri file li scrive solo il comando [`init`](#nuovo-progetto), quando lo lanci tu. Non registra, non ha telemetria e, dalla 2.2.0, non invia niente ad AIgentrica. Si collega a internet in due casi soltanto. Per l'[aggiornamento automatico](#aggiornamento-automatico), dalla 2.13.0: al più ogni 6 ore una richiesta senza dati al registro npm e, quando c'è una versione nuova, il suo scaricamento con npm, che prende anche le chiavi pubbliche di Sigstore, il servizio pubblico di firma della OpenSSF, per controllarne le firme; registro e Sigstore vedono indirizzo IP, programma (npm e Node, sistema e architettura) e ora, mai i tuoi progetti; con l'automatico spento, o senza il lanciatore, solo la richiesta che dice se c'è una versione nuova; con `--no-update-check` nessuna delle due. E, solo per un progetto che registri con [`projects github`](#diagnostica-e-copia-di-sicurezza) e con un token di GitHub che salvi con [`token`](#diagnostica-e-copia-di-sicurezza), verso l'API di GitHub (`api.github.com`), per leggere lo stato di quel progetto: richieste di sola lettura con il tuo token e i nomi dei due repository; GitHub vede il tuo indirizzo IP, l'account del token e quando avvengono le letture. Quello che legge resta in memoria e arriva al modello solo in ciò che `check` restituisce, come `plan/`; autori, assegnatari e commenti non si leggono né si conservano. Dalla 2.11.0, solo con un secondo token che salvi con `token set github.write`, il pannello scrive anche su quel repository dello stato le modifiche che approvi nella sua pagina: vedi [Scritture approvate su GitHub](#scritture-approvate-su-github). Apre anche, di predefinito, una pagina solo sul tuo computer: vedi [Pannello locale](#pannello-locale); `--no-panel` la spegne.
- Non esegue niente nel tuo progetto. Dà soltanto istruzioni al modello: quello che il modello fa nel progetto dipende dal client e dai permessi che gli concedi.
- **Dove vanno i dati.** Il testo dell'agente, il compito e i file che il modello legge nel tuo progetto vanno al fornitore del modello attraverso il tuo client, secondo le condizioni di quel fornitore. AIgentrica non li riceve. Nel compito non inserire dati personali, segreti o dati di clienti che non servono.
- Gli agenti sono IA: le loro conclusioni sono proposte da verificare. Gli agenti di privacy e sicurezza non sostituiscono un DPO, un avvocato o un responsabile della sicurezza, e i loro rilievi non sono una certificazione di conformità.

### Cosa fa il server e cosa fa il modello

Il server non chiama modelli, non usa chiavi API e non paga inferenza. Compone i testi degli agenti dal catalogo, tiene lo stato della sessione (agenti in uso, resoconti, domande del pannello) e fa i controlli che non hanno bisogno di un modello. Il ragionamento, cioè leggere il progetto, decidere e scrivere, resta al tuo client e al modello che usi, con il tuo abbonamento o la tua chiave. Un'integrazione facoltativa entra solo se non costa niente e non diventa una dipendenza obbligatoria.

Nei termini di «agente = modello + harness», AIgentrica non è un harness: il ciclo di ragionamento, azione e osservazione, gli strumenti, la sandbox, i permessi e la compattazione del contesto sono del client (Claude Code). AIgentrica è lo strato di metodo e governance sopra quell'harness: i ruoli, l'ordine in cui lavorano, il piano con le fasi, i controlli senza modelli e le conferme che dà l'utente. Dove il client lo permette, le conferme non sono solo testo: `init` scrive [regole di conferma](#conferme) che Claude Code fa rispettare.

Per sapere quanto è lungo il testo di un agente, conta i byte che il server restituisce: `aigentrica-mcp agent AISA-02 | wc -c`. Divisi per quattro danno una stima approssimativa dei token.

### Cosa resta sul computer

Per ogni tool, comando e pagina, se resta sul tuo computer o cosa esce, verso chi e quando. Il testo che il modello legge e scrive va comunque al fornitore del modello attraverso il tuo client (vedi sopra).

| Tool, comando o pagina | Cosa esce dal computer, e quando |
|---|---|
| `list_agents`, `agent`, `library` e i prompt degli agenti | niente: leggono `agents/` del pacchetto |
| `check`, tool e comando | niente: leggono `plan/` e `audit/` della cartella del progetto; per un progetto registrato con `projects github`, richieste di sola lettura a `api.github.com` con il tuo token per il suo stato (milestone, issue, etichette, dipendenze, ultima esecuzione di Actions) |
| `eval`, tool e comando | niente: copiano un caso di prova del pacchetto in una cartella temporanea e scrivono il risultato in `~/.aigentrica/eval/` |
| `report`, `ask_user`, `open_panel` e il [pannello](#pannello-locale) | niente: una pagina su `127.0.0.1`, una per tutti i progetti, che legge `plan/`, `audit/`, `git status` e i conteggi di token di Claude Code dei progetti che hai registrato; da 1.16.0 chiamate, resoconti, domande e risposte vanno anche nella [cronologia delle sessioni](#cronologia-delle-sessioni) in `~/.aigentrica/history/`; dalla 2.8.0 domande e risposte passano da file in `~/.aigentrica/questions/`; per un progetto registrato con `projects github`, Piano, Roadmap, Backlog e Kanban leggono il suo stato da `api.github.com`, ogni 5 minuti o con «Aggiorna da GitHub»; dalla 2.11.0 le scritture che approvi nella sua pagina vanno al repository dello stato su `api.github.com` ([Scritture approvate su GitHub](#scritture-approvate-su-github)); dalla 2.15.1, senza portachiavi, «Aggiorna plan/» esegue `git pull --ff-only` nella cartella dello stato dopo la tua conferma: git contatta il remoto di quella cartella con le tue credenziali; dalla 2.16.0 la [Dev Room](#dev-room-e-terminale) chiede alla porta della tua app, su questo computer, se risponde |
| `design` (con il pannello) | niente: scrive `design/<progetto>/` della cartella del progetto (brief, HTML delle schermate, `design.json`) e chiede le tue approvazioni nel pannello. Stitch è un server MCP del tuo client: AIgentrica non lo chiama mai. Nel pannello l'anteprima di una schermata carica la CDN di Tailwind e Google Fonts, che le schermate di Stitch usano (vedi [Design Studio](#design-studio)) |
| `history` | niente: mostra o cancella la [cronologia delle sessioni](#cronologia-delle-sessioni) |
| `projects` | niente: elenca, aggiunge o toglie progetti in `~/.aigentrica/projects.json`, il registro che il [pannello](#un-pannello-per-tutti-i-progetti) legge; `projects github` vi scrive i nomi dei due repository di GitHub |
| `token` | `token set` verifica i permessi del token con poche richieste di lettura a `api.github.com` sui repository del registro (`token set github.write`: Metadata e Issues sul solo repository dello stato); i token restano nel portachiavi del sistema (macOS, Linux), mai in un file o in una variabile d'ambiente; `token status` e `token remove` non inviano niente |
| `doctor`, `status` | niente: leggono l'installazione, `~/.aigentrica/`, `plan/` e `audit/`; `doctor` fa anche il controllo della versione qui sotto, salvo `--no-update-check` (col lanciatore non chiede niente: legge quello che il lanciatore ha visto); dalla 2.10.0, per un progetto registrato con `projects github` e con il token salvato, poche richieste di sola lettura a `api.github.com` con il tuo token sui suoi due repository (se lo stato è privato, permessi del token, nomi delle etichette, titoli delle milestone aperte); non scrive e non conserva niente |
| `backup` | niente: copia `~/.aigentrica/` in una cartella del tuo computer, o la riporta con `--restore` |
| `/mcp__aigentrica__configure` | niente: scrive solo `~/.aigentrica/config.json` |
| [aggiornamento automatico](#aggiornamento-automatico) | dalla 2.13.0, al più ogni 6 ore, una richiesta senza dati a `registry.npmjs.org`; per una versione nuova il suo scaricamento con npm (senza token né dati tuoi) e le chiavi pubbliche di Sigstore da `tuf-repo-cdn.sigstore.dev` per controllarne le firme; tutti e due vedono indirizzo IP, programma e ora. Spento (`autoUpdate` false, `--no-auto-update`, o senza lanciatore): solo la richiesta che dice se c'è una versione nuova. `--no-update-check` spegne tutte e due |
| `init`, `reminder` e il [promemoria](#promemoria) che scrivono | niente: scrive i file del progetto; l'hook stampa una riga in locale |
| [installatore](#installatore) | dopo il tuo sì scarica Node da `nodejs.org`, solo se manca, e il pacchetto da `registry.npmjs.org`; poi la prima versione verificata, come `install`, con le chiavi pubbliche di Sigstore. I tre servizi vedono il tuo indirizzo IP. La pagina è solo sul tuo computer, su `127.0.0.1` |
| `add`, `install`, `update` | `install` scarica il pacchetto da npm (`npm install -g`) e la sua prima versione verificata come fa l'aggiornamento automatico; `update` controlla e scarica subito; poi `install` e `add` registrano il server con `claude mcp add`. Se accetti [tokensave](#tokensave), `install` lo fa scaricare a Homebrew o Scoop |
| `migrate` | niente: cambia i file di un progetto e `~/.claude.json` (con `claude mcp remove`) dopo la tua conferma |
| [tokensave](#tokensave), solo se lo installi | è un programma di altri autori, non fa parte di AIgentrica: con il contatore spento contatta comunque `api.github.com` e, con `tokensave status`, il servizio del contatore, che vedono il tuo indirizzo IP; ciò che Claude legge con tokensave va al fornitore del modello |

Senza GitHub configurato e con `--no-update-check` da AIgentrica non esce niente. Non vale per tokensave, che ha connessioni sue.

Fino alla 2.1.0 i tool `rate_agent`, `share_usage` e `submit_project` potevano inviare ad AIgentrica valutazioni, totali di token, misure e proposte di progetti, dopo la tua conferma; la 2.2.0 li ha tolti. L'opzione `--no-ratings` resta accettata, così una configurazione esistente continua a funzionare, e non cambia nulla.

## Installazione

**Senza terminale**, su Mac e Windows: dalla 2.20.0 si scarica un file da [aigentrica.it](https://aigentrica.it/it/scarica) e si preme «Installa» in una pagina del browser ([installatore](#installatore)). I comandi qui sotto sono per chi preferisce il terminale, e per Linux.

Serve Node 22 o successivo, con npm. L'[aggiornamento automatico](#aggiornamento-automatico) ha bisogno di Node 24.15 o successivo (npm 11.12, che sa verificare la provenance di una versione): con Node 22 aggiorni a mano. I comandi sono gli stessi su Mac, Windows (PowerShell o cmd) e Linux.

**Una volta per computer (consigliato)**, per Claude Code:

```sh
npx -y @aigentrica/mcp@2.20.2 install
```

Dalla 2.13.0 installa il pacchetto con `npm install -g` (il comando `aigentrica-mcp` del terminale), mette un piccolo lanciatore in `~/.aigentrica/launcher/`, installa una prima versione verificata in `~/.aigentrica/versions/` e registra il lanciatore in Claude Code con ambito `user`: ogni progetto che apri ha già AIgentrica, e nei tuoi progetti non finisce niente dell'installazione di AIgentrica. Da lì AIgentrica [si aggiorna da sola](#aggiornamento-automatico), senza reinstallare, riconnettere né ricaricare la finestra. Riavvia Claude Code una volta e controlla con `claude mcp list`. Lanciato di nuovo, lascia com'è una registrazione già giusta; una da sostituire conserva le sue opzioni e le sue variabili. Dalla 2.20.2, se trova una versione più vecchia installa subito la sua, con gli stessi controlli dell'aggiornamento automatico; se non ci riesce resta in uso la vecchia e dice perché. Alla fine, dalla 2.21.0, la prima installazione chiede se usare il [pannello](#pannello-locale): con un sì crea l'icona e apre la pagina, con un no non fa né l'una né l'altra cosa. Rilanciato, chiede solo dell'icona, e niente se il pannello è spento; senza un terminale interattivo il pannello è acceso e stampa i comandi.

Le opzioni del server (`--lang`, `--agents`, `--no-panel`, `--no-history`, `--no-update-check`, `--no-auto-update`) si aggiungono in fondo a `install`, che le passa al server; dalla 2.21.0 `--drop <nome>`, per esempio `--drop no-panel`, toglie un'opzione dalla registrazione e tiene le altre e le sue variabili; `--tokensave` e `--no-tokensave` riguardano solo l'installazione ([tokensave](#tokensave)). Se mancano Node 22, npm o il comando `claude`, lo dice e stampa i comandi da lanciare a mano. Dopo l'installazione i comandi di questo README si scrivono `aigentrica-mcp <comando>`: eseguono la versione in uso.

**Per il team.** Ognuno lancia `install` una volta sul suo computer. Nel repository del progetto va solo ciò che è del progetto: `AGENTS.md`, `plan/` e, se li vuoi, `audit/` e `.claude/settings.json` con [promemoria](#promemoria) e [check alla fine della risposta](#check-alla-fine-della-risposta), che chiamano `aigentrica-mcp` senza versione. Prima della 2.13.0 `add --project` scriveva `.mcp.json` con una versione fissata: vedi [Progetti delle versioni precedenti](#progetti-delle-versioni-precedenti).

**Senza installare nulla**, per Claude Code, senza aggiornamento automatico:

```sh
npx -y @aigentrica/mcp@2.20.2 add
```

Registra il server avviato con npx (su Windows `cmd /c npx`), che al primo avvio scarica il pacchetto nella sua cache, con ambito `user`. La versione resta quella indicata: il server ti dice solo quando ne esce una nuova.

**A mano in Claude Code**, senza `install` né `add` e senza aggiornamento automatico:

```sh
claude mcp add --scope user aigentrica -- npx -y @aigentrica/mcp@2.20.2
```

Su Windows: `claude mcp add --scope user aigentrica -- cmd /c npx -y @aigentrica/mcp@2.20.2`.

**Altri client MCP**: aggiungi il server alla configurazione del client, di solito un file JSON come questo:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "npx",
      "args": ["-y", "@aigentrica/mcp@2.20.2"]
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
      "args": ["/c", "npx", "-y", "@aigentrica/mcp@2.20.2"]
    }
  }
}
```

**Permessi minimi.** Senza il lanciatore, quindi senza aggiornamento automatico: aggiorni a mano come prima. Installa il pacchetto in una cartella sua e avvialo con il permission model di Node: il server può solo leggere quella cartella, e Node blocca scritture su file, connessioni di rete e processi figli. Il server non ne ha bisogno, quindi funziona uguale; i permessi limitano i danni di un eventuale difetto futuro. Con questi permessi il controllo della versione non parte: aggiungi `--no-update-check` in fondo al comando. Il [pannello](#pannello-locale) con questi permessi non parte. Il tool `check` non legge `plan/` e `audit/` e lo dice, invece di rispondere «nessun problema di formato»: per usarlo aggiungi un altro `--allow-fs-read` con la cartella del progetto.

```sh
npm install -g --ignore-scripts @aigentrica/mcp@2.20.2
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

### Installatore

Dalla 2.20.0, per chi non usa il terminale. Serve [Claude Code](https://claude.com/product/claude-code), nell'app, in VS Code o nel terminale; funziona su macOS 13.5 o più recente e su Windows 10 1809 a 64 bit o più recente. I due file, le istruzioni per aprirli e la loro impronta SHA-256 sono su [aigentrica.it/it/scarica](https://aigentrica.it/it/scarica); stanno nella [pagina della versione](https://github.com/flgisimone/aigentrica/releases) su GitHub, che dopo la pubblicazione non si può più modificare. Non sono firmati con un certificato a pagamento, quindi il sistema avvisa prima di aprirli.

- **Che cosa fa.** Dice che cosa scarica e aspetta il tuo sì. Se manca un Node adatto (22 o successivo, con npm 11.12 o successivo) ne mette una copia in `~/.aigentrica/node`, usata solo da AIgentrica: il tuo Node, se c'è, resta com'è. Poi apre una pagina su `127.0.0.1` dove premi «Installa». Non chiede la password di amministratore e si può riaprire: riprende da dove si era fermato.
- **Che cosa scrive.** Lanciatore e versione verificata in `~/.aigentrica/`, come `install`; la registrazione in Claude Code; il comando `aigentrica-mcp` in `~/.local/bin`, se non ne hai già uno; l'icona del pannello, se non togli la spunta a «Usa il pannello». Se `~/.local/bin` non è nel PATH e lasci la casella spuntata, sul Mac aggiunge una riga in fondo a `~/.zprofile`, su Windows aggiunge la cartella al PATH del tuo utente.
- **La copia di Node** non si aggiorna da sola. Quando ha problemi di sicurezza noti, `doctor` e Sistema nel pannello lo dicono: scarica di nuovo l'installatore e aprilo, sostituisce solo quella copia. Per un Node installato da te dicono quale versione serve.
- **Se Windows lo blocca senza «Esegui»** è Smart App Control, che non fa eccezioni per un singolo file. Lascialo acceso: installa Node LTS da [nodejs.org](https://nodejs.org), che è firmato, poi lancia il comando `npx` qui sopra.
- **Per toglierlo**, vedi [Aggiornare e disinstallare](#disinstallare).

### tokensave

[tokensave](https://github.com/tokensave-dev/tokensave-cli) è un programma gratuito (licenza MIT) di altri autori, facoltativo: AIgentrica funziona anche senza. Indicizza il codice sul tuo computer, così Claude ne legge solo le parti che servono e consuma meno token. Dalla 2.19.0 `install`, dopo aver registrato AIgentrica, lo propone: mostra i comandi esatti e che cosa cambia, e parte solo se rispondi sì. Invio vale no.

- `--tokensave` in fondo a `install` vale come sì, senza la domanda; `--no-tokensave` salta il passo. Senza un terminale in cui chiedere, e senza `--tokensave`, non si installa niente: leggi i comandi.
- **Da dove arriva.** Homebrew sui Mac con Apple Silicon e macOS 15 o successivo e su Linux x64, Scoop su Windows, se li hai già. Altrove `install` mostra solo i comandi. Il pacchetto npm che si chiama `tokensave` è un altro prodotto: non installarlo.
- **Se ce l'hai già**, `install` non ne cambia né la versione né le impostazioni, e ti dà il comando per collegarlo a Claude Code se non risulta collegato.
- **Se Scoop dice «Hash check failed»**, il file non è quello dichiarato dagli autori: tokensave non viene installato, AIgentrica sì. Non saltare il controllo; il 25 dicembre 2026 succedeva con la 7.19.1 ([segnalazione agli autori](https://github.com/aovestdipaperino/scoop-bucket/issues/3)). Rilancia `install` quando l'avranno corretto.

**Che cosa cambia in Claude Code**, per tutti i tuoi progetti: un server MCP, strumenti già autorizzati, hook e regole che cambiano il modo in cui Claude cerca nel codice. tokensave può leggere senza chiedere ogni file del progetto, `.env` compreso, anche se una tua regola `deny` blocca `Read`.

**Che cosa scrive sul computer.** Ogni repository git che apri con Claude Code viene indicizzato nella sua cartella `.tokensave/`, con il testo del codice e le chiavi scritte nel codice. Git ignora la cartella; backup e copie del progetto no. Per spegnerlo, metti `auto_init = false` in `~/.tokensave/config.toml`. Le impostazioni e lo storico dei token risparmiati sono in `~/.tokensave/`. Se lavori sul codice di un cliente, controlla prima che i vostri accordi ammettano un indice.

**Che cosa esce dal computer.**

- Ciò che Claude legge con tokensave va al fornitore del modello, come gli altri file che legge.
- Lo scaricamento passa da Homebrew o Scoop e da GitHub, che vedono il tuo indirizzo IP; Homebrew e Scoop seguono le loro impostazioni e le loro regole sulla privacy.
- Di suo tokensave invia il numero di token risparmiati a un contatore mondiale, che registra il paese ricavato dall'indirizzo IP. `install` lo spegne prima di collegare tokensave a Claude Code; se non riesce, non lo collega e lo dice. Per riaccenderlo: `tokensave enable-upload-counter`.
- Con il contatore spento, `tokensave init`, `sync` e `status` contattano comunque `api.github.com` per la versione, e `status` legge il totale mondiale dal servizio del contatore: entrambi vedono il tuo indirizzo IP.

I dettagli sono nelle [note di tokensave su rete e privacy](https://github.com/tokensave-dev/tokensave-cli#network-calls--privacy). AIgentrica non registra e non invia la tua scelta.

**Se lo colleghi a mano** su Mac o Linux, `tokensave install` può lasciare `~/.claude.json` e `~/.claude/settings.json`, che possono contenere chiavi, leggibili dagli altri utenti del computer. Il passo di `install` lo evita; a mano, richiudili dopo:

```sh
chmod 600 ~/.claude.json ~/.claude/settings.json
```

**Per toglierlo**, chiudi Claude Code e lancia il primo comando, che toglie il collegamento a Claude Code, gli indici di tutti i tuoi progetti e lo storico; ti chiede conferma:

```sh
tokensave purge --all-projects --include-history
```

Poi togli subito il programma, perché `purge` riporta le impostazioni ai valori predefiniti, compreso il contatore acceso. Con Homebrew:

```sh
brew uninstall tokensave
```

Con Scoop:

```sh
scoop uninstall tokensave
```

Restano le copie che tokensave ha fatto delle tue impostazioni: cancella `~/.claude.json.bak` e `~/.claude/settings.json.bak`, che possono contenere chiavi. Resta anche una riga su `.tokensave` in `.git/info/exclude` di ogni repository, che non dà fastidio.

## Uso

**Prompt.** Ogni agente è un prompt con il suo id in minuscolo e il reparto (`aisa-02-software`, `aica-01-cybersecurity`, `aibpd-01-business`, `aipca-02-privacy`, `aiwda-08-design`) e un argomento facoltativo, `task` (il compito). In Claude Code i prompt diventano comandi, e il menu mostra il reparto:

```
/mcp__aigentrica__aisa-02-software "Rivedi i confini fra i moduli di src/"
```

Fino alla 0.5.0 il nome era solo l'id (`aisa-02`).

Metti il compito fra virgolette: Claude Code separa gli argomenti con gli spazi.

**Squadra.** Con `--agents` il server carica solo gli agenti che indichi: id di agenti e sigle di reparti, separati da virgole, senza distinguere maiuscole. Per esempio tutto il reparto software più l'agente dell'accessibilità:

```sh
npx -y @aigentrica/mcp@2.20.2 install --agents aisa,aiwda-08
```

Nel menu dei comandi restano solo i prompt della squadra, e anche `list_agents` e `agent` vedono solo quelli. Senza `--agents` ci sono tutti gli agenti. Un id o una sigla sconosciuti fermano il server con un messaggio che li nomina, nei log del client. In Claude Code i prompt non entrano nel contesto del modello (lo abbiamo verificato con `/context`): la squadra rende il menu più corto, ma non fa risparmiare token.

**Tool**, per i client che non mostrano i prompt, o quando vuoi che sia il modello a scegliere l'agente:

| Tool | Parametri | Cosa restituisce |
|---|---|---|
| `list_agents` | `department` (il reparto) facoltativo (`AIBPD`, `AICA`, `AIPCA`, `AISA`, `AIWDA`) | id, nome in codice, ruolo e reparto di ogni agente, con il modello consigliato dove è stato misurato |
| `agent` | `id` (es. `AISA-02`), `task` (il compito), `full_rules` e, dalla 1.18.0, `task_id` (l'attività del backlog, es. `F3-02`, che collega la chiamata all'attività nel pannello) facoltativi | le istruzioni dell'agente, con le regole comuni e l'indice della biblioteca del reparto (vedi [Regole comuni](#regole-comuni-una-volta-per-reparto)) |
| `library` | `id` dell'agente, `cards` facoltativo (gli id delle schede, al più 10) | con `cards`, quelle schede della [biblioteca](#biblioteca), con fonte, versione e date; senza, dalla 2.5.0, l'indice di tutte le schede che l'agente può leggere, con * su quelle del suo ruolo |
| `check` | nessuno | gli errori di formato e le contraddizioni di `plan/` e `audit/` della cartella del progetto, con file e riga (vedi [Controllo del formato](#controllo-del-formato)) |
| `eval` | `action` (`start`, `submit`, `judge`), `case`, `agent` (il direttore per il compito di reparto; nessuno per `orchestration-newsletter`, che in `judge` prende `session` e `panel`); `report` per `submit` e `judge`; `verdicts` e facoltativi `client`, `model`, `effort`, `tokens` per `judge`; dalla 2.12.0 `arm` facoltativo (`with`, `without`) in tutti e tre | la copia e il testo dell'agente, il compito del valutatore, i conteggi e la soglia di F24 (vedi [Misurare un agente](#misurare-un-agente)) |
Per esempio: «Usa list_agents, scegli l'agente di AIgentrica adatto e verifica l'accessibilità del form di login».

**Orchestrazione.** Il numero 01 di ogni reparto è il direttore, e `list_agents` lo segna: per un compito del reparto il modello lo carica per primo, poi carica con `agent` gli specialisti che il direttore sceglie, uno alla volta, ognuno dal passaggio di consegne del precedente (esito, rilievi con il riferimento all'evidenza, domande aperte) invece che dalla sua risposta intera; alla fine il direttore consolida i risultati e te li presenta. Fra reparti l'ordine è business → design → privacy → tua conferma → software → revisioni di design e privacy → Code Reviewer → tua conferma. Le istruzioni del server chiedono al modello di usare `agent` e non i subagent locali, salvo che li chieda tu; il [pannello](#pannello-locale) mostra la catena degli agenti.

#### Regole comuni una volta per reparto

Le regole comuni di un reparto sono più di metà del testo di ogni suo agente e sono uguali per tutti. Dalla 0.14.0 il server ricorda, per la durata della sessione, i reparti di cui ha già inviato regole e indice della biblioteca: il primo agente del reparto li riceve interi, i successivi un riferimento di due righe che dice quali regole valgono e come riaverle, più le schede segnate per il loro ruolo. Il file di ruolo e il compito arrivano sempre interi.

- Con `full_rules` true `agent` restituisce tutto intero: dopo `/compact` o `/clear` (in Claude Code `/clear` apre una conversazione nuova ma il server resta lo stesso), o quando il modello non ha più le regole nel contesto. Lo dicono le istruzioni del server e il riferimento stesso.
- I subagent di `init --subagents` hanno un contesto loro: il loro primo passo chiama `agent` con `full_rules` true. Nei progetti creati con una versione precedente il riferimento dice al subagent di richiamare `agent` con `full_rules` se le regole gli mancano; per avere il primo passo nuovo, cancella `.claude/agents/` e lancia `init --existing --subagents`, che riscrive solo i file mancanti.
- I prompt degli agenti (`/mcp__aigentrica__aisa-04-software`…) restano interi: si invocano a mano, uno alla volta.

La misura è riassunta, in inglese, in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f41-compact-context-2026-11-25): il risparmio è la parte ripetuta, cioè regole e indice da 4 a 5,7 KB per ogni specialista di un reparto già caricato.

**Comandi.** Oltre ai prompt degli agenti c'è `/mcp__aigentrica__configure`, che apre il modulo della [configurazione](#configurazione).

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

I file degli agenti, i testi del server e il pannello esistono in italiano e in inglese. Il server usa la lingua del sistema (italiano se è l'italiano, altrimenti inglese), oppure quella che scegli con `--lang it` o `--lang en` o nella [configurazione](#configurazione); un progetto può avere una lingua sua, che viene prima: dalla 2.13.0 sta nel registro dei progetti, scelta da [`init`](#nuovo-progetto), da `aigentrica-mcp projects lang` o da Sistema nel [pannello](#pannello-locale) (dalla 1.21.0 alla 2.12 era il `--lang` nel `.mcp.json` del progetto). In qualunque lingua siano i testi, l'agente risponde nella lingua in cui gli scrivi. Durante il lavoro l'agente dice chi è, per esempio «AISA-02 · ALTAIR — Senior Software Architect, reparto AISA (AI Software)»: all'inizio, quando passa a un altro agente e nel riepilogo finale.

## Dal terminale

Gli stessi testi di `list_agents`, `agent` e `library` sono anche comandi, da usare fuori da un client MCP: in uno script, o passati alla riga di comando di un altro assistente. Stampano su stdout e terminano, senza avviare il server né inviare nulla:

```sh
aigentrica-mcp list [REPARTO]
aigentrica-mcp agent AISA-12 [--task "Rivedi il diff"]
aigentrica-mcp library AICA-02 owasp-top-10-2025
aigentrica-mcp agent aisa-12 --task "Rivedi il diff" | claude -p
```

`agent` stampa sempre regole comuni e indice della biblioteca interi, perché ogni comando è una sessione a sé; non c'è il resoconto, che resta al server. Il codice d'uscita è 0 se riesce, 1 per un agente, un reparto o una scheda che non esistono, 2 per argomenti sbagliati.

Rispetto al server non risparmiano contesto: il testo dell'agente è lo stesso, ed è quello che pesa. La parte fissa del server sono le istruzioni, circa 2,5 KB, mentre in Claude Code i tool sono rinviati e i prompt restano fuori dal contesto.

### Diagnostica e copia di sicurezza

Da 1.20.0 tre comandi, dalla 2.4.0 `panel` e dalla 2.8.0 `projects`, aiutano con l'installazione e i dati locali, senza modelli; lanciali dalla cartella del progetto (o passala come primo argomento):

```sh
aigentrica-mcp doctor [--no-update-check]
aigentrica-mcp panel [--off | --on]
aigentrica-mcp history [--off | --on]
aigentrica-mcp projects list | add [cartella] [--name <nome>] | remove <nome o id> [--history] | lang <nome o id> <it|en|none>
aigentrica-mcp migrate [cartella] | --all
aigentrica-mcp update
aigentrica-mcp status
aigentrica-mcp backup [cartella di destinazione]
aigentrica-mcp backup --restore <cartella> [--force]
```

- **`doctor`** controlla Node (22 o successiva), se è uscita una versione più recente (la stessa richiesta del [controllo della versione](#aggiornamento-automatico), spenta con `--no-update-check` o nella [configurazione](#configurazione); col lanciatore non chiede niente e mostra l'[aggiornamento automatico](#aggiornamento-automatico): Node usato, versione in uso con commit e voce di Rekor, ultimo errore, perché è spento, versioni rifiutate), la registrazione in Claude Code (dalla 2.13.0 una voce utente con versione fissata ha `install` come rimedio), la [configurazione](#configurazione) e, in una cartella di progetto, `aigentrica.json`, la lingua del progetto (il registro dei progetti, altrimenti quella salvata; un avviso se segue il sistema), le installazioni delle [versioni precedenti](#progetti-delle-versioni-precedenti) nel progetto (`.mcp.json`, ambito local, uno Stop hook con versione: avvisi con `migrate` come rimedio), le voci di [promemoria](#promemoria), [check alla fine della risposta](#check-alla-fine-della-risposta) e [conferme](#conferme) in `.claude/settings.json` e il [controllo del formato](#controllo-del-formato) di `plan/` e `audit/`; dalla 2.4.0 anche se il [pannello](#aprire-il-pannello) del progetto è acceso, e su quale porta. Per ogni voce stampa la causa e il comando o la modifica che la risolve; non scrive e non corregge nulla. Un problema (Node vecchio, server non registrato, configurazione o impostazioni illeggibili, errori o contraddizioni di `check`) dà codice d'uscita 1, per la CI; un avviso (una voce che `init` scrive ma che puoi aver tolto, un'installazione di una versione precedente, una versione nuova) no. Dalla 2.14.0 dice anche quando l'[icona del pannello](#aprire-il-pannello) non funziona più (manca il lanciatore, l'ha creata un'altra versione, non trova Node 22) e che `panel --icon` la ricrea. Dalla 2.19.0 dice anche se c'è [tokensave](#tokensave), la versione e se risulta collegato a Claude Code; se manca, non è un problema.
- **`status`** stampa versione, lingua, pannello e cronologia, la fase aperta con le attività fatte sul totale (da 1.21.0 la fase dell'ultimo `task_id` delle sessioni salvate, e le altre fasi in corso), l'esito di `check` e l'ultima sessione salvata nella [cronologia delle sessioni](#cronologia-delle-sessioni). Non scrive nulla e non fa richieste.
- **`panel`** apre il pannello nel browser, sul progetto della cartella in cui sei; dalla 2.14.0 `panel --icon` crea un'icona che lo apre con un doppio clic e `panel --no-icon` la toglie: vedi [Aprire il pannello](#aprire-il-pannello). Dalla 2.21.0 `panel --off` e `panel --on` scelgono se usarlo: vedi [Pannello locale](#pannello-locale).
- **`history`** mostra se la [cronologia delle sessioni](#cronologia-delle-sessioni) è accesa; dalla 2.21.0 `--off` e `--on` la cambiano, `--clear` la cancella.
- **`projects`** gestisce il registro del [pannello unico](#un-pannello-per-tutti-i-progetti): `list` mostra nome, id e cartella di ogni progetto (e segna una cartella che non c'è più), `add` registra la cartella in cui sei o quella che indichi, con `--name` per il nome mostrato, `remove` toglie un progetto dal registro per nome o id; con `--history` cancella anche la sua [cronologia delle sessioni](#cronologia-delle-sessioni) e le sue domande. `projects github <progetto> --state <owner/repo> --code <owner/repo>` fa leggere al progetto il suo stato da GitHub: le attività dalle issue del repository dello stato, che deve essere privato, e l'ultima esecuzione di Actions dal repository del codice (vedi «Stato su GitHub» in «Formato di `plan/` e `audit/`», sotto [Pannello locale](#pannello-locale)); `projects github <progetto> --remove` torna al solo `plan/`. Dalla 2.13.0 `lang` sceglie la lingua di un progetto (`none` la toglie: vale quella del server).
- **`migrate`** toglie da un progetto ciò che vi hanno lasciato le versioni precedenti, dopo un'anteprima e la tua conferma: vedi [Progetti delle versioni precedenti](#progetti-delle-versioni-precedenti).
- **`update`** controlla e installa subito una versione nuova, con gli stessi controlli dell'[aggiornamento automatico](#aggiornamento-automatico), senza l'attesa dopo la pubblicazione.
- **`token`** tiene il token di GitHub con cui si legge lo stato: `token set github --expires <AAAA-MM-GG>` chiede un token a grana fine (`github_pat_…`) con permessi di sola lettura, Metadata e Issues sul repository dello stato, Pull requests e Actions su quello del codice, li verifica sui repository del registro e lo salva nel portachiavi del sistema (macOS, Linux) con la scadenza che hai scelto su GitHub; `token status` dice se c'è e quando scade, `token remove github` lo cancella. Dalla 2.11.0 `token set github.write --expires <AAAA-MM-GG>` salva un secondo token, per le [scritture approvate](#scritture-approvate-su-github) del pannello: nessun comando lo rilegge, `token status` dice solo se c'è e quando scade, `token remove github.write` lo cancella. Senza token, o senza rete, lo stato si legge da `plan/` con un avviso. Dalla 2.15.1, su Windows e su Linux senza `secret-tool`, dove nessun portachiavi può tenere il token, l'avviso dice quanto è aggiornato `plan/` (dal tuo git locale) e propone «Aggiorna plan/», un `git pull --ff-only` in quella cartella dopo la tua conferma, oppure di togliere il collegamento a GitHub su questo computer.
- **`backup`** copia i dati di AIgentrica, `~/.aigentrica/` (configurazione, dalla 2.8.0 il registro dei progetti, risultati di `eval`, cronologia delle sessioni), in `aigentrica-backup-<data>-<ora>/` nella cartella che indichi, di predefinito la tua cartella home, leggibile solo dal tuo utente (0700, file 0600); elenca cosa ha copiato. Si spostano solo i file di AIgentrica, mai i collegamenti, e la destinazione non può stare dentro `~/.aigentrica/`. `backup --restore <cartella>` li riporta; rifiuta se `~/.aigentrica/` ha già dati, salvo `--force`, che sovrascrive i file con lo stesso nome e lascia gli altri; una configurazione o un registro non validi restano fuori, e lo dice. La copia contiene ciò che hai scritto in compiti e note, e il registro i percorsi delle cartelle dei tuoi progetti: custodiscila come la cronologia. Le sessioni aperte, le domande e l'indirizzo del pannello non si copiano: durano solo finché una sessione è aperta.

### Configurare lo stato su GitHub

Dalla 2.9.0 lo stato di un progetto (fasi e attività) si può leggere da un repository privato di GitHub invece che da `plan/`: vedi «Stato su GitHub» in [Formato di `plan/` e `audit/`](#pannello-locale). Dalla 2.10.0 la configurazione si fa in cinque passi, sempre in quest'ordine, nel tuo terminale:

1. Crea su GitHub il repository dello stato, privato e vuoto: <https://github.com/new?visibility=private&name=mio-progetto-stato> (per un'organizzazione aggiungi `&owner=<organizzazione>`). Deve avere lo stesso proprietario del repository del codice, perché un token a grana fine legge i repository di un solo proprietario.
2. Registra i due repository; il comando stampa i passi 3–5 con il link del token già compilato e la data di scadenza:
   ```sh
   aigentrica-mcp projects github <nome o id> --state <proprietario>/mio-progetto-stato --code <proprietario>/mio-progetto
   ```
3. Crea il token a grana fine dal link: nome, proprietario, scadenza a 90 giorni e permessi di sola lettura (Metadata, Issues, Pull requests, Actions) sono già scelti. I repository invece li scegli tu: in «Repository access» scegli «Only select repositories», seleziona i due repository, poi «Generate token».
4. Salva il token dal tuo terminale, non nella chat di Claude: mentre lo incolli non si vede, e resta nel portachiavi del sistema.
   ```sh
   aigentrica-mcp token set github --expires <AAAA-MM-GG>
   ```
   Oppure, dalla 2.11.0, nel pannello: Sistema › GitHub › «Salva token». Il token va solo nel corpo di quella richiesta e nel portachiavi del sistema, con gli stessi controlli di `token set`; la pagina non lo mostra più e la cronologia non lo tiene.
5. Controlla la configurazione con `doctor`, dalla cartella del progetto o dandogli la cartella, come nel comando che stampa il passo 2:
   ```sh
   aigentrica-mcp doctor <cartella del progetto>
   ```
   Per un progetto registrato con `projects github` verifica che il repository dello stato sia privato, che il token ci sia e non stia per scadere, che abbia i permessi, che esistano le etichette `prio:P0`–`P3`, `rep:` e `stato:` e la milestone della fase aperta in `plan/`. Per ogni voce mancante dà il link dove rimediare; non scrive niente su GitHub.

Il token non va mai incollato nella chat: gli agenti non lo chiedono e, se lo trovano, ti dicono di revocarlo su GitHub e crearne uno nuovo.

### Scritture approvate su GitHub

Dalla 2.11.0 il pannello può anche scrivere sul repository dello stato, con un elenco chiuso di operazioni: aprire la issue di un'attività o di un rilievo, cambiare lo stato di un'attività, chiuderla come fatta (con il link dell'evidenza) o come annullata, metterla nella milestone della sua fase, creare le etichette mancanti, creare la milestone di una fase, portare su GitHub il backlog di una fase (issue e dipendenze «bloccata da», un'approvazione per l'elenco intero) e chiudere la milestone di una fase. Le azioni sono nella sezione «Su GitHub» dell'ispettore di un'attività, di una fase o di un rilievo, solo per un progetto registrato con `projects github`. Nient'altro viene mai scritto: niente commenti, testo libero, assegnatari, cancellazioni, titoli cambiati, altri repository.

1. Crea un secondo token a grana fine, per il solo repository dello stato, con Metadata in lettura e Issues in lettura e scrittura, e una scadenza breve: <https://github.com/settings/personal-access-tokens/new?name=AIgentrica%20write&expires_in=30&metadata=read&issues=write> (per un'organizzazione aggiungi `&target_name=<proprietario>`). In «Repository access» scegli «Only select repositories» e il solo repository dello stato.
2. Salvalo dal tuo terminale, non nella chat di Claude:
   ```sh
   aigentrica-mcp token set github.write --expires <AAAA-MM-GG>
   ```
   Verifica che il token legga il repository dello stato; la scrittura la verifica la prima che approvi, e un rifiuto mostra i permessi che GitHub dice mancanti.
   Oppure nel pannello: Sistema › GitHub › Token di scrittura › «Salva token», con il link precompilato per questo progetto.
3. Nel pannello scegli l'azione. Il dialogo mostra il repository dello stato preso dal registro, mai da `aigentrica.json`, e le righe esatte che verranno scritte; non si scrive niente prima di «Approva e scrivi». Un'approvazione dura 10 minuti e vale una volta.
4. Su macOS il portachiavi chiede poi la sua password, perché il token di scrittura è salvato senza applicazioni autorizzate a leggerlo: inseriscila e scegli «Consenti», mai «Consenti sempre». Una richiesta del portachiavi che non segue un tuo clic nel pannello: «Rifiuta». Su Linux `secret-tool` non chiede nulla, quindi l'approvazione nella pagina è l'unico controllo: tieni breve la scadenza e togli il token quando non serve.

La sessione e il modello non scrivono mai su GitHub e non possono approvare una scrittura: l'approvazione esiste solo nella pagina del pannello, i file di risposta non approvano, e il token di scrittura lo legge solo il pannello dopo la tua approvazione. `init` aggiunge anche regole `permissions.deny` perché Claude Code non legga `~/.aigentrica/` né il portachiavi ([Conferme](#conferme)).

I titoli vanno su GitHub: niente nomi di persone né @menzioni nelle attività e nei rilievi che vi porti.

## Configurazione

Lingua, squadra, pannello, avviso di versione, dalla 2.15.0 il [terminale](#dev-room-e-terminale), dalla 2.13.0 l'[aggiornamento automatico](#aggiornamento-automatico) e la sua attesa e, da 1.16.0, la [cronologia delle sessioni](#cronologia-delle-sessioni) si scelgono con un modulo, senza rilanciare `add` o `install`.

- **Quando.** Se il client mostra moduli (elicitation MCP, come Claude Code), il modulo compare alla prima chiamata ad AIgentrica di una sessione, finché non c'è una configurazione salvata. Dopo lo riapri con `/mcp__aigentrica__configure`. Se chiudi il primo modulo senza scegliere, si salvano i valori predefiniti e non ricompare.
- **Dove.** Le scelte si salvano sul tuo computer in `~/.aigentrica/config.json` (su Windows `C:\Users\<nome>\.aigentrica\config.json`), leggibile solo dal tuo utente, e valgono dalla sessione successiva in tutti i progetti. Contiene solo queste scelte, per esempio `{"version": 1, "lang": "it", "agents": "aisa,aiwda-08", "panel": false, "updateCheck": true, "autoUpdate": true, "updateWaitHours": 24, "history": true}` (`lang` vuota: la lingua del sistema, rimasta solo dalle configurazioni salvate prima di 1.21.0; il modulo offre italiano o inglese); niente percorsi, progetti o date. Ad AIgentrica non arriva nulla.
- **Precedenza.** Le opzioni scritte nel comando del server (`--lang`, `--agents`, `--panel`, `--no-panel`, `--no-update-check`, `--no-auto-update`, `--no-history`) vincono sul file, una per una, e non compaiono nel modulo. Dalla 2.21.0 `aigentrica-mcp install --drop <nome>` ne toglie una, per esempio `--drop no-panel`.
- **Senza moduli** (anche l'estensione VS Code di Claude Code, che li dichiara ma li chiude senza mostrarli: il server se ne accorge e non salva nulla) `/mcp__aigentrica__configure` mostra la configurazione al modello, che può scrivere il file per te con il tuo permesso; oppure scrivilo a mano o usa le opzioni.
- Un file non valido (formato, chiavi o squadra sbagliati) si ignora, con una riga nei log del client, e il modulo lo riscrive. Per tornare ai predefiniti cancella il file.
- Con i [permessi minimi](#installazione) di Node il server non legge né scrive il file: usa le opzioni del comando.

## Modelli consigliati

Il server non sceglie il modello: lo usa il tuo client. Per ognuno dei 56 agenti però consigliamo un modello e un effort: la più economica di cinque configurazioni (Fable 5.2 high, Opus 5.6 medium e low, Sonnet 5.6 medium, Haiku 5.5 medium) che sugli stessi casi di prova trova tanti difetti quanti la migliore, al più uno in meno, senza falsi in più e nel formato chiesto dal testo dell'agente. In tutto: Sonnet per 29 agenti, Haiku per 21, Fable per 4, Opus per 2.

| Agente | Modello consigliato | Effort | Costo per esecuzione | Rispetto a Opus medium |
|---|---|---|---|---|
| AIBPD-01 · ALDERAMIN, Director | Opus | medium | 1,50 $ | — |
| AIBPD-02 · PROCYON, Market Research | Sonnet | medium | 0,34 $ | −48% |
| AIBPD-03 · ALPHARD, Product Innovation | Haiku | medium | 0,03 $ | −96% |
| AIBPD-04 · HAMAL, Product Manager | Haiku | medium | 0,03 $ | −96% |
| AIBPD-05 · ALGIEBA, Business Analyst | Haiku | medium | 0,02 $ | −97% |
| AIBPD-06 · DIPHDA, Business & Financial Analyst | Haiku | medium | 0,06 $ | −92% |
| AIBPD-07 · MENKENT, Growth & Monetization | Haiku | medium | 0,02 $ | −97% |
| AIBPD-08 · MIRACH, Product Marketing | Haiku | medium | 0,02 $ | −97% |
| AIBPD-09 · ALPHERATZ, Sales & Revenue | Sonnet | medium | 0,31 $ | −45% |
| AIBPD-10 · RASALHAGUE, Business Development | Haiku | medium | 0,08 $ | −89% |
| AIBPD-11 · KOCHAB, Customer Success & Retention | Sonnet | medium | 0,36 $ | −48% |
| AIBPD-12 · DENEBOLA, Product Portfolio & Roadmap | Sonnet | medium | 0,36 $ | −50% |
| AICA-01 · VEGA, Director | Sonnet | medium | 0,62 $ | −46% |
| AICA-02 · RIGEL, Security Architect | Haiku | medium | 0,07 $ | −91% |
| AICA-03 · BETELGEUSE, Application Security | Haiku | medium | 0,04 $ | −95% |
| AICA-04 · ALNILAM, Cloud Security | Haiku | medium | 0,02 $ | −97% |
| AICA-05 · ALNITAK, Network Security | Haiku | medium | 0,06 $ | −93% |
| AICA-06 · MINTAKA, Identity & Access Management | Haiku | medium | 0,07 $ | −91% |
| AICA-07 · SAIPH, SOC & Threat Detection | Haiku | medium | 0,14 $ | −84% |
| AICA-08 · ELNATH, Incident Response & Forensics | Sonnet | medium | 0,48 $ | −43% |
| AICA-09 · WEZEN, Vulnerability Management | Haiku | medium | 0,08 $ | −91% |
| AICA-10 · SARGAS, Risk & Compliance Auditor | Haiku | medium | 0,19 $ | −80% |
| AICA-11 · ATRIA, Penetration Testing | Sonnet | medium | 0,37 $ | −44% |
| AICA-12 · NUNKI, Security Awareness | Haiku | medium | 0,04 $ | −95% |
| AIPCA-01 · ARCTURUS, Director | Sonnet | medium | 0,49 $ | −47% |
| AIPCA-02 · ALIOTH, GDPR | Sonnet | medium | 0,32 $ | −48% |
| AIPCA-03 · DUBHE, Privacy Legal | Haiku | medium | 0,03 $ | −97% |
| AIPCA-04 · ALKAID, DPIA & Risk Assessment | Sonnet | medium | 0,47 $ | −57% |
| AIPCA-05 · MIZAR, Privacy Security | Sonnet | medium | 0,36 $ | −56% |
| AIPCA-06 · MERAK, Data Governance & Retention | Haiku | medium | 0,10 $ | −88% |
| AIPCA-07 · ALCOR, Third-Party & Vendor Compliance | Sonnet | medium | 0,39 $ | −48% |
| AIPCA-08 · PHECDA, Data Subject Rights | Haiku | medium | 0,07 $ | −92% |
| AIPCA-09 · MEGREZ, Data Breach Response | Sonnet | medium | 0,46 $ | −53% |
| AIPCA-10 · THUBAN, Compliance Auditor | Sonnet | medium | 0,41 $ | −48% |
| AISA-01 · SIRIUS, Director | Fable | high | 4,17 $ | +266% |
| AISA-02 · ALTAIR, Architect | Sonnet | medium | 0,32 $ | −50% |
| AISA-03 · ALDEBARAN, Functional Analyst | Sonnet | medium | 0,34 $ | −57% |
| AISA-04 · ANTARES, Backend | Sonnet | medium | 0,36 $ | −59% |
| AISA-05 · SPICA, Frontend | Opus | low | 0,72 $ | −11% |
| AISA-06 · POLLUX, Full Stack | Sonnet | medium | 0,36 $ | −56% |
| AISA-07 · FOMALHAUT, Database | Sonnet | medium | 0,32 $ | −63% |
| AISA-08 · DENEB, QA | Haiku | medium | 0,02 $ | −97% |
| AISA-09 · REGULUS, Application Security | Sonnet | medium | 0,35 $ | −46% |
| AISA-10 · CASTOR, DevOps | Sonnet | medium | 0,40 $ | −54% |
| AISA-11 · BELLATRIX, Performance | Sonnet | medium | 0,35 $ | −52% |
| AISA-12 · MIRFAK, Code Reviewer | Haiku | medium | 0,06 $ | −93% |
| AIWDA-01 · CANOPUS, Director | Fable | high | 4,65 $ | +234% |
| AIWDA-02 · ACHERNAR, UX Researcher | Fable | high | 2,03 $ | +180% |
| AIWDA-03 · HADAR, UX Designer | Sonnet | medium | 0,38 $ | −51% |
| AIWDA-04 · ACRUX, Information Architect | Sonnet | medium | 0,41 $ | −49% |
| AIWDA-05 · MIMOSA, UI Designer | Fable | high | 2,92 $ | +221% |
| AIWDA-06 · ADHARA, Design System | Sonnet | medium | 0,44 $ | −47% |
| AIWDA-07 · SHAULA, Dashboard & Data Visualization | Sonnet | medium | 0,37 $ | −46% |
| AIWDA-08 · GACRUX, Accessibility | Sonnet | medium | 0,48 $ | −51% |
| AIWDA-09 · ALNAIR, Usability Auditor | Sonnet | medium | 0,37 $ | −53% |
| AIWDA-10 · AVIOR, UX Writer | Sonnet | medium | 0,40 $ | −47% |

Il costo è la media delle esecuzioni sul caso di prova dell'agente, in dollari ai prezzi API del 2026-12-24; per un direttore è l'intero compito di reparto, perciò è più alto. I progetti sono piccoli: le cifre confrontano i modelli, non prevedono la tua spesa. Le misure (598 esecuzioni, 2026-12-24) sono riassunte, in inglese, in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f144-every-role-on-five-configurations-2026-12-24).

- **Dove si vede.** In `list_agents` e in testa al testo dell'agente («Modello consigliato: Sonnet, effort medium…»). Il modello della sessione lo scegli tu; i subagent di `init --subagents` lo hanno già.
- **Subagent.** I subagent copiati da [`init --subagents`](#nuovo-progetto) in `.claude/agents/` hanno già `model:` ed `effort:` con i valori consigliati. Per cambiarli modifica quelle righe (`fable`, `opus`, `sonnet`, `haiku` o `inherit`; `low`, `medium`, `high`, `xhigh` o `max`). I subagent copiati da una versione precedente tengono i modelli che avevano.
- **Fable.** È il modello più caro e, a seconda del tuo piano, può avere un limite a parte o usare crediti a pagamento: controlla prima di avviare i subagent di AISA-01, AIWDA-01, AIWDA-02 e AIWDA-05. Con `model: opus` i due direttori hanno mancato due o tre difetti in più su 33 e 61; gli altri due hanno trovato gli stessi di Fable, tranne uno in un'esecuzione, ma quasi mai hanno scritto il blocco JSON del formato di reparto.
- **Sessione.** In Claude Code il modello della sessione si cambia con `/model`.
- **Riesame.** Le regole dei reparti chiedono a un agente su un modello più piccolo di proporre il riesame su Opus o Fable quando trova un rilievo P0 o P1 o non è sicuro.

## Misurare un agente

I modelli consigliati vengono dalle nostre misure. Con `eval` puoi ripeterle nel tuo ambiente (client, modello, effort) su cinque casi di prova inclusi nel pacchetto, uno per reparto: `aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager` e `aiwda-turnio-dashboard`. Il metodo è quello delle nostre misure ([`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#measuring-with-eval), in inglese), in tre passi. Chiedilo al modello, per esempio: «Misura AISA-04 con il tool eval di AIgentrica, su Sonnet».

1. `start` fa una copia nuova del progetto del caso in una cartella temporanea, il cui nome non dice nulla del modello, e restituisce il testo dell'agente con il compito del caso, per un nuovo subagent con il modello e l'effort da misurare.
2. `submit` legge il rapporto del subagent (rilievi in JSON con `file` e `where`), abbina i rilievi ai difetti attesi per file e ancora, senza modello, e restituisce il compito di un valutatore alla cieca: il rapporto anonimo (dalla 2.12.0 anche con id neutri dei rilievi), la scheda del caso e i candidati.
3. `judge` legge i verdetti del valutatore e conta trovati, mancati, falsi ed extra validi, con la nostra soglia: almeno i difetti del riferimento meno uno e non più falsi, dove il riferimento è la configurazione migliore che abbiamo misurato per quell'agente, sui conteggi di `examples/cases/references.json`. Il risultato si salva in `~/.aigentrica/eval/`, un JSON per esecuzione, e il [pannello](#pannello-locale) lo mostra in «Misure».

Il valutatore gira sul modello del tuo client: il server non chiama modelli e non invia nulla. Client, modello, effort e token sono quelli che dichiari. Lo stesso rapporto con gli stessi verdetti dà sempre gli stessi conteggi. Dal terminale i passi prendono dei file:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04
aigentrica-mcp eval submit aisa-warehouse-manager AISA-04 rapporto.md
aigentrica-mcp eval judge aisa-warehouse-manager AISA-04 rapporto.md verdetti.json --model sonnet
```

Il codice di uscita è 1 se il rapporto o i verdetti non si possono usare, 2 per argomenti sbagliati.

**Con e senza AIgentrica.** Dalla 2.12.0 lo stesso caso si può eseguire sullo stesso modello senza il testo dell'agente, per vedere che cosa aggiunge il testo: sono i due bracci del confronto, `with` (con) e `without` (senza). Chiedi, per esempio: «Misura AISA-04 con e senza AIgentrica, su Sonnet, due esecuzioni ciascuno». Dal terminale aggiungi `--arm without` a tutti e tre i passi:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04 --arm without
```

`start` dà allora solo il compito del caso e il formato del rapporto, e il subagent non usa AIgentrica. Al valutatore non si dice quale braccio sta leggendo. `judge` non applica la soglia a questo braccio, perché la soglia misura il testo dell'agente. Il pannello confronta i due bracci per caso, agente, modello, effort, versione del pacchetto e lingua: vinto se ogni esecuzione con il testo batte ogni esecuzione senza (più difetti o, a parità, meno falsi), perso se è il contrario, pari negli altri casi, con i token in più; con meno di due esecuzioni in un braccio l'esito è «poche esecuzioni». I risultati salvati prima della 2.12.0 valgono come «con»; quelli salvati prima che il risultato registrasse la lingua fanno gruppo a sé, «lingua non nota». Non si applica a `orchestration-newsletter`.

Due misure in più dalla 1.5.0:

- **La squadra di un reparto.** Con il direttore del reparto come `agent` (per esempio `AISA-01` su `aisa-warehouse-manager`; ogni caso ne ha uno) il subagent riceve un compito unico di reparto e lavora da direttore: sceglie gli specialisti e li carica con `agent`. Il rapporto elenca gli agenti caricati e, su ogni rilievo, l'agente che l'ha trovato; il valutatore lo giudica su tutte le tabelle della scheda e il risultato aggiunge la squadra e, per ogni agente, i difetti trovati e i falsi.
- **Orchestrazione.** `eval start orchestration-newsletter` dà la richiesta da provare in un progetto nuovo; `judge` con `session` (il file di sessione di Claude Code, un `.jsonl` in `~/.claude/projects/`) conta i criteri C1–C6 dalle sole chiamate ai tool, senza leggere i testi, e prende C7, il pannello, come lo dichiari (`panel`). Regge se passano tutti e sette. Dal terminale: `eval judge orchestration-newsletter sessione.jsonl --panel`.

I casi sono pubblici e possono finire nei dati di addestramento di un modello: un risultato è un'indicazione, non una certificazione.

## Biblioteca

Le conoscenze di un modello si fermano alla sua data di addestramento. Ogni reparto ha una biblioteca di schede con nozioni recenti (standard, norme, versioni), ciascuna verificata su una fonte ammessa di livello 1 (enti di standard, autorità, testi normativi) o 2 (documentazione ufficiale dei produttori), con versione, data di verifica e data entro cui ricontrollarla. Per esempio OWASP Top 10:2025, TypeScript 7.0, le date dell'AI Act dopo l'AI Omnibus, WCAG 2.2.

- Il testo di ogni agente contiene, dopo il file di ruolo, l'indice delle schede del suo ruolo, seguito da «N altre schede» (dalla 2.5.0; prima, quello di tutto il reparto); il modello legge quelle che servono al compito con `library` e cita fonte e data, e `library` senza schede le elenca tutte. Una scheda oltre la sua data è segnata da ricontrollare.
- Una scheda resta nel reparto titolare, ma i suoi ruoli possono comprendere agenti di altri reparti: la ricevono come «collegata», con il titolare fra parentesi (per esempio una scheda privacy su una legge, collegata agli agenti di design e business che la applicano).
- Le schede viaggiano nel pacchetto (`agents/<reparto>/it/library/`, in inglese in `agents/<reparto>/en/library/`) e seguono le stesse regole dei file di ruolo: niente link, HTML o comandi. Gli indirizzi delle fonti stanno in `agents/<reparto>/sources.json` e non arrivano mai al modello. Il server resta offline: la biblioteca non apre connessioni.
- Si aggiorna con le versioni del pacchetto: un rilevatore settimanale, senza modello, legge i flussi delle 191 fonti e apre un elenco di novità per reparto, con i ruoli che seguono ogni fonte; le schede nuove entrano solo dopo la revisione del titolare, al più due a settimana. Le regole sono in [LIBRARY.md](https://github.com/flgisimone/aigentrica/blob/main/LIBRARY.md) (in inglese).

## Pannello locale

Il pannello è facoltativo. Con il pannello il server apre anche una pagina sul tuo computer da cui segui i tuoi progetti e prendi le scelte che l'agente ti chiede, invece di rispondere nel terminale. Dalla 2.8.0 è [una pagina sola per tutti i progetti](#un-pannello-per-tutti-i-progetti), condivisa da tutte le tue sessioni di Claude Code. Da 0.8.0 è acceso di predefinito: chiedi «apri il pannello di AIgentrica». Da 1.21.0 la pagina si apre nel browser alla prima chiamata di AIgentrica della sessione, una volta sola, se nessuno la sta guardando; prima, alla prima scelta da fare. Dalla 2.21.0 due comandi lo spengono e lo accendono in tutti i tuoi progetti, dalla prossima sessione; lo stesso fanno Workspace › Impostazioni comuni e il modulo della [configurazione](#configurazione):

```sh
aigentrica-mcp panel --off
aigentrica-mcp panel --on
```

**Con il pannello spento** nessuna sessione avvia il suo processo né apre il browser, e il lavoro prosegue nel tuo client:

- **Le domande** arrivano in chat, con il menu delle scelte del client se ne ha uno. `ask_user` resta fra i tool e dice al modello di chiedere lì: gli `AGENTS.md` dei tuoi progetti non vanno cambiati.
- **Chiamate agli agenti e resoconti** si salvano comunque sul tuo computer, nella [cronologia delle sessioni](#cronologia-delle-sessioni), che si spegne a parte. Le domande fatte in chat non si salvano.
- **Il [Design Studio](#design-studio)** ha bisogno del pannello: `design` lo dice e non fa niente.
- **Per vedere la pagina una volta** usa `aigentrica-mcp panel` o l'icona: per le sessioni resta spento.

L'opzione `--no-panel` o `--panel` nel comando del server vince su questa scelta: se c'è, `panel --on` e `--off` lo dicono e stampano il comando che la toglie.

Poi chiedi all'agente di aprire il pannello (tool `open_panel`): la pagina si apre nel browser. Dalla 1.8.0 è fatta con React e ha l'aspetto del sito. A sinistra una barra (sul telefono un menu in alto) con le viste in tre gruppi, Sessione, Cowork (dalla 1.19.0) e Progetto, che si aprono e si chiudono (dalla 1.18.0, ricordati nel browser), e che si comprime alle icone; un badge solo dove qualcosa aspetta te (domande, rilievi P0–P1); in fondo la fase in corso, le cartelle che il pannello legge con il branch e i file modificati di ciascuna (piano e codice, quando stanno in due cartelle) e lo stato del collegamento con l'ora dell'ultimo aggiornamento. Una barra in alto in ogni vista (dalla 1.13.0) ha dove ti trovi, lo stato del collegamento, **Cerca** (⌘K o Ctrl K: viste, canali della conversazione, agenti, fasi, rilievi e le azioni che funzionano nella sessione), la lingua (italiano o inglese), il tema (scuro o chiaro), Sistema, l'attenzione e, dalla 2.12.4, Consumo e Misure come icone (sul telefono sono nel menu). Lingua e tema sono preferenze del browser, tenute nella sua memoria e mai mandate al server. Una riga di un agente, una chiamata, una fase, un'attività o un rilievo apre l'**inspector**, un pannello laterale tenuto nell'indirizzo che si chiude con Esc o Indietro. Il pulsante **Serve la tua attenzione**, in ogni vista, apre un pannello laterale con le scelte da prendere, con le opzioni e le motivazioni, la cui risposta, con una nota facoltativa, torna all'agente; poi gli avvisi (versione nuova, `plan/` cambiato senza agenti, piano da creare, errori di formato e contraddizioni, con i punti `file:riga` da copiare). Le viste:

- **Operazioni**: lo stato del progetto in sei numeri (al lavoro sugli agenti usati, aspettano te, senza resoconto, domande aperte, rilievi P0 e P1 aperti, token di oggi e degli ultimi 7 giorni), ciò che serve da te con la sua azione e, dalla 2.8.0, una scheda per ogni sessione accesa del progetto, con le sue domande e gli agenti al lavoro; senza sessioni aperte, l'ora dell'ultima e la sua conversazione; dalla 2.14.0 **Nuova sessione** nell'intestazione, che apre Claude Code nella cartella del progetto senza messaggio (un link `claude-cli://open`), o copia la cartella se non si apre nulla; il pannello mostra lo stato e non avvia né ferma agenti;
- **Attività**: ogni chiamata, resoconto e domanda della sessione, dal più recente, con un filtro e, dalla 1.22.0, una ricerca per testo e agente tenuti nell'indirizzo, e «Metti in pausa», che conta le righe nuove e le fa entrare quando riprendi; da 1.16.0 le **Sessioni precedenti** del progetto (dalla 2.12.5 una scheda propria, `#/activity/past`, a cui rimanda Agenti, aperta subito quando la cartella del progetto non c'è più) dalla [cronologia delle sessioni](#cronologia-delle-sessioni), ognuna si apre con chiamate, resoconti, domande e risposte, e una nota che dice se la cronologia è accesa, dove e come spegnerla;
- **Agenti**: lo stato di ogni agente viene solo dalle chiamate della sessione (al lavoro, coordina, resoconto inviato, senza resoconto, aspetta te, mai chiamato), in quattro sotto-viste (dalla 2.12.4 la pagina si apre sul **Grafo**, la prima scheda): **Catalogo** (tutti gli agenti di AIgentrica in schede, con ricerca, filtri per reparto e per stato e ordine nell'indirizzo; con `--agents` segna chi è fuori squadra), **Cronologia** (una riga per chiamata, la più recente in alto), **Grafo** (dalla 1.14.0 al posto della mappa a corsie: una freccia fra due chiamate consecutive, «Nascondi i conclusi» e sotto l'elenco dei passaggi; dalla 1.22.0 una linea del tempo: una riga per reparto e un nodo per ogni turno di un agente, un agente richiamato torna più a destra, così le frecce vanno sempre avanti; un carosello che si apre sugli ultimi turni) e **Subagent di Claude Code** (tipo, descrizione e stato). Una riga apre il dettaglio: il compito intero, il resoconto che l'agente ha mandato con il tool `report`, le chiamate precedenti e «Valuta»;
- **Conversazione** (dalla 1.19.0): la sessione come conversazione, dalla più vecchia: il compito di ogni chiamata, il suo resoconto, le domande con la tua risposta e la nota e gli avvisi del pannello, ognuno con tipo, agente, ruolo, ora e collegamenti all'agente, all'attività del backlog data con `task_id` e alla sua fase. Canali: «Sessione» e uno per reparto usato, con i messaggi nuovi dall'ultima volta che hai guardato (contati nel browser); una domanda aperta ha «Rispondi». Le sessioni precedenti della [cronologia delle sessioni](#cronologia-delle-sessioni) si aprono nella stessa vista. In sola lettura: da qui si scrive solo la risposta a una domanda, e la pagina dice che gli agenti li esegue il modello del client, quindi nessun «online». Dalla 1.22.0 i messaggi scorrono in un'area loro che si apre sugli ultimi, come una chat: un messaggio nuovo ti tiene in fondo solo se c'eri, altrimenti «Nuovi messaggi» ti porta giù; una ricerca per testo e agente li filtra, con il conteggio, e «Mostra nella conversazione» riporta un risultato nel suo contesto. L'inspector di un agente ha la stessa conversazione, la sua, nella scheda «Conversazione»;
- **Decisioni** (dalla 1.19.0): la tabella «Decisioni» di `plan/README.md` con lo stato scritto (accettata, sostituita con il collegamento a quella che l'ha sostituita, o nessuno), le «Proposte da confermare» della fase in corso e le risposte date nella sessione, con ricerca e filtro per stato; letta solo quando si apre la vista o cambia il piano, da una rotta di sola lettura; da qui non si approva nulla;
- **Piano**: la fase in corso con obiettivo, attività fatte sul totale, i suoi rilievi aperti (ognuno si apre nell'inspector), backlog con l'esito di ogni attività e criteri di accettazione; dalla 2.7.0 **Riprendi in Claude Code**, il messaggio di ripresa dal piano in un link `claude-cli://open` per la cartella del progetto (Claude Code chiede di confermare la cartella e non invia nulla senza Invio), oppure da copiare; gli agenti chiamati nella sessione, per reparto; tutte le fasi con quella in corso segnata;
- **Roadmap** (dalla 1.18.0): tutte le fasi del piano con il loro stato, le attività fatte sul totale (senza le annullate), l'issue e la fase in corso in evidenza, in tre sezioni (in corso, da fare e sospese, completate), con la ricerca per id e titolo della fase dalla 1.22.0; nessuna data, il piano non ne ha;
- **Backlog** (dalla 1.18.0): tutte le attività di tutte le fasi in una tabella, con fase, stato, reparto e priorità, ricerca e filtri tenuti nell'indirizzo; un'attività si apre nell'inspector con il suo stato, i criteri e i rilievi della fase, i rilievi che cita per id e le chiamate fatte per lei con `task_id`, da tutte le sessioni della [cronologia](#cronologia-delle-sessioni) (con la cronologia spenta, da questa sessione), ognuna con il resoconto e le domande poste nel frattempo;
- **Dev Room** (dalla 2.15.0): lo Studio Design del progetto, dalla 2.16.0 la sua app accesa su `localhost`, e un terminale nella cartella del progetto, in una vista sola: vedi [Dev Room e terminale](#dev-room-e-terminale);
- **Kanban** (dalla 1.18.0): le attività per stato, della fase in corso, di una fase o di tutto il progetto, a corsie per fase o per reparto se vuoi; in sola lettura, come tutto il pannello: lo stato si cambia nel file del piano;
- **Rilievi**: i rilievi aperti delle fasi e degli audit, una tabella per priorità, con ricerca e filtri per reparto, priorità e stato tenuti nell'indirizzo, ogni opzione con il suo conteggio; la fonte apre la sua fase o dà il percorso dell'audit da copiare. Dalla 1.15.0 un rilievo si apre nell'inspector con ciò che dice il suo file d'audit (descrizione, evidenza, motivazione, raccomandazione, luogo, issue, contestazioni), letto solo all'apertura da una rotta di sola lettura che accetta solo i file e gli id che il server elenca da sé;
- **Misure** (Valutazioni fino alla 2.1.0): una sintesi (misure salvate, l'ultima; nessun punteggio su 100), dalla 2.12.0 il confronto con e senza AIgentrica (casi vinti, pari e persi, token in più; i comandi per avviarne uno finché non ce n'è), lo storico delle misure di `eval` per caso e agente con l'ultima contro la precedente, e le misure, che restano sul tuo computer; una misura si apre nell'inspector;
- **Consumo**: i token spesi nel progetto con Claude Code: totale, ingresso e uscita degli ultimi 7 giorni contro i 7 precedenti, un grafico dei 14 giorni e la ripartizione per giorno, agente (subagent), modello e sessione con ingresso, uscita e quota letta dalla cache; ogni grafico è anche una tabella o un elenco. Dalla 1.15.0 niente denaro: i file di Claude Code non hanno prezzi affidabili, quindi il pannello mostra solo i token misurati. Con un client diverso da Claude Code il consumo non è disponibile: il server non lo stima;
- **Sistema**: le preferenze del browser (lingua, tema scuro, chiaro o come il sistema, sidebar compressa, movimento ridotto) e lo stato del pannello in sola lettura (indirizzo, versione, lingua del server, cronologia delle sessioni accesa o spenta, cartelle); dalla 2.4.0 anche come riaprire il pannello e, dalla 2.14.0, la scheda **Aprire il pannello** con i comandi che creano e tolgono l'icona. Dalla 2.13.0 ha anche la lingua del progetto aperto (come il server o una sua, dalla sessione successiva), l'[aggiornamento automatico](#aggiornamento-automatico) con il suo interruttore, la versione in uso, l'ultimo controllo, aggiornamento ed errore e, finché un progetto del registro ha ancora un'installazione di una versione precedente, [Migrazione](#progetti-delle-versioni-precedenti) con anteprima e conferma. Quando qualcosa ferma l'aggiornamento automatico (una versione rifiutata, quella in uso deprecata, npm mancante), la barra laterale mostra «Aggiornamento da controllare», che porta lì.

Quando la sessione finisce un banner dice di che ora sono i dati e i moduli si disabilitano. Quando un agente nuovo si mette al lavoro, o arriva una domanda, la pagina lo dice con un avviso breve, e la cronologia segna le chiamate nuove. Con «Attiva le notifiche» lo dice anche con una notifica di sistema quando la scheda del pannello non è in vista; serve il permesso del browser, e la notifica la mostra il browser, senza servizi esterni. La pagina e i suoi caratteri (Inter e JetBrains Mono, con la SIL Open Font License inclusa) vengono dal pacchetto: nessuna risorsa esterna.

Per il pannello il modello ha quattro tool in più; a pannello spento rispondono come detto sopra, e `report` salva nella cronologia delle sessioni:

| Tool | Parametri | Cosa fa |
|---|---|---|
| `open_panel` | nessuno | apre la pagina nel browser; con una pagina già aperta, invece di aprirne un'altra, mostra lì un avviso con «Vai al progetto»; dalla 2.14.0 restituisce un indirizzo, con un codice monouso, solo se il browser non parte |
| `ask_user` | `question`, 2–4 `options` (`label`, `description`), `header` e `multiple` facoltativi | mostra la scelta nella pagina e restituisce la risposta |
| `report` | `id` dell'agente, `summary` (al più 4000 caratteri) | salva nel pannello il resoconto di ciò che l'agente ha fatto; il testo di ogni agente chiede di mandarlo a fine compito. Dalla 0.15.0, se nel passaggio di consegne non trova esito, rilievi o domande aperte, lo salva lo stesso e lo dice al modello |
| `design` | `action` (`brief`, `screens`, `notice`, `store`, `review`, `authorise`, `import`), `project` e i campi dell'azione | il [Design Studio](#design-studio): salva brief e schermate in `design/`, legge le schermate del piano, chiede nella pagina l'avviso, le revisioni, l'autorizzazione e gli import da Stitch |

Se la pagina non è aperta, `ask_user` la apre. Il client aspetta la risposta finché il server manda notifiche di avanzamento (fino a 4 ore; 25 minuti con un client che non le chiede), poi l'agente chiede nel terminale. Le domande del client, come i permessi dei tool, restano nel client.

**Cosa fa il pannello.** Dalla 2.8.0 il pannello è un processo a sé, avviato dalla prima sessione che ne ha bisogno e condiviso da tutte; apre una porta solo su `127.0.0.1`. Per ogni progetto [registrato](#un-pannello-per-tutti-i-progetti) legge `plan/`, `audit/`, `design/` e lo stato di git (`git status`) della sua cartella e, quando apri Operazioni o «Consumo», i file che Claude Code salva per quel progetto (`~/.claude/projects/<progetto>/`), da cui prende solo conteggi dei token, modello e giorno, mai i testi delle conversazioni; dei transcript dei subagent legge solo l'ora della prima riga e dei loro `.meta.json` solo tipo, descrizione e stato. Il contenuto dei `.meta.json` non è documentato da Claude Code: se cambia, il subagent compare lo stesso, con «formato non riconosciuto». Chiamate, resoconti e domande vengono dalla [cronologia delle sessioni](#cronologia-delle-sessioni) e dai file delle sessioni aperte; un progetto non registrato mostra solo le sue domande, finché non lo aggiungi. Il pannello scrive solo il suo indirizzo in `~/.aigentrica/panel.json` e le tue risposte accanto alle loro domande, fuori dai progetti; non manda dati fuori dal computer, salvo le letture dello stato da `api.github.com` per un progetto registrato con [`projects github`](#diagnostica-e-copia-di-sicurezza) e, dalla 2.11.0, le [scritture che approvi](#scritture-approvate-su-github) nella sua pagina. La pagina si apre solo con il token casuale contenuto nell'URL, scambiato con un cookie; dalla 2.14.0 il browser riceve invece un codice monouso (`/?c=`, valido 60 secondi e una volta sola), così il token non finisce più nella cronologia del browser né nella sua riga di comando; le richieste da altri siti, con un altro `Host` o, per le scritture, con un altro `Origin` sono rifiutate. Il pannello ha bisogno della rete locale e di `git`: con il permission model di Node consigliato sopra non parte, e il server funziona senza (con `--panel` esplicito, invece, si ferma con un messaggio).

#### Dev Room e terminale

Dalla 2.15.0 Progetto › Dev Room apre la shell del tuo computer nella cartella di un progetto registrato, come il terminale di VS Code: zsh o bash su macOS, PowerShell, cmd o Git Bash su Windows (una Git Bash installata per il solo tuo utente si trova con `CLAUDE_CODE_GIT_BASH_PATH`). Lì scrivi `claude`, o altro, con il tuo accesso e i suoi costi: il pannello non avvia comandi, non scrive nel terminale e non ne salva né invia il testo. Su Linux il terminale non è ancora disponibile.

- **La vista.** Dalla 2.16.0, da 1024 px in su, due colonne sotto la barra dello studio. A sinistra, due terzi della larghezza: «Ambiente» e «Progetti» (i Livelli dello studio) accanto alla tela, e sotto i terminali in schede, con una maniglia per l'altezza (trascinamento, ↑ ↓, doppio clic), ricordata nel browser. A destra le domande degli agenti a tutta altezza, a cui rispondi senza cambiare vista: le opzioni in elenco, «Altro» per una risposta tua o una nota, poi «Invia». La barra laterale del pannello lì è ridotta finché non la apri. Una revisione in attesa si apre nello studio a tutta finestra, dove si approva. Sotto i 1024 px solo i terminali, con una barra per lo studio, l'app e le domande.
- **La tua app.** Dalla 2.16.0 la tela mostra anche l'app del progetto. La avvii tu nel terminale, poi scrivi la sua porta in «Ambiente» (`3000`, o un indirizzo come `localhost:5173/app`) e premi «Collega»: il pannello non avvia né ferma il server e non ne legge l'output, chiede solo alla porta se risponde, ogni 5 secondi finché non lo fa. «Vista» sceglie Prototipo, App o Confronto, dove l'app si apre sul percorso della schermata accanto; il dispositivo vale per tutti e due. L'indirizzo si salva per progetto nel browser, solo `localhost` e mai la porta del pannello. Se l'app vieta di essere mostrata dentro un'altra pagina (`X-Frame-Options`, `frame-ancestors`) il pannello lo dice e offre «Apri nel browser»; usalo anche per il login, perché nella cornice il browser non manda i cookie dell'app con `SameSite` Lax (il predefinito) o Strict.
- **La cornice dell'app.** L'app gira in una cornice isolata di un'altra origine, che non raggiunge né il pannello né il terminale. Dopo che ci hai cliccato, però, il suo codice può prendersi il fuoco della tastiera: il terminale se lo riprende quando il puntatore è altrove nella pagina, ma i primi tasti, o tutti se il puntatore resta sullo studio o fuori dalla finestra, possono arrivare all'app. Collega solo app di cui ti fidi.
- **Terminali.** «Nuovo terminale» con progetto e shell, fino a 8. Restano vivi cambiando vista e si chiudono con la pagina, dopo la conferma del browser. Un incolla su più righe, o con caratteri di controllo, chiede conferma prima di arrivare alla shell. Ctrl+Shift+E porta il fuoco ai terminali; la modalità lettore di schermo mostra il contenuto come testo.
- **Abbinamento.** Il primo terminale di un browser chiede un codice di 6 cifre che il pannello mostra solo in una finestra del sistema (su Windows non finisce nel registro eventi). L'abbinamento dà alla pagina una chiave sua, tenuta nel browser: ogni richiesta del terminale la deve portare insieme al cookie del pannello, così il token letto dal disco, o il solo cookie, che il browser manda anche alle altre porte di `127.0.0.1`, non aprono una shell. Una volta per browser e per avvio del pannello.
- **L'ambiente della shell.** Parte nella cartella del progetto, con `TERM=xterm-256color`, senza le variabili della sessione di Claude Code che ha avviato il pannello; quelle di accesso e di configurazione restano.
- **Durata.** Un terminale aperto conta come attività: il pannello non si chiude per inattività. «Riavvia» con terminali aperti dice quanti sono e chiede conferma, perché li chiude. Quando il pannello si ferma, o viene ucciso, non resta nessuna shell: su macOS le shell ricevono SIGHUP e, dopo 3 secondi, SIGKILL; su Windows si chiude la loro pseudo-console.
- **node-pty.** Il pacchetto contiene [node-pty](https://github.com/microsoft/node-pty) 1.1.0 (MIT), con i suoi file compilati per macOS e Windows, sfoltito e controllato file per file su un elenco a ogni rilascio; è caricato solo quando apri il primo terminale.
- **Toglierlo.** In Claude Code `/mcp__aigentrica__configure` › «Terminale nel pannello», o `"terminal": false` nella [configurazione](#configurazione), poi riavvia il pannello: le rotte del terminale rispondono 404 e node-pty non è mai caricato; i suoi file restano nel pacchetto.

**Rischi residui**, accettati per questa versione e ripetuti nell'avviso prima del primo terminale:

- **Estensioni del browser.** Un'estensione che può leggere e cambiare ogni sito può usare anche il terminale. Dall'[icona](#aprire-il-pannello), con Chrome, Edge o Brave, il pannello si apre in un profilo suo in `~/.aigentrica/browser/<browser>`, senza estensioni né sincronizzazione; in una scheda del tuo browser di sempre, o con un altro browser, usa un profilo senza estensioni.
- **Codice di terzi.** node-pty non ha una provenance sua: i suoi file compilati sono quelli del pacchetto npm della versione sopra, controllati con le loro impronte, dentro il pacchetto di AIgentrica, che la provenance ce l'ha.
- **Computer Windows condivisi.** Con più utenti collegati insieme, la connessione interna del terminale (la pipe di ConPTY) ha i permessi predefiniti del sistema.

#### Design Studio

Da 1.30.0 AIBPD e AIWDA progettano le schermate di una funzione prima che AISA la realizzi, in `design/<progetto>/` della cartella del progetto, accanto a `plan/`, versionato in git: `brief.md` (Product Brief e Design Brief), `screens/<schermata>/<n>.html` (un file per revisione, mai sovrascritto) e `design.json` (schema chiuso: stati, avviso, approvazioni). Le schermate possono venire da [Google Stitch](https://stitch.google.com/), configurato come server MCP del tuo client accanto ad AIgentrica, oppure scriverle il modello: Stitch è facoltativo.

- Prima della prima schermata da Stitch di un progetto il tool `design` mostra un avviso nel pannello: prompt e schermate vanno a Google, un campione può essere letto da revisori umani, l'addestramento resta spento salvo che tu lo attivi, il feedback invia i contenuti. Solo dati d'esempio, mai dati veri. `design.json` registra la versione del testo e la data, niente su di te.
- Approvare una revisione e autorizzare l'implementazione sono due domande distinte, che il server fa nel pannello: si registra la tua risposta.
- Da 2.3.0 le schermate vengono dal piano: `screens` legge le tabelle «## Schermate» di `plan/` (rotta, fase, dispositivo facoltativo; l'id viene dalla rotta), le scrive in `design.json` e un prompt per schermata in `brief.md` › Schermate. `store` rifiuta un id fuori da quell'elenco salvo che `extra` ne dia il motivo, e prende l'HTML da un file con `path`, così non passa dal contesto del modello; la risposta ne dà byte e sha256. `import`, con `list_screens` di Stitch, ti chiede nel pannello dove va ogni schermata non ancora archiviata: una schermata del piano, fuori piano con un motivo, o scartata. `brief` con `section` cambia una sola sezione di `brief.md`. `check` avvisa delle schermate del piano senza revisioni e di quelle fuori piano senza motivo.
- Da 2.7.0 prima il mobile: una riga del piano senza dispositivo è la versione mobile, e la versione tablet o desktop di una rotta si archivia solo dopo quella mobile; una schermata fuori piano si unisce alle versioni della sua rotta con `route`. La voce di Stitch scritta dal pannello ha `timeout: 600000`, perché Claude Code aspetta 60 s per richiesta un server HTTP e una generazione può durare minuti: se hai configurato Stitch prima della 2.7.0, aggiungi `"timeout": 600000` alla sua voce in `~/.claude.json`. Dopo un timeout non richiamare Stitch: la generazione prosegue da Google, controlla con `list_screens`.
- Da 2.7.0 uno studio a schermo pieno (dalla 2.15.0 «Studio Design» sotto «Dev Room» nella barra laterale, e in alto nella [Dev Room](#dev-room-e-terminale)): Livelli con le rotte e le loro versioni per dispositivo, un'area di lavoro con la schermata alla dimensione reale del dispositivo (zoom, adatta, spostamento con tastiera o mouse) e i Dettagli con revisioni, confronto e brief; si aggiorna da sola quando cambia `design/`. Dalla 2.15.1 il tasto sinistro trascina la tela, anche sopra la schermata, e «Interagisci» (I) dà i clic al prototipo; lo zoom va dal 25 % al 200 %, e nello studio Ctrl/⌘ + `+` `-` `0`, Ctrl/⌘ + rotellina e il pizzico ingrandiscono la tela, non la pagina.
- Lo studio mostra progetti, schermate e revisioni, in sola lettura: le schermate del piano nel suo ordine, con «Da fare» per quelle senza revisioni, poi quelle archiviate fuori piano con il motivo, con l'anteprima e il confronto di due revisioni. L'anteprima gira in un riquadro isolato che non può leggere il pannello; carica gli stili da `cdn.tailwindcss.com` e i font da Google Fonts, come chiede l'HTML di Stitch: il tuo browser li contatta, senza il contenuto della schermata e senza referrer.

#### Un pannello per tutti i progetti

Dalla 2.8.0 c'è un pannello solo per tutti i tuoi progetti e tutte le tue sessioni di Claude Code, invece di uno per sessione. Il suo indirizzo resta lo stesso finché è acceso, così una sola scheda segue tutti i progetti.

- **Selettore.** In cima alla barra laterale: il progetto che stai guardando, oppure «Tutti i progetti». Ogni riga ha il nome, le domande che aspettano te e le sessioni accese; un pallino sul pulsante conta le domande degli altri progetti, così una domanda non resta nascosta perché stai guardando un altro progetto. Il progetto è nell'indirizzo (`#/plan?project=<id>`), così due schede possono mostrare due progetti.
- **Nuovo progetto.** Dalla 2.20.0 «Aggiungi progetto» ha due schede: una cartella che esiste già, o un progetto nuovo. Scrivi nome, cartella e lingua e, se vuoi, il collegamento a GitHub (`gh` serve solo per quello): la Dev Room apre un terminale con accanto i comandi da copiare, scritti per la tua shell, e «Apri il progetto» quando [`init`](#nuovo-progetto) l'ha registrato. Il pannello non lancia i comandi e non legge il terminale; su Linux si copiano nel proprio.
- **Impostazioni comuni.** Dalla 2.20.0, nel Workspace: la [configurazione](#configurazione) di AIgentrica, i valori già compilati per i progetti nuovi e le [regole comuni](#valori-e-regole-comuni).
- **Workspace.** «Tutti i progetti», o dalla 2.12.5 la voce **Workspace** in cima alla barra laterale, apre il Workspace (al suo interno la stessa voce riporta all'ultimo progetto): una scheda per progetto con la fase, le sessioni e le domande, l'attività e il consumo di tutti i progetti insieme, e le cartelle con una sessione accesa non ancora registrate, con «Aggiungi al registro», che mostra il percorso intero e chiede conferma.
- **Registro.** I progetti sono quelli di `~/.aigentrica/projects.json`, che cambi con [`projects`](#diagnostica-e-copia-di-sicurezza) o dal Workspace. È l'unico file con i percorsi delle tue cartelle; ovunque altro, nell'indirizzo, nei file di sessione e nella cronologia, un progetto è un hash del suo percorso (`<id>`). Il pannello legge i file di un progetto solo se è nel registro, e solo dentro la sua cartella. Una cartella che non c'è più resta nell'elenco come «Cartella non trovata», con cronologia e consumo leggibili, finché non la togli. Dalla 2.14.0 **Aggiungi progetto**, nel selettore, nel Workspace, nel registro vuoto e in «Cartella non trovata», registra una cartella in due passi: scrivi o incolli il percorso completo, il pannello lo controlla e mostra che cosa ha trovato (un repository git, `plan/`), e la aggiunge solo dopo la tua conferma. I percorsi di rete e quelli non completi sono rifiutati prima di toccare il disco.
- **Sessioni e domande.** Finché è aperta, ogni sessione scrive un piccolo file in `~/.aigentrica/sessions/` (progetto, sessione, versione, processo), aggiornato ogni minuto e cancellato quando la sessione finisce; il percorso c'è solo finché la cartella non è registrata. Una domanda aspetta in `~/.aigentrica/questions/<id>/` finché non rispondi dal pannello, poi i due file se ne vanno. Se il pannello è chiuso quando arriva una domanda, la sessione lo riavvia e la domanda compare. I file delle sessioni finite si cancellano all'avvio del pannello, con `history --clear` e con `projects remove --history`.
- **Quando si chiude.** Dalla 2.14.0 resta acceso finché una pagina del pannello è aperta; poi 15 minuti dopo che è finita l'ultima sessione e hai risposto all'ultima domanda. La sessione successiva, `panel` o l'icona lo riavviano; il token cambia, la porta no. Un'icona o un `panel` di una versione più nuova riavviano un pannello di una versione precedente.
- **Con la cronologia spenta.** Il pannello mostra le sessioni aperte e le loro domande, ma non gli agenti e l'attività, che vengono dalla [cronologia delle sessioni](#cronologia-delle-sessioni), e lo dice.
- **Versioni diverse.** Una sessione e il pannello possono essere di versioni diverse. Se i loro file non vanno d'accordo, la pagina e la sessione dicono quale versione è accesa e cosa fare: con l'[aggiornamento automatico](#aggiornamento-automatico) le sessioni passano da sole alla versione nuova, altrimenti aggiorna `@aigentrica/mcp` e riconnetti AIgentrica in ogni sessione di Claude Code (`/mcp` › riconnetti); il pannello vecchio si chiude da solo 15 minuti dopo la sua ultima sessione. Una sessione di una versione precedente alla 2.8.0 tiene il suo pannello, sulla sua porta, finché non la riconnetti; gli indirizzi che ha scritto in `~/.aigentrica/panels/` si cancellano quando quella sessione è finita.
- **File.** `projects.json`, `panel.json`, `sessions/` e `questions/` sono in `~/.aigentrica/`, cartelle leggibili solo dal tuo utente (0700, file 0600). Un file che non sia un file regolare del tuo utente, o di un formato che il pannello non conosce, non si legge; uno di formato sconosciuto non si cancella mai. Su Windows i permessi 0600 e 0700 non si applicano: i file sono protetti dalla cartella del tuo profilo utente, come la [configurazione](#configurazione).

#### Aprire il pannello

Dalla 2.4.0 una scheda chiusa si riapre senza chiedere a Claude e senza una chiamata al modello:

```sh
aigentrica-mcp panel
```

Dal terminale del progetto, o in Claude Code con `!aigentrica-mcp panel` (il `!` lancia il comando senza il modello); con il pacchetto installato globalmente, `aigentrica-mcp panel`. Dalla 2.8.0 il comando apre il pannello unico sul progetto registrato più vicino, risalendo dalla cartella corrente, e avvia il pannello se non è acceso; stampa l'indirizzo solo se il browser non si apre, perché lanciato con `!` l'indirizzo finisce nella conversazione. Se il pannello non parte lo dice ed esce con codice 1 (2 per argomenti sbagliati). Quando chiudi l'ultima scheda del pannello, la risposta successiva di un tool ricorda al modello di dirti il comando, una volta per sessione; il browser non si riapre da solo.

- **Dov'è l'indirizzo.** In `~/.aigentrica/panel.json`, con la porta, la versione e il processo del pannello, leggibile solo dal tuo utente (cartella 0700, file 0600), cancellato quando il pannello si chiude. Fino alla 2.7.0 ogni sessione scriveva il suo in `~/.aigentrica/panels/`.
- **Sottoprogetti.** Il comando prende la cartella registrata più vicina, risalendo: da un sottoprogetto non registrato apre il progetto della cartella superiore; se nessuna cartella sopra è registrata, la cartella in cui sei, che mostra solo le sue domande finché non la aggiungi.
- **Porta.** Dalla 2.8.0 sempre la 29990, o una delle nove successive se è occupata, così un segnalibro continua a funzionare. Il token cambia ogni volta che il pannello parte: una pagina di un pannello che si è chiuso o è ripartito lo dice e dà il comando.
- **Icona.** Dalla 2.14.0 `aigentrica-mcp panel --icon` crea un'icona che avvia il pannello e lo apre, senza terminale e senza una sessione di Claude Code. Su macOS è l'app `AIgentrica` in `~/Applications` (Launchpad, Spotlight, il Dock): a ogni clic cerca Node 22 o successivo (anche con nvm) e avvisa se manca. Su Windows è un collegamento in Start › AIgentrica, che puoi aggiungere alla barra delle applicazioni. Se il browser predefinito è Chrome, Edge, Brave o Chromium il pannello si apre in una finestra sua, altrimenti in una scheda; dalla 2.15.0, con Chrome, Edge o Brave, in un profilo del browser suo in `~/.aigentrica/browser/`, senza estensioni né sincronizzazione, per via del [terminale](#dev-room-e-terminale). L'icona esegue la versione installata dal [lanciatore](#aggiornamento-automatico). Su macOS, la prima volta che il pannello legge un progetto in Documenti, Scrivania o Download, il sistema chiede di consentire AIgentrica: se rifiuti, il pannello lo dice e spiega dove consentirlo di nuovo (Impostazioni di Sistema › Privacy e sicurezza › File e cartelle). `aigentrica-mcp panel --no-icon` toglie l'icona e, su macOS, quel permesso.
- **Come app.** In Chrome ed Edge, menu del browser › Installa AIgentrica: il pannello si apre in una finestra sua con l'icona nel Dock o nella barra delle applicazioni, e funziona finché è aperta una sessione di Claude Code con AIgentrica. Non in Safari, le cui web app hanno cookie separati e si aprirebbero sempre sulla pagina di rifiuto. Nessun service worker: nel browser non resta nulla quando la sessione finisce.
- **Sessione nuova.** Senza sessioni aperte, Operazioni mostra l'ora dell'ultima sessione del progetto dalla [cronologia delle sessioni](#cronologia-delle-sessioni) e la sua conversazione; con la cronologia spenta parte vuoto.

#### Cronologia delle sessioni

Da 1.16.0 le chiamate agli agenti (con il compito intero), i resoconti, le domande di `ask_user` e le tue risposte (con la nota) restano sul tuo computer dopo la chiusura del client, così il pannello mostra le sessioni precedenti del progetto in Attività. È accesa di predefinito; lo dicono il pannello, `install`, `panel --off` e `status`.

- **Dove.** In `~/.aigentrica/history/<progetto>/` (su Windows `C:\Users\<nome>\.aigentrica\history\`), un file JSON Lines per sessione, cartelle leggibili solo dal tuo utente (0700, file 0600). `<progetto>` è un'impronta del percorso della cartella del progetto: il percorso non si scrive. Nel progetto non si scrive nulla, quindi nulla finisce in git. Con una [cartella d'appoggio](#cartella-dappoggio) il progetto è la cartella in cui gira il server, dove sta `plan/`.
- **Cosa.** Solo ciò che il pannello mostra: ora, agente (id, nome in codice, ruolo, reparto), compito, resoconto, domanda con le opzioni, opzioni scelte e nota. Niente percorsi, variabili d'ambiente, token o dati del client.
- **Per quanto.** 90 giorni e 50 sessioni per progetto, vale il primo limite, più un tetto di dimensione; i file più vecchi si cancellano all'avvio del server, anche dei progetti che non apri più e, dalla 2.21.0, con il pannello o la cronologia spenti.
- **Chi lo legge.** Solo il pannello, con rotte di sola lettura protette come il resto della pagina. Nessun tool lo legge: non torna mai al modello, e nulla lo invia ad AIgentrica o ad altri.
- **Spegnerla.** Dalla 2.21.0 `aigentrica-mcp history --off`, e `--on` per riaccenderla, in tutti i tuoi progetti dalla prossima sessione; oppure «Cronologia delle sessioni» nella [configurazione](#configurazione), o `--no-history` nel comando del server. Con i [permessi minimi](#installazione) di Node resta spenta.
- **Senza pannello.** Dalla 2.21.0 chiamate e resoconti si salvano anche con il pannello spento; le domande no, perché si fanno in chat. Se avevi il pannello spento già prima della 2.21.0 non si salvava niente, e resta così finché non esegui `aigentrica-mcp history --on`; AIgentrica te lo dice una volta.
- **Cancellarla.** Dalla cartella del progetto: `history` ne mostra lo stato, `history --clear` elenca cosa cancellerebbe e `history --clear --yes` la cancella; `--all` vale per tutti i progetti. Dalla 2.8.0 cancella anche i file delle sessioni finite e le loro domande; `projects remove <progetto> --history` cancella cronologia e domande di un progetto che togli dal registro.

```sh
aigentrica-mcp history --clear
```

Ciò che scrivi in un compito o in una nota resta com'è: se incolli un segreto per errore, `history --clear --yes` lo toglie.

**Formato di `plan/` e `audit/`.** Il pannello legge il formato dei piani creati da `init`, in italiano o in inglese (qui in italiano, con i nomi inglesi fra parentesi), lo stesso del [`plan/`](https://github.com/flgisimone/aigentrica/tree/main/starter/it/plan) e dell'[`audit/`](https://github.com/flgisimone/aigentrica/tree/main/starter/it/audit) del modello di `init`; se qualcosa manca, la pagina dice cosa. Se manca il piano, o non ha ancora fasi, la pagina lo dice come informazione, con le strade per crearlo ([progetto già avviato](#progetto-già-avviato)).

- `plan/README.md` con una sezione `## Fasi` (`## Phases`) e una tabella `| Fase | File | Contenuto | Stato |`, il file come link (`[14-pannello.md](14-pannello.md)`). Stato: `da fare`, `in corso`, `sospesa` o `completata` (`to do`, `in progress`, `on hold`, `completed`); `sospesa` è per una fase aperta ma in attesa di qualcun altro (da 1.21.0), ed è accettato anche `suspended`. Conta l'inizio dello stato, quindi `completata (0.10.0)` è completata. La fase aperta è quella dell'ultimo `task_id` passato ad `agent` nella sessione, se non è completata o sospesa; altrimenti la prima in corso, altrimenti la prima non completata né sospesa. Più fasi in corso sono ammesse: `check` dà un avviso che nomina quella mostrata, non un errore.
- Facoltativa, in `plan/README.md`: una tabella `## Decisioni` (`## Decisions`) con la colonna `Stato` (`Status`), dove una decisione sostituita dice `sostituita da «Tema»` (`superseded by «Topic»`) e tiene la sua riga.
- Nel file della fase: `# Titolo`, una riga `**Obiettivo**: …` (`**Goal**`), `## Backlog` con la tabella `| # | Attività | Priorità |`, `## Criteri di accettazione` e `## Fatto` (`## Acceptance criteria`, `## Done`) come elenchi; un'attività è fatta quando il suo id compare in grassetto in «Fatto» (`- **F14-01** …`). `## Rilievi aperti` (`## Open findings`) è un elenco, con la priorità (`P0`–`P3`) nel testo; una voce che dice «risolto» o «chiuso» («resolved», «closed»; es. «Risolto in F6.») resta nel piano ma il pannello non la mostra. Facoltativa, sotto l'obiettivo, una riga `**Issue**: #12` o con l'indirizzo completo dell'issue su GitHub (dalla 1.12.0): il pannello la mostra come link, ricavato dal remote `origin` del repository del codice senza chiamare GitHub; `check` segnala un valore in un'altra forma. `## Retrospettiva` (`## Retrospective`), dalla 1.10.0 nel template, dice cosa cambiare nel modo di lavorare: «nessun cambiamento», una riga di «Decisioni» o un'attività di una fase futura.
- Facoltative nel backlog, dalla 1.18.0, le colonne `Stato` (`Status`) e `Reparto` (`Department`), trovate dall'intestazione in qualsiasi posizione: lo stato è uno fra `da fare`, `in corso`, `bloccata`, `in revisione`, `fatta`, `annullata` (anche al maschile; in inglese `to do`, `in progress`, `blocked`, `in review`, `done`, `cancelled`), il reparto una o più sigle o id di agenti separati da virgola (`AISA, AIWDA-03`). Con la colonna il pannello mostra il suo stato; senza, «fatta» o «da fare» da «Fatto». Un backlog senza le colonne si legge come prima. Esempio: `| # | Attività | Stato | Reparto | Priorità |`.
- Facoltativa nel backlog, dalla 1.24.0, la colonna `Dipende da` (`Depends on`): id di attività `FN-NN` separati da virgola, anche di altre fasi; `—` o la cella vuota vuol dire nessuna. Un'attività in «Fatto» è la riga che la nomina in grassetto (`**F3-02**`) o comincia con `- F3-02:`; in una fase non completata con la colonna `Stato`, un'attività fatta ha nella sua voce un'evidenza: un commit fra backtick (`` `a1b2c3d` ``), un comando fra backtick con il suo esito, o un file in `audit/<id>/evidenze/`.
- Stato su GitHub, dalla 2.9.0, per un progetto registrato con `projects github`: le attività si leggono dal repository privato dello stato, `plan/` tiene `README.md` e i file di fase con obiettivo e criteri, senza backlog. Una milestone `FN — …` è una fase (chiusa: `completata`; `sospesa` viene da `plan/README.md`); una issue `FN-NN — …` con quella milestone è un'attività; le etichette `prio:` (una sola fra `P0`–`P3`), `rep:` (sigle o id di agenti) e `stato:` (solo sulle issue aperte: una issue chiusa è `fatta`, chiusa come non pianificata `annullata`); le dipendenze sono le relazioni «blocked by»; un'attività fatta chiude la descrizione con il link all'evidenza (un commit o un file di `audit/<id>/evidenze/`). Si leggono solo le issue di proprietari, membri e collaboratori. `check` segnala una milestone o una issue senza id o nella milestone di un'altra fase (lasciate fuori dallo stato), una `prio:` mancante o ripetuta, una `rep:` o uno `stato:` sconosciuti, uno `stato:` su una issue chiusa e un'attività fatta senza evidenza con la milestone aperta. Senza token o senza rete si legge `plan/`, con un avviso.
- `audit/<cartella>/<file>.json` con `agente` (`agent`, es. `"AICA-02 · …"`, da cui il reparto) e un elenco `rilievi` (`findings`, o `observations` nel formato del reparto design) di oggetti con `id`, `titolo`, `priorita` e `stato` facoltativo (`title`, `priority`, `status`); un rilievo con uno `stato` che dice «risolto» o «chiuso» non si mostra.

#### Controllo del formato

Dalla 0.15.0 il server controlla, senza modelli, la forma dei file di `plan/` e `audit/`: tabelle e sezioni del formato qui sopra, campi obbligatori, id univoci, file delle fasi che esistono, priorità `P0`–`P3` dove il backlog ha la colonna «Priorità» e, per un rilievo chiuso, l'evidenza (`evidenza`, `evidence`). Dalla 1.18.0 controlla i valori delle colonne facoltative `Stato` e `Reparto` (uno stato dell'elenco, una sigla o un id di agente del catalogo) e segnala una settima contraddizione: un'attività con `Stato` fatta che non è in «Fatto», o il contrario, confrontati solo quando «Fatto» nomina le attività con l'id in grassetto. Segnala anche sei contraddizioni, con entrambe le posizioni e senza scegliere quale vale: lo stesso id di rilievo in due file con titolo, priorità o stato diversi; un rilievo chiuso senza evidenza; un rilievo chiuso con una contestazione aperta, con l'evidenza di entrambi; una fase `completata` con attività `P0` che non compaiono in «Fatto»; dalla 1.9.0, una fase `completata` con le verifiche assenti, vuote o senza un comando fra backtick con il suo esito sulla stessa riga (`## Verifiche`, `## Checks`, o le forme più vecchie `## Esito`, `## Outcome`, `## Verifica`; es. `` - `npm run verify`: 120/120 ``); dalla 1.10.0, una fase `completata` con la sezione «Retrospettiva» presente ma vuota, o con il solo commento del template (una fase senza la sezione non è segnalata). Se il comando sia stato eseguito davvero non si può sapere dal file. Dalla 1.10.0 una decisione `sostituita da` un tema che non c'è nella tabella «Decisioni» è un errore di formato. Una contestazione (dalla 1.6.0) sta nel rilievo contestato: `contestazioni` (`challenges`), un elenco di `{ da, evidenza, stato, deciso_da, motivo }` con stato `aperta`, `accolta` o `respinta` (`open`, `accepted`, `rejected`); una contestazione decisa senza `deciso_da`, o senza evidenza, è un errore di formato. Controlla la struttura, non il contenuto, e non modifica nulla. Lo stesso controllo si usa in tre modi: il tool `check`, che le istruzioni del server chiedono di usare dopo aver scritto in `plan/` o `audit/`; il pannello, che mostra errori e contraddizioni nella zona degli avvisi, con il conteggio, cosa fare e i punti `file:riga`; il comando, per la CI, che stampa `file:riga: causa` ed esce con 1 se trova qualcosa. Da 1.21.0 dà anche avvisi, che non sono errori e non lo fanno uscire con 1: più fasi in corso, con quella che mostra il pannello:

```sh
aigentrica-mcp check [cartella del progetto]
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
aigentrica-mcp init mio-progetto --name "Mio progetto" --lang it
```

Senza cartella usa quella corrente; senza `--name` il nome è quello della cartella. Scrive nella lingua del progetto: da 1.21.0 `init` la chiede (italiano o inglese) in un terminale; senza, come quando lo lancia Claude Code, serve `--lang it` o `--lang en`, se la lingua non è nei [valori comuni](#valori-e-regole-comuni), e la lingua del sistema non si usa mai in modo implicito. La lingua va nel registro dei progetti, dove `init` aggiunge la cartella (così server, agenti e pannello restano in quella; fino alla 2.12 era il `--lang` in `.mcp.json`), e in una riga di `AGENTS.md` che chiede al modello di rispondere in quella. Scrive:

- `AGENTS.md` e `CLAUDE.md` (regole per gli agenti: tokensave, scala Ponytail, efficienza, verifica, agenzie) e `CONVENTIONS.md` (codice, test, fasi, chiusura e rilascio), con le parti dello stack marcate «da compilare»;
- `plan/` con `README.md` (decisioni, glossario, fasi) e `00-base.md`, la fase F0 da cui si parte; `audit/` e `docs/`;
- `agents/`: i 56 ruoli di questa versione, nelle due lingue (l'inglese nella cartella `en/` di ogni agenzia), che il modello carica dal server con `agent`;
- solo con `--subagents` (o se è acceso nei [valori comuni](#valori-e-regole-comuni)), `.claude/agents/`: un subagent di Claude Code per ruolo nella lingua scelta, con il nome del progetto, che come primo passo carica il suo agente dal server (così compare nel pannello). Dalla 0.10.0 senza il flag non si copiano: gli agenti si consultano dal server uno alla volta, e i subagent si avviano solo se li chiedi o per un audit in parallelo;
- `.github/workflows/ci.yml` (`npm run verify` e `verify:e2e`, saltati finché F0 non li crea), `.gitignore`, `.nvmrc`, `.env.example`;
- `.claude/settings.json` con il [promemoria](#promemoria) a ogni richiesta, salvo `--no-reminder`, le [regole di conferma](#conferme) per push, merge, pubblicazioni e deploy, salvo `--no-confirm`, e il [check alla fine della risposta](#check-alla-fine-della-risposta), salvo `--no-stop-check`.

Se anche un solo file esiste già, `init` non scrive nulla e dice quali sono. Fuori da un repository git fa il primo commit su `main` e lascia attivo `develop`; dentro un repository non fa commit. Dalla 2.13.0 non scrive configurazione MCP né versioni di AIgentrica nel progetto: AIgentrica si registra una volta per il tuo utente con [`install`](#installazione), e `init` ti dice di lanciarlo se manca. Poi apri Claude Code nella cartella e chiedi di aprire la fase F0. `init` e [`reminder`](#promemoria) sono gli unici comandi che scrivono file nel progetto: il server scrive solo la sua [configurazione](#configurazione) e le [misure](#misurare-un-agente). Prende il posto di agentic-starter, che non si aggiorna più.

### Valori e regole comuni

Dalla 2.20.0 le scelte che valgono per tutti i progetti nuovi si scrivono una volta, nel pannello: Workspace › Impostazioni comuni. Stanno in `~/.aigentrica/new-projects.json`, sul tuo computer; le scrive solo quella pagina, mai uno strumento MCP. `init` li usa così: prima l'opzione scritta nel comando, poi il valore comune, poi il predefinito, e dice quali ha usato.

- **Valori**: lingua del progetto, subagent, promemoria e controllo a fine risposta. Per scegliere il contrario una volta sola ci sono `--subagents` e `--no-subagents`, `--reminder` e `--no-reminder`, `--stop-check` e `--no-stop-check`. Le conferme non si salvano: si tolgono solo con `--no-confirm`, un progetto alla volta.
- **Regole**: un testo tuo (stack preferito, convenzioni, divieti), copiato in fondo ad `AGENTS.md` di ogni progetto nuovo. Cambiarlo non tocca i progetti esistenti. Finisce in git: non scriverci password, token o dati personali.
- `--no-common` crea il progetto senza valori né regole comuni. Se il file non è valido `init` si ferma prima di scrivere e lo dice.

### Promemoria

Le istruzioni del server arrivano al modello una volta, all'avvio della sessione. Perché a ogni richiesta nuova si ricordi di caricare un agente, `init` (anche con `--existing`) scrive `.claude/settings.json` con un hook `UserPromptSubmit` di Claude Code: a ogni richiesta stampa una riga, che Claude Code aggiunge al contesto (una quarantina di token). Il comando usa `node`, che c'è già perché avvia il server, ed è lo stesso su Mac, Windows e Linux. Non manda niente fuori dal computer.

- `--no-reminder` lascia fuori l'hook (con anche `--no-confirm` il file non si scrive); per toglierlo dopo, cancella l'hook da `.claude/settings.json`.
- Se `.claude/settings.json` esiste già, `init --existing` non aggiunge l'hook (aggiunge solo le [regole di conferma](#conferme)) e lo dice. Con [`add`](#installazione) o `install`, senza `init`, il promemoria non c'è. In entrambi i casi lo aggiunge `reminder`, dalla cartella del progetto:

```sh
aigentrica-mcp reminder [cartella del progetto]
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
- Dalla 2.11.0 anche regole `permissions.deny`, unite allo stesso modo: Claude Code non legge né modifica `~/.aigentrica/` (indirizzo, token, risposte e registro del pannello) e non esegue gli strumenti del portachiavi (`security find-generic-password`, `dump-keychain`, `add-`/`delete-generic-password`, `security -i`; `secret-tool lookup`, `store`, `clear` su Linux), così la sessione non raggiunge il [token di scrittura](#scritture-approvate-su-github). Confrontano il testo di un comando, non uno script che apre i file da sé: il confine è il dialogo del portachiavi su macOS.
- Sono regole di Claude Code: gli altri client non le leggono, e una modalità che salta le richieste di permesso può saltare anche queste.

### Check alla fine della risposta

Le regole chiedono di lanciare [`check`](#pannello-locale) dopo aver scritto in `plan/` o `audit/`; il modello può dimenticarlo. Dalla 1.11.0 `init` scrive anche un hook `Stop` di Claude Code in `.claude/settings.json`, che lancia `check --hook` ogni volta che una risposta sta per chiudersi:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "aigentrica-mcp check --hook", "timeout": 30 }]
      }
    ]
  }
}
```

- Con una contraddizione in `plan/` o `audit/` (per esempio una fase `completata` senza verifiche) la risposta non si chiude: il modello riceve le contraddizioni con `file:riga` (al massimo dieci) e deve risolverle o dirti quali restano e perché. Blocca una volta sola per risposta: se il modello prosegue e la contraddizione c'è ancora, la risposta si chiude. Gli errori di formato non bloccano mai: li segnalano `check` a mano e la CI.
- Non chiama modelli e non manda nulla: dalla 2.13.0 esegue `aigentrica-mcp`, installato da [`install`](#installazione), che esegue la versione in uso, senza versioni nelle impostazioni del progetto (fino alla 2.12 `npx` con una versione fissata: la cambia [`migrate`](#progetti-delle-versioni-precedenti)). Un guasto (cartella o input illeggibili) non blocca mai la risposta.
- `--no-stop-check` lo lascia fuori; per toglierlo dopo, cancellalo da `hooks.Stop`. Con `--existing` o `--for` e un `.claude/settings.json` già presente, `init` lo aggiunge a `hooks.Stop` tenendo i tuoi hook e il resto del file; non lo ripete se c'è già, a qualsiasi versione.
- Claude Code segna la risposta bloccata con l'avviso «stop hook problem»: è il blocco che funziona, non un guasto.
- È un hook di Claude Code: gli altri client non lo eseguono.

### Progetto già avviato

In un progetto che esiste già (per esempio installato con [`add`](#installazione)) `init --existing` aggiunge le regole di AIgentrica senza toccare i tuoi file:

```sh
aigentrica-mcp init --existing
```

Scrive solo i file che mancano e salta quelli presenti, con l'elenco nell'output: un tuo `AGENTS.md` o `CLAUDE.md` resta com'è (se hai già `CLAUDE.md`, aggiungi una riga `@AGENTS.md`). Non fa commit e non copia la base tecnica di un progetto nuovo: niente F0 «base tecnica», CI, `.nvmrc` ed `.env.example`. Il `plan/README.md` parte senza fasi: chiedi a Claude «Crea le fasi del progetto dal codice esistente». Anche senza `init --existing` le istruzioni del server descrivono il formato di `plan/` e, se il piano manca, Claude propone di crearlo.

**Sessioni per fase.** Pianificare è una sessione a sé: Claude scrive solo `plan/` (fasi con backlog e criteri), te lo fa confermare e propone `/clear` senza cominciare a sviluppare. Poi una fase per sessione, ciascuna in una sessione nuova, e alla chiusura di nuovo `/clear`. La regola sta nelle istruzioni del server e in `AGENTS.md` e `CONVENTIONS.md` di `init`.

### Cartella d'appoggio

Per tenere il metodo fuori dal repository del codice, `init --for` crea una cartella d'appoggio accanto al codice, un repository git a sé, e non scrive nulla nella cartella del codice:

```sh
aigentrica-mcp init mio-progetto-piano --for ../mio-progetto
```

La cartella d'appoggio riceve i file di `--existing` (`plan/`, `audit/`, `agents/`, `CONVENTIONS.md`, `AGENTS.md`), entra nel registro dei progetti, un primo commit suo e tre cose in più:

- `aigentrica.json` con il percorso del codice relativo alla cartella, `{ "code": "../mio-progetto" }`: il server lo legge, aggiunge una riga alle sue istruzioni (dove sta il codice, e che regole e sorgenti si leggono lì) e il pannello mostra il git di entrambi i repository, con le etichette «piano» e «codice»;
- un `CLAUDE.md` che importa anche le regole del codice: `@../mio-progetto/AGENTS.md`, altrimenti `@../mio-progetto/CLAUDE.md`, se esistono;
- `.claude/settings.json` con `permissions.additionalDirectories: ["../mio-progetto"]`, così Claude Code aperto nella cartella d'appoggio legge e modifica il codice senza `--add-dir`.

Apri Claude Code nella cartella d'appoggio. Limiti:

- **Team**: piano e audit stanno nel repository della cartella d'appoggio; per condividerli, il team condivide anche quel repository.
- **Import esterno**: al primo avvio Claude Code chiede di approvare l'import del `CLAUDE.md` o dell'`AGENTS.md` del codice.
- **Impostazioni del codice**: `.claude/settings.json` e hook del repository del codice non vengono caricati dalla cartella d'appoggio; copia quello che ti serve.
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

## Aggiornare e disinstallare

Il testo degli agenti viene dai file di `agents/` della versione in uso. Gli id e i nomi in codice non cambiano fra le versioni.

### Aggiornamento automatico

Dalla 2.13.0, installata con [`install`](#installazione), AIgentrica si aggiorna da sola. È acceso di predefinito; lo spegni nel pannello (Sistema › Aggiornamento automatico), con `"autoUpdate": false` nella [configurazione](#configurazione) o con `--no-auto-update` nel comando del server.

- **Quando.** Il lanciatore controlla il registro npm quando parte una sessione e poi ogni 6 ore, un controllo per tutto il computer. Prende una versione nuova solo almeno 24 ore dopo la sua pubblicazione (`updateWaitHours`, da 24 a 720), così un rilascio sbagliato può essere ritirato prima; non torna mai a una versione più vecchia.
- **Che cosa controlla.** Scarica con npm in una cartella sua, fuori dai tuoi progetti, e usa la versione solo se le firme del registro sono valide e la sua provenance dice che l'ha costruita il workflow di rilascio di AIgentrica dal tag di questo repository; tutte le sue dipendenze sono dentro il pacchetto verificato. Non scarica mai come root. Una versione che non passa un controllo non viene mai eseguita, e pannello e `doctor` dicono perché.
- **Quando cambia.** Prepara la versione nuova accanto a quella in uso e passa alla nuova solo quando non c'è una chiamata in corso, così una chiamata finisce sempre sulla versione con cui è partita. Se la versione nuova non parte, o si ferma nel suo primo minuto, resta in uso la precedente e il pannello lo dice; una versione solo lenta a partire viene riprovata, fino a tre volte. Tiene in `~/.aigentrica/versions/` la versione in uso e la precedente.
- **Che cosa vedi.** Gli strumenti nuovi compaiono senza riavviare Claude Code né riconnettere AIgentrica. Prompt e istruzioni del server cambiano alla sessione successiva: Claude Code li legge solo quando si collega. Il pannello passa alla versione nuova con «Riavvia con la vX.Y.Z», tenendo il suo indirizzo.
- **Aggiorna ora.** `aigentrica-mcp update` controlla subito e salta l'attesa dopo la pubblicazione, mai i controlli. Funziona anche con l'automatico spento.
- **Dove guardare.** Sistema › Aggiornamento automatico nel pannello, e `aigentrica-mcp doctor`, mostrano la versione in uso con il suo commit, l'ultimo controllo, l'ultimo aggiornamento e l'ultimo errore; gli eventi del lanciatore sono in `~/.aigentrica/launcher.log`.
- **Con Node 22.** Il suo npm non sa verificare la provenance, quindi AIgentrica non si aggiorna da sola: `install` lo dice e registra il server della cartella globale di npm. Per aggiornare, lancia `npx -y @aigentrica/mcp@latest install` e riavvia il client. Con Node 24.15 o successivo lo stesso comando accende l'aggiornamento automatico.

Con l'automatico spento, o con `add`, un clone o la registrazione con i [permessi minimi](#installazione), il server ti dice solo quando esce una versione nuova, una volta per sessione, nella risposta di un tool e nel pannello, con il comando giusto per come l'hai installato.

### Progetti delle versioni precedenti

Fino alla 2.12 `init`, `add --project` e `add --local` scrivevano AIgentrica in ogni progetto: `.mcp.json` con una versione fissata, una voce di ambito local in `~/.claude.json`, uno Stop hook con `npx` e una versione. Claude Code usa la registrazione più vicina al progetto, quindi quei progetti restano alla loro versione vecchia. `aigentrica-mcp doctor` li trova; `migrate` li toglie dopo averti mostrato ogni file che cambia e averti chiesto conferma:

```sh
aigentrica-mcp migrate [cartella del progetto]
aigentrica-mcp migrate --all
```

I file tracciati da git (per esempio un `.mcp.json` condiviso) cambiano solo con una seconda conferma, o con `--tracked`; il `--lang` del progetto passa nel registro dei progetti (`aigentrica-mcp projects lang <nome> <it|en|none>`, o Sistema nel pannello). `--all` copre i progetti del registro e le cartelle con una voce di ambito local. Il pannello mostra lo stesso elenco in Sistema › Migrazione. Poi riavvia Claude Code in quei progetti.

### Se usavi Agentrica

Fino alla 0.22.0 AIgentrica si chiamava Agentrica e il pacchetto era `@agentrica/mcp`, che non riceve più aggiornamenti. Per passare al nuovo:

1. Lancia `npx -y @aigentrica/mcp@<versione> install`: registra `aigentrica` e toglie la vecchia registrazione `agentrica` dallo stesso ambito. Se è registrata anche in un altro ambito, ti dice il comando per toglierla.
2. Nei progetti creati con `init`, lancia [`aigentrica-mcp migrate`](#progetti-delle-versioni-precedenti), o togli a mano la voce `agentrica` da `.mcp.json`; nei subagent copiati `mcp__agentrica__` diventa `mcp__aigentrica__`.
3. Se avevi usato `install`, togli anche il vecchio pacchetto: `npm uninstall -g @agentrica/mcp`.

La configurazione viene copiata da `~/.agentrica` a `~/.aigentrica` al primo avvio del server; la vecchia cartella resta e puoi cancellarla. Id, nomi in codice, tool e prompt non cambiano.

### Disinstallare

```sh
aigentrica-mcp panel --no-icon
claude mcp remove aigentrica --scope user
npm uninstall -g @aigentrica/mcp
```

[tokensave](#tokensave), se l'hai installato, si toglie a parte. Il primo comando toglie l'icona del pannello, se l'hai creata, e sul Mac anche il permesso per le cartelle protette. Poi cancella la cartella `~/.aigentrica`, che contiene il lanciatore, le versioni installate, la [configurazione](#configurazione), il registro dei progetti e la [cronologia delle sessioni](#cronologia-delle-sessioni). Per i progetti delle versioni precedenti lancia prima `aigentrica-mcp migrate`, o togli le loro voci con `claude mcp remove aigentrica --scope local` (o `project`) nelle loro cartelle.

Se hai usato l'[installatore](#installatore), il terzo comando non serve. La sua copia di Node è dentro `~/.aigentrica` e se ne va con la cartella; restano da togliere, prima o dopo:

- il comando: `~/.local/bin/aigentrica-mcp` (su Windows `aigentrica-mcp.cmd` e `aigentrica-mcp` in `%USERPROFILE%\.local\bin`). Gli altri file della cartella, per esempio `claude`, non sono di AIgentrica;
- sul Mac, la riga in `~/.zprofile`: aprilo con `open -e ~/.zprofile` e cancella `export PATH="$PATH:$HOME/.local/bin" # AIgentrica`. Lasciala se usi `claude` da quella cartella;
- su Windows, `%USERPROFILE%\.local\bin` nel PATH del tuo utente (Impostazioni › cerca «variabili di ambiente»), con la stessa avvertenza.

Lo stesso catalogo si legge anche da codice, senza avviare il server: `import { loadCatalog } from "@aigentrica/mcp/catalog"` restituisce reparti e agenti (con i tipi `Department` e `Agent`) dagli `agents/` del pacchetto. È ciò che usa il sito di AIgentrica. Allo stesso modo `import { loadLessons, loadGlossary } from "@aigentrica/mcp/learn"` restituisce lezioni e glossario del percorso «Impara» del sito, in italiano o in inglese, dalla `learn/` del pacchetto.

## Versioni

Le novità di ogni versione, con la data, sono in [CHANGELOG.it.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.it.md). La 0.6.0 cambia il nome dei prompt (`aisa-02` diventa `aisa-02-software`); la 0.9.0 porta in inglese i nomi di tool, comandi e argomenti (tabella in [Uso](#uso)); dalla 0.10.0 `init` non copia i subagent senza `--subagents`; la 1.0.0 è la prima con il nuovo nome (fino alla 0.22.0 `@agentrica/mcp`, vedi [Se usavi Agentrica](#se-usavi-agentrica)); la 1.1.0 aggiunge la CLI di sola lettura ([Dal terminale](#dal-terminale)); 1.3.0 aggiunge `eval` ([Misurare un agente](#misurare-un-agente)); la 1.8.0 rifà il pannello ([Pannello locale](#pannello-locale)); la 1.7.0 aggiunge `init --for` ([Cartella d'appoggio](#cartella-dappoggio)); la 1.20.0 aggiunge `doctor`, `status` e `backup` ([Diagnostica e copia di sicurezza](#diagnostica-e-copia-di-sicurezza)); da 1.21.0 `init` chiede la lingua del progetto e scrive `--lang` in `.mcp.json`; la 2.13.0 installa una volta per computer con l'[aggiornamento automatico](#aggiornamento-automatico), e `init` scrive la lingua nel registro dei progetti invece che in `.mcp.json`; la 2.19.0 propone [tokensave](#tokensave) durante l'installazione.

## Licenza

MIT. AIgentrica è un server MCP con agenti IA organizzati in reparti, da usare nei tuoi progetti: gli agenti sono modelli di IA guidati da file di ruolo, non persone.
