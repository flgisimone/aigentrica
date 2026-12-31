# Progetti

Questa pagina serve a creare un progetto con il metodo di AIgentrica, o ad aggiungerlo a uno che esiste già, e spiega le regole che scrive nei tuoi file.

[English](../../en/reference/projects.md)

## Nuovo progetto

`init` crea un progetto con il metodo di lavoro di AIgentrica, pronto per Claude Code:

```sh
aigentrica-mcp init mio-progetto --name "Mio progetto" --lang it
```

Senza cartella usa quella corrente; senza `--name` il nome è quello della cartella. Scrive nella lingua del progetto: `init` la chiede (italiano o inglese) in un terminale; senza, come quando lo lancia Claude Code, serve `--lang it` o `--lang en`, se la lingua non è nei [valori comuni](#valori-e-regole-comuni), e la lingua del sistema non si usa mai in modo implicito. La lingua va nel registro dei progetti, dove `init` aggiunge la cartella (così server, agenti e pannello restano in quella), e in una riga di `AGENTS.md` che chiede al modello di rispondere in quella. Scrive:

- `AGENTS.md` e `CLAUDE.md` (regole per gli agenti: tokensave, scala Ponytail, efficienza, verifica, agenzie) e `CONVENTIONS.md` (codice, test, fasi, chiusura e rilascio), con le parti dello stack marcate «da compilare»;
- `plan/` con `README.md` (decisioni, glossario, fasi) e `00-base.md`, la fase F0 da cui si parte; `audit/` e `docs/`;
- `agents/`: i ruoli di questa versione, nelle due lingue (l'inglese nella cartella `en/` di ogni agenzia), che il modello carica dal server con `agent`;
- solo con `--subagents` (o se è acceso nei [valori comuni](#valori-e-regole-comuni)), `.claude/agents/`: un subagent di Claude Code per ruolo nella lingua scelta, con il nome del progetto, che come primo passo carica il suo agente dal server (così compare nel pannello). Senza il flag non si copiano: gli agenti si consultano dal server uno alla volta, e i subagent si avviano solo se li chiedi, per un audit in parallelo o con [«Agenti come subagent»](models-and-measurements.md#modelli-consigliati) accesa; con quella scelta accesa nelle impostazioni comuni, un progetto nuovo li riceve senza il flag;
- `.github/workflows/ci.yml` (`npm run verify` e `verify:e2e`, saltati finché F0 non li crea), `.gitignore`, `.nvmrc`, `.env.example`;
- `.claude/settings.json` con il [promemoria](#promemoria) a ogni richiesta, salvo `--no-reminder`, le [regole di conferma](#conferme) per push, merge, pubblicazioni e deploy, salvo `--no-confirm`, e il [check alla fine della risposta](#check-alla-fine-della-risposta), salvo `--no-stop-check`.

Se anche un solo file esiste già, `init` non scrive nulla e dice quali sono. Fuori da un repository git fa il primo commit su `main` e lascia attivo `develop`; dentro un repository non fa commit. Non scrive configurazione MCP né versioni di AIgentrica nel progetto: AIgentrica si registra una volta per il tuo utente con [`install`](installation.md#installazione), e `init` ti dice di lanciarlo se manca. Poi apri Claude Code nella cartella e chiedi di aprire la fase F0. Che cos'altro può scrivere in un progetto, e quando, è in [Dati e rete](privacy-and-network.md#cosa-fa-e-cosa-non-fa).

## Dal pannello

**Aggiungi progetto**, nel Workspace, fa lo stesso senza comandi da ricordare. Apre un passo alla volta, dice che cosa succede e quando il passo è fatto; se esci, al ritorno riprendi da lì.

| Da dove parti | Che cosa fa il pannello |
|---|---|
| Una cartella sul computer | la controlla e la aggiunge al registro. Non cambia nessun file |
| Un repository su GitHub | chiede a GitHub se è vuoto e ti dà il `git clone` da incollare nel terminale; quando la cartella compare, la aggiunge |
| Un progetto nuovo, solo sul computer | esegue `init` nella cartella che scegli, dopo la tua conferma |
| Un progetto nuovo, anche su GitHub | esegue `init`, poi invia il primo commit a un repository vuoto, prima `main` e poi `develop` |

**Prima dell'invio** vedi la cartella, il repository, se è pubblico o privato, l'autore del commit, le tue regole di lavoro e l'elenco dei file. Basta una conferma, che vale dieci minuti. Se GitHub non dice se il repository è privato, consideralo pubblico.

- **Solo un repository vuoto.** Se dentro c'è già qualcosa, il pannello si ferma e non tocca niente. Non usa mai `--force`.
- **Con il tuo git.** L'invio usa l'accesso a GitHub che hai già su questo computer. Il pannello non chiede password.
- **Se si ferma a metà**, dice che cosa è fatto, che cosa manca e il comando per rimediare; **Riprendi l'invio** va avanti da lì. I comandi da copiare ci sono sempre.
- **I controlli automatici di GitHub** partono con l'invio. Nei repository privati usano i tuoi minuti di Actions.
- **Il codice nel browser.** Dove il pannello ha il terminale, il controllo di un repository e la creazione di un progetto chiedono prima lo stesso codice di 6 cifre: [Dev Room](../dev-room.md#il-primo-terminale).

L'ultimo passo è facoltativo: collega [attività e rilievi su GitHub](github.md). Che cosa esce dal computer in ogni passo è in [Dati e rete](privacy-and-network.md#cosa-fa-e-cosa-non-fa).

## Valori e regole comuni

Le scelte che valgono per tutti i progetti nuovi si scrivono una volta, nel pannello: Workspace › Impostazioni comuni. Stanno in `~/.aigentrica/new-projects.json`, sul tuo computer; le scrive solo quella pagina, mai uno strumento MCP. `init` li usa così: prima l'opzione scritta nel comando, poi il valore comune, poi il predefinito, e dice quali ha usato.

- **Valori**: lingua del progetto, subagent, promemoria e controllo a fine risposta. Per scegliere il contrario una volta sola ci sono `--subagents` e `--no-subagents`, `--reminder` e `--no-reminder`, `--stop-check` e `--no-stop-check`. Le conferme non si salvano: si tolgono solo con `--no-confirm`, un progetto alla volta.
- **Regole**: un testo tuo (stack preferito, convenzioni, divieti), copiato in fondo ad `AGENTS.md` di ogni progetto nuovo. Cambiarlo non tocca i progetti esistenti. Finisce in git: non scriverci password, token o dati personali.
- `--no-common` crea il progetto senza valori né regole comuni. Se il file non è valido `init` si ferma prima di scrivere e lo dice.

## Promemoria

Le istruzioni del server arrivano al modello una volta, all'avvio della sessione. Perché a ogni richiesta nuova si ricordi di caricare un agente, `init` (anche con `--existing`) scrive `.claude/settings.json` con un hook `UserPromptSubmit` di Claude Code: a ogni richiesta stampa una riga, che Claude Code aggiunge al contesto (una quarantina di token). Il comando usa `node`, che c'è già perché avvia il server, ed è lo stesso su Mac, Windows e Linux. Non manda niente fuori dal computer.

- `--no-reminder` lascia fuori l'hook (con anche `--no-confirm` il file non si scrive); per toglierlo dopo, cancella l'hook da `.claude/settings.json`.
- Se `.claude/settings.json` esiste già, `init --existing` non aggiunge l'hook (aggiunge solo le [regole di conferma](#conferme)) e lo dice. Con [`add`](installation.md#installazione) o `install`, senza `init`, il promemoria non c'è. In entrambi i casi lo aggiunge `reminder`, dalla cartella del progetto:

```sh
aigentrica-mcp reminder [cartella del progetto]
```

  Crea `.claude/settings.json` se manca; se c'è, aggiunge l'hook a `hooks.UserPromptSubmit` e lascia com'è tutto il resto, rientro e fine riga compresi. Se il promemoria c'è già (in italiano o in inglese) non lo ripete; se il file non è un JSON nella forma di Claude Code non lo tocca e lo dice. La lingua è quella del server (`--lang`). A mano, la parte `hooks` è questa (la riga in inglese è nella versione inglese di questa pagina):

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

Con il [pannello](../local-panel.md) aperto, se un file di `plan/` cambia dopo l'avvio del server e nella sessione non è stato caricato nessun agente, il pannello lo dice fra gli avvisi; l'avviso sparisce al primo agente caricato.

## Conferme

Le regole dicono che push, merge, pubblicazioni e deploy aspettano il sì dell'utente. `init` lo scrive anche dove il modello non può dimenticarlo: regole `permissions.ask` di Claude Code in `.claude/settings.json`, così Claude Code ti chiede conferma prima di lanciare questi comandi, anche quando una regola `allow` più larga li copre:

```json
{
  "permissions": {
    "ask": ["Bash(git push:*)", "Bash(git merge:*)", "Bash(gh pr merge:*)", "Bash(npm publish:*)", "Bash(vercel:*)"]
  }
}
```

- `--no-confirm` le lascia fuori; per toglierle dopo, cancellale da `permissions.ask`.
- Con `--existing` e un `.claude/settings.json` già presente, `init` aggiunge solo le regole mancanti in fondo a `permissions.ask` e lascia il resto com'è, rientri e fine riga compresi; se il file non è JSON nella forma di Claude Code, non lo tocca e lo dice.
- Anche regole `permissions.deny`, unite allo stesso modo: Claude Code non legge né modifica `~/.aigentrica/` (indirizzo, token, risposte e registro del pannello) e non esegue gli strumenti del portachiavi (`security find-generic-password`, `dump-keychain`, `add-`/`delete-generic-password`, `security -i`; `secret-tool lookup`, `store`, `clear` su Linux), così la sessione non raggiunge il [token di scrittura](github.md#scritture-approvate-su-github). Confrontano il testo di un comando, non uno script che apre i file da sé: il confine è il dialogo del portachiavi su macOS.
- Sono regole di Claude Code: gli altri client non le leggono, e una modalità che salta le richieste di permesso può saltare anche queste.

## Check alla fine della risposta

Le regole chiedono di lanciare [`check`](plan-format.md#controllo-del-formato) dopo aver scritto in `plan/` o `audit/`; il modello può dimenticarlo. `init` scrive anche un hook `Stop` di Claude Code in `.claude/settings.json`, che lancia `check --hook` ogni volta che una risposta sta per chiudersi:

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
- Non chiama modelli e non manda nulla: esegue `aigentrica-mcp`, installato da [`install`](installation.md#installazione), che esegue la versione in uso, senza versioni nelle impostazioni del progetto. Un guasto (cartella o input illeggibili) non blocca mai la risposta.
- `--no-stop-check` lo lascia fuori; per toglierlo dopo, cancellalo da `hooks.Stop`. Con `--existing` o `--for` e un `.claude/settings.json` già presente, `init` lo aggiunge a `hooks.Stop` tenendo i tuoi hook e il resto del file; non lo ripete se c'è già, a qualsiasi versione.
- Claude Code segna la risposta bloccata con l'avviso «stop hook problem»: è il blocco che funziona, non un guasto.
- È un hook di Claude Code: gli altri client non lo eseguono.

## Progetto già avviato

In un progetto che esiste già (per esempio installato con [`add`](installation.md#installazione)) `init --existing` aggiunge le regole di AIgentrica senza toccare i tuoi file:

```sh
aigentrica-mcp init --existing
```

Scrive solo i file che mancano e salta quelli presenti, con l'elenco nell'output: un tuo `AGENTS.md` o `CLAUDE.md` resta com'è (se hai già `CLAUDE.md`, aggiungi una riga `@AGENTS.md`). Non fa commit e non copia la base tecnica di un progetto nuovo: niente F0 «base tecnica», CI, `.nvmrc` ed `.env.example`. Il `plan/README.md` parte senza fasi: chiedi a Claude «Crea le fasi del progetto dal codice esistente». Anche senza `init --existing` le istruzioni del server descrivono il formato di `plan/` e, se il piano manca, Claude propone di crearlo.

**Sessioni per fase.** Pianificare è una sessione a sé: Claude scrive solo `plan/` (fasi con backlog e criteri), te lo fa confermare e propone `/clear` senza cominciare a sviluppare. Poi una fase per sessione, ciascuna in una sessione nuova, e alla chiusura di nuovo `/clear`. La regola sta nelle istruzioni del server e in `AGENTS.md` e `CONVENTIONS.md` di `init`.

## Cartella d'appoggio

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

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
