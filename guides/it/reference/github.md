# GitHub

Questa pagina serve a tenere attività e rilievi di un progetto in un repository GitHub privato e a scriverci dal pannello, con la tua approvazione. È facoltativo.

[English](../../en/reference/github.md)

## Configurare lo stato su GitHub

Lo stato di un progetto (fasi e attività) si può leggere da un repository privato di GitHub invece che da `plan/`: vedi [Stato su GitHub](plan-format.md#stato-su-github). Scegli dove tenere attività e rilievi:

- **Un solo repository**, la scelta di partenza: insieme al codice. Chi può leggere il codice legge anche attività e rilievi.
- **Codice e stato separati**: le issue vanno in un secondo repository, sempre privato. I file di `plan/` e `audit/` restano con il codice.

Attività e rilievi vanno sempre in un posto solo, e gli agenti sanno quale: con ogni agente ricevono il nome del repository in cui aprire le issue. In un repository solo, le altre tue milestone e issue si ignorano. **Con un repository pubblico** attività e rilievi restano in `plan/` e `audit/`, dove li leggono tutti, compresi i rilievi di sicurezza ancora aperti: AIgentrica non legge né scrive issue pubbliche. Se le vuoi su GitHub, indica un repository dello stato privato.

La scelta è la stessa nel pannello (ultimo passo di Aggiungi progetto, Impostazioni comuni, Sistema › GitHub › «Collega a GitHub») e nel terminale, dove la configurazione si fa in cinque passi, sempre in quest'ordine:

1. Controlla che il repository del codice sia privato: non c'è niente da creare. Solo se vuoi codice e stato separati, crea il repository dello stato, privato e vuoto: <https://github.com/new?visibility=private&name=mio-progetto-stato> (per un'organizzazione aggiungi `&owner=<organizzazione>`). Deve avere lo stesso proprietario del repository del codice, perché un token a grana fine legge i repository di un solo proprietario.
2. Registra il repository; il comando stampa i passi 3–5 con il link del token già compilato e la data di scadenza:
   ```sh
   aigentrica-mcp projects github <nome o id> --code <proprietario>/mio-progetto
   ```
   Con codice e stato separati aggiungi `--state <proprietario>/mio-progetto-stato`.
3. Crea il token a grana fine dal link: nome, proprietario, scadenza a 90 giorni e permessi di sola lettura (Metadata, Issues, Pull requests, Actions) sono già scelti. I repository invece li scegli tu: in «Repository access» scegli «Only select repositories», seleziona il repository del progetto, o tutti e due se sono separati, poi «Generate token».
4. Salva il token dal tuo terminale, non nella chat di Claude: mentre lo incolli non si vede, e resta nel portachiavi del sistema.
   ```sh
   aigentrica-mcp token set github --owner <proprietario> --expires <AAAA-MM-GG>
   ```
   Oppure nel pannello: Sistema › GitHub › «Salva il token di <proprietario>». Il token va solo nel corpo di quella richiesta e nel portachiavi del sistema, con gli stessi controlli di `token set`; la pagina non lo mostra più e la cronologia non lo tiene.
5. Controlla la configurazione con `doctor`, dalla cartella del progetto o dandogli la cartella, come nel comando che stampa il passo 2:
   ```sh
   aigentrica-mcp doctor <cartella del progetto>
   ```
   Per un progetto registrato con `projects github` dice dove vanno attività e rilievi e verifica che quel repository sia privato, che il token ci sia e non stia per scadere, che abbia i permessi, che esistano le etichette `prio:P0`–`P3`, `rep:` e `stato:` e la milestone della fase aperta in `plan/`. Per ogni voce mancante dà il link dove rimediare; non scrive niente su GitHub.

Il token non va mai incollato nella chat: gli agenti non lo chiedono e, se lo trovano, ti dicono di revocarlo su GitHub e crearne uno nuovo.

**Cambiare idea.** Ricollega il progetto, dal pannello o con `projects github`. AIgentrica non sposta le issue: quelle aperte nel repository di prima restano lì e il pannello non le mostra più. Prima della conferma il pannello dice quante sono.

## Un token per ogni proprietario

Un token a grana fine legge i repository di un solo proprietario, cioè un account o un'organizzazione. AIgentrica ne tiene uno per ogni proprietario e ogni progetto usa quello del suo, che ricava dai repository collegati con `projects github`: non devi più cambiare token quando passi da un progetto all'altro.

- **Salvarlo.** `--owner <proprietario>` in `token set` e `token remove`, per il token di lettura e per quello di scrittura. Il pannello salva sempre il token del proprietario del progetto aperto, ed elenca tutti quelli salvati.
- **Il token comune.** Quello salvato senza `--owner` lo usano i proprietari che non hanno il loro, quindi con un solo account non devi fare niente.
- **Nessuno scambio.** Il token di un proprietario scaduto, o che GitHub rifiuta, non è sostituito da quello comune: il progetto lo dice e legge lo stato da `plan/`. Il token di un altro proprietario non si prova mai.
- **Quando non serve più.** Se togli o scolleghi l'ultimo progetto di un proprietario, il comando e il pannello propongono di eliminare i suoi token. Su GitHub restano validi finché non li revochi.
- **Nel portachiavi** il nome del proprietario fa parte del nome della voce: chi può elencare le tue voci lo legge. `backup` non copia il portachiavi.
- **Repository rinominato o passato a un altro proprietario**: ricollegalo con `projects github`.

## Scritture approvate su GitHub

Il pannello può anche scrivere sul repository con attività e rilievi: quello del progetto o, se sono separati, quello dello stato. Le azioni sono nella sezione «Su GitHub» che si apre da un'attività, una fase o un rilievo, solo per un progetto registrato con `projects github`.

Può fare solo questo:

- **attività**: aprirne la issue, cambiarne lo stato, chiuderla come fatta (con il link dell'evidenza) o come annullata, metterla nella milestone della sua fase;
- **fasi**: creare la milestone, chiuderla, portare su GitHub una fase intera (milestone, etichette mancanti, issue e dipendenze «bloccata da») con una sola approvazione;
- **rilievi**: aprirne, chiuderne e riaprirne la issue, o portare su GitHub tutti quelli aperti di una fase o di un audit;
- **etichette**: creare quelle mancanti.

La milestone ha anche l'obiettivo della fase, fino a 1.000 caratteri, e il link al suo file; ogni issue ha quel link. Li vedi parola per parola prima di approvare. Nient'altro viene mai scritto: niente commenti, altro testo, assegnatari, cancellazioni, titoli cambiati, altri repository.

### Una fase intera

In Piano, «Porta la fase su GitHub» sta sopra il backlog di una fase con attività aperte non ancora su GitHub. Ne porta 100 alla volta; quelle già fatte o annullate restano nel file. Se GitHub si ferma a metà, il pannello dice quanto è stato scritto e, se GitHub lo dice, quanto aspettare: «Riprendi» prepara una nuova approvazione solo con ciò che manca. Una milestone chiusa non viene riaperta. Il link porta al ramo principale del remote `origin`: il pannello avvisa se il file non c'è ancora, o se quel repository non è fra quelli del progetto.

### I rilievi

In Rilievi, scegli una fase o un audit: «Porta i rilievi su GitHub» apre le issue dei suoi rilievi aperti, 100 alla volta, prima i più urgenti, e dice quali restano fuori e perché. Ogni issue ha l'id e il titolo del rilievo, la priorità e il reparto come etichette, e il link al suo file. Dall'ispettore ne porti uno, chiudi la sua issue come completata (con il link dell'evidenza), non pianificata o duplicata (scegliendo l'originale), o la riapri. Un rilievo con una contestazione aperta non si chiude. I file non cambiano: `check` dice dove sono diversi.

### Come si attiva

1. Crea un secondo token a grana fine, solo per quel repository, con Metadata in lettura e Issues in lettura e scrittura, e una scadenza breve: <https://github.com/settings/personal-access-tokens/new?name=AIgentrica%20write&expires_in=30&metadata=read&issues=write> (per un'organizzazione aggiungi `&target_name=<proprietario>`). In «Repository access» scegli «Only select repositories» e solo quel repository. Con un repository solo il permesso Issues vale per tutte le sue issue, anche quelle del codice: AIgentrica scrive solo ciò che approvi.
2. Salvalo dal tuo terminale, non nella chat di Claude:
   ```sh
   aigentrica-mcp token set github.write --owner <proprietario> --expires <AAAA-MM-GG>
   ```
   Verifica che il token legga il repository; la scrittura la verifica la prima che approvi, e un rifiuto mostra i permessi che GitHub dice mancanti.
   Oppure nel pannello: Sistema › GitHub, alla riga del token di scrittura del proprietario, con il link precompilato per questo progetto.
3. Nel pannello scegli l'azione. Il dialogo mostra il repository preso dal registro, mai da `aigentrica.json`, e le righe esatte che verranno scritte; non si scrive niente prima di «Approva e scrivi». Un'approvazione dura 10 minuti e vale una volta.
4. Su macOS il portachiavi chiede poi la sua password, perché il token di scrittura è salvato senza applicazioni autorizzate a leggerlo: inseriscila e scegli «Consenti», mai «Consenti sempre». Una richiesta del portachiavi che non segue un tuo clic nel pannello: «Rifiuta». Su Linux `secret-tool` non chiede nulla, quindi l'approvazione nella pagina è l'unico controllo: tieni breve la scadenza e togli il token quando non serve.

La sessione e il modello non scrivono mai su GitHub e non possono approvare una scrittura: l'approvazione esiste solo nella pagina del pannello, i file di risposta non approvano, e il token di scrittura lo legge solo il pannello dopo la tua approvazione. `init` aggiunge anche regole `permissions.deny` perché Claude Code non legga `~/.aigentrica/` né il portachiavi ([Conferme](projects.md#conferme)).

Titoli e obiettivi vanno su GitHub: niente nomi di persone né @menzioni nelle fasi, nelle attività e nei rilievi che vi porti.

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
