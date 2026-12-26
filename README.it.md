# AIgentrica

[![AIgentrica MCP su mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[English](README.md)

**AIgentrica è un server MCP con agenti IA organizzati in reparti, da usare nei tuoi progetti.** Ogni reparto copre una competenza e ogni agente ha un ruolo preciso, un metodo di lavoro e dei limiti dichiarati.

Questo repository contiene:

1. **Il server MCP** `@aigentrica/mcp`: gli agenti usabili come strumenti in qualsiasi progetto (Claude Code o un altro client MCP), senza copiarne a mano i prompt. Si installa una volta per computer con `npx -y @aigentrica/mcp@2.21.0 install` e dalla 2.13.0 si aggiorna da sola (vedi [packages/mcp/README.it.md](packages/mcp/README.it.md)). Chi non usa il terminale scarica l'installatore per Mac o Windows da [aigentrica.it/it/scarica](https://aigentrica.it/it/scarica).
2. **Il catalogo**: i file di ruolo in [`agents/`](agents/) e il pacchetto `packages/catalog` che li legge. Il sito https://aigentrica.it presenta gli agenti a partire da questo catalogo.

Sito e server MCP leggono la **stessa fonte**: i file Markdown di [`agents/`](agents/). Un ruolo si modifica in un solo punto e cambia in entrambi. Da F17 il codice del sito è in un repository privato, che legge il catalogo da `@aigentrica/mcp/catalog`: un ruolo modificato arriva sul sito con la versione successiva del pacchetto.

## I reparti

| Sigla | Reparto | Cosa fa | Cartella |
|---|---|---|---|
| **AIBPD** | AI Business & Product Development | obiettivi, requisiti, priorità, roadmap, business case, mercato | [`agents/ai_business_product_development_agency/`](agents/ai_business_product_development_agency/) |
| **AICA** | AI Cybersecurity | threat model, configurazioni, accessi, vulnerabilità, risposta agli incidenti | [`agents/ai_cybersecurity_agency/`](agents/ai_cybersecurity_agency/) |
| **AIPCA** | AI Privacy & Compliance | GDPR, basi giuridiche, conservazione, fornitori, DPIA | [`agents/ai_privacy_compliance_agency/`](agents/ai_privacy_compliance_agency/) |
| **AISA** | AI Software | analisi, architettura, sviluppo, test, sicurezza applicativa, revisione del codice | [`agents/ai_software_agency/`](agents/ai_software_agency/) |
| **AIWDA** | AI Web Design | ricerca UX, UI, architettura informativa, design system, accessibilità, testi | [`agents/ai_web_design_agency/`](agents/ai_web_design_agency/) |

Ogni agente ha un **nome in codice di stella**: la sigla del reparto, il numero del suo file di ruolo e una stella, per esempio `AISA-02 · ALTAIR` per il Senior Software Architect. Il numero 01 di ogni reparto è il direttore.

AIgentrica non ha persone, clienti o casi di successo: il sito non ne inventa.

## Struttura

```
aigentrica/
├── agents/              # i ruoli: la fonte unica dei contenuti (un .md per agente, 00-common-rules.md per reparto, biblioteca/ e sources.json)
├── packages/catalog/    # TypeScript: legge agents/ e restituisce reparti e agenti tipizzati, con i nomi in codice
├── packages/mcp/        # il server MCP degli agenti (stdio), pacchetto npm @aigentrica/mcp con l'export ./catalog: vedi packages/mcp/README.it.md
├── learn/               # le lezioni di «Impara» e il glossario, in italiano e inglese
├── starter/             # il modello di progetto che init copia
├── scripts/             # ciò che costruisce il pacchetto npm e l'installatore, il rilevatore della biblioteca (study), controlli di verify
├── .claude/agents/      # gli stessi ruoli come subagent di Claude Code, per lavorare a questo repository
└── AGENTS.md, CONVENTIONS.md, CLAUDE.md, LIBRARY.md   # regole di lavoro e formato della biblioteca
```

Piano (`plan/`), audit (`audit/`) e documenti di lavoro (`docs/`) sono in un repository privato da F56 (quello del sito, poi da F149 uno loro); fino a F55 restano nella storia di questo repository.

Le agenzie servono due volte: sono il **contenuto** del prodotto e sono anche il **team** con cui il progetto viene sviluppato in Claude Code (le agenzie attive sono in [AGENTS.md](AGENTS.md)).

## Stato

| Fase | Contenuto | Stato |
|---|---|---|
| F0 | Monorepo, catalogo da `agents/`, sito Astro di base, controlli e CI | completata |
| F1 | Landing di AIgentrica | completata |
| F2 | Il sito passa da Astro a Next.js con Tailwind e shadcn | completata |
| F3 | Pagine dei reparti | completata |
| F4 | Pagine degli agenti con biografia | completata |
| F5 | Server MCP su stdio: gli agenti come prompt e tool nei progetti | completata |
| F6 | Rilievi | completata |
| F7 | Identità corporate: palette dai ritratti, header con menu, volti, sfondo animato, transizioni | completata |
| F8 | Sezioni: simulazione di sviluppo e server MCP | completata |
| F9 | Simboli: ritorno al tema scuro, un glifo per ogni stella al posto dei volti | completata |
| F10 | Pubblicazione: pacchetto npm, CI di release, header di sicurezza, note legali | completata |
| F11 | Statistiche: download npm da terminale | completata |
| F12 | Squadre: `--agents` nell'MCP e regola per i progetti vuoti | completata |
| F13 | Prove e distribuzione: casi di prova degli agenti, registri MCP | completata |
| F14 | Pannello locale: agenti in uso e scelte da prendere da una pagina su localhost (`--panel`, da 0.3.0) | completata |
| F15 | Rilievi aperti da F5 a F14 (0.3.1) | completata |
| F16 | Pannello multipagina e pulizia (0.3.2) | completata |
| F17 | Sito in un repository privato (0.3.3) | completata |
| F18 | agentic-starter fuso nel pacchetto: `init` (0.4.0) | completata |
| F19 | File di lavoro fuori dal repository pubblico: abbandonata | sospesa |
| F20 | Valutazioni degli agenti dall'MCP e dal pannello, endpoint del sito con database (0.5.0) | completata |
| F21 | Reputazione pubblica degli agenti: statistiche, classifiche e commenti moderati sul sito, sopra le soglie | completata |
| F22 | Vetrina del server MCP: badge di mcprush nei README e nel footer, link a npm, sito su 0.5.0 | completata |
| F23 | Avvisi e installazione: `install` e `add` su Mac, Windows e Linux, valutazione con il modulo del client, avviso di versione nuova, reparto nei comandi, CHANGELOG (0.6.0) | completata |
| F24 | Modelli per ruolo misurati sui casi di prova e consumo di token nel pannello | completata |
| F25 | Biblioteca degli agenti: schede con fonte e data, tool `library`, rilevatore settimanale delle novità | completata |
| F26 | Progetti degli utenti: vetrina su richiesta da issue e topic `aigentrica`, pagina `/progetti` | completata |
| F27 | Consumo sul sito: `share_usage`, endpoint con somme, pagina `/consumo` (0.7.0) | completata |
| F28 | Nuova interfaccia del sito: strumento per sviluppatori, osservatorio stellare, catalogo `/agenti` e pannello «Usalo» | completata |
| F29 | Configurazione salvata, comandi `valuta`, `configura` e `progetto`, progetti proposti dal server MCP (0.8.0) | completata |
| F30 | Rilievi aperti da F16 a F29: privilegio minimo del database, rischi accettati, correzioni e prove guidate | completata |
| F31 | Lingua: una lingua per file, anglicismi tolti dai testi italiani, README inglesi di predefinito | completata |
| F32 | Ruoli, biblioteche e server MCP anche in inglese, `--lang`, tool in inglese (0.9.0) | completata |
| F33 | Sito in italiano e inglese (`/it`, `/en`), selettore di lingua, CHANGELOG inglese | completata (0.9.0) |
| F34 | Orchestrazione degli agenti: server MCP, gerarchia, subagent con `--subagents` | completata (0.10.0) |
| F35 | Progetti già avviati: `init --existing`, pannello senza errore, sessioni per fase | completata (0.11.0) |
| F36 | Hero animata nel sito, biblioteca e `report` sul sito, README e documenti allineati al posizionamento | completata (0.11.1) |
| F37 | Misura dei modelli, prima ondata: 14 specialisti cyber, privacy e software, modello consigliato più piccolo per 12 | completata (0.12.0) |
| F38 | Sito: media degli agenti in un cerchio e commenti in fondo, grafici del consumo in schede, Installa in stile documentazione | completata |
| F39 | Promemoria per caricare un agente a ogni richiesta, avviso nel pannello per `plan/` senza agenti, cosa resta sul computer | completata (0.13.0) |
| F40 | Baseline del contesto: byte per componente del testo di ogni agente (`agent-text --sizes`), flusso di orchestrazione, soglia di qualità per F41; confini fra il server senza modello e il client | completata |
| F41 | Contesto compatto: regole comuni e indice della biblioteca una volta per reparto, `full_rules` per riaverli, passaggi di consegne brevi; −55% circa per ogni specialista di un reparto già caricato, qualità invariata sui casi di prova | completata (0.14.0) |
| F42 | Validazione deterministica: `check` (tool, comando per la CI e pannello) controlla il formato di `plan/` e `audit/` e segnala tre contraddizioni con entrambe le posizioni, senza modelli; `report` avvisa se il passaggio di consegne è incompleto | completata (0.15.0) |
| F43 | Rilievi di F40–F42 e rilascio: prova a mano del flusso con il contesto compatto, descrizione npm senza numero di agenti, testi del sito per `check` e `full_rules`, README legati alla versione con un test | completata (0.15.1) |
| F44 | Rilievi piccoli e medi di F37–F42: comando `reminder` per i progetti già avviati, contraddizioni in una casella a sé nel pannello, riga del JSON in `check`, `/consumo` senza JavaScript e su telefono, schede per le prove | completata (0.16.0) |
| F45 | Misura prima di Code Mode: `npm run tool-chains` conta catene di chiamate e byte intermedi nelle sessioni di Claude Code; soglia non superata, Code Mode rinviato e pacchetto OpenAI escluso | completata |
| F46 | Pannello locale, UI e UX: avvisi in una zona sola con l'azione, Sessione con ciò che chiede attenzione in cima, avanzamento del piano, filtro per priorità, consumo a schede, accessibilità; fase in corso giusta con «completata (…)» | completata (esce con 0.17.0) |
| F47 | Sito allineato al pacchetto: pagina `/pannello` con le schermate del pannello vero, «Controlla il piano» in Installa, contesto compatto e passaggio di consegne in Orchestrazione, filtro per modello consigliato nel catalogo; rilascio 0.17.0 | completata (0.17.0) |
| F48 | Rilievi di F21–F45: `check` distingue un file che manca da uno che non si legge, istruzioni del server che per una funzione nuova partono dal business anche su un progetto nuovo (C5 verde 5 su 5), `--server` nello script delle catene; sul sito «Come funziona» nel menu e il flowchart dell'orchestrazione; rilascio 0.17.1 | completata |
| F49 | Misura dei modelli, seconda ondata: dieci specialisti di business su Opus medio e Sonnet con il progetto turnio; Sonnet supera la soglia in tutti e dieci (−49% del costo sul compito) e diventa il modello consigliato; versione 0.18.0 | completata |
| F50 | Misura dei modelli, terza ondata: nove specialisti di design su Opus medio e Sonnet (Haiku su AIWDA-10) con il pannello turnio e le schermate fisse; Sonnet supera la soglia in sei ruoli (−55% del costo sul compito) e diventa il modello consigliato per AIWDA-04–08 e 10 | completata (0.19.0) |
| F51 | Misura dei modelli, quarta ondata: otto specialisti di cyber, privacy e software su Opus medio e Sonnet (Haiku su AICA-12) con i progetti di F37 estesi; Sonnet supera la soglia in sei ruoli (−57% del costo sul compito) e diventa il modello consigliato per AICA-06, 08, AIPCA-03, AISA-03 e 06, Haiku per AICA-12; ogni ruolo `inherit` ha il suo motivo | completata (0.20.0) |
| F52 | Pannello: vista per reparto compatta e mappa a corsie degli agenti, senza framework; pagine `/pannello` e `/orchestrazione` del sito allineate; menu dell'header sotto la voce | completata (0.21.0) |
| F53 | Impara: dieci lezioni sull'IA dall'ABC agli agenti con gli esempi di AIgentrica, in italiano e inglese, in `learn/`; il pacchetto le esporta (`@aigentrica/mcp/learn`) e il sito le mostra in `/impara`; ogni fase chiusa ha la sua riga in `learn/fasi.md`, controllata da `npm run verify` | completata (0.22.0) |
| F54 | AIgentrica: nuovo nome e dominio https://aigentrica.it; pacchetto `@aigentrica/mcp` dalla 1.0.0 (prima `@agentrica/mcp`, deprecato), configurazione copiata da `~/.agentrica`, `add` e `install` che sostituiscono la vecchia registrazione, redirect 308 dal vecchio indirizzo del sito | completata (1.0.0) |
| F55 | Interfaccia del sito per il marchio AIgentrica, stessa palette: tagline «Agenti IA con un metodo. Le decisioni restano tue.», wordmark con la I ciano e simbolo «AI», hero con le costellazioni e il testo che si riempie scorrendo, home riordinata | completata |
| F56 | Piano, audit e documenti di lavoro con la loro storia nel repository privato del sito; formato della biblioteca in `LIBRARY.md`; controllo di `learn/fasi.md` nel sito; badge di mcprush su `aigentrica-mcp` | completata |
| F58 | Rilievi di F54 e F55 e ritocchi del sito (I ciano del nome in tutto il testo, barra di lettura nelle lezioni, orchestrazione senza animazioni); istruzioni del server più corte; CLI di sola lettura `list`, `agent`, `library` | completata (1.1.0) |
| F59 | Repository pubblico in inglese: codice, documenti, casi di prova e CI; una cartella per lingua per i contenuti localizzati (`agents/<reparto>/it/` ed `en/`, `library/`, `starter/it/` ed `en/`); archivio delle misure nel repository privato con un riassunto in inglese in `examples/README.md`; controllo della lingua in `verify` | completata (1.2.0) |
| F60 | Misura degli agenti: tool e comando `eval` su cinque casi di prova del pacchetto, uno per reparto, con abbinamento senza modello, valutatore alla cieca sul modello del client e soglia di F24; risultati locali nel pannello | completata (1.3.0) |
| F61 | Confronto fra modelli della community: `share_usage` con `what: "measurements"` invia i risultati di `eval` con elenchi chiusi per modello, effort e client, dopo l'anteprima e la conferma; il sito li mostra in `/misure` e nelle pagine degli agenti, da 10 invii e 3 risultati per configurazione; export `@aigentrica/mcp/eval` | completata (1.4.0) |
| F62 | Orchestrazione adattiva: `eval` misura la squadra di un reparto (compito unico del direttore su due casi, copertura sull'unione delle tabelle) e il caso di orchestrazione dal file di sessione di Claude Code; la base non mostra specialisti che non servono, la squadra proposta dal server resta rinviata | completata (1.5.0) |
| F63 | Contestazione fra agenti: un agente contesta con evidenza il rilievo di un altro nel rilievo stesso (regola comune dei cinque reparti), il direttore propone l'esito e l'utente conferma; `check` segnala un rilievo chiuso con una contestazione aperta. Misura con `eval` rinviata finché un'esecuzione non mostra falsi | completata (1.6.0) |
| F65 | Cartella d'appoggio: `init <cartella> --for <codice>` crea accanto al codice una cartella con solo il metodo, repository git a sé, senza scrivere nel codice; `aigentrica.json` con il percorso del codice, istruzioni del server e pannello con il git di entrambi i repository | completata (1.7.0) |
| F66 | Pannello in React: workspace `packages/panel` con Vite, React e shadcn base-nova, API invariate; Panoramica, Agenti, Piano, Rilievi, Valutazioni, Consumo, attenzione da ogni vista, identità del sito; 27 rilievi dell'audit di design | completata (1.8.0) |
| F69 | AIgentrica come strato dell'harness: `init` scrive regole `permissions.ask` di Claude Code per push, merge, pubblicazioni e deploy (`--no-confirm`), unite a un `.claude/settings.json` esistente; `check` segnala una fase completata senza verifiche con esito; lezione di Impara sull'harness | completata (1.9.0) |
| F72 | Retrospettiva di fase nel modello e in §13.7, segnalata da `check` se lasciata vuota; colonna «Stato» delle decisioni (`sostituita da «Tema»`, controllata da `check`); verifiche con l'evidenza per criterio; regole di lavoro dalla memoria dell'assistente al repository | completata (1.10.0) |
| F73 | `check --hook`: hook `Stop` di Claude Code scritto da `init` (`--no-stop-check` per toglierlo), blocca la fine della risposta una volta sola e solo sulle contraddizioni di `plan/` e `audit/`; circa 0,6 s per risposta dalla cache di `npx` | completata (1.11.0) |
| F74 | Issue facoltativa nel file di fase («**Issue**: #12» o l'indirizzo), mostrata come link nel pannello dal remote `origin` senza chiamare GitHub e controllata da `check`; lavori paralleli con `claude --worktree` in CONVENTIONS §2.6 del modello | completata (1.12.0) |
| F76 | Centro operativo nel pannello: viste Operazioni, Attività e Sistema, barra laterale a gruppi comprimibile, barra in alto con ricerca (⌘K), inspector nell'indirizzo, lingua (italiano o inglese) e tema (scuro o chiaro) come preferenze del browser; 22 rilievi dell'audit di design | completata (1.13.0) |
| F77 | Agenti nel pannello: catalogo di tutti gli agenti con ricerca e filtri da una rotta di sola lettura, inspector anche per gli agenti mai chiamati, grafo dei passaggi fra chiamate consecutive al posto della mappa a corsie | completata (1.14.0) |
| F78 | Piano, rilievi, consumo e valutazioni collegati nel pannello: rilievo nell'inspector con evidenza e raccomandazione da una rotta di sola lettura, ricerca e filtro per stato, rilievi e agenti nel piano, consumo a 7 giorni contro i 7 precedenti senza dollari, storico delle misure | completata (1.15.0) |
| F80 | Progetti nel pannello: viste Roadmap, Backlog e Kanban da tutto il piano, in sola lettura, colonne facoltative «Stato» e «Reparto» nel backlog controllate da `check`, `task_id` facoltativo del tool `agent` con le chiamate di un'attività nell'inspector, gruppi della barra laterale ad accordion | completata (1.18.0) |
| F81 | Cowork nel pannello: viste Conversazione (compiti, resoconti, domande e risposte, avvisi, per canale di reparto, con le sessioni precedenti dello storico) e Decisioni (tabella «Decisioni» del piano con lo stato e la sostituta, proposte della fase, risposte di sessione), scheda «Conversazione» nell'inspector dell'agente, in sola lettura | completata (1.19.0) |
| F82 | Storico locale delle sessioni: chiamate, resoconti, domande e risposte restano in `~/.aigentrica/history/` per 90 giorni e 50 sessioni per progetto, «Sessioni precedenti» nel pannello, comando `history --clear`, `--no-history`; revisione privacy prima e dopo, nulla esce dal computer e nulla torna al modello | completata (1.16.0) |
| F83 | Diagnostica dal terminale: `doctor` (installazione, registrazione, hook, configurazione, `check`, con il comando che risolve ogni voce e uscita 1 per la CI), `status` del progetto, `backup` e `backup --restore` di `~/.aigentrica/`; nessuna dipendenza e nessuna richiesta nuova | completata (1.20.0) |
| F85 | Movimento e palette di Stitch nel pannello: transizione fra le viste, componenti che entrano e rispondono a hover e pressione, token di movimento comuni con il sito, tutto spento con il movimento ridotto; palette dei mockup di Stitch nei due temi con contrasto AA misurato | completata (1.17.0) |
| F86 | Pannello: Grafo come linea del tempo a carosello (una riga per reparto, un nodo per turno, frecce sempre in avanti), Conversazione come una chat aperta sugli ultimi messaggi con «Nuovi messaggi», ricerca in Conversazione, Attività e Roadmap, conteggio a due cifre nel pulsante dell'attenzione | completata (1.22.0) |
| F87 | Comportamento del server: più fasi in corso con la precedenza al `task_id` della sessione e l'avviso di `check`, stato «sospesa», lingua scelta all'`init` in `.mcp.json`, pannello alla prima chiamata, messaggio per ripartire dopo `/clear`, titolo «AIgentrica» | completata (1.21.0) |
| F96 | Governance: colonna «Dipende da» con attività pronte e in attesa in `check` e nel pannello, evidenza dell'attività fatta nelle fasi aperte, Stop hook sulle contraddizioni nuove, controlli dichiarati blocco tecnico o consultivo | completata |
| F108 | Design Studio: tool `design` con brief e schermate in `design/`, Google Stitch come server MCP del client, avviso prima della prima schermata, approvazioni nel pannello (Progetto › Prototipi) | completata |
| F120 | Sito più corto con la home sul pannello e la palette del pannello; il pacchetto non invia più niente ad AIgentrica (tolti `rate_agent`, `share_usage` e `submit_project`), `@aigentrica/mcp` 2.2.0 | completata (2.2.0) |
| F121 | Design Studio: schermate dal piano, archivio da file, controlli sui dati d'esempio e sui colori del Design Brief, import dall'interfaccia web di Stitch | completata (2.3.0) |
| F122 | Riaprire il pannello senza chiedere a Claude: comando `panel`, porta stabile per progetto, file dell'indirizzo per sessione, PWA locale, avviso alla chiusura, agenti dell'ultima sessione | completata (2.4.0) |
| F125 | Biblioteca per ruolo: fonti e schede con i ruoli, ogni agente riceve solo l'indice delle schede del suo ruolo (proprie e collegate di altri reparti), rilevatore con una issue per reparto, 191 fonti, regole di ritmo e domini in `LIBRARY.md` | completata (2.5.1) |
| F128 | Link di ripresa dal pannello: «Riprendi in Claude Code» nella vista Piano, messaggio dal piano in un link `claude-cli://open` per la cartella del progetto, confermato in Claude Code | completata (2.6.0) |
| F126 | Lezione «Lavorare senza terminale»: app desktop di Claude, Remote Control con quello che conserva Anthropic, pannello accanto e link di ripresa | completata (2.6.0) |
| F129 | Pulizia dei rilievi aperti: configurazione del client con `claude.cmd` su Windows (shim di npm avviato senza `cmd.exe`) | completata (2.6.1) |
| F130 | Studio delle novità della biblioteca del 24 dicembre 2026: schede nuove su RFC 10095 e Prisma ORM 8, rivedute Node.js (CVE-2026-143945) e TypeScript 7.1 | completata (2.15.2) |
| F131 | Studio dei prototipi: studio a schermo pieno nel pannello (livelli, area di lavoro con zoom, dettagli), dispositivi come versioni della stessa rotta con il mobile per primo, aggiornamento automatico, timeout di Stitch | completata (2.7.0) |
| F140 | Un solo pannello organizzato per progetto: registro dei progetti, selettore e Workspace, sessioni e domande attraverso file in `~/.aigentrica/`, avviso fra sessione e pannello di versioni diverse | completata (2.8.0) |
| F144 | Rimisura dei modelli: tutti i 56 ruoli su cinque configurazioni, 598 esecuzioni; modello ed effort consigliati per ogni agente (Sonnet 29, Haiku 21, Fable 4, Opus 2), soglia di `eval` con il riferimento dichiarato | completata (2.18.0) |
| F150 | Installazione una volta per computer e aggiornamento automatico: lanciatore in `~/.aigentrica/` che scarica, verifica (firme e provenance) e attiva la versione nuova senza riconnettere il server, `migrate` per i progetti delle versioni precedenti, `init` senza `.mcp.json` | completata (2.13.0) |
| F151 | Pannello come applicazione: icona che lo apre senza terminale (`panel --icon`, app in `~/Applications` su macOS, collegamento nel menu Start su Windows), codice di apertura monouso al posto del token, «Aggiungi progetto» e «Nuova sessione», pannello acceso finché una pagina è aperta | completata (2.14.0) |
| F153 | Terminale nel pannello: Dev Room con lo Studio Design e la shell del computer nella cartella del progetto (macOS e Windows), abbinamento con un codice nella finestra del sistema e chiave della pagina, `node-pty` nel pacchetto caricato al primo terminale, profilo del browser senza estensioni per la finestra dell'icona, «Studio Design» sotto «Dev Room» | completata (2.15.0) |
| F154 | Applicazione del progetto nel pannello: nella Dev Room l'app su `localhost`, avviata dall'utente nel terminale, accanto al prototipo, con la colonna «Ambiente»; due colonne con le domande a tutta altezza; domande come elenco con «Altro» e «Invia» | completata (2.16.0) |
| F155 | Patch 2.15.1: GitHub senza portachiavi su Windows e Linux (avviso, «Aggiorna plan/» con conferma, scelta sul collegamento), colonne della Dev Room e dello studio per vista, domande che vanno a capo, tela trascinabile con il tasto sinistro e «Interagisci», zoom 25–200 % mai del browser nello studio | completata (2.15.1) |
| F158 | Pannello unico: una sola pagina con più sessioni aperte, avviso «Vai al progetto», avvii contemporanei che aprono una pagina sola, connessioni condivise fra le pagine | completata (2.17.0) |
| F159 | tokensave facoltativo all'installazione: `install` lo propone da Homebrew o Scoop, solo con conferma e con il contatore mondiale spento; stato in `doctor`, riga in `init` | completata (2.19.0) |
| F161 | Installatore per Mac e Windows senza terminale, nuovo progetto dal pannello con i comandi da copiare, impostazioni e regole comuni per i progetti nuovi | completata (2.20.0) |
| F164 | Strumenti di sviluppo lanciati a mano (schermate, misure, statistiche, prova dell'aggiornamento) fuori dal repository pubblico; tolte dal pacchetto le funzioni che servivano solo a loro | completata (2.20.1) |
| F165 | Pannello facoltativo: `aigentrica-mcp panel --off` e `--on` e scelta durante l'installazione; a pannello spento le domande arrivano in chat; cronologia con un interruttore suo (`history --off` e `--on`) | completata (2.21.0) |
| F119 | Repository pubblico pulito: storia fino a F86 più un commit, licenza MIT, CI su Linux, Mac e Windows, rilascio con provenance, `@aigentrica/mcp` 2.0.0 | completata (2.0.0) |
| F118 | Pannello: Sistema nell'header, barra di Progetto in basso sugli schermi stretti, aggiornamento della versione dal pannello, Studio Design con stato e attivazione di Stitch | completata |

Il dettaglio di ogni fase è nel piano, nel repository privato dello stato (F149; da F56 in quello del sito).

## Avvio

Requisiti: Node (versione in `.nvmrc`) e npm.

```sh
npm ci
npm run verify    # typecheck, lint, test: prima di ogni commit
```

## Come si lavora

Il metodo di lavoro è lo stesso che `aigentrica-mcp init` porta nei progetti nuovi (vedi [packages/mcp/README.it.md](packages/mcp/README.it.md)):

- **una fase alla volta**: un file in `plan/` con backlog (attività `FN-NN` con priorità `P0`–`P3`) e criteri di accettazione confermati dall'utente, un branch `fase/fN-nome` da `develop`, chiusura con la procedura di [CONVENTIONS §13.7](CONVENTIONS.md); il metodo è in [CONVENTIONS §2.6](CONVENTIONS.md);
- **agenzie su richiesta**: i ruoli sono un modo di lavorare, i subagent si avviano solo per gli audit;
- **ogni decisione finale è confermata dall'utente**, commit e push compresi.

Per riprendere il lavoro in Claude Code: apri il repository del sito, leggi `plan/README.md` e il file della fase in corso.

## Licenza

MIT, vedi [LICENSE](LICENSE).
