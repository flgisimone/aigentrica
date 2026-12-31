# Novità di @aigentrica/mcp

Ogni versione con la data di pubblicazione su npm e le novità per tipo: Nuovo, Cambiato, Corretto, Incompatibile. Dalla 2.13.0, installata con `install`, AIgentrica si aggiorna da sola; con l'automatico spento, o con una versione fissata nel comando del server (`@aigentrica/mcp@<versione>`), un aggiornamento arriva solo quando lo chiedi tu. La versione inglese è [CHANGELOG.md](CHANGELOG.md). Fino alla 0.22.0 il pacchetto si chiamava `@agentrica/mcp` (AIgentrica era Agentrica): le voci di quelle versioni restano con il nome di allora.

## 2.33.0 — 2026-12-31

### Nuovo
- **«Incolla nel terminale» nella Dev Room.** Se la sessione gira in un terminale del pannello, il box sotto la conversazione scrive lì il tuo messaggio e ti ci porta. Invio lo premi tu: il pannello non lo preme mai. Se nel terminale può esserci una domanda di Claude, per esempio un permesso, copia soltanto. F177.

### Corretto
- Con più sessioni aperte nei terminali, scegliendone una nella conversazione ora compare anche il suo terminale. F177.
- Con una conversazione lunga la Dev Room non scorre più tutta insieme: titoli, domande e decisioni restano in vista. F177.

## 2.32.0 — 2026-12-31

### Nuovo
- **La conversazione con Claude nella Dev Room.** Sopra i terminali leggi i tuoi messaggi, le risposte, i file cambiati e i comandi delle tue sessioni di Claude Code. È spenta finché non la accendi, progetto per progetto; il pannello la legge dai file di Claude Code sul tuo computer, e non la copia né la invia. L'output di un comando si apre solo se lo chiedi, e le chiavi che il pannello riconosce sono nascoste. F177.
- **I file del progetto nella Dev Room**, in sola lettura, con una ricerca, il segno su quelli cambiati e i colori del codice. Quelli che possono contenere segreti non si aprono. F177.
- **Un box per scrivere a Claude.** Copia soltanto: incolli tu e premi Invio. Se la sessione gira in un terminale del pannello, ti porta lì. F177.
- **«Aggiungi progetto» va un passo alla volta**, da una cartella sul computer, da un repository su GitHub o da un progetto nuovo. Se esci, al ritorno riprendi da lì. F177.
- **Il primo invio di un progetto nuovo dal pannello.** Vedi il repository, se è pubblico, l'autore del commit e i file; dopo una sola conferma il pannello li crea e li invia con il tuo git. Scrive solo in un repository vuoto e non forza mai. F177.
- **«Vedi ultima vista»** nella Dev Room riporta l'ultima schermata che hai guardato nello Studio Design, con il suo dispositivo. F177.

### Cambiato
- **La tua app ora si guarda nello Studio Design**, da sola o accanto al prototipo. Nella Dev Room il suo indirizzo è in alto, al posto della colonna «Ambiente»; la tela non c'è più. F177.
- **Le impostazioni di tutti i progetti sono in Workspace › Impostazioni comuni**: lingua, tema, aggiornamenti, novità e pannello, che erano in Sistema. Sistema ha solo quelle del progetto aperto. I vecchi link portano ai posti nuovi. F177.
- Per controllare un repository o creare un progetto dal pannello il browser va abbinato con il codice di 6 cifre, dove il pannello ha il terminale. F177.
- «Aggiungi progetto» si collega a GitHub, solo se scegli un repository lì: con il tuo git e, per sapere se è pubblico, con una richiesta senza token ad `api.github.com`. Per sapere in quale terminale gira una sessione, il pannello legge i numeri dei processi del computer. I dettagli sono in [Dati e rete](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/privacy-and-network.md). F177.
- Nei progetti nuovi `AGENTS.md` non contiene più il percorso della cartella sul tuo computer. F177.

### Corretto
- Nei menu il pulsante sotto il mouse ora si distingue dallo sfondo, nei due temi. F177.

## 2.31.0 — 2026-12-30

### Nuovo
- **Una fase intera con un solo via.** Il comando `/mcp__aigentrica__coordinate F3` porta avanti le attività aperte di una fase, una alla volta. Prima mostra l'ordine, gli agenti, i punti in cui si fermerà e le scelte che il piano non contiene, poi chiede se iniziare. Senza numero usa la fase in corso. F178.
- Il tuo sì copre un commit locale per ogni attività e segnarla fatta. Per merge, push, rilasci, pacchetti da installare e cancellazioni il comando dice al modello di chiederti ancora conferma. F178.
- Se un'attività si ferma, il lavoro prosegue con quelle che non dipendono da lei e le domande arrivano insieme. Se la sessione si interrompe, rilanci il comando in una nuova: lo stato è nel piano e nei commit. F178.
- Se il piano manca, ha errori o chiede agenti che non sono nella tua squadra, il comando non inizia e dice che cosa sistemare. F178.

### Cambiato
- Nei progetti nuovi le regole di chiusura di una fase (`CONVENTIONS.md` §13.7) dicono che con `coordinate` il sì alla proposta copre un commit locale per attività. Merge e push restano nella conferma finale. Nei progetti già creati il file non cambia. F178.

## 2.30.1 — 2026-12-30

### Nuovo
- **Biblioteca: account e Cron Jobs di Vercel.** Per AISA-10, AICA-04 e AIPCA-07. Ogni account Vercel deve avere un'app di autenticazione entro il 20 gennaio 2027; senza, dashboard, CLI e API non si possono più usare. Dopo il 30 giugno 2027 i Cron Jobs diventano Schedules da soli.
- **Biblioteca: metadati delle email dei lavoratori.** Per AIPCA-01, 02, 03, 04, 06 e 10. Il Garante indica 21 giorni come riferimento. Dall'8 gennaio 2027 Microsoft fa scegliere fra 7, 21 e 90 giorni: che i 90 siano offerti non li rende leciti.

## 2.30.0 — 2026-12-29

### Nuovo
- **«Aggiorna ora» nel pannello**, in Sistema › Aggiornamento automatico, al posto del comando da copiare. Un clic scarica la versione nuova, la controlla, la installa e riavvia il pannello, e mostra ogni passo. Salta l'attesa di 24 ore, mai i controlli, e funziona anche con l'automatico spento. F176.
- Con terminali aperti, modifiche non salvate o una risposta scritta a metà il pannello non si riavvia da solo: decidi tu quando. F176.
- Se l'aggiornamento non si può installare, il pannello dice perché, quale versione resta in uso e che cosa fare. Senza lanciatore, o con un npm troppo vecchio, resta il comando da copiare, con il motivo. F176.

### Cambiato
- Il pannello propone il riavvio appena una versione nuova è installata, anche dall'aggiornamento automatico, senza aspettare che la usi una sessione di Claude Code. F176.
- Se il terminale del pannello è disponibile, «Aggiorna ora» chiede prima il codice di 6 cifre che abbina il browser. F176.
- «Aggiorna ora» è nel pannello da questa versione in poi: per arrivarci da una precedente aspetta l'aggiornamento automatico o lancia `aigentrica-mcp update` in un terminale. F176.

## 2.29.0 — 2026-12-29

### Cambiato
- **Otto agenti hanno un modello consigliato nuovo**, dopo altre 72 esecuzioni, in gran parte su casi di prova più difficili. Da Haiku a Sonnet, effort medium: AIBPD-03, AIBPD-06, AICA-10, AIPCA-03, AISA-08 e AISA-12. Da Fable a Haiku, effort medium: AIWDA-02 e AIWDA-05. Fable resta consigliato solo a due agenti, i direttori AISA-01 e AIWDA-01. La tabella è in [Modelli e misure](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/models-and-measurements.md). F160.
- I subagent già copiati nei tuoi progetti tengono il modello che avevano; quelli copiati da ora in poi hanno il nuovo. Per cambiarne uno a mano, modifica `model:` ed `effort:` nel suo file. F160.
- In chat gli agenti di design (AIWDA) riferiscono i rilievi in testo, come gli altri reparti. Il JSON resta per i rilievi salvati in `audit/`. F160.

### Corretto
- Le guide sull'orchestratore di agenti, sul pannello locale, sulla Dev Room e sul Design Studio rimandano alla loro pagina sul sito. F157.

## 2.28.2 — 2026-12-29

### Nuovo
- **Guide in inglese e in italiano**, in `guides/` del repository pubblico e dentro il pacchetto: l'orchestratore di agenti, reparti e specialisti, il pannello locale, la Dev Room, il Design Studio e otto pagine di riferimento su installazione, configurazione, progetti, GitHub, comandi, formato del piano, modelli e misure, privacy e rete. F157.

### Cambiato
- Il README è più corto: che cos'è AIgentrica, per chi è e come si installa, con il link alla guida per tutto il resto. Il vecchio riferimento è tutto nelle guide. I messaggi di `init` e `install`, il pannello e le lezioni 05 e 07 rimandano alle pagine nuove. F157.
- Un simbolo nuovo, la A del nome con il punto ciano, nel pannello e nella sua icona. Se hai già l'icona, `aigentrica-mcp panel --icon` la rifà con il simbolo nuovo. F157.
- Descrizione e parole chiave su npm e nel registro MCP dicono che cosa fa AIgentrica oggi. F157.

## 2.28.1 — 2026-12-28

### Cambiato
- Tolta la compatibilità con il vecchio nome, Agentrica (fino alla 0.22.0): AIgentrica non copia più `~/.agentrica/config.json` e non cerca né toglie la registrazione `agentrica`. Se arrivi da una di quelle versioni, il README ha i passi da fare a mano. F173.

### Corretto
- **L'aggiornamento automatico funziona di nuovo se la cartella personale passa da un collegamento simbolico.** Ogni versione nuova era rifiutata. In quel caso la correzione non può arrivare da sola: esegui una volta `npx -y @aigentrica/mcp@latest install`, poi gli aggiornamenti tornano automatici. Un pacchetto diverso da quello del registro resta rifiutato. F173.
- `aigentrica-mcp update --help` mostra l'aiuto invece di eseguire l'aggiornamento. Un'opzione sconosciuta o un argomento in più è un errore e non cambia niente. F173.
- `aigentrica-mcp` come dipendenza di un progetto usa la versione del progetto, non più quella in uso sul computer. Il comando globale non cambia. F173.
- Dopo un cambio di versione a sessione aperta, un agente caricato prima può mandare il suo resoconto. F173.
- Un resoconto mandato appena prima di chiudere la sessione resta sempre nella cronologia. F173.
- Nel pannello un resoconto non compare più dopo la chiamata dell'agente successivo quando hanno la stessa ora. F173.
- Nella Dev Room una domanda nuova è annunciata una volta sola al lettore di schermo; dopo una risposta è annunciata la successiva. F173.
- Quando si apre lo Studio Design il fuoco resta al suo interno, e il suggerimento del progetto non copre più i Livelli. F173.
- I pulsanti primari e quelli rossi mantengono il contrasto al passaggio del mouse, nei due temi. F173.
- Sul telefono «Serve da te» usa tutta la larghezza, e il menu la sua. F173.
- Nel Kanban le colonne hanno il livello di titolo giusto e, raggruppate per reparto, nomi propri. F173.
- Con il browser allo zoom 200% la Dev Room scorre e il terminale mantiene la sua altezza anche con una domanda aperta, e lo Studio Design mantiene i pulsanti dello zoom. F173.
- Se la connessione condivisa fra le pagine del pannello non parte, un terminale già chiesto si apre lo stesso. F173.
- Su Windows l'installatore aspetta qualche secondo prima di dire che la copia di Node di AIgentrica è in uso: Windows può tenere il file ancora per un momento dopo la fine del programma. F173.

## 2.28.0 — 2026-12-28

### Nuovo
- **Quattro stati per i rilievi, gli stessi di una issue di GitHub**: aperto, completato, non pianificato, duplicato. I rilievi accettati, esclusi o copiati non sembrano più da correggere. I tuoi file non cambiano: «risolto» e «chiuso» valgono ancora come completato. F172.
- **Lo stato di un rilievo viene dalla sua issue**, se il progetto è collegato a GitHub: la chiudi o la riapri lì e il pannello la segue. Un rilievo si riconosce dal suo id all'inizio del titolo della issue, o dalla issue che cita. F172.
- **I rilievi su GitHub con una sola approvazione.** In Rilievi scegli una fase o un audit e porta tutti i suoi rilievi aperti, oppure uno alla volta dall'ispettore. Lì puoi anche chiudere una issue, dicendo perché, o riaprirla. F172.
- **Agenti come subagent**, una scelta nuova nelle Impostazioni comuni, per tutti i progetti, o in quelle di uno solo: gli specialisti lavorano come subagent di Claude Code, ognuno con il suo modello consigliato, e il direttore resta nella conversazione. È spenta finché non la accendi. F172.
- Se a un progetto mancano i file dei subagent, il pannello li elenca e li aggiunge dopo la tua conferma. Non cambia mai un file che c'è già. F172.
- `aigentrica-mcp projects subagents <nome o id> <on|off|common>`; `status` e `doctor` dicono che cosa vale e quanti file mancano. F172.

### Cambiato
- La vista Rilievi si apre su quelli aperti, con un filtro per lo stato e uno per la fase o l'audit da cui vengono. Un rilievo scritto sia in una fase sia in un audit è una riga sola. F172.
- Anche i rilievi di una fase hanno un id, per esempio `F4-R1`, con lo stato fra le parentesi. `check` propone il primo id libero e avvisa degli stati fuori elenco e dei rilievi diversi fra i file e GitHub. F172.
- Per un progetto collegato a GitHub il pannello legge anche le issue senza milestone, fino a 2.000: titolo, stato, indirizzo e ruolo dell'autore. Oltre, gli stati sono quelli dei file, con un avviso. F172.

### Corretto
- Una issue chiusa come duplicata contava come attività fatta: ora è annullata. F172.
- Dopo una scrittura approvata «Aggiorna» rilegge sempre GitHub: prima potevano servire fino a 5 minuti per vederla. F172.
- Il comando da copiare con il nome o il percorso di un progetto non esegue più ciò che è nascosto nel nome di una cartella, per esempio `$(…)`. F172.
- Sul telefono le righe lunghe non escono più dalla finestra di approvazione. F172.

## 2.27.0 — 2026-12-28

### Nuovo
- **Una fase intera su GitHub con una sola approvazione.** In Piano, «Porta la fase su GitHub» crea la milestone, con l'obiettivo e il link al file di fase, le etichette mancanti, le issue delle attività aperte e le loro dipendenze. Prima di scrivere vedi ogni testo e ogni riga. F171.
- **Si può riprendere.** Se GitHub si ferma a metà, il pannello dice quanto è stato scritto e quanto aspettare. «Riprendi» aggiunge solo ciò che manca. F171.
- **Si vedono tutte le attività, su GitHub o no.** Un'attività senza issue si legge dal file di fase e ha il segno «Solo nel file» in Piano, Backlog, Kanban e ispettore. F171.
- **`check` confronta le due copie**: dice quando un'attività ha uno stato nel file e un altro su GitHub, e quali righe del backlog si possono togliere. L'agente ti chiede una volta per fase se toglierle. F171.
- Se il token di scrittura manca o è scaduto, il Piano lo dice e ti porta a Sistema › GitHub. F171.

### Cambiato
- Una milestone creata dal pannello ha anche l'obiettivo della fase, e ogni issue il link al file di fase. Vanno solo sul tuo repository privato, dopo la tua approvazione. F171.
- Le dipendenze si leggono con una chiamata ogni 100 attività, non più una per attività: i progetti grandi si leggono prima. F171.

### Corretto
- Una fase del piano non ancora su GitHub sembrava vuota nel pannello. F171.
- Subito dopo una scrittura GitHub impiega qualche secondo a elencare ciò che è stato creato: il pannello non lo ripropone più. F171.

## 2.26.0 — 2026-12-27

### Nuovo
- **Un repository o due, scegli tu.** Attività e rilievi possono stare su GitHub nel repository del codice, se è privato, o in uno separato, sempre privato. La scelta è la stessa in «Nuovo progetto», nelle Impostazioni comuni, in Sistema › GitHub e in `projects github`, dove `--state` ora è facoltativo. F170.
- **Gli agenti sanno dove aprire le issue.** Con ogni agente ricevono il nome del repository scelto per il progetto, e la regola di non aprirne altrove né in un repository pubblico. F170.
- **Si vede dove vanno attività e rilievi**: in Sistema › GitHub, nelle impostazioni del progetto, in `doctor` e prima di ogni scrittura. F170.
- **Prima di cambiare repository** il pannello controlla che quello nuovo sia privato e dice quante issue restano aperte in quello di prima. Non le sposta. F170.
- **Un progetto registrato due volte**, una con la cartella del piano e una con quella del codice: `doctor` e il Workspace lo dicono e danno il comando per tenerne uno solo. F170.

### Cambiato
- In un repository solo, le milestone senza id di fase, come `v1.0`, e le loro issue si ignorano: per `check` non sono più errori. F170.
- «Nuovo progetto» collega ad AIgentrica anche un repository solo, se è privato. Con uno pubblico dice perché non lo fa: attività e rilievi restano in `plan/` e `audit/`, dove li leggono tutti. F170.
- «Collega i repository» ora si chiama «Collega a GitHub». F170.

### Corretto
- Dopo un cambio di repository il pannello poteva mostrare lo stato di quello di prima, fino a 5 minuti. F170.
- Con un repository pubblico AIgentrica legge solo la visibilità e si ferma: prima `doctor` e le scritture leggevano anche etichette, milestone e issue prima di rifiutarlo. F170.

I progetti già collegati restano come sono.

## 2.25.0 — 2026-12-27

### Nuovo
- **Il design si approva in Studio Design.** Una scheda nuova, «Da approvare», ha le richieste di design degli agenti del progetto. Ne scegli una e hai la sua schermata e la sua revisione sulla tela, con accanto approva, chiedi modifiche o rifiuta. Sul telefono il modulo si apre dal basso, con la schermata ancora in vista. F169.
- **Il pulsante «Studio Design» dice quando c'è qualcosa da approvare**: cambia colore, mostra quante richieste aspettano e ti porta alla più vecchia. L'avviso di una richiesta nuova ha un link che porta lì. F169.
- **Richieste scadute.** Quando un agente non aspetta più la tua risposta, lo studio lo dice e ti dà la frase per riavere la richiesta. F169.
- **Conversazione e Decisioni nella Dev Room**, in due schede accanto alle domande degli agenti: gli ultimi 10 messaggi delle sessioni accese, le decisioni da prendere e le tue ultime 5 risposte. F169.
- **Anteprima a tutta vista.** «Tutta vista», sulla tela della Dev Room, apre la tua app, il prototipo o tutti e due a grandezza reale su tutta la finestra. I terminali continuano. Da 1024 px in su. F169.
- **Il tool `ask_user_design`**, con cui gli agenti chiedono revisioni, import da Stitch, avviso su Stitch e autorizzazione a sviluppare. `design` accetta ancora quelle azioni, quindi gli `AGENTS.md` dei tuoi progetti non vanno cambiati. F169.

### Cambiato
- **La Dev Room serve a sviluppare.** Progetti e percorsi stanno solo in Studio Design; sotto «Vista» una riga dice quale schermata e revisione stai guardando. F169.
- Una richiesta di design in Operazioni, nella Dev Room, in «Serve la tua attenzione» e nei dettagli di un agente è una riga che apre lo studio, non più un modulo. F169.
- «Collega» è un'icona sulla stessa riga della porta. F169.

### Corretto
- **Una richiesta di design con la sola nota andava persa**: il pannello la dava per inviata, ma l'agente non riceveva la risposta. Ora serve un'opzione, e il pannello lo dice. F169.
- Con un pannello laterale aperto, gli avvisi si raggiungono e si chiudono da tastiera. F169.

## 2.24.0 — 2026-12-27

### Nuovo
- **Le domande degli agenti in cima a Operazioni.** Una sezione propria ha tutte le domande aperte del progetto, di qualunque sessione, dalla più vecchia, e si risponde lì. La scheda di una sessione dice quante domande aspettano e ti ci porta, senza ripeterle. F168.
- **Il numero delle domande in attesa negli altri progetti** è sempre in vista, sul selettore: anche con la barra laterale chiusa, sul telefono e nello studio a tutta finestra. Aprilo per vedere di quale progetto sono. F168.
- **Le cartelle non registrate** hanno una scheda ciascuna nel Workspace, dove rispondi alle loro domande. F168.

### Cambiato
- **Ogni progetto è a sé nel pannello.** Domande, attenzione, avvisi, notifiche, titolo della finestra, conversazione, Dev Room e terminali sono solo del progetto che hai aperto. Degli altri vedi quante domande aspettano, mai il testo. Per rispondere passi a quel progetto. F168.
- **I terminali** sono elencati per progetto. Quelli di un altro progetto continuano a lavorare e li ritrovi quando ci torni. Il limite di 8 vale per tutto il pannello: quando lo raggiungi, il pannello dice in quali progetti sono aperti. F168.
- **Il Workspace è l'elenco dei tuoi progetti**, una scheda ciascuno. Le sue schede Attività e Consumo non ci sono più: ogni progetto ha le sue. F168.
- «Nuovo progetto» mostra solo il suo terminale e le domande della cartella in preparazione. F168.
- I messaggi già visti in Conversazione si ricordano per progetto. Una volta, dopo l'aggiornamento, alcuni messaggi vecchi possono risultare nuovi. F168.

### Corretto
- Leggere la conversazione di un progetto poteva segnare come visti i messaggi di un altro. F168.
- Il giallo degli avvisi era troppo chiaro sul tema chiaro. F168.

## 2.23.0 — 2026-12-27

### Nuovo
- **Qualunque fase in Piano.** Sopra la scheda c'è una riga con i numeri delle fasi; i puntini fra i numeri aprono una ricerca per numero o titolo. La fase resta nell'indirizzo, quindi funzionano Indietro, la ricarica e i link copiati, e «Torna alla fase in corso» riporta a quella attuale. F167.
- **Filtri per fase in Backlog e Kanban**, con la stessa ricerca. Il Backlog ha anche «Aperte», cioè tutte le attività tranne fatte e annullate; il Kanban ha reparto e priorità. F167.
- **Le novità nel pannello.** Sistema mostra che cosa è cambiato in ogni versione, da leggere anche senza rete, e il link alla release di una versione più nuova non ancora installata. Dopo un aggiornamento un avviso nella barra laterale porta lì, finché non lo leggi o lo chiudi. F167.
- **Le istruzioni di un agente.** Nel suo dettaglio, la scheda «Istruzioni» mostra il ruolo, le regole comuni del reparto e le schede della biblioteca con fonte, versione e data: è il testo che il modello riceve, in sola lettura. F167.

### Cambiato
- La tabella con tutte le fasi in fondo a Piano non c'è più: al suo posto l'avanzamento e il link alla Roadmap, che ha le stesse righe con la ricerca. F167.
- Il dettaglio di un agente, di un'attività o di un rilievo usa tutta la larghezza del telefono, e più spazio sul computer. F167.

### Corretto
- **«Tutti» nei filtri del pannello.** Non risultava scelto, e a premerlo l'elenco si svuotava invece di mostrare tutto. I link salvati con quell'errore ora mostrano l'elenco completo. F167.
- Nel Backlog, con lo stesso id di attività scritto due volte nel piano, una riga poteva restare nell'elenco dopo un cambio di filtro. F167.
- Con la tastiera, il contenuto di una scheda ora si vede quando ha il fuoco. F167.

## 2.22.0 — 2026-12-27

### Nuovo
- **Impostazioni per ogni progetto.** Un progetto può avere lingua, squadra e pannello suoi, acceso o spento, sopra quelli comuni. Li scegli nel pannello, in Sistema › Impostazioni di questo progetto, o con `aigentrica-mcp projects lang`, `projects agents` e `projects panel`; `common` torna al valore comune. Valgono dalla prossima sessione e nella cartella del progetto non si scrive niente. F166.
- **Un token GitHub per ogni proprietario.** Se i tuoi progetti sono di account o organizzazioni diverse, salva un token per ciascuno, dal pannello o con `aigentrica-mcp token set github --owner <proprietario>`: ogni progetto usa quello del suo proprietario. Il token che hai già continua a valere per i proprietari che non ne hanno uno. Il token di un proprietario scaduto, o rifiutato da GitHub, non viene mai sostituito da un altro. F166.
- **Una chiave di Stitch per ogni progetto**, in Sistema › Impostazioni di questo progetto; senza, il progetto usa quella comune. In un repository git vale per tutto il repository. F166.
- `status`, `doctor` e il pannello dicono da dove vengono lingua, squadra e pannello. `doctor` avvisa se il `.mcp.json` di un repository registra AIgentrica con opzioni, o una voce Stitch sua. F166.

### Cambiato
- L'approvazione di una scrittura su GitHub mostra il proprietario e il token che userà. Se quel token cambia prima del tuo ok, l'approvazione non vale più. F166.
- `token set` verifica un token solo sui repository a cui serve. F166.
- `projects lang <progetto> common` sostituisce `none`, che funziona ancora. F166.
- `init` vieta a Claude Code anche `secret-tool search`, che su Linux mostra i segreti. In un progetto che hai già, rilancia `init` per aggiungere la regola. F166.

### Corretto
- `status`, `doctor` e il pannello non vedevano un server registrato con ambito local se eri in una sottocartella o in un worktree del repository. F166.

## 2.21.0 — 2026-12-26

### Nuovo
- **Il pannello è facoltativo.** `aigentrica-mcp panel --off` e `panel --on` scelgono se usarlo in tutti i tuoi progetti, dalla prossima sessione. A pannello spento nessuna sessione lo avvia né apre il browser, e le domande arrivano in chat, con il menu delle scelte del client, se c'è. Gli `AGENTS.md` dei tuoi progetti non vanno cambiati. Il Design Studio ha bisogno del pannello, e lo dice. F165.
- **La scelta durante l'installazione.** Il primo `install` e l'installatore chiedono se usare il pannello; con un no non creano l'icona. Una scelta già fatta non si richiede. F165.
- **La cronologia ha un interruttore suo**: `aigentrica-mcp history --off` e `history --on`. A pannello spento le chiamate agli agenti e i resoconti si salvano ancora, solo sul tuo computer e per 90 giorni al massimo; le domande fatte in chat no. Se avevi già il pannello spento, non si salva niente finché non lanci `history --on`: AIgentrica te lo dice una volta sola. F165.
- `install --drop <nome>`, per esempio `--drop no-panel`, toglie un'opzione dalla registrazione in Claude Code e tiene le altre. F165.

### Cambiato
- `status`, `doctor` e `history` dicono se il pannello e la cronologia sono accesi e da quale scelta dipende. F165.
- Le sessioni più vecchie di 90 giorni si cancellano a ogni avvio del server, anche con il pannello o la cronologia spenti. F165.

### Corretto
- **L'installatore non trovava Claude Code dentro l'app di Claude** sul Mac: le versioni recenti dell'app lo tengono in un'altra cartella. Se hai solo l'app, scarica di nuovo l'installatore. F165.

## 2.20.2 — 2026-12-26

### Corretto
- **`install` sopra una versione più vecchia.** Con una versione già installata, `install` e l'installatore tenevano quella: la nuova arrivava solo con l'aggiornamento automatico, 24 ore dopo la pubblicazione, o mai con l'automatico spento. Ora installano subito la nuova, con gli stessi controlli. Se lo scaricamento o un controllo non riesce, resta in uso la vecchia e leggi il motivo. Dalla 2.19.0, 2.20.0 o 2.20.1 puoi anche lanciare `aigentrica-mcp update`. [#92](https://github.com/flgisimone/aigentrica/issues/92).

## 2.20.1 — 2026-12-26

### Cambiato
- **Repository pubblico più piccolo.** Gli strumenti che servono solo a sviluppare AIgentrica (schermate del pannello, prova dell'aggiornamento, misure, statistiche) non ci sono più, e il pacchetto perde le funzioni interne che servivano solo a loro. L'aggiornamento automatico fa gli stessi controlli di prima. F164.
- Il README e la lezione sui prompt dicono come leggere il testo esatto di un agente e contarne i byte con `aigentrica-mcp agent`, senza clonare il repository. F164.

## 2.20.0 — 2026-12-26

### Nuovo
- **Installatore per Mac e Windows, senza terminale.** Un file da [aigentrica.it/it/scarica](https://aigentrica.it/it/scarica): dice che cosa scarica, aspetta il tuo sì e apre una pagina dove premi «Installa». Se manca Node ne mette una copia usata solo da AIgentrica, senza password di amministratore e senza toccare il tuo. Cerca Claude Code anche nell'app e in VS Code. I file non sono firmati con un certificato a pagamento: il sito spiega come autorizzarli e mostra la loro impronta. F161.
- **Nuovo progetto dal pannello.** «Aggiungi progetto» crea anche un progetto che non esiste: scrivi nome e cartella, e nella Dev Room trovi il terminale con i comandi da copiare, anche per i repository GitHub se li vuoi. Il pannello non li esegue. F161.
- **Impostazioni comuni**, nel Workspace: la configurazione di AIgentrica, i valori già compilati per i progetti nuovi e le tue regole di lavoro, che ogni progetto nuovo riceve in `AGENTS.md`. I progetti esistenti non cambiano. F161.
- `init` usa i valori e le regole comuni e dice quali. Opzioni nuove: `--no-common` per farne a meno, `--no-subagents`, `--reminder` e `--stop-check` per scegliere il contrario di un valore comune. F161.
- `install` alla fine chiede se creare l'icona e aprire il pannello. F161.
- `doctor` e Sistema nel pannello avvisano quando Node ha problemi di sicurezza noti e dicono quale versione serve. F161.

### Cambiato
- `install` e `add` non toccano una registrazione già giusta; una da sostituire conserva le sue opzioni e le sue variabili. F161.

### Corretto
- **Icona del pannello sui Mac Apple Silicon**: partiva sotto Rosetta. Se l'hai già, rifalla con `aigentrica-mcp panel --icon`; macOS chiede di nuovo, una volta, il permesso per le cartelle protette. F161.
- Il modulo di configurazione poteva riscrivere valori vecchi sopra quelli cambiati nel frattempo, e senza modulo lasciava scrivere la configurazione al modello. F161.
- Su Windows, con un nome utente accentato, l'icona del pannello risultava sempre rotta. F161.
- Il pannello aperto dall'icona diceva «Questo progetto non è più nel registro». F161.
- npm, avviato dal lanciatore, non tiene più codice compilato in una cartella temporanea condivisa fra gli utenti del computer. F161.

## 2.19.0 — 2026-12-25

### Nuovo
- **tokensave, facoltativo, durante l'installazione.** `install` propone questo programma gratuito di altri autori, che indicizza il codice sul tuo computer così Claude ne legge solo le parti che servono. Mostra i comandi esatti e che cosa cambia, e parte solo se dici sì; usa Homebrew o Scoop, se li hai, e spegne il contatore mondiale di tokensave prima di collegarlo a Claude Code. Se hai già tokensave non cambia nulla. `--tokensave` dice sì senza la domanda, `--no-tokensave` salta il passo. Che cosa legge, che cosa invia e come toglierlo sono in «tokensave» nel README. Su Windows, il 25 dicembre 2026, Scoop rifiuta tokensave 7.19.1 per un hash che gli autori non hanno aggiornato: AIgentrica si installa lo stesso. F159.
- `doctor` dice se c'è tokensave, la versione e se risulta collegato a Claude Code; `init` ricorda come creare l'indice, o come avere tokensave. F159.

### Corretto
- Su Windows `install` riconosce un programma mancante dal PATH, non più dal codice d'uscita di `cmd`. F159.

## 2.18.0 — 2026-12-24

### Nuovo
- **Un modello e un effort misurati per tutti i 56 agenti.** 598 esecuzioni su cinque configurazioni: Sonnet medium per 29 agenti, Haiku medium per 21, Fable high per AISA-01, AIWDA-01, 02 e 05, Opus medium per AIBPD-01 e low per AISA-05. L'effort è nuovo: sta nel testo dell'agente, in `list_agents`, nell'ispettore del pannello e nella riga `effort:` dei subagent di `init --subagents`. La tabella è in «Modelli consigliati». F144.
- `eval judge` ha un riferimento anche per AICA-01, AIPCA-01 e AIWDA-01: ora la soglia vale per i direttori di tutti e cinque i casi. F144.

### Cambiato
- **I 17 agenti che seguivano il modello della sessione ora ne hanno uno proprio**, direttori compresi. I subagent già copiati nei tuoi progetti non cambiano; quelli copiati da adesso sì. Fable può avere un limite a parte o usare crediti a pagamento, a seconda del tuo piano: per evitarlo cambia `model:` nei quattro subagent. F144.
- `eval judge` confronta con la configurazione migliore misurata per l'agente, non più sempre con Opus, e dice qual è; quattro agenti tengono il riferimento di Opus. F144.
- La regola di riesame dei reparti nomina Fable accanto a Opus. F144.

## 2.17.0 — 2026-12-24

### Nuovo
- **Una sola pagina del pannello per tutte le sessioni.** Con una pagina del pannello già aperta, `open_panel` non ne apre un'altra: la pagina mostra «Una sessione chiede di aprire…» con «Vai al progetto», e il progetto cambia solo quando lo premi. I terminali della Dev Room restano vivi. Con la pagina in secondo piano e le notifiche permesse, una notifica di sistema ti ci porta. F158.

### Cambiato
- Se aprire il browser lo decide il pannello, non ogni sessione: le sessioni avviate insieme aprono una pagina sola, e un ricaricamento o «Riavvia» non ne aprono altre. L'icona e `aigentrica-mcp panel` ne aprono sempre una. F158.

### Corretto
- Con più pagine del pannello aperte, ognuna con un terminale, una pagina nuova poteva restare in attesa per sempre: il browser concede poche connessioni a uno stesso indirizzo. Ora tutte le pagine di un browser condividono le loro. F158.

## 2.16.0 — 2026-12-24

### Nuovo
- **L'app del tuo progetto nella Dev Room.** Avviala nel terminale, scrivi la sua porta in «Ambiente» (`3000`, o `localhost:5173/app`) e la tela la mostra alla dimensione del dispositivo scelto, con l'aggiornamento a caldo, o accanto al prototipo con «Confronto», sul percorso della schermata. Il pannello non avvia né ferma il tuo server e non ne legge l'output: chiede solo alla porta se risponde, ogni 5 secondi finché non lo fa. L'indirizzo si salva per progetto nel browser. Solo `localhost`, mai la porta del pannello. F154.
- Quando l'app vieta di essere mostrata dentro un'altra pagina, o chiede il login, il pannello dice perché e offre «Apri nel browser»: nella cornice il login può non funzionare, perché lì il browser non manda i cookie `SameSite` Lax o Strict. F154.

### Cambiato
- **Dev Room a due colonne** (da 1024 px): a sinistra lo studio con i terminali sotto, a destra le domande degli agenti a tutta altezza; «Ambiente» sopra «Progetti» (i Livelli di prima), la barra dello studio sopra le due colonne, la barra laterale del pannello ridotta finché non la apri lì. F154.
- **Domande come elenco** nella Dev Room: le opzioni una sotto l'altra, «Altro» per scrivere una risposta tua o una nota, poi «Invia»; scegliere un'opzione non risponde più subito. F154.
- La Content-Security-Policy del pannello ammette le cornici da `localhost`, per l'app; l'app resta in una cornice isolata di un'altra origine, che non raggiunge né il pannello né il terminale. F154.

### Corretto
- A volte la Dev Room si apriva senza il terminale finché non ricaricavi la pagina: ora dice che il pannello non risponde e riprova da sola. F154.
- «Mostra» su una revisione nuova, sulla tela, non ci portava. F154.

## 2.15.2 — 2026-12-24

### Nuovo
- **Biblioteca: credenziali nelle API HTTP** (RFC 10095, BCP 249): un'API risponde 403 a una credenziale arrivata su HTTP invece di reindirizzare a HTTPS, e la revoca. Per AISA-04, 06, 09, 10 e AICA-03, 05. F130.
- **Biblioteca: Prisma ORM 8**, prima versione stabile: il nuovo file del contract, i comandi e il client, che cosa manca e come restare sulla 7. Per AISA-02, 04, 06, 07, 12. F130.

### Cambiato
- **Biblioteca: Node.js.** CVE-2026-143945, critica, nella 26.x prima della 26.15.1; versioni minime 26.15.1, 24.24.0 e 22.24.0; la scheda arriva ora anche ad AISA-09 e AICA-09. Se usi AIgentrica con Node.js 26, aggiorna anche Node.js. F130.
- **Biblioteca: TypeScript 7.1**, stabile, con la nuova API e i content mapper. F130.

## 2.15.1 — 2026-12-24

### Corretto
- **GitHub senza portachiavi.** Su Windows, e su Linux senza `secret-tool`, il pannello non chiede più di salvare un token che lì non si può salvare: Piano e Sistema › GitHub dicono che lo stato viene da `plan/` e quanto è aggiornato, dal tuo git locale. «Aggiorna plan/» esegue `git pull --ff-only` in quella cartella dopo la tua conferma, con i tuoi accessi di git, e se non può dice perché (modifiche locali, non in avanti rapido, rete, credenziali) senza cambiare la cartella; «Collegamento GitHub…» ti fa tenere il collegamento o toglierlo su questo computer. «Aggiorna da GitHub» lì non compare. Lo stesso testo in `doctor` e nelle scritture. #69, F155.
- **Colonne della Dev Room.** Livelli 320 px e Domande 480 px (fino a 640), lo studio a tutta finestra 320/320; una larghezza trascinata si salva per vista, e le larghezze salvate in una finestra più larga si restringono in una più stretta. Domande, percorsi e URL lunghi vanno a capo invece di scorrere di lato. #70, F155.
- **Tela.** Il tasto sinistro trascina la tela in tutte le direzioni, anche sopra la schermata; «Interagisci» (I) dà invece i clic al prototipo. Zoom dal 25 % al 200 %; nello studio Ctrl/⌘ + `+` `-` `0`, Ctrl/⌘ + rotellina e il pizzico ingrandiscono la tela, anche sopra l'anteprima, mai la pagina del browser. #70, F155.
- Rilievi: i chip di «Stato» restano dentro una colonna stretta, e gli stati lunghi vanno a capo nella tabella senza spingere «Fonte» fuori vista. #67, F155.

## 2.15.0 — 2026-12-24

### Nuovo
- **Un terminale nel pannello.** Progetto › Dev Room apre la shell del tuo computer (zsh o bash su macOS; PowerShell, cmd o Git Bash su Windows) nella cartella di un progetto registrato, come il terminale di VS Code: scrivi `claude`, o altro, con il tuo accesso. Un incolla su più righe, o con caratteri di controllo, chiede conferma prima di arrivare alla shell. Fino a 8 terminali in schede; restano vivi cambiando vista e si chiudono con la pagina, dopo la conferma del browser. Il pannello non avvia comandi, non scrive nel terminale e non ne salva né invia il testo. Sopra i terminali lo Studio Design del progetto e le domande degli agenti, a cui rispondi senza cambiare vista. F153.
- **Abbinamento.** Il primo terminale di un browser chiede un codice di 6 cifre che il pannello mostra solo in una finestra del sistema; l'abbinamento dà alla pagina una chiave sua, tenuta nel browser, che ogni richiesta del terminale deve portare insieme al cookie del pannello. Una volta per browser e per avvio del pannello. F153.
- Un avviso prima del primo terminale, con i rischi residui (estensioni del browser, node-pty, computer Windows condivisi) e come togliere il terminale. F153.
- `terminal` nella configurazione: `/mcp__aigentrica__configure` › «Terminale nel pannello», o `"terminal": false` in `~/.aigentrica/config.json`. Spento, dal riavvio del pannello, le sue rotte rispondono 404 e node-pty non è mai caricato. F153.

### Cambiato
- La barra laterale: «Dev Room», in arancione, al posto di «Studio Design»; «Studio Design» sotto di essa apre lo studio a tutta finestra, nel suo rosa con la nuvola di Stitch. L'indirizzo `#/prototypes` porta allo studio. F153.
- Dall'icona, con Chrome, Edge o Brave, il pannello si apre in un profilo del browser suo in `~/.aigentrica/browser/`, senza estensioni né sincronizzazione. F153.
- «Riavvia» con terminali aperti dice quanti sono e chiede conferma, perché li chiude. Un terminale aperto conta come attività: il pannello non si chiude per inattività. F153.
- Rilievi: il filtro «Stato» raggruppa gli stati scritti a mano per stato di base (il testo prima del primo «:», «(» o «,»), diventa un menu sopra le 8 opzioni e tronca quelle lunghe con i puntini; la tabella mostra lo stato intero. F153.
- Il pacchetto contiene node-pty 1.1.0, sfoltito a macOS e Windows e controllato file per file al rilascio; è caricato solo quando apri un terminale. F153.

## 2.14.0 — 2026-12-23

### Nuovo
- **Un'icona che apre il pannello.** `aigentrica-mcp panel --icon` la crea una volta: su macOS l'app `AIgentrica` in `~/Applications` (Launchpad, Spotlight, il Dock), su Windows un collegamento nel menu Start. Un doppio clic avvia il pannello e lo apre, senza terminale e senza una sessione di Claude Code; con Chrome, Edge, Brave o Chromium come browser predefinito si apre in una finestra sua. `panel --no-icon` la toglie e, su macOS, toglie anche il permesso per le cartelle protette. F151.
- Pannello: **Aggiungi progetto**, nel selettore, nel Workspace, nel registro vuoto e in «Cartella non trovata». Scrivi o incolli il percorso completo della cartella, il pannello lo controlla e mostra che cosa ha trovato, e la registra solo dopo la tua conferma; i percorsi di rete sono rifiutati. F151.
- Pannello, Operazioni: **Nuova sessione** apre Claude Code nella cartella del progetto senza messaggio, o copia la cartella se non si apre nulla. F151.
- Pannello, Sistema: la scheda «Aprire il pannello», con i comandi che creano e tolgono l'icona. F151.

### Cambiato
- Il browser apre il pannello con un codice monouso (valido 60 secondi e una volta sola) al posto del token, così il token non resta nella cronologia del browser. `open_panel` e `panel` danno un indirizzo solo se il browser non parte. F151.
- Il pannello resta acceso finché una sua pagina è aperta; i 15 minuti partono dopo che si chiude l'ultima. `panel` e l'icona riavviano un pannello di una versione precedente. F151.
- `doctor` dice quando l'icona del pannello non funziona più, con `panel --icon` come rimedio. F151.
- Su macOS, quando il sistema nega ad AIgentrica l'accesso alla cartella di un progetto, il pannello lo dice e spiega dove consentirlo, al posto di «Cartella non trovata». F151.

## 2.13.0 — 2026-12-22

### Nuovo
- **AIgentrica si aggiorna da sola, e l'aggiornamento automatico è acceso di predefinito.** Si installa una volta per computer, per tutti i progetti: ogni 6 ore chiede al registro npm se ci sono versioni nuove e ne prende una 24 ore dopo la pubblicazione, solo se le firme del registro e la provenance del rilascio sono valide. Cambia versione quando non c'è una chiamata in corso, senza riconnettere il server né ricaricare VS Code; se una versione non parte resta in uso la precedente. Gli strumenti nuovi compaiono subito, prompt e istruzioni del server dalla sessione successiva. Escono solo richieste a registry.npmjs.org e, per la verifica, a tuf-repo-cdn.sigstore.dev (Sigstore), senza niente dei tuoi progetti. Per spegnerlo: Sistema › Aggiornamento automatico nel pannello, `"autoUpdate": false` nella configurazione o `install --no-auto-update`. F150.
- **Questa è l'ultima versione da installare a mano**: `npx -y @aigentrica/mcp@2.13.0 install`, poi riavvia Claude Code. L'aggiornamento automatico vuole Node 24.15 o successivo; con Node 22 AIgentrica funziona come prima, con l'avviso e il comando da lanciare. F150.
- `aigentrica-mcp migrate [cartella] | --all`: toglie dai tuoi progetti ciò che vi hanno lasciato le versioni precedenti (la voce in `.mcp.json`, quella di ambito local, lo Stop hook con una versione), dopo un'anteprima e la tua conferma; per i file tracciati da git ne serve una seconda. Anche dal pannello, Sistema › Migrazione. F150.
- `aigentrica-mcp update`: controlla e installa subito una versione nuova, con gli stessi controlli e senza l'attesa di 24 ore, anche con l'automatico spento. `updateWaitHours` nella configurazione allunga l'attesa (da 24 a 720 ore). F150.
- Pannello, Sistema: la card «Aggiornamento automatico», con versione in uso, ultimo controllo, ultimo aggiornamento, ultimo errore e interruttore, e la scelta della lingua del progetto. F150.
- `aigentrica-mcp projects lang <nome> <it|en|none>`: la lingua del progetto sta ora nel registro dei progetti. F150.

### Cambiato
- `init` non scrive più `.mcp.json` né una versione di AIgentrica nel progetto, e aggiunge la cartella al registro dei progetti con la sua lingua; lo Stop hook chiama `aigentrica-mcp check --hook`. Lo dicono anche i testi di un progetto nuovo. F150.
- `doctor` trova le installazioni rimaste in un progetto e le versioni fissate, con il comando che le sistema, e mostra la versione in uso con il commit da cui è stata costruita, l'ultimo errore e le versioni rifiutate. F150.
- Pannello: con l'aggiornamento automatico il tasto della versione propone solo il riavvio; senza, dà il comando `install` e non scrive più la configurazione del client. F150.
- Il pacchetto npm porta dentro le sue dipendenze, così tutto il codice che gira è coperto dalla provenance del rilascio; lo scaricamento sale a circa 5 MB. F150.
- «Impara»: le lezioni su MCP e sulla sicurezza descrivono l'installazione unica e l'aggiornamento verificato. F150.

### Corretto
- `check` riconosce più parole italiane come esito di una verifica (passa, superata, fallisce), e la risposta di un comando dopo una freccia. #63.

### Incompatibile
- `add --project` e `add --local` non ci sono più: AIgentrica si registra solo per il tuo utente. Un progetto che ha ancora una registrazione sua resta alla versione vecchia finché non lanci `aigentrica-mcp migrate`. F150.

## 2.12.5 — 2026-12-21

### Cambiato
- Pannello: una voce fissa **Workspace** in cima alla barra laterale (nel Workspace «Torna a {progetto}», o «Scegli il progetto» se non c'è un progetto a cui tornare); Attività ha due schede, «Accese» e «Sessioni precedenti» (`#/activity/past`), e Agenti rimanda ai resoconti delle sessioni precedenti. aigentrica-site#147.
- Con e senza AIgentrica: l'esito chiede almeno due esecuzioni per braccio, altrimenti «poche esecuzioni»; il risultato dell'eval registra la lingua dell'esecuzione e il confronto si divide per versione del pacchetto e lingua (risultati precedenti: «lingua non nota»). #49, #50.

### Corretto
- Pannello: lo studio dei prototipi segue il cambio di lingua senza ricaricare la pagina. #55.
- Pannello: dopo «Prepara di nuovo» il focus è sul titolo del dialogo. #56.
- Windows: l'avviso sugli scope trova la voce locale qualunque sia la lettera dell'unità, `c:/` o `C:/`. #59.

## 2.12.4 — 2026-12-21

### Nuovo
- Pannello: dopo `npm i -g` di una versione più nuova, il tasto della versione diventa «Riavvia con la vX.Y.Z»: il pannello avvia la versione installata allo stesso indirizzo e la pagina si ricarica da sola, senza riconnettere le sessioni. Mentre è acceso, il pannello controlla le versioni nuove sul registro ogni 6 ore, non solo all'avvio. F147.

### Corretto
- GitHub: un token che GitHub non accetta (401) è segnalato come non valido o revocato, non più come senza permessi; l'avviso «GitHub non letto» rimanda a Sistema › GitHub › «Controlla». #38, #44.
- Pannello: «Token salvato» introduce solo gli elenchi che mostra e nomina una volta sola il repository quando stato e codice coincidono. #39, #41.
- Pannello: l'ispettore di una fase senza milestone su GitHub lo dice e non offre più «Chiudi la milestone». #42, #43.
- Scritture su GitHub: le etichette che servono a un'issue sono create con i loro colori prima di lei, e «Crea le etichette mancanti» ricolora quelle grigie create da GitHub; la priorità è quella con cui inizia la cella, così il motivo può nominarne un'altra; in «Porta il backlog su GitHub» una dipendenza verso una riga fatta di un'altra fase non è più «non su GitHub». #40, #45, #46.

## 2.12.3 — 2026-12-21

### Corretto
- Windows, sicurezza: un `claude.exe`, `npm.exe` o `git.exe` nella cartella di un progetto non parte più al posto di quello installato. I programmi si cercano solo nel PATH del sistema. F146.
- Windows: un server registrato con `add --local` è riconosciuto da `doctor`, dagli avvisi di `add` e `install` e dall'aggiornamento dal pannello. F146.

## 2.12.2 — 2026-12-21

### Cambiato
- Pannello, Agenti: la pagina si apre sul grafo, ora la prima scheda. I link di Operazioni portano ancora al catalogo. F145.
- Pannello: Consumo e Misure passano dalla barra laterale a quella in alto, come icone accanto a Sistema; sul telefono restano nel menu. Fra 768 e 1023 px la barra in alto mostra solo il nome della pagina, che prima finiva sopra l'icona del collegamento. F145.
- Comandi più veloci: `server.ts` carica solo il modulo del comando che esegue, e `list`, `check --hook` e gli altri non caricano più l'SDK MCP. Sul computer usato per misurare `list` è passato da 626 a 192 ms e `check --hook` da 1075 a 812 ms. F145.
- Consumo: prezzi dell'API del 2026-12-21, con Fable, il prezzo di lettura della cache di ogni modello e i prezzi più alti di Haiku per le richieste lunghe. F144.
- `eval`: il compito per l'intero reparto è in tutti e cinque i casi, e la cartella data all'agente lascia fuori quelle dei casi successivi. Materiali nuovi per dodici ruoli di giudizio in `examples/`. F144.
- Le funzioni grandi del server e dello studio Prototipi sono divise sopra funzioni provate: stessi strumenti, comandi, testi, codici di uscita e file sul tuo computer. F145.

### Corretto
- Un pannello che parte dopo che la sua cartella utente è stata tolta non la ricrea più: non parte. F145.
- La lezione su MCP indica `mcp-server.ts`, dove ora si trova il server. F145.

## 2.12.1 — 2026-12-21

### Corretto
- Windows: il pannello non apre più finestre della console. Lavora senza console e, finché la sua pagina era visibile, avviava `git` ogni 10 secondi con una finestra propria; ora `git`, `claude` e gli strumenti del portachiavi partono nascosti.

## 2.12.0 — 2026-12-21

### Nuovo
- `eval` misura un caso anche senza AIgentrica, sullo stesso modello: `arm` nel tool, `--arm with|without` nel terminale, uguale in `start`, `submit` e `judge`. Con `without`, `start` dà solo il compito e il formato del rapporto, e `judge` non applica la soglia e lo dice. Il risultato conserva il braccio; i risultati salvati prima valgono come `with`. Non per `orchestration-newsletter`. F133.
- Nel pannello, Misure confronta i due bracci per caso, agente, modello ed effort: casi vinti, pari e persi, minimo e massimo di ogni braccio, token in più. Finché non c'è un confronto spiega che cosa misura e dà i comandi per avviarne uno. F133.

### Cambiato
- Il valutatore alla cieca riceve i rilievi con id neutri (`F1`, `F2`…) al posto di quelli dell'agente, che rivelavano il braccio; il risultato conserva la corrispondenza con gli id originali. Per un compito di reparto non gli si dice più che il rapporto è di una squadra. F133.
- La lezione «Quale modello scegliere» spiega come misurare se un'istruzione vale i token che costa; `learn/phases.md` elenca la fase F133. F133.

## 2.11.0 — 2026-12-20

### Nuovo
- Scritture approvate su GitHub dal pannello: un elenco chiuso di operazioni sul repository dello stato (aprire la issue di un'attività o di un rilievo, cambiare lo stato, chiudere come fatta con il link dell'evidenza o come annullata, mettere nella milestone della fase, creare le etichette mancanti, creare o chiudere la milestone di una fase, portare il backlog di una fase con le dipendenze «bloccata da»). Ognuna validata prima, mostrata parola per parola con il repository dello stato del registro, approvata una volta nella pagina del pannello, che la scrive. Nient'altro viene scritto: niente commenti, testo libero, assegnatari, cancellazioni o titoli cambiati. F142.
- `token set github.write --expires <AAAA-MM-GG>`: un secondo token a grana fine, solo Issues sul repository dello stato, salvato nel portachiavi senza applicazioni autorizzate a leggerlo, così su macOS ogni lettura chiede la tua password; nessun comando lo rilegge. `token status` mostra entrambi i token, `token remove github.write` lo cancella. F142.
- `init` scrive regole `permissions.deny`: Claude Code non legge né modifica `~/.aigentrica/` e non esegue gli strumenti del portachiavi (`security`, `secret-tool`). F142.

### Cambiato
- Le istruzioni del server e il README nominano le scritture approvate fra le richieste in uscita. README «Approved writes on GitHub», con la regola: i titoli vanno su GitHub, niente nomi di persone né @menzioni. F142.
- `learn/phases.md` elenca la fase F142. F142.

## 2.10.0 — 2026-12-20

### Nuovo
- `doctor` controlla la configurazione di GitHub del progetto della sua cartella, se registrato con `projects github` e con il token salvato: token e scadenza, permessi sui due repository, repository dello stato privato, etichette `prio:P0`–`P3`, `rep:` e `stato:`, milestone della fase aperta in `plan/`. Ogni voce mancante ha il link dove rimediare; sola lettura, senza rete un solo avviso, senza GitHub nessuna richiesta. F143.
- README «Configurare lo stato su GitHub»: cinque passi, sempre in quest'ordine (repository dello stato privato, `projects github`, token, `token set`, `doctor`). F143.

### Cambiato
- `projects github` stampa i passi 3–5: il link del token a grana fine con nome, proprietario, scadenza a 90 giorni e permessi di sola lettura già scelti, il comando `token set` con la data di scadenza e `doctor` con la cartella del progetto. Rifiuta `--state` e `--code` di due proprietari: un token a grana fine legge i repository di un solo proprietario. F143.
- Istruzioni del server e testo dei direttori: il token non si chiede né si accetta in chat; si dà il comando da lanciare nel terminale dell'utente. Senza token, l'avviso della fonte nel pannello rimanda a `token set` e `doctor`. F143.
- I testi della promessa (istruzioni del server, README, riga di `doctor`) nominano le richieste di sola lettura a GitHub di `doctor`. F143.
- `learn/phases.md` elenca la fase F143. F143.

## 2.9.0 — 2026-12-20

### Nuovo
- Lo stato di un progetto si può leggere da GitHub: le milestone `FN — …` sono le fasi, le issue `FN-NN — …` con una milestone le attività, le etichette `prio:`, `rep:` e `stato:` danno priorità, reparti e stato, le relazioni «blocked by» le dipendenze, un link in fondo alla descrizione l'evidenza. `plan/` tiene `README.md` e i file di fase con obiettivo e criteri. Solo un repository dello stato privato, solo issue di proprietari, membri e collaboratori; autori, assegnatari e commenti non si leggono mai. F141.
- `projects github <nome o id> --state <owner/repo> --code <owner/repo>` (e `--remove`) fissa nel registro il repository dello stato e quello del codice, di cui il pannello mostra l'ultima esecuzione di Actions. Il registro passa alla versione 2 solo finché un progetto ha repository GitHub. F141.
- `token set github --expires <AAAA-MM-GG>`, `token status` e `token remove github` tengono un token a grana fine di sola lettura (`github_pat_…`) nel portachiavi del sistema (macOS, Linux), mai in un file o in una variabile d'ambiente; `token set` verifica Metadata, Issues, Pull requests e Actions sui repository del registro. F141.
- `check` segnala ciò che GitHub non impone: una milestone o una issue senza id o in un'altra fase, una `prio:` mancante o ripetuta, una `rep:` o uno `stato:` sconosciuti, uno `stato:` su una issue chiusa, un'attività fatta senza evidenza con la milestone aperta. F141.
- Nel pannello, Piano, Roadmap, Backlog e Kanban mostrano da dove viene lo stato («Fonte: file plan/» o «Fonte: GitHub · repository» con l'ora della lettura), l'ultima esecuzione di Actions come link e «Aggiorna da GitHub»; lo stato si rilegge ogni 5 minuti. F141.

### Cambiato
- Senza token o senza rete, lo stato di un progetto registrato con GitHub si legge da `plan/` con un avviso che dice il motivo, senza errori. Lo Stop hook non chiama mai GitHub. F141.
- Il server si collega a internet in due casi: il registro npm e, solo per un progetto registrato con `projects github` e con un token salvato, richieste di sola lettura a `api.github.com`. F141.
- `learn/phases.md` elenca la fase F141. F141.

## 2.8.0 — 2026-12-19

### Nuovo
- Un pannello solo per tutti i progetti e tutte le sessioni di Claude Code, invece di uno per sessione: un processo a sé su `127.0.0.1` (porta 29990, o una delle nove successive), avviato dalla prima sessione che ne ha bisogno e chiuso 15 minuti dopo che è finita l'ultima sessione e hai risposto all'ultima domanda. F140.
- Il registro dei progetti in `~/.aigentrica/projects.json` e il comando `projects`: `projects list`, `projects add [cartella] [--name <nome>]`, `projects remove <nome o id> [--history]`. È l'unico file con i percorsi delle tue cartelle; ovunque altro un progetto è un hash del suo percorso. F140.
- Nel pannello: il selettore del progetto in cima alla barra laterale, con le domande e le sessioni accese di ogni progetto e un pallino per le domande degli altri progetti; il progetto nell'indirizzo (`?project=<id>`); il Workspace (`#/workspace`) con una scheda per progetto, attività e consumo di tutti i progetti e «Aggiungi al registro» per una cartella con una sessione aperta non registrata; una scheda per ogni sessione aperta in Operazioni; le domande di tutti i progetti in «Serve la tua attenzione», raggruppate per progetto. F140.
- Ogni sessione aperta scrive un piccolo file in `~/.aigentrica/sessions/`, e le domande di `ask_user` e `design` aspettano in `~/.aigentrica/questions/<id>/` finché non rispondi dal pannello. Una domanda sopravvive a un pannello che si chiude: la sessione riavvia il pannello e la domanda compare. F140.
- Una sessione e un pannello di versioni diverse te lo dicono: la pagina nomina una sessione di cui non legge i file, la sessione nomina un pannello che non può usare (nel primo tool, in `open_panel`, `ask_user`, `design`, `doctor` e `panel`), con cosa fare. F140.
- `backup` copia anche il registro dei progetti, e `backup --restore` lo riporta salvo che non sia valido. F140.

### Cambiato
- `open_panel` e `aigentrica-mcp panel` aprono il pannello unico sul progetto della sessione o della cartella registrata più vicina, e lo avviano se non è acceso. F140.
- La domanda di import di `design` resta nelle 4 opzioni: con più di 2 schermate libere del piano, «Schermata del piano» prende l'id della schermata nella nota. F140.
- `history --clear` e `projects remove --history` cancellano anche i file delle sessioni finite e le loro domande. F140.
- `learn/phases.md` elenca le fasi F132, F138, F139 e F140. F140.

### Corretto
- Il registro si legge solo se è un file regolare del tuo utente, come gli altri file di `~/.aigentrica/`. F140.

### Incompatibile
- Il server non apre più un pannello suo e non scrive più `~/.aigentrica/panels/`: un segnalibro alla vecchia porta per progetto (20000–29999) non funziona più; usa l'indirizzo del pannello unico. Gli indirizzi rimasti in `~/.aigentrica/panels/` si cancellano quando la loro sessione è finita. Una sessione della 2.7.0 o precedente tiene il suo pannello finché non riconnetti AIgentrica (`/mcp` › riconnetti). F140.

## 2.7.0 — 2026-12-18

### Nuovo
- La pagina Prototipi del pannello è uno studio a schermo pieno: Livelli (progetti, poi le rotte con le versioni per dispositivo), un'area di lavoro con la schermata in una cornice alla dimensione reale del dispositivo (zoom 50–200 % e adatta, spostamento con le frecce, la rotella o spazio e trascina, scorciatoie da tastiera) e i Dettagli con revisioni, confronto affiancato o una sopra l'altra, e il brief. Sotto 1024 px le colonne laterali si aprono come pannelli. F131.
- La pagina si aggiorna da sola quando cambia `design/`, senza perdere selezione, zoom e posizione; una revisione nuova della schermata in vista è annunciata con «Mostra» invece di sostituirla. F131.
- `design` `store`: il parametro `route` raggruppa una schermata fuori piano con le altre versioni della sua rotta. F131.
- La voce di Stitch scritta dal pannello ha `timeout: 600000` (dieci minuti): Claude Code aspetta 60 s per richiesta un server HTTP, una generazione può durare di più. Se Stitch è già configurato, aggiungi `"timeout": 600000` alla sua voce in `~/.claude.json` (o toglila e riaggiungila dal pannello). F131.

### Cambiato
- Prima il mobile: una riga del piano senza dispositivo è la versione mobile (era desktop), e `store` rifiuta la prima revisione di una versione tablet o desktop prima che la mobile della stessa rotta abbia una revisione, con un errore che dice cosa fare. `screens` scrive prima i prompt mobile e segnala una schermata archiviata con un dispositivo diverso da quello del piano (resta quello archiviato). F131.
- Dopo un timeout di Stitch il tool `design` e la scheda `stitch-prompt-review` dicono di non richiamare né rigenerare: dillo all'utente, attendi, poi controlla con `list_screens` e `get_screen`. F131.
- `learn/phases.md` elenca la fase F131. F131.

### Incompatibile
- Un `design.json` con `route` su una schermata fuori piano è rifiutato dalle versioni prima della 2.7.0 (schema chiuso). F131.

## 2.6.1 — 2026-12-16

### Corretto
- Su Windows, con Claude Code installato da npm (`claude.cmd`), il pannello scrive la configurazione di Claude Code (aggiornamento della versione fissata, Stitch) invece di rispondere che `claude` manca: il programma dietro lo shim di npm parte senza `cmd.exe`, così la voce JSON arriva intatta. F129.
- `learn/phases.md` elenca la fase F129. F129.

## 2.6.0 — 2026-12-16

### Nuovo
- «Riprendi in Claude Code» nella vista Piano del pannello: il messaggio di ripresa composto dal piano (fase in corso, suo file, primo task da fare) in un link `claude-cli://open` per la cartella del progetto, con un pulsante per copiarlo. Claude Code chiede di confermare la cartella e invia il messaggio solo con Invio; oltre 5.000 caratteri il link non viene composto. F128.
- Lezione «Lavorare senza terminale» in `learn/`: app desktop di Claude, Remote Control, cosa conserva Anthropic mentre è connesso, il pannello accanto all'app e il link di ripresa; termine «Remote Control» nel glossario. F126.

### Corretto
- `learn/phases.md` elenca le fasi F124, F127, F128 e F126. F126.

## 2.5.1 — 2026-12-16

### Corretto
- `learn/phases.md` elenca la fase F123, lo studio della biblioteca per ruolo, con la lezione sul contesto. F125.

## 2.5.0 — 2026-12-16

### Nuovo
- Schede della biblioteca di altri reparti: i ruoli di una scheda possono nominare agenti di qualsiasi reparto, che la ricevono come «collegata», con il reparto titolare fra parentesi; `library` la legge con il loro id. F125.
- `library` senza `cards` (strumento e comando) elenca tutte le schede che l'agente può leggere, con * su quelle del suo ruolo. F125.
- 191 fonti della biblioteca (erano 77), ognuna con i ruoli che la seguono: ciascuno dei 56 agenti ha almeno una fonte propria o collegata. Le fonti restano fuori dal testo per il modello. F125.

### Cambiato
- Il testo dell'agente elenca solo le schede del suo ruolo, del reparto e collegate, seguite da «N altre schede»; il riferimento per gli agenti successivi del reparto dà gli id delle schede del loro ruolo. L'indice resta entro 3 KB per ogni ruolo, il testo dell'agente entro 11 KB. F125.
- Una scheda può citare la fonte di un altro reparto: una fonte ha un solo titolare e gli id delle fonti sono unici in tutto il catalogo. F125.

## 2.4.0 — 2026-12-16

### Nuovo
- Comando `panel` (`npx @aigentrica/mcp panel`, in Claude Code `!npx @aigentrica/mcp panel`): riapre nel browser il pannello della sessione di Claude Code aperta nel progetto, senza chiedere a Claude e senza una chiamata al modello. Risale dalla cartella corrente e apre la sessione accesa più recente; stampa l'indirizzo solo se il browser non si apre. Nessun pannello acceso: un messaggio e codice d'uscita 1. F122.
- Il server scrive l'indirizzo del pannello in `~/.aigentrica/panels/<hash della cartella del progetto>-<pid>.json` (cartella 0700, file 0600, un file per sessione) e lo cancella quando la sessione si chiude; con una cartella non sicura non scrive nulla. F122.
- `doctor` dice se il pannello del progetto è acceso, e su quale porta. F122.
- Quando si chiude l'ultima scheda del pannello, la risposta successiva di un tool chiede al modello di dirti il comando per riaprirlo, una volta per sessione; il browser non si riapre da solo. F122.
- Il pannello si installa come app in Chrome ed Edge (manifest e icone serviti dal pannello, dietro il cookie della sessione, senza service worker); in Sistema › Stato una riga «Riaprire il pannello». F122.
- Sessione nuova: finché non carica un agente, il pannello mostra gli agenti dell'ultima sessione dello storico, con l'ora della sua ultima attività, e prende la fase dal suo ultimo `task_id`. F122.

### Cambiato
- La porta del pannello è la stessa per ogni progetto (fra 20000 e 29999), così un segnalibro o l'app installata continuano a funzionare; se è occupata, una casuale come prima. Il token cambia ancora a ogni sessione. F122.
- Le pagine di rifiuto del pannello sono HTML con lingua e titolo; l'indirizzo di una sessione finita lo dice e dà il comando per riaprire il pannello. F122.

## 2.3.0 — 2026-12-16

### Nuovo
- Design Studio legato al piano: l'azione `screens` del tool `design` legge le tabelle «## Schermate» di `plan/` (rotta, fase, dispositivo facoltativo) e scrive le schermate del piano in `design.json` e un prompt per schermata in `brief.md` › Schermate. Si rilancia quando il piano cambia: le schermate già archiviate e non più nel piano restano, segnate fuori piano. F121.
- `store` con `path`: l'HTML si legge da un file dentro la cartella del progetto (al massimo 1 MB, niente link che portano fuori), così non passa dal contesto del modello; la risposta dà byte e sha256. `html` resta per i client che non possono scrivere file. F121.
- Azione `import`: con l'elenco di `list_screens` di Stitch, il pannello chiede per ogni schermata non ancora archiviata se è una schermata del piano, fuori piano (con un motivo) o da scartare; le scartate non vengono chieste di nuovo. F121.
- `brief` con `section`: sostituisce una sezione «##» di `brief.md`, o la aggiunge in fondo, senza riscrivere il resto. F121.
- `check` avvisa sullo Studio Design: schermate del piano senza revisioni, schermate fuori piano senza motivo, schermate senza revisione approvata dopo l'autorizzazione all'implementazione. Solo avvisi: non fanno fallire `check`. F121.

### Cambiato
- Con tabelle Schermate nel piano, `store` rifiuta un id fuori elenco salvo che `extra` ne dia il motivo. F121.
- Pannello, Studio Design: le schermate del piano nel suo ordine, con la rotta e «Da fare» per quelle senza revisioni, poi quelle archiviate fuori piano con il motivo; il numero delle schermate di Stitch scartate. F121.
- La scheda `stitch-prompt-review` e i testi del tool `design`: dati d'esempio inventati e riconoscibili come tali, colori del Design Brief nei prompt e in revisione, una generazione per volta con `list_screens` dopo un timeout, interfaccia web di Stitch e `import`, `store` con `path`. F121.

## 2.2.0 — 2026-12-15

### Incompatibile
- **Ad AIgentrica non parte più niente.** Tolti i tool `rate_agent`, `share_usage` e `submit_project`, i comandi `rate` e `project`, il modulo e i promemoria della valutazione, e nel pannello «Valuta», «Condividi i totali» e «Invia le misure». L'unica richiesta in uscita rimasta è il controllo della versione sul registro npm, spenta con `--no-update-check`. F120.

### Cambiato
- `eval` continua a funzionare e i risultati restano in `~/.aigentrica/eval/`. F120.
- Pannello: la vista Valutazioni diventa **Misure**, con le sole misure di `eval`; `#/quality` resta. F120.
- Il modulo della configurazione non ha più «Valutazioni degli agenti». Un `config.json` salvato con `ratings` e l'opzione `--no-ratings` del server e di `install` e `add` restano accettati e non cambiano nulla, così una configurazione esistente continua a partire. F120.

## 2.1.0 — 2026-12-15

### Nuovo
- Pannello: **Aggiorna a vX** sotto la versione quando sul registro npm ce n'è una più nuova. Dopo la tua conferma il server fissa la nuova versione nella configurazione di Claude Code, nell'ambito in cui AIgentrica è registrato, con `claude mcp`; il resto del file non cambia e, se la nuova voce non si scrive, torna quella di prima. Con un'installazione globale il pannello dà il comando da copiare. F118.
- Pannello, Studio Design: una riga in cima dice se Stitch non è configurato, se è configurato con l'avviso non ancora accettato, o se è in uso. **Usa Stitch** mostra prima l'avviso, poi chiede la chiave API e aggiunge Stitch a Claude Code in ambito utente con `claude mcp`: la chiave non torna mai alla pagina, non finisce nei log né in `design/`. F118.
- Pannello: sugli schermi stretti (da 360 px fino ai tablet) una barra in basso con le sei viste di Progetto. F118.

### Cambiato
- Pannello: Sistema passa dalla barra laterale all'header, accanto al tema; `#/system` e la voce nella ricerca restano. F118.
- Pannello: Progetto › Prototipi diventa **Studio Design**, con un colore proprio e un segno a nuvola per il servizio esterno; `#/prototypes` resta. F118.

### Corretto
- Pannello: l'header sta in 320 px senza scorrimento orizzontale; la pagina ha un solo landmark `main`. F118.

## 2.0.0 — 2026-12-14

AIgentrica torna open source, con licenza MIT, da un nuovo repository pubblico. La 2.0.0 prosegue dalla 1.22.0: le versioni dalla 1.23.0 alla 1.39.0 sono deprecate.

### Incompatibile
- **Per chi usava la 1.23.0–1.39.0.** Le integrazioni e tutto ciò che si appoggiava a loro non sono in questa versione: gli eventi dei tool, credenziali, policy e approvazioni e il tool `operation`, gli adattatori, le letture di GitHub, Bitbucket e Jira e `init --clone`, gli scanner e gli strumenti di test esterni, le viste dei dipartimenti, le scritture del pannello in `plan/` e sulle issue, la timeline, i flussi tra dipartimenti e il tool `resume`. I file `aigentrica.json` e i token salvati da quelle versioni non sono più letti.

### Nuovo
- Piano: colonna facoltativa «Dipende da» (`Depends on`) nel backlog, con id di attività di qualsiasi fase. `check` segnala come errori un id che non è un'attività del piano, un'attività che dipende da sé e un ciclo; come contraddizione un'attività in corso, in revisione o fatta con dipendenze non fatte; come avviso una dipendenza annullata. F96.
- Attività pronte e in attesa, calcolate senza modelli dalla stessa lettura: elencate nell'output di `check` e mostrate nel pannello (Piano, Backlog, Kanban, inspector) come «Pronta» o «In attesa di» con le dipendenze. F96.
- Evidenza dell'attività fatta: in una fase non completata con la colonna «Stato», la sua voce di «Fatto» richiede un commit, un comando con il suo esito o un file in `audit/<id>/evidenze/`. Il pannello la chiama «dichiarata», non verificata. Le fasi completate mantengono il loro esito. F96.
- Pannello, Sistema: la card «Controlli» dice chi impone ogni controllo e se è un blocco tecnico o un consiglio; la stessa tabella è nel README. F96.
- Design Studio: il tool `design` (con il pannello) salva in `design/<progetto>/` della cartella del progetto il brief (Product Brief di AIBPD, Design Brief di AIWDA) e l'HTML delle schermate, un file per revisione, mai sovrascritto, con `design.json` a schema chiuso. Le schermate vengono da Google Stitch, configurato come server MCP del tuo client (AIgentrica non lo chiama mai), oppure dal modello. F108.
- Prima della prima schermata da Stitch di un progetto il server mostra un avviso nel pannello (cosa va a Google, revisione umana a campione, addestramento spento, niente feedback, solo dati d'esempio) e registra solo la versione del testo e la data. Approvare una revisione e autorizzare l'implementazione con AISA sono due domande distinte che fa il server: si registra la tua risposta. F108.
- Pannello: **Progetto › Prototipi** (`#/prototypes`), progetti, schermate e revisioni in sola lettura, con l'anteprima e il confronto di due revisioni. L'anteprima gira in un riquadro isolato che non può leggere il pannello e carica solo la CDN di Tailwind e Google Fonts, che l'HTML di Stitch richiede. F108.
- Scheda `stitch-prompt-review` della biblioteca di AIWDA: come scrivere i prompt per Stitch con dati d'esempio e rivedere le schermate. F108.

### Cambiato
- Licenza: MIT, come fino alla 1.22.0. Il pacchetto rimanda di nuovo al repository `flgisimone/aigentrica` ed è pubblicato dalla sua CI con la provenance di npm. F119.
- Le voci di «Fatto» si riconoscono anche come `- F3-02:`, oltre a `**F3-02**`; lo Stop hook richiama una volta anche per le contraddizioni nuove. F96.
- Pannello, Piano: il backlog mostra lo stato scritto («Bloccata» compresa) invece del solo fatto o da fare. F96.

### Corretto
- **Il server non esaurisce più i file** (`EMFILE`): con il pannello aperto il server lasciava aperti i transcript dei subagent che legge per sapere quando sono partiti; in una sessione lunga non riusciva più ad aprire file.

## 1.22.0 — 2026-12-07

### Nuovo
- Pannello, Conversazione: ricerca per testo e agente (nome in codice, ruolo, id, reparto), senza distinguere maiuscole e accenti, tenuta nell'indirizzo; filtra i messaggi, evidenzia il testo trovato, dice quanti su quanti, e «Mostra nella conversazione» riporta un risultato nel suo contesto con il focus sopra. Vale anche nelle sessioni precedenti. F86.
- Pannello, Attività e Roadmap: la stessa ricerca, in Attività insieme al filtro per tipo, in Roadmap per id e titolo della fase. F86.

### Cambiato
- Pannello, Conversazione: i messaggi scorrono in un'area loro che si apre sugli ultimi, come una chat; un messaggio nuovo ti tiene in fondo solo se c'eri, altrimenti «Nuovi messaggi (N)» ti porta giù (subito, con il movimento ridotto). F86.
- Pannello, Grafo: una linea del tempo. Una riga per reparto, sempre tutti e cinque, e un nodo per ogni turno di un agente (le sue chiamate consecutive, «×N»), una colonna ciascuno in ordine: un agente richiamato dopo un altro torna più a destra, così ogni freccia va avanti, a gomito, da un turno al successivo. È un carosello che si apre sugli ultimi turni, con «Turni precedenti» e «Turni successivi», il conteggio dei turni in vista e le sigle dei reparti ferme a sinistra; un turno apre la sua chiamata nell'inspector. F86.

### Corretto
- Pannello: il pulsante dell'attenzione nella barra in alto lasciava uscire dal bordo un conteggio a due cifre; ora si allarga con il numero e mostra «99+» oltre 99, mentre il suo nome dice il numero reale. F86.

## 1.21.0 — 2026-12-07

### Nuovo
- `check`: avvisi, che non sono errori e non fanno fallire il comando, `doctor` né l'hook Stop. Il primo: più di una fase in corso, con la fase che mostra il pannello. F87.
- Formato del piano: lo stato di fase `sospesa` (`on hold`), per una fase aperta ma in attesa di qualcun altro, nel formato descritto dai direttori e da `check`. F87.
- `doctor`: la lingua del progetto, da `--lang` in `.mcp.json` o dalla configurazione salvata, con un avviso se segue il sistema. F87.
- Il `serverInfo` del server ha il titolo «AIgentrica», per i client che lo mostrano. Claude Code mostra invece la chiave di `.mcp.json`, quindi resta «Aigentrica». F87.

### Cambiato
- Con più fasi in corso, il pannello e `status` mostrano la fase dell'ultimo `task_id` passato ad `agent` nella sessione (per `status`, nelle sessioni salvate), altrimenti la prima in corso; la vista Piano e `status` nominano le altre. F87.
- `init` chiede la lingua del progetto in un terminale; senza, serve `--lang it` o `--lang en`. La lingua va in `.mcp.json` (`--lang`) e in una riga di `AGENTS.md`. Il modulo di configurazione offre italiano o inglese; un valore vuoto già salvato vale ancora come lingua del sistema. F87.
- Il pannello si apre nel browser alla prima chiamata di AIgentrica della sessione, una volta sola, se nessuno lo sta guardando. F87.
- Ogni `/clear` proposto dalle istruzioni del server e dai direttori arriva con il messaggio da incollare dopo: fase, `task_id` e stato da cui ripartire. F87.

### Corretto
- Una fase scritta `on hold` contava come aperta. F87.

## 1.20.0 — 2026-12-06

### Nuovo
- Comando `doctor`: controlla Node, una versione più recente (il controllo della versione già esistente, spento con `--no-update-check`), la registrazione in Claude Code, la configurazione e, in una cartella di progetto, `aigentrica.json`, la versione fissata in `.mcp.json`, le voci di promemoria, hook Stop e `permissions.ask` scritte da `init` e `check` di `plan/` e `audit/`; per ogni voce la causa e il comando che la risolve. Non scrive nulla; esce con 1 se c'è un problema, per la CI. F83.
- Comando `status`: versione, lingua, pannello e storico, la fase aperta con le attività fatte sul totale, l'esito di `check` e l'ultima sessione salvata, senza scrivere né fare richieste. F83.
- Comando `backup`: copia `~/.aigentrica/` (configurazione, risultati di `eval`, storico delle sessioni) in una cartella datata leggibile solo dall'utente; `backup --restore <cartella>` la riporta, e rifiuta se ci sono già dati salvo `--force`. Solo i file di AIgentrica, mai i collegamenti. F83.

## 1.19.0 — 2026-12-06

### Nuovo
- Pannello: un gruppo **Cowork** con due viste. **Conversazione**: la sessione come conversazione, dalla più vecchia: il compito di ogni chiamata, il suo resoconto, le domande con la tua risposta e la nota e gli avvisi del pannello, ognuno con tipo, agente, ruolo e ora, collegato all'agente, all'attività del backlog data con `task_id` e alla sua fase; canali «Sessione» e uno per reparto usato, con i messaggi nuovi dall'ultima volta che hai guardato (contati nel browser), anche nella Ricerca; le sessioni precedenti dello storico si aprono nella stessa vista. **Decisioni**: la tabella «Decisioni» del README del piano con il suo stato (accettata, sostituita con il collegamento a quella che l'ha sostituita, o nessuno), le «Proposte da confermare» della fase in corso e le risposte date nella sessione, con ricerca e filtro per stato, da una rotta nuova di sola lettura, `/api/decisions`. In sola lettura: da qui si scrive solo la risposta a una domanda. F81.
- Pannello: l'inspector di un agente ha la scheda «Conversazione» con i suoi compiti, i resoconti e le domande fatte mentre lavorava. F81.
- Pannello: le domande con risposta restano nello stato della sessione con risposta, nota e ora (al più 100); lo storico delle sessioni tiene l'ora di ogni risposta. F81.

### Corretto
- Pannello: le schede inattive del tema chiaro raggiungono il contrasto AA. F81 (#140).

## 1.18.0 — 2026-12-06

### Nuovo
- Pannello: tre viste nel gruppo Progetto. **Roadmap**: tutte le fasi del piano con stato, attività fatte sul totale (senza le annullate) e issue, in corso, da fare e completate. **Backlog**: tutte le attività di tutte le fasi in una tabella con fase, stato, reparto e priorità, ricerca e filtri nell'indirizzo. **Kanban**: le attività per stato, della fase in corso, di una fase o di tutto il progetto, a corsie per fase o reparto. In sola lettura: lo stato si cambia nel file del piano. Una rotta nuova di sola lettura, `/api/plan`, legge solo i file collegati dal README del piano, e solo quando si apre una vista di Progetto o il piano cambia. F80.
- Pannello: un'attività del backlog di qualsiasi fase si apre nell'inspector con stato, priorità, reparto, criteri e rilievi aperti della fase, i rilievi che cita per id e le chiamate fatte per lei, da tutte le sessioni dello storico, ognuna con il resoconto e le domande poste nel frattempo (rotta `/api/task`). F80.
- Tool `agent`: `task_id` facoltativo (`F3-02`), l'attività del backlog su cui lavora l'agente; se ne controlla solo il formato, si salva con la chiamata e nello storico delle sessioni. Le istruzioni del server chiedono di passarlo durante una fase. F80.
- Formato del piano: colonne facoltative `Stato` (`Status`) e `Reparto` (`Department`) nel backlog, in qualsiasi posizione. `check` ne controlla i valori (uno stato dell'elenco, una sigla o un id di agente del catalogo) e segnala un'attività il cui stato non concorda con «Fatto» quando «Fatto» nomina le attività per id. Un backlog senza le colonne si legge come prima. F80.

### Cambiato
- Pannello: i gruppi della barra laterale si aprono e si chiudono come un accordion, ricordati nel browser; andando a una vista il suo gruppo si apre. F80.

## 1.17.1 — 2026-12-06

### Cambiato
- Lezioni: l'indice delle fasi (`learn/phases.md`) elenca F79, lo studio delle scritture dal pannello, senza concetti nuovi. Il pannello resta in sola lettura: le scritture in `plan/` sono rinviate finché non c'è un caso d'uso reale e i messaggi dal pannello al modello sono esclusi. Nessuna modifica al server né al pannello. F79.

## 1.17.0 — 2026-12-05

### Cambiato
- Pannello: la palette dei suoi mockup di design, nel tema scuro e in quello chiaro: primario blu per pulsanti e controlli selezionati, superfici Material, colori di successo, avviso ed errore; colori dei reparti conservati, con AISA e AIWDA (e il colore di successo) un po' più scuri nel tema chiaro perché ogni testo resti AA WCAG su ogni superficie. Icone e font invariati, nulla caricato dall'esterno. F85.
- Pannello: movimento. Al cambio di vista la vecchia svanisce e la nuova sale (View Transitions, barra laterale e barra in alto ferme); card, metriche, righe e nodi del Grafo entrano brevemente all'apertura di una vista, mai quando i dati si aggiornano; le nuove righe dei flussi entrano; lo sfondo della scheda attiva scorre; le card collegate salgono su hover, pulsanti e toggle rispondono alla pressione; i numeri che cambiano e i badge nuovi danno un solo impulso breve. Solo transform e opacity, al massimo 8 px, nulla di continuo; tutto spento con il movimento ridotto del sistema o con il «Movimento ridotto» del pannello. F85.

### Corretto
- Pannello: con il tema chiaro su un computer impostato in scuro, campi e pulsanti con il bordo erano grigio scuro: gli stili scuri dei componenti seguono ora il tema del pannello, non quello del sistema. F85.

## 1.16.0 — 2026-12-05

### Nuovo
- Storico delle sessioni: chiamate agli agenti, resoconti, domande e risposte di `ask_user` restano sul tuo computer dopo la chiusura del client, in `~/.aigentrica/history/<impronta del progetto>/`, un file JSON Lines per sessione (cartelle 0700, file 0600, nessun percorso scritto, nulla nel progetto). Acceso di predefinito; 90 giorni e 50 sessioni per progetto più un tetto di dimensione, con potatura all'avvio. Lo legge solo il pannello: nessun tool, nulla torna al modello o esce dal computer. F82.
- Pannello: **Sessioni precedenti** in Attività, ognuna si apre con chiamate, resoconti, domande e risposte, e una nota che dice sempre se lo storico è acceso, dove, per quanto e come spegnerlo; lo stato dello storico in Sistema. Due rotte di sola lettura, `/api/history` e `/api/history/session`, la seconda accetta solo gli id delle sessioni elencate. F82.
- Comando `history`: lo stato dello storico, `--clear` per elencare cosa si cancellerebbe e `--clear --yes` per cancellarlo, del progetto o con `--all`. F82.
- Configurazione: chiave `history` («Storico delle sessioni» nel modulo) e opzione `--no-history`. F82.

## 1.15.0 — 2026-12-05

### Nuovo
- Pannello: un rilievo si apre nell'inspector con ciò che dice il suo file d'audit: descrizione, evidenza, motivazione, raccomandazione, luogo, l'issue di GitHub come link e le contestazioni. Una rotta di sola lettura nuova, `/api/finding`, lo legge all'apertura e accetta solo i file d'audit e gli id che il server elenca da sé: niente della richiesta diventa un percorso. Si aprono anche i rilievi di fase. F78.
- Pannello: in Rilievi la ricerca su titolo, id e fonte e il filtro per stato, ogni opzione dei filtri con il suo conteggio, «N di M rilievi» e «Azzera i filtri». F78.
- Pannello: il Piano elenca i rilievi aperti della fase in corso, ognuno apribile nell'inspector, e gli agenti della sessione per reparto; l'inspector della fase e dell'attività portano ai rilievi della fase. F78.
- Pannello: in Valutazioni una sintesi (misure salvate, l'ultima, agenti valutati nella sessione), lo storico per caso e agente con l'ultima misura contro la precedente e l'inspector di una misura (trovati, mancati, falsi, configurazione dichiarata, riferimento). F78.

### Cambiato
- Pannello: Consumo mostra totale, ingresso e uscita degli ultimi 7 giorni contro i 7 precedenti e un grafico dei 14 giorni; le tabelle hanno ingresso e uscita separati. F78.
- Pannello: tolte le cifre in dollari di Consumo (costo equivalente, risparmio della cache, risparmio del modello): i file di Claude Code non hanno prezzi affidabili, e la pagina lo dice. I totali di token che condividi non cambiano. F78.

## 1.14.0 — 2026-12-05

### Nuovo
- Pannello: in Agenti la sotto-vista **Catalogo**, predefinita, con tutti i 56 agenti in schede: nome in codice, ruolo, reparto, stato dalle chiamate della sessione o «mai chiamato», compito e ora dell'ultima chiamata; ricerca, filtri per reparto e per stato e ordine (catalogo, nome, ultima chiamata) nell'indirizzo. Con `--agents` segna chi è fuori squadra. Una rotta di sola lettura nuova, `/api/catalog`, dà solo questi campi, mai il testo dei ruoli. F77.
- Pannello: l'inspector apre anche un agente mai chiamato, con il modello consigliato e la squadra; per l'agente che aspetta mostra la domanda aperta, a cui si risponde lì. F77.

### Cambiato
- Pannello: il **Grafo** prende il posto della mappa a corsie: una colonna per reparto, un nodo per agente con lo stato in forma e testo, una freccia fra due chiamate consecutive («×N» se si ripete), la legenda, «Nascondi i conclusi» e l'elenco «Passaggi». I nodi si raggiungono con Tab. F77.
- Pannello: «Per reparto» confluisce nel Catalogo con il filtro «Usati in sessione»; l'indirizzo di prima porta lì. F77.

## 1.13.0 — 2026-12-05

### Nuovo
- Pannello: la vista **Operazioni** prende il posto di Panoramica, con lo stato della sessione in sei numeri (al lavoro, aspettano te, senza resoconto, domande aperte, rilievi P0 e P1 aperti, token di oggi), ciò che serve da te con la sua azione, gli agenti della sessione e l'attività recente. F76.
- Pannello: vista **Attività** con tutte le chiamate, i resoconti e le domande della sessione, dal più recente, un filtro nell'indirizzo e «Metti in pausa» (WCAG 2.2.2). Le voci di `report` portano la loro ora (`reportedAt`, in aggiunta). F76.
- Pannello: **Cerca** (⌘K o Ctrl K) trova viste, agenti, fasi e rilievi e propone le azioni che funzionano nella sessione. F76.
- Pannello: un **inspector** per un agente, una chiamata, una fase, un'attività del backlog o un rilievo, tenuto nell'indirizzo e chiuso con Esc o Indietro. F76.
- Pannello: lingua (italiano o inglese) e tema (scuro, chiaro o come il sistema) si scelgono dalla barra in alto e dalla nuova vista **Sistema**, con sidebar compressa e movimento ridotto; sono preferenze del browser, mai mandate al server. Il tema chiaro supera WCAG AA. F76.

### Cambiato
- Pannello: la barra laterale raggruppa le viste in Sessione, Progetto, Andamento e Sistema e si comprime alle icone; una barra in alto in ogni vista con posizione, stato del collegamento (icona e testo), ricerca, lingua, tema, «Condividi i totali» e attenzione. Gli indirizzi della 1.12 continuano a funzionare. F76.
- Pannello: scala tipografica, raggi e durate dei movimenti come token di design; lo stato premuto dei toggle usa il colore primario. F76.

## 1.12.0 — 2026-12-03

### Nuovo
- Il file di fase può indicare la sua issue di GitHub con una riga facoltativa «**Issue**: #12» o con l'indirizzo completo dell'issue. Il pannello la mostra come link sotto l'obiettivo della fase in corso: per «#12» ricava l'indirizzo dal remote `origin` del repository del codice (quello di `aigentrica.json`, se c'è), senza rete e senza chiamare GitHub; senza un `origin` su GitHub mostra «#12» come testo. `check` segnala un valore in un'altra forma. F74.

### Cambiato
- Modello di `init`: CONVENTIONS §2.6 spiega il campo «Issue» e i lavori paralleli con `claude --worktree`, una sessione per worktree, con i limiti (pannello e indice per cartella); il `gitignore` ignora `.claude/worktrees/`; `plan/00-base.md` ha il campo in un commento. F74.
- Impara: la lezione «Lavorare per fasi» aggiunge l'issue della fase e i lavori paralleli.

## 1.11.0 — 2026-12-03

### Nuovo
- `check --hook`: legge l'input `Stop` di Claude Code e, con contraddizioni in `plan/` o `audit/`, stampa `{"decision":"block"}` con le contraddizioni e il loro `file:riga` (al massimo dieci), così la risposta non si chiude. Blocca una volta sola per risposta (`stop_hook_active`); errori di formato e guasti non bloccano mai, e il codice di uscita è sempre 0. La cartella è quella indicata, altrimenti `CLAUDE_PROJECT_DIR`, altrimenti il `cwd` dell'input. F73.
- `init` scrive l'hook `Stop` in `.claude/settings.json`: `npx -y --prefer-offline @aigentrica/mcp@<versione> check --hook`, con un timeout di 30 secondi (circa 0,6 s per risposta dalla cache di npx). Con `--existing` o `--for` e un file di impostazioni già presente lo aggiunge a `hooks.Stop`, tenendo il resto; `--no-stop-check` lo lascia fuori. F73.

### Cambiato
- Impara: la lezione «Modello, harness e metodo» aggiunge il check alla fine della risposta.

## 1.10.0 — 2026-12-03

Non pubblicata su npm: le sue novità sono arrivate su npm con la 1.11.0, il 2026-12-03.

### Nuovo
- Il modello di fase di `init` finisce con la sezione «Retrospettiva»: cosa cambiare nel modo di lavorare, ogni punto come «nessun cambiamento», una riga nuova in «Decisioni» o un'attività di una fase futura. CONVENTIONS §13.7 del modello la chiede alla chiusura di una fase. F72.
- `check` segnala una sesta contraddizione: una fase `completata` con la «Retrospettiva» («Retrospective») presente ma vuota, o con il solo commento del modello. Una fase senza la sezione non è segnalata, così le fasi chiuse prima non danno errori. F72.
- La tabella delle decisioni del modello ha la colonna «Stato»: «accettata», oppure «sostituita da «Tema»» per una decisione che una successiva sostituisce, e che tiene la sua riga. `check` segnala una decisione sostituita da un tema che non c'è nella tabella. F72.

### Cambiato
- «Verifiche» del modello chiede ogni criterio di accettazione con la sua evidenza, non solo i comandi eseguiti. AGENTS.md del modello dice che le regole del progetto stanno nel repository, non solo nella memoria dell'assistente. F72.
- Impara: la lezione «Lavorare per fasi» aggiunge lo sguardo indietro a fine fase e le decisioni sostituite da successive.

## 1.9.0 — 2026-12-02

### Nuovo
- `init` scrive in `.claude/settings.json` regole `permissions.ask` di Claude Code per `git push`, `git merge`, `gh pr merge`, `npm publish` e `vercel`: Claude Code chiede il sì dell'utente prima di lanciarli, qualunque cosa ricordi il modello. Con `--existing` e un file delle impostazioni già presente si aggiungono solo le regole mancanti in fondo a `permissions.ask`, conservando il resto, i rientri e i fine riga; `--no-confirm` le lascia fuori. Con `--for` stanno accanto a `additionalDirectories`. F69.
- `check` segnala una quinta contraddizione: una fase `completata` con la sezione delle verifiche («Verifiche», «Checks», o le forme più vecchie «Esito», «Outcome», «Verifica») assente, vuota o senza un comando fra backtick con il suo esito sulla stessa riga. F69.
- Impara: lezione 11, «Modello, harness e metodo», e il termine «Harness» nel glossario.

## 1.8.0 — 2026-12-01

### Cambiato
- Il pannello locale è rifatto con React e l'aspetto del sito (Inter e JetBrains Mono arrivano con il pacchetto, con la SIL Open Font License; nessuna risorsa esterna). Sei viste in una barra laterale, un menu sul telefono: Panoramica (ciò che aspetta te, agente attivo, fase, rilievi, token di oggi e degli ultimi 7 giorni, gli ultimi passaggi fra i reparti), Agenti (cronologia, per reparto, mappa, subagent di Claude Code, con uno stato esplicito per chiamata e il dettaglio di ogni agente in un pannello laterale), Piano, Rilievi (filtri nell'indirizzo, fonte da copiare o link al piano), Valutazioni (agenti da valutare, codici delle valutazioni inviate, misure di `eval`) e Consumo (grafico per giorno e tabelle). F66.
- Le domande di `ask_user`, gli agenti da valutare e gli avvisi stanno in un pannello «Serve la tua attenzione» che si apre da ogni vista; una domanda ritirata dalla sessione lo dice, con la nota scritta fin lì da copiare.
- L'invio dei totali e delle misure apre una finestra con le righe esatte, la conferma e l'esito, con «Riprova».
- Quando la sessione finisce un banner dice di che ora sono i dati, e i moduli restano disabilitati finché il collegamento non torna.
- L'API del pannello (`/api/*`) e le dipendenze runtime del server non cambiano; il pacchetto cresce di circa 0,6 MB scompattato.

## 1.7.0 — 2026-12-01

### Nuovo
- `init <cartella> --for <codice>` crea una cartella d'appoggio accanto al codice, un repository git a sé con un primo commit: i file di `--existing`, `aigentrica.json` con il percorso del codice, un `CLAUDE.md` che importa anche l'`AGENTS.md` o il `CLAUDE.md` del codice, e `.claude/settings.json` con `permissions.additionalDirectories` sul codice. Nella cartella del codice non viene scritto nulla. F65.
- Da una cartella con `aigentrica.json` (solo `{ "code": "<percorso relativo>" }`, al massimo 4 KB) le istruzioni del server dicono dove sta il codice, e il pannello mostra branch e file cambiati di entrambi i repository, con le etichette «piano» e «codice». Un file non utilizzabile è un avviso nel pannello; il server funziona come prima.

## 1.6.0 — 2026-12-01

### Nuovo
- Un agente può contestare il rilievo di un altro agente: le regole comuni dei cinque reparti dicono come (evidenza contraria verificata, scritta nel rilievo contestato come `contestazioni` con `da`, `evidenza` e `stato: aperta`; il direttore del reparto che l'ha emesso propone `accolta` o `respinta` con `deciso_da` e `motivo`, e l'utente conferma). `check` segnala un rilievo chiuso con una contestazione aperta come contraddizione, con l'evidenza di entrambi; una contestazione decisa senza `deciso_da`, o senza evidenza, è un errore di formato. Il pannello la mostra fra le contraddizioni. F63.

## 1.5.0 — 2026-12-01

### Nuovo
- `eval` misura la squadra di un reparto: con il direttore come agente (`AISA-01` su `aisa-warehouse-manager`, `AIBPD-01` su `aibpd-turnio`) il direttore riceve il compito di reparto della scheda, sceglie e carica gli specialisti, e il rapporto dice quale agente ha trovato ogni rilievo. L'abbinamento e il valutatore alla cieca lavorano sull'unione delle tabelle della scheda; il risultato aggiunge la squadra e, per agente, i difetti trovati e i falsi. La soglia è rispetto alla base misurata del reparto (F62-03). Questi risultati non si inviano con `share_usage`. F62.
- `eval` ha il caso `orchestration-newsletter`: `start` dà i passi, `judge` con `session` legge un file di sessione di Claude Code (solo un `.jsonl` dentro `~/.claude/projects/`, solo le chiamate ai tool) e conta i criteri C1–C6, con C7 dichiarato da `panel`. Dal terminale: `eval judge orchestration-newsletter sessione.jsonl --panel`. Il pannello mostra queste righe come criteri. F62.

## 1.4.0 — 2026-12-01

### Nuovo
- `share_usage` accetta `what: "measurements"` per inviare a https://aigentrica.it/api/eval i risultati di `eval` degli ultimi 12 mesi (al massimo 100), con gli stessi due passi dei totali di token: un'anteprima con un codice, poi l'invio di esattamente ciò che si è visto. Ogni riga ha caso, agente, modello, effort e client ricondotti sul computer a elenchi chiusi (il resto diventa «altro»), versione del pacchetto, giorno, gli id dei difetti trovati e i conteggi; la chiave è lo SHA-256 del nome del file del risultato. Niente testo libero, token, ora né percorsi. I risultati i cui difetti non corrispondono più al caso attuale restano fuori. Anche questo si spegne con `--no-ratings`. F61.
- Nel pannello, in «Consumo», il pulsante «Invia le misure» con l'anteprima.
- L'export `@aigentrica/mcp/eval`: i casi di prova, i difetti attesi, i riferimenti e la soglia di F24, senza SDK né zod.

### Corretto
- Il lockfile prende `cross-spawn` 7.1.2 (GHSA-ghv9-86vm-4v8m); le installazioni da npm lo ricevono già nell'intervallo dell'SDK.

## 1.3.0 — 2026-11-30

### Nuovo
- Tool e comando `eval` (`aigentrica-mcp eval start|submit|judge`): misura un agente su cinque casi di prova inclusi nel pacchetto, uno per reparto (`aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager`, `aiwda-turnio-dashboard`), con il metodo delle nostre misure. `start` copia il progetto del caso in una nuova cartella temporanea e restituisce il testo dell'agente con il compito; `submit` abbina i rilievi del rapporto ai difetti attesi per file e ancora, senza modello, e restituisce il compito di un valutatore alla cieca; `judge` conta trovati, mancati, falsi ed extra validi, applica la soglia rispetto al riferimento di Opus e salva il risultato in `~/.aigentrica/eval/`. Nessun modello lato server e nessuna rete. F60.
- Il pannello mostra le misure in «Consumo», con la configurazione dichiarata, i conteggi, la soglia e i token.
- Il pacchetto contiene `examples/` (casi, progetti e `cases/references.json` con i conteggi delle nostre misure): circa 0,85 MB in più spacchettato.

### Cambiato
- I rilievi letti da `check` accettano due campi facoltativi, `file` e `where` (`dove`).

## 1.2.0 — 2026-11-30

### Incompatibile
- Per chi importa il pacchetto (l'uso del server con `npx` non cambia): l'export `./CHANGELOG.en.md` non c'è più e `./CHANGELOG.md` ora è in inglese (l'italiano in `./CHANGELOG.it.md`); i percorsi `source` degli agenti stanno in `agents/<reparto>/<lingua>/`; `@aigentrica/mcp/catalog` non esporta più `SUBAGENTS_DIR`, e `subagentIds` riceve la cartella dei subagent. F59.

### Cambiato
- Repository e pacchetto sono in inglese, con una cartella per lingua per i contenuti localizzati: `agents/<reparto>/it/` e `agents/<reparto>/en/`, con la biblioteca in `library/` (prima `biblioteca/`) e le fonti in `sources.json` (prima `fonti.json`, con i valori `free`, `paid` e `cited`); lo starter italiano in `starter/it/` accanto a `starter/en/`. Tool, prompt, id, nomi in codice e testi dati al modello non cambiano. F59.
- `CHANGELOG.md` ora è in inglese e `CHANGELOG.it.md` in italiano, come i README; il pacchetto li esporta tutti e due (`CHANGELOG.en.md` non c'è più). L'indice delle fasi di «Impara» è `learn/phases.md` (prima `learn/fasi.md`).
- I messaggi non localizzati (alcuni errori del server e dei comandi) sono in inglese.

### Corretto
- `init` crea di nuovo `.env.example`: i pacchetti pubblicati non contenevano quello dello starter.
- `init --subagents` in italiano copia subagent che puntano a `plan/` e `docs/` del progetto, invece che ai percorsi del repository di AIgentrica.

## 1.1.0 — 2026-11-29

### Nuovo
- CLI di sola lettura, senza avviare il server: `aigentrica-mcp list [REPARTO]`, `agent ID [--task "…"]` e `library ID SCHEDA…` stampano gli stessi testi dei tool `list_agents`, `agent` e `library`, da usare fuori da un client MCP (per esempio `… agent aisa-12 --task "…" | claude -p`). Codici d'uscita: 0 riuscito, 1 non trovato, 2 uso sbagliato. «Dal terminale» nel README. F58.

### Cambiato
- Istruzioni del server più corte: il formato di `plan/` passa nella descrizione di `check` e nel testo dei direttori (gli agenti -01), dove serve.

## 1.0.0 — 2026-11-28

### Incompatibile
- Nuovo nome: Agentrica diventa **AIgentrica**, il pacchetto `@aigentrica/mcp` (prima `@agentrica/mcp`, che non riceve più aggiornamenti), il comando `aigentrica-mcp`, il server `aigentrica` in Claude Code e in `.mcp.json`, i tool `mcp__aigentrica__…`, la configurazione in `~/.aigentrica/config.json`, il sito su https://aigentrica.it. Id, nomi in codice, tool e prompt non cambiano. Come passare: «Se usavi Agentrica» nel README. F54.

### Cambiato
- Al primo avvio la configurazione salvata in `~/.agentrica/config.json` viene copiata in `~/.aigentrica/config.json`, se lì non ce n'è già una; il vecchio file resta.
- `add` e `install` tolgono la vecchia registrazione `agentrica` di Claude Code nello stesso ambito e segnalano quelle negli altri ambiti, con il comando per toglierle.
- Valutazioni, totali di token e progetti proposti vanno a https://aigentrica.it.

## 0.22.0 — 2026-11-28

### Nuovo
- Export `@agentrica/mcp/learn`: lezioni e glossario di «Impara», il percorso sull'IA del sito, in italiano e inglese (`loadLessons`, `loadGlossary`), dalla cartella `learn/` inclusa nel pacchetto. F53.

### Corretto
- Il catalogo non prende più per una sezione un titolo «## » scritto dentro un blocco di codice.

## 0.21.0 — 2026-11-28

### Nuovo
- Pannello, pagina Agenti: due viste scelte con due pulsanti, «Per reparto» (una riga per agente, con il numero di chiamate, anche se il reparto torna) e «Mappa» (corsie per reparto in SVG, con il percorso della sessione); la vista scelta resta nell'indirizzo (`#agents/map`). F52.

### Cambiato
- Il pannello tiene in memoria le ultime 100 chiamate agli agenti invece di 20.

## 0.20.0 — 2026-11-27

### Cambiato
- Modello consigliato per altri 6 agenti, misurato sui casi di prova (F51, `examples/risultati/2026-11-27-ondata-4.md`): Sonnet per AICA-06 Identity & Access Management, AICA-08 Incident Response, AIPCA-03 Privacy Legal, AISA-03 Functional Analyst, AISA-06 Full Stack; Haiku per AICA-12 Security Awareness. Si vede in `list_agents`, nel testo dell'agente e nei subagent di `init --subagents`. AIPCA-09 e AISA-04 restano sul modello della sessione: su Sonnet avevano falsi in più.
- README: tabella dei modelli consigliati con i 39 agenti misurati; gli altri 17 restano sul modello della sessione, ciascuno con il motivo (direttori, ruoli di giudizio, auditor, soglia non superata).

## 0.19.0 — 2026-11-27

### Cambiato
- Modello consigliato per altri 6 agenti, misurato sui casi di prova (F50, `examples/risultati/2026-11-27-ondata-3.md`): Sonnet per AIWDA-04 Information Architect, AIWDA-05 UI Designer, AIWDA-06 Design System, AIWDA-07 Dashboard & Data Visualization, AIWDA-08 Accessibility, AIWDA-10 UX Writer. Si vede in `list_agents`, nel testo dell'agente e nei subagent di `init --subagents`. AIWDA-02, 03 e 09 restano sul modello della sessione: su Sonnet avevano un falso in più.
- README: tabella dei modelli consigliati con i 33 agenti misurati; gli altri 23 restano sul modello della sessione.

## 0.18.0 — 2026-11-27

### Cambiato
- Modello consigliato per altri 10 agenti, misurato sui casi di prova (F49, `examples/risultati/2026-11-27-ondata-2.md`): Sonnet per AIBPD-02 Market Research, AIBPD-03 Product Innovation, AIBPD-04 Product Manager, AIBPD-06 Business & Financial, AIBPD-07 Growth & Monetization, AIBPD-08 Product Marketing, AIBPD-09 Sales & Revenue, AIBPD-10 Business Development, AIBPD-11 Customer Success, AIBPD-12 Portfolio & Roadmap. Si vede in `list_agents`, nel testo dell'agente e nei subagent di `init --subagents`.
- README: tabella dei modelli consigliati con i 27 agenti misurati; gli altri 29 restano sul modello della sessione.

## 0.17.1 — 2026-11-26

### Cambiato
- Istruzioni del server: una richiesta di una funzione nuova parte dal direttore business anche su un progetto nuovo, con lo stack non ancora scelto o F0 da fare. Prima il modello partiva spesso dal software per la base tecnica.

### Corretto
- `check` distingue un file che manca da uno che non si legge. Con i permessi minimi del README (permission model di Node) dice che l'accesso è negato e come darlo, invece di rispondere «nessun problema di formato». Un file di fase che è un link fuori dal progetto ora si dice «non si può leggere» e non «non trovo». Il comando con una cartella che non si legge non dice più «Non trovo la cartella».

## 0.17.0 — 2026-11-25

### Nuovo
- Pannello: avvisi in una zona sola, uguale in ogni pagina (versione nuova, `plan/` cambiato senza agenti, piano da creare, errori di formato e contraddizioni), ciascuno su una riga con il conteggio e cosa fare, e un «Dove» a scomparsa con i punti `file:riga` da copiare.
- Pannello, Sessione: in cima «Serve la tua attenzione» con le scelte da prendere e gli agenti da valutare, solo quando c'è qualcosa.
- Pannello, testata: versione del server, ora dell'ultimo aggiornamento, link al sito nella lingua del pannello.
- Pannello, Rilievi: filtro per priorità accanto a quello per reparto.

### Cambiato
- Pannello, Piano: attività fatte sul totale con una barra, priorità con la motivazione sotto l'attività, esito con il segno ✓, fasi completate sul totale ed elenco delle fasi a scomparsa. Sul telefono la pagina è lunga circa un terzo.
- Pannello, Consumo: sintesi in alto, dettaglio a schede (giorno, agente, modello, sessione) con una tabella per volta, condivisione in fondo; il risparmio del modello compare solo se c'è.
- Pannello: bersagli di almeno 44 px, regioni live che parlano solo quando cambia qualcosa, schede che vanno a capo sul telefono.

### Corretto
- Lo stato di una fase vale per la sua prima parola: «completata (0.10.0)» è completata, nel pannello e in `check`. Prima la «Fase in corso» poteva essere una fase già chiusa.
- Con `--no-ratings` la scheda «Valutazioni» non compare più.

## 0.16.0 — 2026-11-25

### Nuovo
- Comando `npx @agentrica/mcp reminder [cartella]`: aggiunge il promemoria a `.claude/settings.json` di un progetto già avviato (installato con `add`, o con un `settings.json` che `init --existing` non tocca). Lascia com'è il resto del file, con il suo rientro e i suoi fine riga, non ripete il promemoria se c'è già e non tocca un file che non è nella forma di Claude Code.

### Cambiato
- Pannello: le contraddizioni stanno in una casella a sé, separata dagli errori di formato, ciascuna con il suo titolo.

### Corretto
- `check` dà la riga di un JSON illeggibile quando Node la scrive nel messaggio dell'errore.

## 0.15.1 — 2026-11-25

### Corretto
- I README del pacchetto riportano i comandi di questa versione: la 0.15.0 li aveva della 0.13.0. Descrizione npm senza il numero di agenti.

## 0.15.0 — 2026-11-25

### Nuovo
- Controllo del formato di `plan/` e `audit/`, senza modelli: tabelle e sezioni, campi obbligatori, id univoci, file delle fasi che esistono, priorità, evidenza dei rilievi chiusi; con file e riga. Segnala anche le contraddizioni (stesso rilievo con valori diversi in due file, rilievo chiuso senza evidenza, fase completata con attività P0 senza esito) con entrambe le posizioni, senza scegliere. Si usa con il tool `check`, con il comando `npx @agentrica/mcp check [cartella]` (esce con 1 se trova qualcosa, per la CI) e nel pannello.
- Il tool `report` salva sempre il resoconto e, se nel passaggio di consegne mancano esito, rilievi o domande aperte, lo dice al modello.

### Cambiato
- Pannello: gli errori di formato vengono dal controllo, quindi un file malformato si vede anche se non è della fase aperta. I rilievi nel formato del reparto design (`observations`) si leggono.
- Istruzioni del server: dopo aver scritto in `plan/` o `audit/`, controllarne il formato con `check`.

### Corretto
- Una `|` con la barra inversa (`it\|en`) resta nella cella della tabella invece di dividerla.

## 0.14.0 — 2026-11-25

### Nuovo
- Regole comuni una volta per reparto: il server ricorda, per la sessione, i reparti di cui ha già inviato regole comuni e indice della biblioteca. Il primo agente del reparto li riceve interi, i successivi un riferimento che dice come riaverli, con le schede del proprio ruolo; file di ruolo e compito restano interi. Uno specialista in più di un reparto già caricato pesa dal 54 al 59% in meno (da 3,6 a 5,1 KB).
- Parametro `full_rules` del tool `agent`: regole e indice interi anche se già inviati, dopo `/compact` o in un contesto nuovo. Lo citano le istruzioni del server e il riferimento.

### Cambiato
- I subagent di `init --subagents` chiamano `agent` con `full_rules` true come primo passo, perché hanno un contesto loro. Nei progetti già creati il riferimento dice di richiamare `agent` con `full_rules` se le regole mancano.
- Passaggi di consegne fra agenti: istruzioni del server, testo del direttore e dello specialista e `AGENTS.md` dei progetti nuovi chiedono un passaggio breve (esito, rilievi con l'evidenza, domande aperte) invece della risposta intera del precedente.
- I prompt degli agenti restano con il testo intero.

## 0.13.0 — 2026-11-24

### Nuovo
- Promemoria a ogni richiesta: `init` (anche `--existing`) scrive `.claude/settings.json` con un hook `UserPromptSubmit` di Claude Code che ricorda al modello di caricare l'agente adatto, perché le istruzioni del server arrivano solo all'avvio. Il comando è uguale su Mac, Windows e Linux e non manda niente fuori; `--no-reminder` non lo scrive, e se il file esiste già `init --existing` non lo tocca e dice come aggiungerlo a mano.
- Pannello: se un file di `plan/` cambia dopo l'avvio del server e nella sessione non è stato caricato nessun agente, la pagina Sessione lo dice in alto; l'avviso sparisce al primo agente.
- README: tabella «Cosa resta sul computer», per ogni tool, comando e pagina cosa esce, verso chi e quando.

### Cambiato
- Istruzioni del server: una frase su cosa esce dal computer (solo `rate_agent`, `share_usage` e `submit_project` dopo il sì dell'utente, e il controllo della versione).

## 0.12.0 — 2026-11-24

### Cambiato
- Modello consigliato per altri 12 agenti, misurato sui casi di prova (F37, `examples/risultati/2026-11-23-ondata-1.md`): Haiku per AICA-09 Vulnerability Management; Sonnet per AICA-03 AppSec, AICA-05 Network, AICA-07 SOC, AIPCA-05 Privacy Security, AIPCA-06 Data Governance, AIPCA-07 Vendor, AIPCA-08 Diritti degli interessati, AISA-05 Frontend, AISA-07 Database, AISA-10 DevOps, AISA-11 Performance. Si vede in `list_agents`, nel testo dell'agente e nei subagent di `init --subagents`.
- README: tabella dei modelli consigliati con i 17 agenti misurati; gli altri 39 (direttori e ruoli di giudizio per scelta, gli altri non misurati o sotto la soglia) restano sul modello della sessione.

## 0.11.1 — 2026-11-23

### Cambiato
- Istruzioni del server e README: l'ordine fra reparti comprende il Code Reviewer prima dell'ultima conferma, come in `AGENTS.md`.
- README: Agentrica si presenta come server MCP con agenti IA organizzati in reparti, non più come società fittizia.

## 0.11.0 — 2026-11-22

### Nuovo
- `init --existing` per un progetto già avviato: scrive solo i file che mancano, salta quelli presenti e li elenca, non fa commit; niente F0 «base tecnica», CI, `.nvmrc` ed `.env.example`, e il piano parte senza fasi. Se c'è già un `CLAUDE.md` dice di aggiungere `@AGENTS.md`.
- Istruzioni del server: formato di `plan/`, con la proposta di crearlo leggendo il codice se manca, e sessioni per fase: la pianificazione scrive solo `plan/`, si fa confermare e propone `/clear`; una fase per sessione, con `/clear` alla chiusura.

### Cambiato
- Pannello: senza `plan/README.md`, o con un piano senza fasi, un'informazione con le strade per crearlo (`init --existing` o la richiesta a Claude) invece di un errore.
- `AGENTS.md`, `CONVENTIONS.md` e `plan/README.md` dei progetti nuovi: la pianificazione è una sessione a sé e ogni fase si apre in una sessione nuova.
- Istruzioni del server con un test sulla lunghezza: entro i 4096 caratteri oltre i quali Claude Code le tronca.

## 0.10.0 — 2026-11-22

### Incompatibile
- `init` non copia più i subagent in `.claude/agents/`: gli agenti si consultano dal server con `agent`, uno alla volta. Con `--subagents` li copia, e ogni subagent ha fra i `tools` `mcp__agentrica__agent` e `mcp__agentrica__library` e come primo passo carica il suo agente dal server, così compare nel pannello.

### Nuovo
- Gerarchia: `list_agents` segna il direttore di ogni reparto; il testo del direttore dice come coordinare gli specialisti, quello di uno specialista a chi riporta e di caricare prima il direttore.
- Pannello: gli agenti in uso in ordine di chiamata, con il direttore segnato, e una sezione a parte «Subagent di Claude Code» con tipo, descrizione e stato dei subagent avviati nella sessione, letti dai file che Claude Code salva per il progetto.
- Tool `report`, con il pannello: il resoconto di ciò che un agente ha fatto, che il testo dell'agente chiede a fine compito; il pannello lo mostra sotto l'agente, con il compito intero.
- Pannello: gli agenti in una pagina propria, «Agenti», come albero per reparto (una colonna per reparto, il direttore in cima, il numero d'ordine sulla scheda); la Sessione mostra gli ultimi tre.
- Pannello: le valutazioni in una pagina propria, «Valutazioni», con il numero degli agenti da valutare nel menu; un avviso quando un agente nuovo si mette al lavoro o c'è un agente da valutare, anche come notifica di sistema se la attivi.

### Cambiato
- Gli agenti si usano anche senza nominarli: regola principale in testa ad `AGENTS.md` dei progetti nuovi e nelle istruzioni del server, ogni lavoro sul progetto passa dagli agenti; le decisioni di F0 le propone il direttore software, e le domande all'utente passano da `ask_user`.
- Istruzioni del server: direttore prima degli specialisti, un agente alla volta, ordine fra reparti, `agent` invece dei subagent locali salvo richiesta dell'utente.
- Il modello consigliato non chiede più di affidare il compito a un subagent.
- `AGENTS.md` dei progetti nuovi: sezione «Come si consulta un agente»; README dei reparti senza subagent di predefinito.

### Corretto
- Pannello: il colore del reparto negli agenti in uso e nei moduli di valutazione; il compito non si tronca più a 120 caratteri; l'ora di avvio dei subagent viene dal loro transcript, e un subagent i cui file Claude Code scrive in un formato diverso compare lo stesso, con «formato non riconosciuto», invece di sparire.

## 0.9.0 — 2026-11-22

### Incompatibile
- Tool, comandi e argomenti in inglese, senza alias: `elenca_agenti` → `list_agents` (`reparto` → `department`), `agente` → `agent` (`compito` → `task`), l'argomento `compito` dei prompt degli agenti → `task`, `/mcp__agentrica__valuta` → `/mcp__agentrica__rate` (`agente` → `agent`), `/mcp__agentrica__progetto` → `/mcp__agentrica__project` (`rimuovi` → `remove`), `/mcp__agentrica__configura` → `/mcp__agentrica__configure`. I nomi dei prompt degli agenti (`aisa-02-software`) non cambiano.

### Nuovo
- Agenti in due lingue: file di ruolo, regole comuni, README dei reparti e schede della biblioteca anche in inglese, in `agents/<agenzia>/en/`. Il server si ferma con un errore chiaro se un file non ha il gemello o se le sezioni non coincidono.
- Lingua del server: istruzioni, risposte dei tool, testo degli agenti, moduli, messaggi di `install`, `add` e `init` e pannello in italiano o in inglese. Di predefinito la lingua del sistema (italiano se è l'italiano, altrimenti inglese); si sceglie con `--lang it` o `--lang en`, anche in `install` e `add`, o con la voce «Lingua» della configurazione (`lang` in `~/.agentrica/config.json`).
- `init` crea il progetto nella lingua scelta: in inglese starter e subagent vengono da `starter/en/`; `agents/` si copia con le due lingue.
- Il pannello legge piani e audit in italiano e in inglese (`## Phases`, `**Goal**`, `## Done`, chiavi `findings`, `title`, `priority`, `status`).
- Questo file in inglese, `CHANGELOG.en.md`, con tutte le versioni dalla 0.1.0.

### Cambiato
- I link alle note legali nei moduli di valutazione, dei totali di token e dei progetti portano alla pagina nella lingua del server (`/it/note-legali` o `/en/legal`).
- Un progetto proposto senza nome da mostrare parte con l'autore vuoto: il sito scrive «Utente di Agentrica» o «Agentrica user» nella lingua della pagina.

## 0.8.1 — 2026-11-22

### Corretto
- Pannello: un agente usato all'inizio di una sessione lunga resta fra quelli da valutare; prima usciva dall'elenco dopo 20 chiamate ad altri agenti.
- `/mcp__agentrica__progetto` con un testo che non è il codice di una proposta: il messaggio spiega che per proporre un progetto il comando si lancia senza argomenti.

### Cambiato
- `add` e `install` avvisano se Agentrica è registrato anche in un altro ambito di Claude Code (user, project o local), con il comando per togliere la registrazione che non serve.
- Regole comuni dei reparti: un agente ferma solo i processi che ha avviato, per PID, mai per nome.
- AIWDA-08 · GACRUX cita i criteri WCAG giusti per l'indicatore di focus (2.4.7) e per `autocomplete` (1.3.5).
- Biblioteca AIWDA: EN 301 549 (in Gazzetta è citata la V3.2.1, non ancora la V4.1.1) e D.lgs. 82/2022 (microimprese, periodi transitori, vigilanza e sanzioni).
- I subagent copiati da `init` rimandano alle schede della biblioteca del loro reparto.
- README inglese: sezione dei modelli consigliati.

## 0.8.0 — 2026-11-21

### Nuovo
- Configurazione con un modulo: squadra, pannello, valutazioni e avviso di versione si scelgono alla prima chiamata ad Agentrica della sessione (se il client mostra moduli) o con il comando `/mcp__agentrica__configura`. Le scelte si salvano in `~/.agentrica/config.json`, solo sul tuo computer, e valgono dalla sessione successiva; le opzioni del comando del server hanno la precedenza.
- Comando `/mcp__agentrica__progetto` e tool `submit_project`: proponi un tuo progetto per la pagina dei progetti del sito anche senza account GitHub, con un link https qualsiasi, consenso e licenza. Parte solo dopo il modulo o l'anteprima confermata; ricevi un codice per ritirarlo (`/mcp__agentrica__progetto` con `rimuovi`). `--no-ratings` lo toglie.
- Comando `/mcp__agentrica__valuta`: apre il modulo di valutazione per l'ultimo agente usato o per quello indicato, anche in una sessione con un solo agente; senza moduli passa a `rate_agent`.

### Corretto
- Client che dichiarano i moduli ma li chiudono senza mostrarli (l'estensione VS Code di Claude Code): un modulo chiuso in meno di 300 ms vale come non mostrato. Non si salva la configurazione, e per il resto della sessione la valutazione torna al flusso di `rate_agent` proposto dall'agente.

### Cambiato
- Pannello locale acceso di predefinito, con `open_panel` e `ask_user`: «apri il pannello» funziona subito dopo l'installazione. `--no-panel` o la configurazione lo spengono; `--panel` resta valido. Con il permission model di Node senza rete o processi figli il pannello non parte e il server continua. `init` non scrive più `--panel` nel `.mcp.json`.
- Il server scrive un file, la configurazione, e solo dopo il modulo; con il permission model di Node non lo legge né lo scrive.

## 0.7.1 — 2026-11-19

### Corretto
- `install` e `add` su Windows: npm e claude installati con npm (file `.cmd`) partivano con la cartella sbagliata e cercavano `node_modules\npm\bin\npm-cli.js` nel progetto corrente, e `install` si fermava con «npm install -g non riuscito». Ora il nome del comando passa a cmd senza virgolette.

## 0.7.0 — 2026-11-19

### Nuovo
- Modello consigliato per ruolo, misurato sui casi di prova: Haiku per AISA-08, Sonnet per AICA-04, AIPCA-02, AISA-09 e AIBPD-05, il modello della sessione per gli altri. Lo dicono `elenca_agenti`, il testo dell'agente e il campo `model:` dei subagent copiati da `init`; la scelta resta tua.
- Pagina «Consumo» nel pannello: token spesi per agente, modello, sessione e giorno, letti dai file di Claude Code del progetto (solo numeri), con il risparmio della cache e quello stimato del modello.
- Biblioteca degli agenti: schede di nozioni recenti per ogni reparto, con fonte, versione e date di verifica e scadenza. Il testo dell'agente ne ha l'indice; il tool `library`, in sola lettura, restituisce una scheda del reparto dell'agente.
- Tool `share_usage` e pulsante «Condividi i totali con Agentrica» nel pannello: dopo l'anteprima delle righe esatte, inviano al sito i totali di token degli ultimi 30 giorni per sessione, giorno, agente, modello ed effort, senza testi né nomi di file. Parte solo dopo la tua conferma; `--no-ratings` lo toglie insieme a `rate_agent`.

### Cambiato
- Regole comuni dei reparti: su un modello più piccolo, un rilievo P0 o P1 o un dubbio passano al riesame del direttore o di un revisore sul modello più grande; le nozioni datate si citano dalla biblioteca, con fonte e data.
- README: la sezione «Messi alla prova» diventa «Mostra il tuo progetto», con la issue e il topic `agentrica` per comparire sul sito.

## 0.6.0 — 2026-11-18

### Nuovo
- `npx -y @agentrica/mcp@0.6.0 install`: installa il pacchetto sul computer con `npm install -g` e lo registra in Claude Code per tutti i tuoi progetti. Lo stesso comando su Mac, Windows e Linux; per aggiornare lo rilanci con la versione nuova.
- `npx -y @agentrica/mcp@0.6.0 add`: registra in Claude Code il server avviato con npx, senza installare nulla; `--project` scrive `.mcp.json` per il team, `--local` vale solo per il progetto corrente.
- La valutazione la chiede il server con un modulo del client (elicitation MCP): quando carichi un altro agente, per quello di prima, e dopo 30 minuti d'uso. Una volta per agente; se rifiuti non te la chiede più. I client senza moduli hanno il flusso di prima.
- Avviso di versione nuova: all'avvio il server chiede al registro npm qual è l'ultima versione (nessun dato inviato) e, se ce n'è una più nuova, lo dice con il comando per aggiornare, nella risposta di un tool e nel banner del pannello. `--no-update-check` spegne il controllo.
- Questo file, `CHANGELOG.md`, al posto della sezione «Versioni» del README.

### Cambiato
- Il pannello scrive il nome del reparto accanto alla sigla: «reparto AISA · Software».
- Senza moduli, l'invito a valutare l'agente sta in fondo al suo testo, dopo il compito.

### Corretto
- Su Windows `init` scrive nel `.mcp.json` `cmd /c npx`: con `npx` da solo Claude Code non avviava il server.

### Incompatibile
- I prompt hanno il reparto nel nome: `aisa-02` diventa `aisa-02-software` (anche `-business`, `-cybersecurity`, `-privacy`, `-design`), così il menu dei comandi mostra il reparto. Restano uguali l'id dell'agente (`AISA-02`), il nome in codice, l'argomento del tool `agente` e `--agents`.

## 0.5.0 — 2026-11-17

### Nuovo
- Valutazione degli agenti: tool `rate_agent` in due passi, con anteprima e codice; sezione «Valuta gli agenti» nel pannello; proposta a fine lavoro e promemoria dopo 30 minuti. È l'unica connessione del server, e parte solo dopo la tua conferma; `--no-ratings` la toglie.
- L'agente dice chi è (nome in codice, ruolo, reparto) all'inizio, quando passa a un altro agente e nel riepilogo.

## 0.4.0 — 2026-11-16

### Nuovo
- Comando `init`: crea un progetto con regole, piano a fasi, agenzie, subagent, CI e `.mcp.json`. Prende il posto di agentic-starter. Il server è invariato.

## 0.3.3 — 2026-11-16

### Nuovo
- Export `@agentrica/mcp/catalog` per leggere reparti e agenti da codice. Agenti e comportamento del server invariati.

## 0.3.2 — 2026-11-16

### Cambiato
- Pannello in tre pagine (Sessione, Piano, Rilievi), con menu e contatori delle scelte in attesa e dei rilievi. Agenti e comportamento del server invariati.

## 0.3.1 — 2026-11-15

### Cambiato
- Regole comuni con una scala di gravità condivisa (P0–P3) e una scala per il reparto software.

### Corretto
- Il pannello nasconde i rilievi chiusi e conta a parte i file nuovi.
- L'id del tool `agente` accetta solo le sigle dei reparti.

## 0.3.0 — 2026-11-15

### Nuovo
- Pannello locale con `--panel`: fasi, backlog, rilievi, agenti in uso e scelte da prendere dalla pagina (tool `open_panel` e `ask_user`). Senza `--panel` nulla cambia.

## 0.2.1 — 2026-11-15

### Nuovo
- Nome `io.github.flgisimone/agentrica` per il registro MCP ufficiale. Agenti e comportamento invariati.

## 0.2.0 — 2026-11-15

### Nuovo
- Argomento `--agents` per caricare solo una squadra di agenti o reparti.

### Cambiato
- Con un progetto vuoto, o senza ciò che il ruolo deve esaminare, l'agente lo dice e propone i primi passi da confermare, senza inventare rilievi.

## 0.1.0 — 2026-11-15

### Nuovo
- Prima versione pubblicata: 56 agenti in cinque reparti, un prompt per agente e i tool `elenca_agenti` e `agente`.
