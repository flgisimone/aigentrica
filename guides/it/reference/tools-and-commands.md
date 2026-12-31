# Strumenti e comandi

Questa pagina elenca i comandi che lanci tu e gli strumenti che usa il modello. Per capire come lavorano gli agenti parti da [Come funziona l'orchestratore](../agent-orchestrator.md).

[English](../../en/reference/tools-and-commands.md)

## Chiamare un agente

Ogni agente è un prompt con il suo id in minuscolo e il reparto (`aisa-02-software`, `aica-01-cybersecurity`, `aibpd-01-business`, `aipca-02-privacy`, `aiwda-08-design`) e un argomento facoltativo, `task` (il compito). In Claude Code i prompt diventano comandi, e il menu mostra il reparto:

```
/mcp__aigentrica__aisa-02-software "Rivedi i confini fra i moduli di src/"
```

Metti il compito fra virgolette: Claude Code separa gli argomenti con gli spazi.

## Usare solo una squadra

Con `--agents` il server carica solo gli agenti che indichi: id di agenti e sigle di reparti, separati da virgole, senza distinguere maiuscole. Per esempio tutto il reparto software più l'agente dell'accessibilità:

```sh
npx -y @aigentrica/mcp@2.33.0 install --agents aisa,aiwda-08
```

Nel menu dei comandi restano solo i prompt della squadra, e anche `list_agents` e `agent` vedono solo quelli. Senza `--agents` ci sono tutti gli agenti. Un id o una sigla sconosciuti fermano il server con un messaggio che li nomina, nei log del client. In Claude Code i prompt non entrano nel contesto del modello (lo abbiamo verificato con `/context`): la squadra rende il menu più corto, ma non fa risparmiare token.

## Strumenti per il modello

Servono ai client che non mostrano i prompt, o quando vuoi che sia il modello a scegliere l'agente:

| Tool | Parametri | Cosa restituisce |
|---|---|---|
| `list_agents` | `department` (il reparto) facoltativo (`AIBPD`, `AICA`, `AIPCA`, `AISA`, `AIWDA`) | id, nome in codice, ruolo e reparto di ogni agente, con il modello consigliato dove è stato misurato |
| `agent` | `id` (es. `AISA-02`), `task` (il compito), `full_rules` e `task_id` (l'attività del backlog, es. `F3-02`, che collega la chiamata all'attività nel pannello) facoltativi | le istruzioni dell'agente, con le regole comuni e l'indice della biblioteca del reparto (vedi [Regole comuni](#regole-comuni-una-volta-per-reparto)) |
| `library` | `id` dell'agente, `cards` facoltativo (gli id delle schede, al più 10) | con `cards`, quelle schede della [biblioteca](#biblioteca), con fonte, versione e date; senza l'indice di tutte le schede che l'agente può leggere, con * su quelle del suo ruolo |
| `check` | nessuno | gli errori di formato e le contraddizioni di `plan/` e `audit/` della cartella del progetto, con file e riga (vedi [Controllo del formato](plan-format.md#controllo-del-formato)) |
| `eval` | `action` (`start`, `submit`, `judge`), `case`, `agent` (il direttore per il compito di reparto; nessuno per `orchestration-newsletter`, che in `judge` prende `session` e `panel`); `report` per `submit` e `judge`; `verdicts` e facoltativi `client`, `model`, `effort`, `tokens` per `judge`; `arm` facoltativo (`with`, `without`) in tutti e tre | la copia e il testo dell'agente, il compito del valutatore, i conteggi e la soglia (vedi [Misurare un agente](models-and-measurements.md#misurare-un-agente)) |

Per esempio: «Usa list_agents, scegli l'agente di AIgentrica adatto e verifica l'accessibilità del form di login».

L'ordine in cui il modello carica direttore e specialisti è spiegato in [Come funziona l'orchestratore di agenti](../agent-orchestrator.md).

### Strumenti del pannello

Con il [pannello](../local-panel.md) acceso il modello ha anche questi:

| Strumento | Parametri | Che cosa fa |
|---|---|---|
| `open_panel` | nessuno | apre la pagina nel browser; se è già aperta, vi mostra un avviso |
| `ask_user` | `question`, da 2 a 4 `options` (`label`, `description`), `header` e `multiple` facoltativi | mostra la domanda nella pagina e restituisce la tua risposta |
| `report` | `id` dell'agente, `summary` (al più 4000 caratteri) | salva il resoconto dell'agente; se mancano esito, rilievi o domande aperte, lo dice al modello |
| `design` | `action` (`brief`, `screens`, `store`), `project` e i campi dell'azione | salva brief e schermate dello [Studio Design](#studio-design-le-azioni) |
| `ask_user_design` | `action` (`notice`, `import`, `review`, `authorise`), `project`, `screen` o `screens` | ti chiede avviso su Stitch, import, revisioni e autorizzazione, e restituisce la tua risposta |

`ask_user` aspetta fino a 4 ore, 25 minuti con un client che non chiede le notifiche di avanzamento; poi l'agente fa la domanda nella chat. A pannello spento `ask_user` dice al modello di chiedere in chat, `report` salva comunque nella [cronologia](privacy-and-network.md#cronologia-delle-sessioni), `design` e `ask_user_design` non fanno niente e lo dicono.

### Studio Design: le azioni

Il percorso visto da chi approva è in [Studio Design](../design-studio.md). Queste sono le azioni che usa il modello:

- **`screens`** legge dal piano le tabelle «## Schermate» (rotta, fase, dispositivo facoltativo), le scrive in `design.json` e prepara un prompt per schermata in `brief.md`.
- **`store`** archivia una revisione. Rifiuta una schermata che non è nel piano, salvo che `extra` ne dia il motivo, e una versione tablet o desktop prima di quella mobile. `route` unisce una schermata fuori piano alle altre versioni della sua rotta. Con `path` prende l'HTML da un file, così non passa dal contesto del modello.
- **`brief`** salva il brief; con `section` ne cambia una sola sezione.
- **`import`** ti chiede dove va ogni schermata di Stitch non ancora archiviata: una schermata del piano, fuori piano con un motivo, o scartata.
- **`review`** e **`authorise`** sono due domande distinte: approvare una revisione e autorizzare lo sviluppo.

`check` avvisa delle schermate del piano senza revisioni e di quelle fuori piano senza motivo.

## I comandi coordinate e configure

Oltre ai prompt degli agenti ce ne sono due:

- `/mcp__aigentrica__coordinate`, con una fase facoltativa, conduce [una fase intera con un solo via](../agent-orchestrator.md#una-fase-intera-con-un-solo-via);
- `/mcp__aigentrica__configure` apre il modulo della [configurazione](configuration.md#configurazione).

## Lingua

I file degli agenti, i testi del server e il pannello esistono in italiano e in inglese. Il server usa la lingua del sistema (italiano se è l'italiano, altrimenti inglese), oppure quella che scegli con `--lang it` o `--lang en` o nella [configurazione](configuration.md#configurazione); un progetto può avere una lingua sua, che viene prima: sta nel registro dei progetti, scelta da [`init`](projects.md#nuovo-progetto), da `aigentrica-mcp projects lang` o da Sistema nel [pannello](../local-panel.md). In qualunque lingua siano i testi, l'agente risponde nella lingua in cui gli scrivi.

Durante il lavoro l'agente dice chi è, per esempio «AISA-02 · ALTAIR — Senior Software Architect, reparto AISA (AI Software)»: all'inizio, quando passa a un altro agente e nel riepilogo finale.

## Regole comuni una volta per reparto

Le regole comuni di un reparto sono più di metà del testo di ogni suo agente e sono uguali per tutti. Il server ricorda, per la durata della sessione, i reparti di cui ha già inviato regole e indice della biblioteca: il primo agente del reparto li riceve interi, i successivi un riferimento di due righe che dice quali regole valgono e come riaverle, più le schede segnate per il loro ruolo. Il file di ruolo e il compito arrivano sempre interi.

- Con `full_rules` true `agent` restituisce tutto intero: dopo `/compact` o `/clear` (in Claude Code `/clear` apre una conversazione nuova ma il server resta lo stesso), o quando il modello non ha più le regole nel contesto. Lo dicono le istruzioni del server e il riferimento stesso.
- I subagent di `init --subagents` hanno un contesto loro: il loro primo passo chiama `agent` con `full_rules` true. Nei progetti creati con una versione precedente il riferimento dice al subagent di richiamare `agent` con `full_rules` se le regole gli mancano; per avere il primo passo nuovo, cancella `.claude/agents/` e lancia `init --existing --subagents`, che riscrive solo i file mancanti.
- I prompt degli agenti (`/mcp__aigentrica__aisa-04-software`…) restano interi: si invocano a mano, uno alla volta.

La misura è riassunta, in inglese, in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f41-compact-context-2026-11-25): il risparmio è la parte ripetuta, cioè regole e indice da 4 a 5,7 KB per ogni specialista di un reparto già caricato.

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

## Diagnostica e copia di sicurezza

Questi comandi aiutano con l'installazione e i dati locali, senza usare modelli. Lanciali dalla cartella del progetto:

```sh
aigentrica-mcp doctor [--no-update-check]
aigentrica-mcp panel [--off | --on]
aigentrica-mcp history [--off | --on]
aigentrica-mcp projects list | add [cartella] [--name <nome>] | remove <nome o id> [--history] | lang <nome o id> <it|en|common> | panel <nome o id> <on|off|common> | agents <nome o id> <squadra|all|common> | subagents <nome o id> <on|off|common> | github <nome o id> --code <owner/repo> [--state <owner/repo>]
aigentrica-mcp migrate [cartella] | --all
aigentrica-mcp update
aigentrica-mcp status
aigentrica-mcp backup [cartella di destinazione]
aigentrica-mcp backup --restore <cartella> [--force]
```

### doctor

`doctor` controlla l'installazione e, per ogni problema, stampa la causa e il comando che lo risolve. Non scrive e non corregge niente. Guarda:

- **Node** (22 o successivo) e, se manca o non funziona più, l'[icona del pannello](../local-panel.md#aprirlo);
- **la versione**: se ne è uscita una nuova e come sta andando l'[aggiornamento automatico](installation.md#aggiornamento-automatico), con l'ultimo errore e le versioni rifiutate. `--no-update-check` salta la richiesta;
- **la registrazione** in Claude Code e la [configurazione](configuration.md);
- **il progetto**: lingua, squadra e pannello in uso, e da dove viene ogni valore; se il pannello è acceso e su quale porta; ciò che hanno lasciato le [versioni precedenti](installation.md#progetti-delle-versioni-precedenti); [promemoria](projects.md#promemoria), [check alla fine della risposta](projects.md#check-alla-fine-della-risposta) e [conferme](projects.md#conferme); il [formato](plan-format.md#controllo-del-formato) di `plan/` e `audit/`;
- **[tokensave](installation.md#tokensave)**: se c'è, la versione e se risulta collegato. Se manca, non è un problema;
- **il `.mcp.json` del repository**: avvisa se registra AIgentrica con delle opzioni, o Stitch, perché lì valgono più delle tue impostazioni.

Esce con 1 se trova un problema, così si può usare nei controlli automatici (CI): Node vecchio, server non registrato, configurazione illeggibile, errori o contraddizioni di `check`. Un avviso non cambia il codice d'uscita.

### Gli altri comandi

- **`status`** stampa versione, lingua, squadra, pannello e cronologia (con la provenienza di lingua, squadra e pannello: vedi [Impostazioni di un progetto](configuration.md#impostazioni-di-un-progetto)), la fase aperta con le attività fatte sul totale (la fase dell'ultimo `task_id` delle sessioni salvate, e le altre fasi in corso), l'esito di `check` e l'ultima sessione salvata nella [cronologia delle sessioni](privacy-and-network.md#cronologia-delle-sessioni). Non scrive nulla e non fa richieste.
- **`panel`** apre il pannello nel browser, sul progetto della cartella in cui sei. In Claude Code, `!aigentrica-mcp panel` lo apre senza passare dal modello; `panel --icon` crea un'icona che lo apre con un doppio clic e `panel --no-icon` la toglie: vedi [Aprire il pannello](../local-panel.md#aprirlo). `panel --off` e `panel --on` scelgono se usarlo: vedi [Pannello locale](../local-panel.md).
- **`history`** mostra se la [cronologia delle sessioni](privacy-and-network.md#cronologia-delle-sessioni) è accesa; `--off` e `--on` la cambiano, `--clear` la cancella.
- **`projects`** gestisce il registro del [pannello unico](../local-panel.md#più-progetti):
  - `list` mostra nome, id e cartella di ogni progetto (e segna una cartella che non c'è più);
  - `add` registra la cartella in cui sei o quella che indichi, con `--name` per il nome mostrato;
  - `remove` toglie un progetto dal registro per nome o id; con `--history` cancella anche la sua [cronologia delle sessioni](privacy-and-network.md#cronologia-delle-sessioni) e le sue domande;
  - `github <progetto> --code <owner/repo>` fa leggere al progetto il suo stato da GitHub: le attività dalle issue del repository, che deve essere privato, e la sua ultima esecuzione di Actions. Con anche `--state <owner/repo>` le attività stanno in un secondo repository privato e da quello del codice viene solo l'esecuzione di Actions (vedi [Stato su GitHub](plan-format.md#stato-su-github)); `github <progetto> --remove` torna al solo `plan/`;
  - `lang` sceglie la lingua di un progetto, `agents` la sua squadra, `panel` se usa il pannello e `subagents` se gli agenti lavorano come subagent; `common` torna al valore comune: vedi [Impostazioni di un progetto](configuration.md#impostazioni-di-un-progetto).
- **`migrate`** toglie da un progetto ciò che vi hanno lasciato le versioni precedenti, dopo un'anteprima e la tua conferma: vedi [Progetti delle versioni precedenti](installation.md#progetti-delle-versioni-precedenti).
- **`update`** controlla e installa subito una versione nuova, con gli stessi controlli dell'[aggiornamento automatico](installation.md#aggiornamento-automatico), senza l'attesa dopo la pubblicazione. `update --help` lo spiega soltanto, e un'opzione che non conosce è un errore. Quando il pacchetto è una dipendenza di un progetto, gli altri comandi usano la versione del progetto, non quella in uso sul computer.
- **`token`** tiene i token di GitHub con cui si legge lo stato, uno per ogni proprietario con `--owner <proprietario>` (vedi [Un token per ogni proprietario](github.md#un-token-per-ogni-proprietario)):
  - `token set github --expires <AAAA-MM-GG>` chiede un token a grana fine (`github_pat_…`) con permessi di sola lettura (Metadata, Issues, Pull requests e Actions), sul repository del progetto o su tutti e due se sono separati, li verifica sui repository del registro e lo salva nel portachiavi del sistema (macOS, Linux) con la scadenza che hai scelto su GitHub;
  - `token status` dice se c'è e quando scade, `token remove github` lo cancella;
  - `token set github.write --expires <AAAA-MM-GG>` salva un secondo token, per le [scritture approvate](github.md#scritture-approvate-su-github) del pannello: nessun comando lo rilegge, `token status` dice solo se c'è e quando scade, `token remove github.write` lo cancella.

  Senza token, o senza rete, lo stato si legge da `plan/` con un avviso. Su Windows e su Linux senza `secret-tool`, dove nessun portachiavi può tenere il token, l'avviso dice quanto è aggiornato `plan/` (dal tuo git locale) e propone «Aggiorna plan/», un `git pull --ff-only` in quella cartella dopo la tua conferma, oppure di togliere il collegamento a GitHub su questo computer.
- **`backup`** copia i dati di AIgentrica, `~/.aigentrica/` (configurazione, il registro dei progetti, risultati di `eval`, cronologia delle sessioni), in `aigentrica-backup-<data>-<ora>/` nella cartella che indichi, di predefinito la tua cartella home, leggibile solo dal tuo utente (0700, file 0600); elenca cosa ha copiato.
  - Si spostano solo i file di AIgentrica, mai i collegamenti, e la destinazione non può stare dentro `~/.aigentrica/`.
  - `backup --restore <cartella>` li riporta; rifiuta se `~/.aigentrica/` ha già dati, salvo `--force`, che sovrascrive i file con lo stesso nome e lascia gli altri; una configurazione o un registro non validi restano fuori, e lo dice.
  - La copia contiene ciò che hai scritto in compiti e note, e il registro i percorsi delle cartelle dei tuoi progetti: custodiscila come la cronologia.
  - Le sessioni aperte, le domande e l'indirizzo del pannello non si copiano: durano solo finché una sessione è aperta.

## Biblioteca

Le conoscenze di un modello si fermano alla sua data di addestramento. Ogni reparto ha una biblioteca di schede con nozioni recenti (standard, norme, versioni), ciascuna verificata su una fonte ammessa di livello 1 (enti di standard, autorità, testi normativi) o 2 (documentazione ufficiale dei produttori), con versione, data di verifica e data entro cui ricontrollarla. Per esempio OWASP Top 10:2025, TypeScript 7, le date dell'AI Act dopo l'AI Omnibus, WCAG 2.2.

- Il testo di ogni agente contiene, dopo il file di ruolo, l'indice delle schede del suo ruolo, seguito da «N altre schede»; il modello legge quelle che servono al compito con `library` e cita fonte e data, e `library` senza schede le elenca tutte. Una scheda oltre la sua data è segnata da ricontrollare.
- Una scheda resta nel reparto titolare, ma i suoi ruoli possono comprendere agenti di altri reparti: la ricevono come «collegata», con il titolare fra parentesi (per esempio una scheda privacy su una legge, collegata agli agenti di design e business che la applicano).
- Le schede viaggiano nel pacchetto (`agents/<reparto>/it/library/`, in inglese in `agents/<reparto>/en/library/`) e seguono le stesse regole dei file di ruolo: niente link, HTML o comandi. Gli indirizzi delle fonti stanno in `agents/<reparto>/sources.json` e non arrivano mai al modello. Il server resta offline: la biblioteca non apre connessioni.
- Si aggiorna con le versioni del pacchetto: un rilevatore settimanale, senza modello, legge i flussi delle fonti e apre un elenco di novità per reparto, con i ruoli che seguono ogni fonte; le schede nuove entrano solo dopo la revisione del titolare, al più due a settimana. Le regole sono in [LIBRARY.md](https://github.com/flgisimone/aigentrica/blob/main/LIBRARY.md) (in inglese).

## Dal codice

Il catalogo degli agenti si legge anche da codice, senza avviare il server: `import { loadCatalog } from "@aigentrica/mcp/catalog"` restituisce reparti e agenti (con i tipi `Department` e `Agent`) dagli `agents/` del pacchetto. È ciò che usa il sito di AIgentrica. Allo stesso modo `import { loadLessons, loadGlossary } from "@aigentrica/mcp/learn"` restituisce lezioni e glossario del percorso «Impara» del sito, in italiano o in inglese, dalla `learn/` del pacchetto.

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
