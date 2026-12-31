![AIgentrica, l'orchestratore di agenti per Claude Code. Le decisioni restano tue.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/hero-it.png)

# AIgentrica: l'orchestratore di agenti per Claude Code

[![AIgentrica MCP su mcprush](https://mcprush.com/badge/aigentrica-mcp/compact.svg)](https://mcprush.com/to/aigentrica-mcp?ref=badge)

[English](https://github.com/flgisimone/aigentrica/blob/main/README.md) · [Sito](https://aigentrica.it/it) · [Scarica](https://aigentrica.it/it/scarica)

**Reparti di specialisti IA, ognuno guidato da un direttore, con un pannello locale, una Dev Room e uno Studio Design. Le decisioni restano tue.**

Chiedi una funzione a Claude Code e AIgentrica la fa passare da chi serve: chi chiarisce l'obiettivo, chi disegna la schermata, chi guarda ai dati personali, chi scrive il codice e chi lo controlla. Ognuno lavora con un ruolo, un metodo e limiti scritti, e si ferma quando tocca a te decidere.

È un server MCP gratuito e open source che gira sul tuo computer.

![Il pannello, vista Operazioni: lo stato del progetto, una domanda di un agente con due opzioni, di cui una consigliata, e le attività recenti.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/panel-it.png)

*Le schermate di questa pagina mostrano un progetto d'esempio, con dati inventati.*

## Installa

**Senza terminale, su Mac e Windows.** Scarica l'installatore da [aigentrica.it/it/scarica](https://aigentrica.it/it/scarica), aprilo e premi «Installa» nella pagina che compare. Se manca Node, lo aggiunge lui. I file non sono firmati con un certificato a pagamento, quindi il sistema ti avvisa prima di aprirli: la pagina spiega come fare e riporta l'impronta per controllarli.

**Dal terminale, su Mac, Windows e Linux.** Serve Node 22 o successivo:

```sh
npx -y @aigentrica/mcp@2.33.0 install
```

Riavvia Claude Code una volta. Da quel momento AIgentrica è in tutti i tuoi progetti e, con Node 24.15 o successivo, si aggiorna da sola.

**Prova subito.** Apri un progetto e scrivi a Claude, per esempio:

> Voglio che i clienti possano scaricare le fatture in PDF. Parti dagli agenti di AIgentrica.

Usi un altro client MCP o vuoi scegliere le opzioni? Vedi [Installazione](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/installation.md).

## Come funziona l'orchestratore

Una richiesta non finisce a un agente generico. Segue un percorso:

![Il percorso di una richiesta: arriva al direttore, che sceglie gli specialisti; lavorano uno alla volta e mandano il loro resoconto; il direttore mette insieme i risultati; decidi tu.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/orchestrator-it.png)

1. **Arriva al direttore giusto.** Ogni reparto ha un direttore, che legge la richiesta e decide quali specialisti servono e in che ordine.
2. **Gli specialisti lavorano uno alla volta.** Ognuno riceve dal precedente un passaggio di consegne breve: che cosa ha concluso, con quali prove, che cosa resta aperto.
3. **Il direttore mette insieme i risultati** e te li presenta.
4. **Decidi tu.** Priorità, requisiti, schermate, scelte tecniche, commit e rilasci sono proposte finché non le confermi.

Quando una richiesta tocca più reparti, l'ordine è questo:

**business → design → privacy → la tua conferma → software → revisione di design e privacy → revisione del codice → la tua conferma**

![L'ordine fra i reparti: business, design, privacy, la tua conferma, software, revisione di design e privacy, revisione del codice, la tua conferma.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/order-it.png)

I passi che non servono si saltano: per correggere un errore nel codice non serve l'analisi di mercato.

**Chi fa che cosa.** AIgentrica dà a Claude i ruoli, l'ordine, le regole e i controlli. A ragionare, leggere il progetto e scrivere il codice è il modello che usi in Claude Code, con il tuo abbonamento o la tua chiave. AIgentrica non chiama modelli e non lancia agenti in parallelo. Se preferisci, dalle impostazioni gli specialisti possono lavorare come subagent di Claude Code, ognuno con il modello consigliato, mentre il direttore resta nella conversazione.

Un esempio dall'inizio alla fine: [Come funziona l'orchestratore di agenti](https://github.com/flgisimone/aigentrica/blob/main/guides/it/agent-orchestrator.md).

## Reparti e specialisti

| Reparto | Di che cosa si occupa | Chiamalo quando |
|---|---|---|
| **AIBPD**, business e prodotto | obiettivi, requisiti, priorità, roadmap, mercato, costi | hai un'idea e devi capire che cosa fare prima |
| **AIWDA**, web design | ricerca UX, interfacce, navigazione, accessibilità, testi | una schermata nasce, cambia o non si capisce |
| **AIPCA**, privacy e conformità | GDPR, basi giuridiche, conservazione dei dati, fornitori, DPIA | la funzione tocca dati di persone |
| **AISA**, software | analisi, architettura, sviluppo, test, prestazioni, revisione del codice | c'è da scrivere, correggere o controllare codice |
| **AICA**, sicurezza informatica | minacce, configurazioni, accessi, vulnerabilità, incidenti | vuoi controllare l'applicazione intera o preparare una risposta |

Ogni agente ha una sigla, un numero e il nome di una stella: `AISA-02 · ALTAIR` è l'architetto software. Il numero 01 è sempre il direttore. Mentre lavora, l'agente dice chi è, così sai sempre con chi stai parlando.

Puoi lasciare la scelta al direttore o chiamare tu uno specialista:

```
/mcp__aigentrica__aisa-02-software "Rivedi i confini fra i moduli di src/"
```

Le istruzioni di ogni agente sono file di testo in [`agents/`](https://github.com/flgisimone/aigentrica/tree/main/agents): leggili prima di usarli. Chi fa che cosa, reparto per reparto: [Reparti e specialisti](https://github.com/flgisimone/aigentrica/blob/main/guides/it/departments-and-specialists.md).

## Il pannello

Una pagina sul tuo computer con tutti i tuoi progetti. Risponde a tre domande:

- **Che cosa aspetta me?** Le domande degli agenti, con le opzioni e i motivi, e le decisioni già prese.
- **A che punto siamo?** Piano, roadmap, attività e problemi trovati, letti dai file del progetto o, se lo colleghi, dal tuo repository GitHub.
- **Chi sta lavorando?** L'agente in corso, quelli già passati, i loro resoconti e i token usati da Claude Code.

![Il pannello, grafo degli agenti: una riga per reparto e le frecce fra un agente e il successivo; l'ultimo aspetta una risposta.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/agents-it.png)

Il pannello è facoltativo: senza, gli agenti ti fanno le domande nella chat. Tutte le viste: [Il pannello locale](https://github.com/flgisimone/aigentrica/blob/main/guides/it/local-panel.md).

## Dev Room

Il posto dove si sviluppa, dentro il pannello. In una sola vista trovi:

- la **conversazione con Claude**, sopra il **terminale** dove avvii `claude` o quello che vuoi;
- i **file** del progetto, in sola lettura, con il segno su quelli cambiati;
- le **domande degli agenti**, a cui rispondi senza cambiare finestra.

La tua app su `localhost` è a un clic, a misura di telefono, tablet o computer, anche accanto al prototipo approvato.

![La Dev Room: i file del progetto, la conversazione con Claude sopra il terminale e, a destra, la domanda di un agente.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/dev-room-it.png)

Nel terminale Invio lo premi solo tu: AIgentrica ci scrive soltanto il messaggio che incolli dal box della conversazione, e non salva quello che vi compare. La conversazione si vede solo se la accendi: si legge dai file di Claude Code sul tuo computer e non va a nessuno. Terminale, conversazione e file funzionano su macOS e Windows, non ancora su Linux. Come collegare l'app e quali rischi restano: [Dev Room](https://github.com/flgisimone/aigentrica/blob/main/guides/it/dev-room.md).

## Studio Design

Prima si approva la schermata, poi si scrive il codice. Gli agenti di business e design preparano il brief e le schermate; tu le guardi alla grandezza vera del dispositivo, confronti due revisioni e scegli se approvare, chiedere modifiche o rifiutare. L'ok allo sviluppo è una domanda a parte.

![Lo Studio Design: la revisione 2 di una schermata, con le scelte Approva, Chiedi modifiche e Rifiuta.](https://raw.githubusercontent.com/flgisimone/aigentrica/main/guides/images/design-studio-it.png)

Le schermate le scrive il modello oppure, se lo configuri, [Google Stitch](https://stitch.google.com/): in quel caso richieste e schermate vanno a Google, e te lo diciamo prima della prima. Tutto resta nel progetto, in `design/`. Il percorso completo: [Studio Design](https://github.com/flgisimone/aigentrica/blob/main/guides/it/design-studio.md).

## Che cosa resta sul tuo computer

Server, pannello, piano e cronologia stanno sul tuo computer. Ad AIgentrica non arriva niente: nessuna telemetria, nessun account.

Dal computer escono:

- **i testi e i file che Claude legge**, verso il fornitore del modello, come in ogni sessione di Claude Code;
- **il controllo degli aggiornamenti**, verso npm e Sigstore, che verifica le firme: vedono il tuo indirizzo IP, non i tuoi progetti. Si può spegnere;
- **le letture e le scritture su GitHub**, solo se colleghi un progetto, con i tuoi token, o ne aggiungi uno che sta su GitHub, con il tuo accesso git; ogni scrittura la approvi tu;
- **l'anteprima delle schermate**, che nel browser carica stili e caratteri da Tailwind e Google Fonts.

L'elenco completo, comando per comando: [Dati e rete](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/privacy-and-network.md).

## Limiti

- Gli agenti sono IA e possono sbagliare: controlla le conclusioni prima di usarle.
- Gli agenti di privacy e sicurezza non sostituiscono un DPO, un avvocato o un responsabile della sicurezza, e i loro rilievi non certificano la conformità.
- AIgentrica dà istruzioni al modello, non lo costringe. A bloccare davvero sono i permessi di Claude Code e, se li usi, i controlli della CI.
- I token usati dagli agenti si pagano al fornitore del modello.
- È pensata per Claude Code. Con altri client MCP funzionano agenti e strumenti, ma non tutto: i consumi, per esempio, si vedono solo con Claude Code.

## tokensave

[tokensave](https://github.com/tokensave-dev/tokensave-cli) è un programma gratuito di altri autori, facoltativo, che indicizza il codice perché Claude ne legga solo le parti che servono. `install` lo propone alla fine e parte solo con un tuo sì. Legge i file del progetto senza chiedere e ha connessioni di rete sue: prima di accettare leggi [che cosa cambia](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/installation.md#tokensave).

## Domande frequenti

**È gratuito?** Sì, con licenza MIT. Paghi solo i token del modello, come sempre.

**In che cosa è diverso dallo scrivere i miei subagent?** Un subagent è un prompt che scrivi e mantieni tu. Qui trovi ruoli già scritti, anche fuori dal codice, un direttore che sceglie, un ordine fra i reparti e una conferma prima di ogni decisione.

**Consuma molti token?** Gli agenti si caricano solo quando servono, uno alla volta, e le regole comuni arrivano una volta per reparto. Quanto spendi con Claude Code lo vedi nel pannello.

**Funziona su un progetto già avviato?** Sì. Gli agenti lavorano su quello che trovano; se vuoi anche il piano a fasi, `aigentrica-mcp init --existing` aggiunge i file che mancano senza sovrascrivere i tuoi.

**Come si toglie?** Con tre comandi: [Disinstallare](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/installation.md#disinstallare).

## Documentazione

**Guide**: [l'orchestratore](https://github.com/flgisimone/aigentrica/blob/main/guides/it/agent-orchestrator.md) · [reparti e specialisti](https://github.com/flgisimone/aigentrica/blob/main/guides/it/departments-and-specialists.md) · [il pannello](https://github.com/flgisimone/aigentrica/blob/main/guides/it/local-panel.md) · [Dev Room](https://github.com/flgisimone/aigentrica/blob/main/guides/it/dev-room.md) · [Studio Design](https://github.com/flgisimone/aigentrica/blob/main/guides/it/design-studio.md)

**Riferimento**: [installazione](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/installation.md) · [strumenti e comandi](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/tools-and-commands.md) · [configurazione](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/configuration.md) · [GitHub](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/github.md) · [progetti](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/projects.md) · [formato del piano](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/plan-format.md) · [dati e rete](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/privacy-and-network.md) · [modelli e misure](https://github.com/flgisimone/aigentrica/blob/main/guides/it/reference/models-and-measurements.md)

**Novità**: [CHANGELOG](https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/CHANGELOG.it.md)

## Contribuire e segnalare

Per proporre una modifica leggi [CONTRIBUTING.md](https://github.com/flgisimone/aigentrica/blob/main/CONTRIBUTING.md). Un problema di sicurezza si segnala in privato, come dice [SECURITY.md](https://github.com/flgisimone/aigentrica/blob/main/SECURITY.md), non in una issue pubblica.

## Licenza

MIT, vedi [LICENSE](https://github.com/flgisimone/aigentrica/blob/main/LICENSE).
