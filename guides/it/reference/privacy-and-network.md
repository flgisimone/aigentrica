# Dati e rete

Questa pagina dice, comando per comando, che cosa resta sul tuo computer, che cosa esce e verso chi.

[English](../../en/reference/privacy-and-network.md)

## Cosa fa e cosa non fa

AIgentrica gira sul tuo computer. Non ha un servizio remoto, non ha telemetria e non invia niente ad AIgentrica.

**Che cosa legge e scrive.** Come contenuto legge solo i file di `agents/` inclusi nel pacchetto: il testo che arriva al modello è quello, e puoi leggerlo prima di usarlo. Scrive in `~/.aigentrica/`: la [configurazione](configuration.md), la [cronologia delle sessioni](#cronologia-delle-sessioni) e i [file del pannello](#il-processo-del-pannello). Nei tuoi progetti scrivono solo i comandi che lanci tu (`init`, `reminder`, `migrate`), i subagent che aggiungi dal pannello, lo Studio Design, in `design/`, «Aggiorna plan/», che porta i commit del tuo remoto, e «Aggiungi progetto», che crea i file di un progetto nuovo dopo la tua conferma.

**Che cosa non fa.** Non esegue niente nel tuo progetto: dà istruzioni al modello, e quello che il modello fa dipende dal client e dai permessi che gli concedi.

**Quando si collega a internet.** In tre casi:

1. **Per aggiornarsi.** Al più ogni 6 ore, o quando lo chiedi con «Aggiorna ora», chiede al registro npm se c'è una versione nuova e, se c'è, la scarica e ne controlla le firme con le chiavi pubbliche di Sigstore, il servizio pubblico di firma della OpenSSF. npm e Sigstore vedono indirizzo IP, programma e ora, mai i tuoi progetti. Con l'[aggiornamento automatico](installation.md#aggiornamento-automatico) spento resta solo la domanda sulla versione; `--no-update-check` toglie anche quella.
2. **Per leggere lo stato da GitHub**, solo se registri un progetto con [`projects github`](github.md) e salvi un tuo token. GitHub vede il tuo indirizzo IP, l'account del token e quando avvengono le letture. Autori, assegnatari e commenti non si leggono. Con un secondo token il pannello può anche [scrivere ciò che approvi](github.md#scritture-approvate-su-github).
3. **Per aggiungere un progetto che sta, o starà, su GitHub**, solo da «Aggiungi progetto» nel pannello. Con `git ls-remote` chiede a GitHub se il repository che hai indicato è vuoto. Per un progetto nuovo chiede anche ad `api.github.com`, senza token, se il repository è pubblico, e dopo la tua conferma invia i file di partenza con `git push`. git usa l'accesso a GitHub che hai già sul computer: GitHub vede il tuo indirizzo IP, il nome del repository e quell'account. La richiesta senza token non porta l'account.

Fanno eccezione i comandi che scaricano perché lo chiedi tu, come `install`, l'anteprima dello Studio Design, che carica stili e caratteri nel browser, e «Aggiorna plan/», un `git pull` che confermi nel pannello: sono nella [tabella](#cosa-resta-sul-computer).

**Dove vanno i dati che legge il modello.** Il testo dell'agente, il compito e i file del progetto vanno al fornitore del modello attraverso il tuo client, secondo le sue condizioni. AIgentrica non li riceve. Nel compito non inserire dati personali, segreti o dati di clienti che non servono.

**Limiti.** Gli agenti sono IA: le loro conclusioni sono proposte da verificare. Quelli di privacy e sicurezza non sostituiscono un responsabile della protezione dei dati (DPO), un avvocato o un responsabile della sicurezza, e i loro rilievi non certificano la conformità.

## Cosa fa il server e cosa fa il modello

Il server non chiama modelli, non usa chiavi API e non paga inferenza. Compone i testi degli agenti dal catalogo, tiene lo stato della sessione (agenti in uso, resoconti, domande del pannello) e fa i controlli che non hanno bisogno di un modello. Il ragionamento, cioè leggere il progetto, decidere e scrivere, resta al tuo client e al modello che usi, con il tuo abbonamento o la tua chiave. Un'integrazione facoltativa entra solo se non costa niente e non diventa una dipendenza obbligatoria.

Nei termini di «agente = modello + harness», AIgentrica non è un harness: il ciclo di ragionamento, azione e osservazione, gli strumenti, la sandbox, i permessi e la compattazione del contesto sono del client (Claude Code). AIgentrica è lo strato di metodo e governance sopra quell'harness: i ruoli, l'ordine in cui lavorano, il piano con le fasi, i controlli senza modelli e le conferme che dà l'utente. Dove il client lo permette, le conferme non sono solo testo: `init` scrive [regole di conferma](projects.md#conferme) che Claude Code fa rispettare.

Per sapere quanto è lungo il testo di un agente, conta i byte che il server restituisce: `aigentrica-mcp agent AISA-02 | wc -c`. Divisi per quattro danno una stima approssimativa dei token.

## Cosa resta sul computer

Per ogni tool, comando e pagina, se resta sul tuo computer o cosa esce, verso chi e quando. Il testo che il modello legge e scrive va comunque al fornitore del modello attraverso il tuo client (vedi [sopra](#cosa-fa-e-cosa-non-fa)).

| Tool, comando o pagina | Cosa esce dal computer, e quando |
|---|---|
| `list_agents`, `agent`, `library` e i prompt degli agenti | niente: leggono `agents/` del pacchetto |
| `check`, tool e comando | niente: leggono `plan/` e `audit/` della cartella del progetto; per un progetto registrato con `projects github`, richieste di sola lettura a `api.github.com` con il tuo token per il suo stato (milestone, issue, etichette, dipendenze, ultima esecuzione di Actions) |
| `eval`, tool e comando | niente: copiano un caso di prova del pacchetto in una cartella temporanea e scrivono il risultato in `~/.aigentrica/eval/` |
| `report`, `ask_user`, `open_panel` e il [pannello](../local-panel.md) | niente: una pagina su `127.0.0.1`, una per tutti i progetti, che legge `plan/`, `audit/`, `git status` e i conteggi di token di Claude Code dei progetti che hai registrato e, nella Dev Room, [la conversazione e i file del progetto](#la-conversazione-e-i-file-nella-dev-room); chiamate, resoconti, domande e risposte vanno anche nella [cronologia delle sessioni](#cronologia-delle-sessioni) in `~/.aigentrica/history/`; domande e risposte passano da file in `~/.aigentrica/questions/`; per un progetto registrato con `projects github`, Piano, Roadmap, Backlog e Kanban leggono il suo stato da `api.github.com`, ogni 5 minuti o con «Aggiorna da GitHub»; le scritture che approvi nella sua pagina vanno al repository con attività e rilievi su `api.github.com` ([Scritture approvate su GitHub](github.md#scritture-approvate-su-github)); senza portachiavi, «Aggiorna plan/» esegue `git pull --ff-only` nella cartella dello stato dopo la tua conferma: git contatta il remoto di quella cartella con le tue credenziali; «Aggiungi progetto», per un repository su GitHub, esegue `git ls-remote` su `github.com` con le tue credenziali e, per un progetto nuovo, manda ad `api.github.com` una richiesta senza token per sapere se il repository è pubblico e, dopo la tua conferma, il `git push` dei file di partenza, solo in un repository vuoto; la [Dev Room](../dev-room.md) chiede alla porta della tua app, su questo computer, se risponde |
| `design` (con il pannello) | niente: scrive `design/<progetto>/` della cartella del progetto (brief, HTML delle schermate, `design.json`), e `ask_user_design` chiede le tue approvazioni nel pannello. Stitch è un server MCP del tuo client: AIgentrica non lo chiama mai. Nel pannello l'anteprima di una schermata carica la CDN di Tailwind e Google Fonts, che le schermate di Stitch usano (vedi [Design Studio](../design-studio.md)) |
| `history` | niente: mostra o cancella la [cronologia delle sessioni](#cronologia-delle-sessioni) |
| `projects` | niente: elenca, aggiunge o toglie progetti in `~/.aigentrica/projects.json`, il registro che il [pannello](../local-panel.md#più-progetti) legge; `projects github` vi scrive i nomi dei repository di GitHub, uno o due; `projects agents` e `projects panel`, e `projects subagents`, scrivono le [impostazioni di un progetto](configuration.md#impostazioni-di-un-progetto) in `~/.aigentrica/project-settings.json` |
| `token` | `token set` verifica i permessi del token con poche richieste di lettura a `api.github.com` sui repository del registro a cui il token serve (`token set github.write`: Metadata e Issues, solo sul repository con attività e rilievi); i token restano nel portachiavi del sistema (macOS, Linux), mai in un file o in una variabile d'ambiente; `token status` e `token remove` non inviano niente |
| `doctor`, `status` | niente: leggono l'installazione, `~/.aigentrica/`, `plan/` e `audit/`; `doctor` fa anche il controllo della versione qui sotto, salvo `--no-update-check` (col lanciatore non chiede niente: legge quello che il lanciatore ha visto); per un progetto registrato con `projects github` e con il token salvato, poche richieste di sola lettura a `api.github.com` con il tuo token sui suoi repository (se lo stato è privato, permessi del token, nomi delle etichette, titoli delle milestone aperte); non scrive e non conserva niente |
| `backup` | niente: copia `~/.aigentrica/` in una cartella del tuo computer, o la riporta con `--restore` |
| `/mcp__aigentrica__configure` | niente: scrive solo `~/.aigentrica/config.json` |
| `/mcp__aigentrica__coordinate` | per un progetto con GitHub collegato legge lo stato dall'API di GitHub, come `check`; altrimenti niente. Non scrive file nel progetto |
| [aggiornamento automatico](installation.md#aggiornamento-automatico) | al più ogni 6 ore, o quando lo chiedi con «Aggiorna ora», una richiesta senza dati a `registry.npmjs.org`; per una versione nuova il suo scaricamento con npm (senza token né dati tuoi) e le chiavi pubbliche di Sigstore da `tuf-repo-cdn.sigstore.dev` per controllarne le firme; tutti e due vedono indirizzo IP, programma e ora. Spento (`autoUpdate` false, `--no-auto-update`, o senza lanciatore): solo la richiesta che dice se c'è una versione nuova. `--no-update-check` spegne tutte e due |
| `init`, `reminder` e il [promemoria](projects.md#promemoria) che scrivono | niente: scrive i file del progetto; l'hook stampa una riga in locale |
| [installatore](installation.md#installatore) | dopo il tuo sì scarica Node da `nodejs.org`, solo se manca, e il pacchetto da `registry.npmjs.org`; poi la prima versione verificata, come `install`, con le chiavi pubbliche di Sigstore. I tre servizi vedono il tuo indirizzo IP. La pagina è solo sul tuo computer, su `127.0.0.1` |
| `add`, `install`, `update` | `install` scarica il pacchetto da npm (`npm install -g`) e la sua prima versione verificata come fa l'aggiornamento automatico; `update` controlla e scarica subito; poi `install` e `add` registrano il server con `claude mcp add`. Se accetti [tokensave](installation.md#tokensave), `install` lo fa scaricare a Homebrew o Scoop |
| `migrate` | niente: cambia i file di un progetto e `~/.claude.json` (con `claude mcp remove`) dopo la tua conferma |
| [tokensave](installation.md#tokensave), solo se lo installi | è un programma di altri autori, non fa parte di AIgentrica: con il contatore spento contatta comunque `api.github.com` e, con `tokensave status`, il servizio del contatore, che vedono il tuo indirizzo IP; ciò che Claude legge con tokensave va al fornitore del modello |

Senza GitHub configurato e con `--no-update-check` da AIgentrica non esce niente, tranne nelle [eccezioni](#cosa-fa-e-cosa-non-fa) che avvii tu. Non vale per tokensave, che ha connessioni sue.

## Cronologia delle sessioni

Le chiamate agli agenti (con il compito intero), i resoconti, le domande di `ask_user` e le tue risposte (con la nota) restano sul tuo computer dopo la chiusura del client, così il pannello mostra le sessioni precedenti del progetto in Attività. È accesa di predefinito; lo dicono il pannello, `install`, `panel --off` e `status`.

- **Dove.** In `~/.aigentrica/history/<progetto>/` (su Windows `C:\Users\<nome>\.aigentrica\history\`), un file JSON Lines per sessione, cartelle leggibili solo dal tuo utente (0700, file 0600). `<progetto>` è un'impronta del percorso della cartella del progetto: il percorso non si scrive. Nel progetto non si scrive nulla, quindi nulla finisce in git. Con una [cartella d'appoggio](projects.md#cartella-dappoggio) il progetto è la cartella in cui gira il server, dove sta `plan/`.
- **Cosa.** Solo ciò che il pannello mostra: ora, agente (id, nome in codice, ruolo, reparto), compito, resoconto, domanda con le opzioni, opzioni scelte e nota. Niente percorsi, variabili d'ambiente, token o dati del client.
- **Per quanto.** 90 giorni e 50 sessioni per progetto, vale il primo limite, più un tetto di dimensione; i file più vecchi si cancellano all'avvio del server, anche dei progetti che non apri più e con il pannello o la cronologia spenti.
- **Chi lo legge.** Solo il pannello, con rotte di sola lettura protette come il resto della pagina. Nessun tool lo legge: non torna mai al modello, e nulla lo invia ad AIgentrica o ad altri.
- **Spegnerla.** `aigentrica-mcp history --off`, e `--on` per riaccenderla, in tutti i tuoi progetti dalla prossima sessione; oppure «Cronologia delle sessioni» nella [configurazione](configuration.md#configurazione), o `--no-history` nel comando del server. Con i [permessi minimi](installation.md#permessi-minimi) di Node resta spenta.
- **Senza pannello.** Chiamate e resoconti si salvano anche con il pannello spento; le domande no, perché si fanno in chat.
- **Cancellarla.** Dalla cartella del progetto: `history` ne mostra lo stato, `history --clear` elenca cosa cancellerebbe e `history --clear --yes` la cancella; `--all` vale per tutti i progetti. Cancella anche i file delle sessioni finite e le loro domande; `projects remove <progetto> --history` cancella cronologia e domande di un progetto che togli dal registro.

```sh
aigentrica-mcp history --clear
```

Ciò che scrivi in un compito o in una nota resta com'è: se incolli un segreto per errore, `history --clear --yes` lo toglie.

## Il processo del pannello

Il pannello è un processo a sé, avviato dalla prima sessione che ne ha bisogno e condiviso da tutte. Resta acceso finché una sua pagina o un terminale sono aperti, poi si chiude 15 minuti dopo l'ultima sessione e l'ultima domanda.

**Accesso.** Apre una porta solo su `127.0.0.1`, la 29990 o una delle nove successive. La pagina si apre con una chiave casuale che cambia a ogni avvio; il browser riceve un codice valido 60 secondi e una volta sola, così la chiave non finisce nella cronologia. Le richieste da altri siti sono rifiutate.

**Che cosa legge.** Di ogni progetto registrato: `plan/`, `audit/`, `design/` e `git status`. Quando apri Operazioni o Consumo, anche i file che Claude Code salva per quel progetto (`~/.claude/projects/<progetto>/`), da cui prende solo conteggi dei token, modello e giorno, e per i subagent tipo, descrizione, stato e ora. I testi delle conversazioni e i file del progetto si leggono solo nella Dev Room, come spiegato [qui sotto](#la-conversazione-e-i-file-nella-dev-room).

**Che cosa scrive**, sempre in `~/.aigentrica/`:

| File o cartella | Che cosa contiene |
|---|---|
| `projects.json` | il registro dei progetti: è il file che contiene i percorsi delle tue cartelle |
| `project-settings.json` | le [impostazioni di ogni progetto](configuration.md#impostazioni-di-un-progetto) |
| `panel.json` | indirizzo, porta e versione del pannello; si cancella quando si chiude |
| `sessions/` | un piccolo file per ogni sessione aperta, cancellato quando finisce; contiene il percorso solo se la cartella non è registrata |
| `questions/` | le domande in attesa, finché non rispondi |
| `history/` | la [cronologia delle sessioni](#cronologia-delle-sessioni) |
| `browser/` | il profilo del browser usato dall'icona, senza estensioni |

Le cartelle sono leggibili solo dal tuo utente (permessi 0700, file 0600). Su Windows questi permessi non si applicano: i file sono protetti dalla cartella del tuo profilo.

Il pannello ha bisogno della rete locale e di `git`: con i [permessi minimi](installation.md#permessi-minimi) di Node non parte, e il server funziona senza.

### La conversazione e i file nella Dev Room

- **Chi li vede.** Solo un browser abbinato con il codice di 6 cifre, lo stesso del terminale. Dove il pannello non ha il terminale (su Linux, o se lo hai spento) non mostra né la conversazione né i file.
- **Conversazione.** È spenta finché non dici di sì, un progetto alla volta; la cambi in Sistema del progetto. Quando è accesa, il pannello legge i testi delle sessioni dai file di Claude Code su questo computer (`~/.claude/projects/`), e da `~/.claude/sessions/` quali sono aperte. Le sessioni avviate in una cartella superiore al progetto le elenca soltanto: scegli tu se aprirle, perché possono parlare di altri progetti.
- **Che cosa ne vedi.** I tuoi messaggi, le risposte, i file cambiati e i comandi. Il ragionamento di Claude e gli allegati restano fuori. L'output di un comando si legge solo quando lo apri, al massimo 20 KB.
- **File.** L'elenco viene da git e lascia fuori quello che git ignora. Un file si legge quando lo apri, in sola lettura, fino a 1 MB. Non si aprono i collegamenti, i file binari e quelli che dal nome possono contenere segreti, come `.env` o `*.pem`.
- **Segreti.** Nella conversazione, negli output e nei file le chiavi che il pannello riconosce sono nascoste. Non può riconoscerle tutte: una password scritta per esteso può vedersi.
- **Processi.** Per sapere in quale dei suoi terminali gira una sessione di Claude Code, il pannello legge l'elenco dei processi di questo computer, con `ps` su macOS e PowerShell su Windows, solo mentre sono aperti un terminale del pannello e una sessione. Prende i numeri dei processi, mai nomi o comandi.
- **Nessuna copia.** Testi e file non si salvano, non entrano nella cronologia delle sessioni e non vanno agli agenti, a GitHub o ad altri. Il box sotto la conversazione mette quello che scrivi nel terminale della sessione o negli appunti, solo quando premi il pulsante, e non preme mai Invio. La bozza resta nella pagina e si perde ricaricandola.

### Il terminale della Dev Room

I rischi, spiegati per chi lo usa, sono in [Dev Room](../dev-room.md#rischi-che-restano). Nel dettaglio:

- **Abbinamento.** Il codice di 6 cifre dà alla pagina una chiave sua, tenuta nel browser. Ogni richiesta del terminale la porta insieme al cookie del pannello: chi legge solo il cookie, o solo la chiave salvata su disco, non apre una shell.
- **Ambiente.** La shell parte nella cartella del progetto senza le variabili della sessione di Claude Code che ha avviato il pannello. Quelle di accesso e di configurazione restano.
- **Chiusura.** Quando il pannello si ferma non resta nessuna shell: su macOS ricevono SIGHUP e, dopo 3 secondi, SIGKILL; su Windows si chiude la loro pseudo-console.
- **node-pty.** È la versione 1.1.0 (MIT). Non ha una provenance sua: i suoi file sono controllati con le loro impronte a ogni rilascio, dentro il pacchetto di AIgentrica, che la provenance ce l'ha.
- **App collegata.** Gira in un riquadro isolato di un'altra origine. Il pannello chiede alla sua porta solo se risponde. Un'app che manda `X-Frame-Options` o `frame-ancestors` può vietare il riquadro, e lì il browser non manda i suoi cookie `SameSite` Lax (il predefinito) o Strict: per il login aprila nel browser.
- **Spento.** Con `"terminal": false` nella [configurazione](configuration.md) le rotte del terminale non esistono e node-pty non viene mai caricato.

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
