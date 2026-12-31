# Lavorare senza terminale

Slug: lavorare-senza-terminale · Descrizione: Come usare Claude Code senza VS Code né terminale, con l'app desktop di Claude e Remote Control, e dove resta il pannello di AIgentrica.

## In breve
Non serve un terminale per lavorare con Claude Code. L'app desktop di Claude ha una scheda Code che apre una sessione in una cartella del tuo computer. Con [Remote Control](glossario.md#remote-control) segui la stessa sessione dal browser o dal telefono. Il pannello di AIgentrica resta sul computer: lo apri accanto all'app, non dal telefono. Per passare a una sessione nuova, il pannello ti dà un link con il messaggio di ripresa già scritto.

## L'idea
Claude Code è un [harness](glossario.md#harness): il software che fa girare l'[agente](glossario.md#agent) sul tuo computer. Di solito lo apri in un terminale o in VS Code, ma Anthropic lo offre anche con una finestra grafica. Le pagine citate qui sono state lette il 16 dicembre 2026.

**L'app desktop.** Nella scheda Code dell'app desktop di Claude scegli una cartella e lavori come nel terminale, con le stesse modalità di permesso. Gira su macOS, su Windows e, in beta, su Linux ([Desktop](https://code.claude.com/docs/en/desktop)). Usa le stesse impostazioni della riga di comando: se il progetto ha AIgentrica, l'app carica il suo [server MCP](glossario.md#mcp-server) e il pannello.

**Remote Control.** Nella scheda Code scrivi `/remote-control`, o `/rc`, e la sessione si collega a claude.ai/code e all'app Claude per iOS e Android. Il browser e il telefono sono una finestra su quella sessione: i file, gli strumenti e i server MCP restano sul tuo computer. Rispondi alle domande di Claude e confermi i permessi anche lontano dalla scrivania. Funziona con i piani Pro, Max, Ultra, Team ed Enterprise, non con una chiave API; in Team ed Enterprise lo attiva prima un amministratore ([Remote Control](https://code.claude.com/docs/en/remote-control)).

Ha due limiti. Il computer deve restare acceso e il processo di Claude Code deve restare attivo: se chiudi l'app desktop, la sessione va offline finché non la riapri. Alcuni comandi, come `/plugin` e `/resume`, funzionano solo dal computer.

**Cosa resta da Anthropic.** Mentre Remote Control è connesso, la trascrizione della sessione (i tuoi messaggi, le risposte di Claude, l'attività degli strumenti) è conservata sui server di Anthropic, per tenere allineati i dispositivi. Poi segue le regole sui dati del tuo piano: per Pro, Max e Ultra 30 giorni, o 5 anni se permetti di usare i tuoi dati per migliorare i modelli; per Team, Enterprise e API 30 giorni ([Data usage](https://code.claude.com/docs/en/data-usage)). Le pagine non indicano un periodo proprio di Remote Control. Il codice gira sul tuo computer, non da Anthropic. Se il progetto contiene [dati personali](glossario.md#personal-data) di altre persone, tienine conto prima di accenderlo.

**I link.** Claude Code si apre anche da un link. `claude-cli://open` apre una sessione nuova nel terminale, nella cartella e con il testo che il link porta ([Deep links](https://code.claude.com/docs/en/deep-links)); `claude://code/new` fa lo stesso nell'app desktop ([Open Claude Desktop with a link](https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link), 30 giugno 2026). In tutti e due i casi il testo è solo scritto nella casella: parte quando premi Invio. Un link non può aprire una sessione già in corso sul computer.

## In AIgentrica
Il pannello di AIgentrica è una pagina locale: ascolta solo su `127.0.0.1`, l'indirizzo del tuo computer. Dal telefono non lo raggiungi, nemmeno con Remote Control: lì rispondi a Claude, non al pannello. Quando un agente ti chiede una scelta con `ask_user` e non rispondi nel pannello, Claude ti fa la domanda nella chat.

Sul computer, invece, lo apri accanto all'app desktop o al terminale, come sempre. Dalla fase F128 la vista del piano ha il pulsante «Riprendi in Claude Code». Compone dal piano il messaggio di ripresa: la fase in corso, il suo file e il primo task da fare. Poi lo mette in un link `claude-cli://open` con la cartella del progetto. Il codice è in [resume.ts](../../packages/panel/src/lib/resume.ts).

Il link chiede due conferme. Claude Code ti chiede di confermare la cartella, e il messaggio aspetta il tuo Invio. Il pannello non scrive al tuo posto e non avvia processi: prepara il testo che, prima, copiavi e incollavi dopo `/clear`. Se il link non apre nulla, Claude Code non lo ha ancora registrato: copia il messaggio con il pulsante accanto e incollalo in una sessione nuova. Il link per l'app desktop c'è nel codice ma resta nascosto finché non sarà provato. Il link è stato provato con Claude Code 2.1.349 su macOS.

Dalla fase F151 il pannello si apre anche senza terminale. Lanci una volta `aigentrica-mcp panel --icon`: su macOS crea l'app AIgentrica nella cartella Applicazioni, su Windows un collegamento nel menu Start. Un doppio clic avvia il pannello e lo apre, anche senza una sessione di Claude Code. Il codice è in [panel-icon.ts](../../packages/mcp/src/panel-icon.ts). In Operazioni, «Nuova sessione» apre Claude Code nella cartella del progetto con lo stesso tipo di link, senza messaggio.

Dalla fase F153 il terminale può stare dentro il pannello. Nella Dev Room apri la shell del tuo computer nella cartella del progetto, scrivi `claude` e accedi come vuoi; accanto ci sono le domande degli agenti. Il pannello offre solo il terminale: non avvia comandi, non scrive al tuo posto e non ne salva il testo. Il primo terminale di un browser chiede un codice che compare solo in una finestra del tuo sistema, perché chi controlla la pagina, per esempio un'estensione del browser, avrebbe una shell. Il codice è in [terminal.ts](../../packages/mcp/src/terminal.ts).

Dalla fase F154 il pannello mostra anche l'app che stai costruendo: scrivi la sua porta nella Dev Room e nello Studio Design la vedi accanto al prototipo. Il pannello accetta solo indirizzi del tuo computer. Il codice è in [app-frame.ts](../../packages/mcp/src/app-frame.ts).

Dalla fase F161 non serve il terminale nemmeno per cominciare. Scarichi un file per Mac o Windows e premi «Installa» in una pagina del browser, separata dal pannello perché esegue comandi: accetta solo tre operazioni e il suo processo finisce con l'installazione ([installer.ts](../../packages/mcp/src/installer.ts)). Dalla fase F177 il pannello crea anche il progetto e, se confermi, lo invia a un repository vuoto su GitHub.

Nella Dev Room, sopra il terminale, puoi leggere la conversazione con Claude. È spenta finché non la accendi, e il pannello non la copia e non la invia. Il codice è in [conversation.ts](../../packages/mcp/src/conversation.ts) e in [first-push.ts](../../packages/mcp/src/first-push.ts).

Il pannello non è una chat: il box sotto la conversazione copia soltanto il testo. Il lavoro resta in Claude Code, che ha il ciclo dell'agente, i permessi e il tuo login. Ne parla la lezione su [harness e metodo](11-harness.md).

## Prova
1. Apri l'app desktop di Claude, scheda Code, nella cartella di un progetto con AIgentrica.
2. Chiedi a Claude di aprire il pannello con `open_panel` e tienilo accanto all'app. Per aprirlo poi con un doppio clic, lancia una volta `aigentrica-mcp panel --icon`.
3. Scrivi `/rc` e apri la sessione dal telefono, con l'app Claude. Manda un messaggio e guardalo comparire sul computer.
4. Quando una fase è in corso, premi «Riprendi in Claude Code» nel pannello: conferma la cartella e leggi il messaggio prima di premere Invio.

Non hai ancora AIgentrica nel progetto? [Scaricala](/scarica), oppure [installala dal terminale](/installa).

## Termini
- [Remote Control](glossario.md#remote-control)
- [Harness](glossario.md#harness)
- [Agente](glossario.md#agent)
- [Server MCP](glossario.md#mcp-server)
- [Dato personale](glossario.md#personal-data)
