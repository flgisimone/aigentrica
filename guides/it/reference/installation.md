# Installazione

Questa pagina serve a installare, aggiornare e togliere AIgentrica, con o senza terminale.

[English](../../en/reference/installation.md)

**Senza terminale**, su Mac e Windows, si scarica un file da [aigentrica.it](https://aigentrica.it/it/scarica) e si preme «Installa» in una pagina del browser ([installatore](#installatore)). I comandi qui sotto sono per chi preferisce il terminale, e per Linux.

Serve Node 22 o successivo, con npm. L'[aggiornamento automatico](#aggiornamento-automatico) ha bisogno di Node 24.15 o successivo (npm 11.12, che sa verificare la provenance di una versione): con Node 22 aggiorni a mano. I comandi sono gli stessi su Mac, Windows (PowerShell o cmd) e Linux.

## Una volta per computer

È il modo consigliato per Claude Code:

```sh
npx -y @aigentrica/mcp@2.31.0 install
```

Riavvia Claude Code una volta e controlla con `claude mcp list`. Da quel momento ogni progetto che apri ha AIgentrica, che [si aggiorna da sola](#aggiornamento-automatico).

`install` fa quattro cose:

1. installa il pacchetto con `npm install -g`, che aggiunge al terminale il comando `aigentrica-mcp`;
2. mette un piccolo programma di avvio, il lanciatore, in `~/.aigentrica/launcher/`;
3. scarica una prima versione verificata in `~/.aigentrica/versions/`;
4. registra il lanciatore in Claude Code per il tuo utente (ambito `user`). Nei tuoi progetti non scrive niente.

Alla fine chiede se usare il [pannello](../local-panel.md): con un sì crea l'icona e apre la pagina. Senza un terminale interattivo il pannello resta acceso e i comandi vengono stampati.

Se mancano Node 22, npm o il comando `claude`, lo dice e stampa i comandi da lanciare a mano. Dopo l'installazione i comandi di queste pagine si scrivono `aigentrica-mcp <comando>` ed eseguono la versione in uso.

**Lanciarlo di nuovo** non fa danni: una registrazione già giusta resta com'è, una da sostituire conserva opzioni e variabili. Se trova una versione più vecchia installa subito la sua, con gli stessi controlli dell'aggiornamento automatico; se non ci riesce, resta in uso la vecchia e dice perché.

**Opzioni.** Quelle del server (`--lang`, `--agents`, `--no-panel`, `--no-history`, `--no-update-check`, `--no-auto-update`) si scrivono in fondo a `install`. `--drop <nome>`, per esempio `--drop no-panel`, ne toglie una e tiene le altre. `--tokensave` e `--no-tokensave` riguardano solo l'installazione di [tokensave](#tokensave).

## Installazione per Codex CLI

Con Codex CLI nel PATH, esegui `aigentrica-mcp install --client codex` da una versione che include questa opzione. Dal clone con le dipendenze installate e Node 26, esegui:

```sh
node packages/mcp/src/server.ts install --client codex
```

Il comando installa la versione corrispondente del server pubblicata su npm in `~/.local/share/aigentrica-codex/<version>` e la registra nel profilo Codex corrente. Lascia intatto Claude Code. Puoi aggiungere `--lang it` o `--agents aisa`. Per impostazione predefinita pannello, cronologia e aggiornamenti sono disattivati. Scegli queste opzioni alla registrazione:

- `--panel` apre il pannello locale al primo uso. Prova `ask_user` per una decisione, `ask_user_design` per rivedere una schermata e `open_panel` per riaprire la pagina. Se scade il tempo, la decisione resta aperta. Se Codex interrompe troppo presto l’attesa, imposta `tool_timeout_sec = 1800` sotto `[mcp_servers.aigentrica]` nel file `config.toml` del profilo Codex e riavvia Codex.
- Aggiungi `--use-history` a `--panel` per consentire il salvataggio locale di attività, report e risposte secondo le impostazioni della cronologia di AIgentrica. Senza questa opzione le domande funzionano e i report non vengono salvati.
- `--use-launcher` usa un launcher AIgentrica già presente al posto della copia isolata. La versione e le regole di aggiornamento sono condivise con gli altri client che usano quel launcher. Verifica che la versione attiva supporti Codex. Se manca il launcher, il comando si ferma. Usa `--no-auto-update` per i soli avvisi o `--no-update-check` per disattivare sia il controllo sia gli aggiornamenti per questa registrazione. Gli altri client possono comunque aggiornare la versione condivisa.

Apri una nuova sessione di Codex e controlla `/mcp`. Ripetendo lo stesso comando conservi la registrazione. Se la voce è diversa, controllala con `codex mcp get aigentrica`. Salva le eventuali personalizzazioni prima di rimuoverla con `codex mcp remove aigentrica`. I file restano sul disco. Per cambiare versione o opzioni, ripeti la registrazione dopo la rimozione.

## Per il team

Ognuno lancia `install` una volta sul suo computer. Nel repository del progetto va solo ciò che è del progetto: `AGENTS.md`, `plan/` e, se li vuoi, `audit/` e `.claude/settings.json` con [promemoria](projects.md#promemoria) e [check alla fine della risposta](projects.md#check-alla-fine-della-risposta), che chiamano `aigentrica-mcp` senza versione.

## Senza installare nulla

Per Claude Code, senza aggiornamento automatico:

```sh
npx -y @aigentrica/mcp@2.31.0 add
```

Registra il server avviato con npx (su Windows `cmd /c npx`), che al primo avvio scarica il pacchetto nella sua cache, con ambito `user`. La versione resta quella indicata: il server ti dice solo quando ne esce una nuova.

## A mano in Claude Code

Senza `install` né `add` e senza aggiornamento automatico:

```sh
claude mcp add --scope user aigentrica -- npx -y @aigentrica/mcp@2.31.0
```

Su Windows: `claude mcp add --scope user aigentrica -- cmd /c npx -y @aigentrica/mcp@2.31.0`.

## Codex CLI

Per provare il catalogo degli agenti su Linux o macOS servono Codex CLI e Node 22 o successivo. Esegui prima `codex mcp get aigentrica`. Se trovi già un server, conserva le sue impostazioni e salta la registrazione. Altrimenti, questi comandi installano una copia separata e la registrano per tutti i progetti del tuo profilo Codex.

```sh
npm install --prefix "$HOME/.local/share/aigentrica-codex" @aigentrica/mcp@2.31.0
codex mcp add aigentrica -- "$HOME/.local/share/aigentrica-codex/node_modules/.bin/aigentrica-mcp" --no-panel --no-history --no-update-check --no-auto-update
codex mcp get aigentrica
```

Controlla che il trasporto sia `stdio`. Apri una nuova sessione di Codex e prova queste richieste in ordine. Se Codex chiede conferma, autorizza le due chiamate.

1. «Usa `list_agents` di AIgentrica per trovare il direttore del reparto software». Cerca `AISA-01`.
2. «Chiama `agent` di AIgentrica con id `aisa-01` e riassumi il ruolo». Cerca SIRIUS.

Questa configurazione lascia disattivati il pannello, la cronologia delle sessioni, il controllo degli aggiornamenti e gli aggiornamenti automatici. Salta gli hook di Claude Code. Per scollegare il server che hai aggiunto, esegui `codex mcp remove aigentrica`. Il pacchetto resta sul disco.

## Altri client MCP

Aggiungi il server alla configurazione del client, di solito un file JSON come questo:

```json
{
  "mcpServers": {
    "aigentrica": {
      "command": "npx",
      "args": ["-y", "@aigentrica/mcp@2.31.0"]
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
      "args": ["/c", "npx", "-y", "@aigentrica/mcp@2.31.0"]
    }
  }
}
```

## Permessi minimi

È una scelta per chi vuole limitare al massimo il server. Non usa il lanciatore, quindi si aggiorna a mano. Installa il pacchetto in una cartella sua e avvialo con il permission model di Node: il server può solo leggere quella cartella, e Node blocca scritture su file, connessioni di rete e processi figli. Il server non ne ha bisogno, quindi funziona uguale; i permessi limitano i danni di un eventuale difetto futuro.

Con questi permessi il controllo della versione non parte: aggiungi `--no-update-check` in fondo al comando. Il [pannello](../local-panel.md) con questi permessi non parte. Il tool `check` non legge `plan/` e `audit/` e lo dice, invece di rispondere «nessun problema di formato»: per usarlo aggiungi un altro `--allow-fs-read` con la cartella del progetto.

```sh
npm install -g --ignore-scripts @aigentrica/mcp@2.31.0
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

## Provenienza del pacchetto

Il pacchetto è pubblicato dalla CI del repository con provenance: su npm si vede da quale commit è stato costruito, e `npm audit signatures` nel tuo progetto ne verifica la firma.

## Da un clone

Per lavorare su AIgentrica: `npm ci` nella root del repository, poi al posto del comando npx `node --permission --allow-fs-read=/percorso/di/aigentrica /percorso/di/aigentrica/packages/mcp/src/server.ts` (Node 26, come in `.nvmrc`).

## Installatore

È per chi non usa il terminale. Serve [Claude Code](https://claude.com/product/claude-code), nell'app, in VS Code o nel terminale; funziona su macOS 13.5 o più recente e su Windows 10 1809 a 64 bit o più recente. I due file, le istruzioni per aprirli e la loro impronta SHA-256 sono su [aigentrica.it/it/scarica](https://aigentrica.it/it/scarica); stanno nella [pagina della versione](https://github.com/flgisimone/aigentrica/releases) su GitHub, che dopo la pubblicazione non si può più modificare. Non sono firmati con un certificato a pagamento, quindi il sistema avvisa prima di aprirli.

- **Che cosa fa.** Dice che cosa scarica e aspetta il tuo sì. Se manca un Node adatto (22 o successivo, con npm 11.12 o successivo) ne mette una copia in `~/.aigentrica/node`, usata solo da AIgentrica: il tuo Node, se c'è, resta com'è. Poi apre una pagina su `127.0.0.1` dove premi «Installa». Non chiede la password di amministratore e si può riaprire: riprende da dove si era fermato.
- **Che cosa scrive.** Lanciatore e versione verificata in `~/.aigentrica/`, come `install`; la registrazione in Claude Code; il comando `aigentrica-mcp` in `~/.local/bin`, se non ne hai già uno; l'icona del pannello, se non togli la spunta a «Usa il pannello». Se `~/.local/bin` non è nel PATH e lasci la casella spuntata, sul Mac aggiunge una riga in fondo a `~/.zprofile`, su Windows aggiunge la cartella al PATH del tuo utente.
- **La copia di Node** non si aggiorna da sola. Quando ha problemi di sicurezza noti, `doctor` e Sistema nel pannello lo dicono: scarica di nuovo l'installatore e aprilo, sostituisce solo quella copia. Per un Node installato da te dicono quale versione serve.
- **Se Windows lo blocca senza «Esegui»** è Smart App Control, che non fa eccezioni per un singolo file. Lascialo acceso: installa Node LTS da [nodejs.org](https://nodejs.org), che è firmato, poi lancia il comando `npx` di [Una volta per computer](#una-volta-per-computer).
- **Per toglierlo**, vedi [Disinstallare](#disinstallare).

## tokensave

[tokensave](https://github.com/tokensave-dev/tokensave-cli) è un programma gratuito (licenza MIT) di altri autori, facoltativo: AIgentrica funziona anche senza. Indicizza il codice sul tuo computer, così Claude ne legge solo le parti che servono e consuma meno token. `install`, dopo aver registrato AIgentrica, lo propone: mostra i comandi esatti e che cosa cambia, e parte solo se rispondi sì. Invio vale no.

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

## Aggiornamento automatico

Installata con [`install`](#installazione), AIgentrica si aggiorna da sola. È acceso di predefinito; lo spegni nel pannello (Sistema › Aggiornamento automatico), con `"autoUpdate": false` nella [configurazione](configuration.md#configurazione) o con `--no-auto-update` nel comando del server.

- **Quando.** Il lanciatore controlla il registro npm quando parte una sessione e poi ogni 6 ore, un controllo per tutto il computer. Prende una versione nuova solo almeno 24 ore dopo la sua pubblicazione (`updateWaitHours`, da 24 a 720), così un rilascio sbagliato può essere ritirato prima; non torna mai a una versione più vecchia.
- **Che cosa controlla.** Scarica con npm in una cartella sua, fuori dai tuoi progetti, e usa la versione solo se le firme del registro sono valide e la sua provenance dice che l'ha costruita il workflow di rilascio di AIgentrica dal tag di questo repository; tutte le sue dipendenze sono dentro il pacchetto verificato. Non scarica mai come root. Una versione che non passa un controllo non viene mai eseguita, e pannello e `doctor` dicono perché.
- **Quando cambia.** Prepara la versione nuova accanto a quella in uso e passa alla nuova solo quando non c'è una chiamata in corso, così una chiamata finisce sempre sulla versione con cui è partita. Se la versione nuova non parte, o si ferma nel suo primo minuto, resta in uso la precedente e il pannello lo dice; una versione solo lenta a partire viene riprovata, fino a tre volte. Tiene in `~/.aigentrica/versions/` la versione in uso e la precedente.
- **Che cosa vedi.** Gli strumenti nuovi compaiono senza riavviare Claude Code né riconnettere AIgentrica. Prompt e istruzioni del server cambiano alla sessione successiva: Claude Code li legge solo quando si collega. Il pannello passa alla versione nuova con «Riavvia con la vX.Y.Z», tenendo il suo indirizzo.
- **Aggiorna ora.** Il pulsante in Sistema › Aggiornamento automatico controlla subito e salta l'attesa dopo la pubblicazione, mai i controlli. Mostra ogni passo, poi riavvia il pannello; con terminali aperti o modifiche non salvate decidi tu quando. Se il terminale del pannello è disponibile, chiede prima il codice di 6 cifre che abbina il browser. In un terminale, `aigentrica-mcp update` fa lo stesso senza riavviare il pannello. Funzionano anche con l'automatico spento.
- **Dove guardare.** Sistema › Aggiornamento automatico nel pannello, e `aigentrica-mcp doctor`, mostrano la versione in uso con il suo commit, l'ultimo controllo, l'ultimo aggiornamento e l'ultimo errore; gli eventi del lanciatore sono in `~/.aigentrica/launcher.log`.
- **Con Node 22.** Il suo npm non sa verificare la provenance, quindi AIgentrica non si aggiorna da sola: `install` lo dice e registra il server della cartella globale di npm. Per aggiornare, lancia `npx -y @aigentrica/mcp@latest install` e riavvia il client. Con Node 24.15 o successivo lo stesso comando accende l'aggiornamento automatico.

Con l'automatico spento, o con `add`, un clone o la registrazione con i [permessi minimi](#permessi-minimi), il server ti dice solo quando esce una versione nuova, una volta per sessione, nella risposta di un tool e nel pannello, con il comando giusto per come l'hai installato.

## Progetti delle versioni precedenti

Fino alla 2.12 `init`, `add --project` e `add --local` scrivevano AIgentrica in ogni progetto: `.mcp.json` con una versione fissata, una voce di ambito local in `~/.claude.json`, uno Stop hook con `npx` e una versione. Claude Code usa la registrazione più vicina al progetto, quindi quei progetti restano alla loro versione vecchia. `aigentrica-mcp doctor` li trova; `migrate` li toglie dopo averti mostrato ogni file che cambia e averti chiesto conferma:

```sh
aigentrica-mcp migrate [cartella del progetto]
aigentrica-mcp migrate --all
```

I file tracciati da git (per esempio un `.mcp.json` condiviso) cambiano solo con una seconda conferma, o con `--tracked`; il `--lang` del progetto passa nel registro dei progetti (`aigentrica-mcp projects lang <nome> <it|en|common>`, o Sistema nel pannello). `--all` copre i progetti del registro e le cartelle con una voce di ambito local. Il pannello mostra lo stesso elenco in Sistema › Migrazione. Poi riavvia Claude Code in quei progetti.

## Se usavi Agentrica

Fino alla 0.22.0 AIgentrica si chiamava Agentrica e il pacchetto era `@agentrica/mcp`, che non riceve più aggiornamenti. Per passare al nuovo:

1. Lancia `npx -y @aigentrica/mcp@<versione> install`: registra `aigentrica`. Poi togli la vecchia registrazione, in ogni ambito in cui c'è: `claude mcp remove agentrica --scope user`.
2. Nei progetti creati con `init`, togli la voce `agentrica` da `.mcp.json`; nei subagent copiati `mcp__agentrica__` diventa `mcp__aigentrica__`.
3. Se avevi usato `install`, togli anche il vecchio pacchetto: `npm uninstall -g @agentrica/mcp`.

Per tenere la configurazione, copia `~/.agentrica/config.json` in `~/.aigentrica/config.json` prima del primo avvio. Fino alla 2.28.0 la copiava il server, e `install` toglieva la vecchia registrazione. Id, nomi in codice, tool e prompt non cambiano.

## Disinstallare

```sh
aigentrica-mcp panel --no-icon
claude mcp remove aigentrica --scope user
npm uninstall -g @aigentrica/mcp
```

[tokensave](#tokensave), se l'hai installato, si toglie a parte. Il primo comando toglie l'icona del pannello, se l'hai creata, e sul Mac anche il permesso per le cartelle protette. Poi cancella la cartella `~/.aigentrica`, che contiene il lanciatore, le versioni installate, la [configurazione](configuration.md#configurazione), il registro dei progetti e la [cronologia delle sessioni](privacy-and-network.md#cronologia-delle-sessioni). Per i progetti delle versioni precedenti lancia prima `aigentrica-mcp migrate`, o togli le loro voci con `claude mcp remove aigentrica --scope local` (o `project`) nelle loro cartelle.

Se hai usato l'[installatore](#installatore), il terzo comando non serve. La sua copia di Node è dentro `~/.aigentrica` e se ne va con la cartella; restano da togliere, prima o dopo:

- il comando: `~/.local/bin/aigentrica-mcp` (su Windows `aigentrica-mcp.cmd` e `aigentrica-mcp` in `%USERPROFILE%\.local\bin`). Gli altri file della cartella, per esempio `claude`, non sono di AIgentrica;
- sul Mac, la riga in `~/.zprofile`: aprilo con `open -e ~/.zprofile` e cancella `export PATH="$PATH:$HOME/.local/bin" # AIgentrica`. Lasciala se usi `claude` da quella cartella;
- su Windows, `%USERPROFILE%\.local\bin` nel PATH del tuo utente (Impostazioni › cerca «variabili di ambiente»), con la stessa avvertenza.

## Versioni

Le novità di ogni versione, con la data, sono in [CHANGELOG.it.md](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.it.md).

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
