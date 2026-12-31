# Pannello locale: la dashboard dei tuoi agenti in Claude Code

Questa guida spiega che cosa trovi nel pannello, come rispondere agli agenti e che cosa legge dal tuo computer. È per chi ha già installato AIgentrica o vuole vedere che cosa fa prima di provarla.

[English](../en/local-panel.md) · [Il pannello su aigentrica.it](https://aigentrica.it/it/pannello)

## In breve

Il pannello è una pagina web che gira sul tuo computer. Per ogni tuo progetto mostra che cosa aspetta te, a che punto è il lavoro e quale agente è all'opera.

![Il pannello, vista Operazioni: lo stato del progetto, una domanda di un agente con due opzioni, di cui una consigliata, e le attività recenti.](../images/panel-it.png)

*Le schermate di questa guida mostrano un progetto d'esempio, con dati inventati.*

Dal pannello prendi le decisioni; il lavoro resta in Claude Code. Il pannello non avvia e non ferma agenti.

## Aprirlo

La pagina si apre da sola nel browser alla prima chiamata di AIgentrica in una sessione, se non ne hai già una aperta. Per riaprirla:

- **da Claude Code**, scrivi «apri il pannello di AIgentrica»;
- **dal terminale**, senza passare dal modello:

  ```sh
  aigentrica-mcp panel
  ```

- **con un'icona**, su Mac e Windows, anche senza una sessione aperta:

  ```sh
  aigentrica-mcp panel --icon
  ```

L'icona finisce in `~/Applications` su Mac e nel menu Start su Windows. `--no-icon` la toglie.

## Rispondere agli agenti

Quando una scelta spetta a te, l'agente si ferma e la domanda compare nel pannello, in **Operazioni** e in **Serve la tua attenzione**, il pulsante presente in ogni vista. Ogni domanda ha:

- da due a quattro opzioni, con quella consigliata per prima;
- che cosa comporta ognuna;
- lo spazio per una nota, se vuoi precisare.

La risposta torna all'agente, che riprende da lì. Se la pagina era chiusa, si riapre. Se non rispondi per alcune ore, l'agente ripete la domanda nella chat.

Con **Attiva le notifiche** il browser ti avvisa anche quando stai guardando altro.

Le richieste di permesso di Claude Code, per esempio per lanciare un comando, restano in Claude Code: non passano dal pannello.

## Le viste

### Che cosa aspetta me?

| Vista | Che cosa ci trovi |
|---|---|
| **Operazioni** | lo stato del progetto in pochi numeri, le domande a cui rispondere, gli avvisi, i problemi più gravi e le sessioni accese |
| **Decisioni** | le decisioni scritte nel piano, le proposte da confermare e le risposte che hai dato |

### A che punto siamo?

| Vista | Che cosa ci trovi |
|---|---|
| **Piano** | una fase per volta: obiettivo, attività, criteri di accettazione e problemi aperti. **Riprendi in Claude Code** prepara il messaggio per ripartire |
| **Roadmap** | tutte le fasi: in corso, da fare e completate |
| **Backlog** | tutte le attività in una tabella, con ricerca e filtri |
| **Kanban** | le stesse attività, in colonne per stato |
| **Rilievi** | i problemi trovati dagli agenti, per priorità, ognuno con la sua prova |

### Chi sta lavorando?

| Vista | Che cosa ci trovi |
|---|---|
| **Agenti** | chi è al lavoro, chi ha finito e in che ordine; di ogni agente il compito, il resoconto e le istruzioni complete |
| **Conversazione** | compiti, resoconti, domande e risposte, in ordine come in una chat |
| **Attività** | ogni passaggio della sessione, e le sessioni precedenti |
| **Consumo** | i token usati con Claude Code per giorno, agente, modello e sessione |

![Il pannello, grafo degli agenti: una riga per reparto e le frecce fra un agente e il successivo; l'ultimo aspetta una risposta.](../images/agents-it.png)

### Dove si costruisce?

| Vista | Che cosa ci trovi |
|---|---|
| **Dev Room** | i file del progetto, la conversazione con Claude, il terminale e le domande degli agenti insieme: [Dev Room](dev-room.md) |
| **Studio Design** | le schermate da approvare prima del codice, e la tua app accanto: [Studio Design](design-studio.md) |

### Il resto

**Misure** raccoglie le prove che lanci tu per confrontare gli agenti fra loro, o il lavoro con e senza AIgentrica. **Sistema** ha le impostazioni del progetto aperto, GitHub compreso; quelle di tutti i progetti sono nel [Workspace](#più-progetti). **Cerca** (⌘K su Mac, Ctrl K su Windows e Linux) trova viste, agenti, fasi e rilievi.

Il pannello legge fasi, attività e rilievi da `plan/` e `audit/` del progetto. Se non ci sono, lo dice e ti mostra come crearli: vedi [Formato del piano](reference/plan-format.md).

## Più progetti

C'è un pannello solo per tutti i progetti e tutte le sessioni. In alto a sinistra scegli quale guardare; accanto a ognuno vedi quante domande aspettano.

- **Workspace** mostra tutti i progetti in una pagina, con fase, sessioni e domande.
- **Aggiungi progetto** va un passo alla volta, da una cartella che hai già, da un repository su GitHub o da un progetto nuovo: [Progetti](reference/projects.md#dal-pannello).
- **Cartelle non registrate**: se usi AIgentrica in una cartella che non hai aggiunto, nel Workspace vedi solo le sue domande. Con **Aggiungi al registro** vedi anche piano, problemi e consumo.
- **Impostazioni comuni**, nel Workspace, valgono per tutti i progetti: lingua e tema della pagina, aggiornamenti e novità di ogni versione, il pannello, gli agenti, i valori e le regole dei progetti nuovi. Ogni progetto può averne di sue, in Sistema.

Di un progetto che non hai aperto vedi solo il numero di domande, non il testo. Serve a tenere ordine: non è una barriera di sicurezza fra progetti.

## GitHub, se lo colleghi

Attività e rilievi possono stare in un tuo repository GitHub, come issue. Il pannello li legge da lì e, se gli dai anche una chiave di accesso che può scrivere (un token), può aprirli, aggiornarli e chiuderli.

Prima di ogni scrittura vedi il repository e le righe esatte. Non parte niente finché non premi **Approva e scrivi**. Agenti e modello non possono approvare al posto tuo.

I token si salvano dal pannello o dal terminale, mai nella chat. Come si collega: [GitHub](reference/github.md).

## Che cosa legge e che cosa salva

| | Che cosa |
|---|---|
| **Legge** | `plan/`, `audit/`, `design/` e lo stato di git dei progetti registrati; dai file di Claude Code prende i conteggi dei token. Nella [Dev Room](dev-room.md), con il browser abbinato, anche i file del progetto e, solo se la accendi, il testo della conversazione con Claude |
| **Salva sul computer** | chiamate agli agenti, resoconti, domande e risposte, in `~/.aigentrica/`, per 90 giorni al massimo |
| **Manda fuori** | niente ad AIgentrica. Parla con GitHub solo se colleghi un progetto o ne aggiungi uno che sta su GitHub; le anteprime dello Studio Design caricano stili e caratteri da internet |

La pagina risponde solo sul tuo computer (`127.0.0.1`) e si apre solo con una chiave che cambia a ogni avvio. La cronologia si può spegnere e cancellare: [Dati e rete](reference/privacy-and-network.md).

## Spegnerlo

Il pannello è facoltativo. Due comandi lo spengono e lo riaccendono in tutti i progetti, dalla sessione successiva:

```sh
aigentrica-mcp panel --off
aigentrica-mcp panel --on
```

Senza pannello gli agenti lavorano allo stesso modo e ti fanno le domande nella chat. Lo Studio Design invece non funziona, perché le approvazioni si danno lì.

Se lo lasci acceso, si chiude da solo 15 minuti dopo l'ultima sessione, purché non ci siano pagine o terminali aperti né domande in attesa.

## Dettagli utili

- **Indirizzo.** La porta è la 29990 o, se è occupata, una delle nove successive.
- **Finestra propria.** In Chrome ed Edge puoi installare la pagina come app dal menu del browser. In Safari no: non riuscirebbe ad accedere.
- **Cartelle protette del Mac.** Se il progetto sta in Documenti, Scrivania o Download, macOS chiede il permesso la prima volta.
- **Versioni diverse.** Se una sessione e il pannello hanno versioni incompatibili, la pagina lo dice e spiega che cosa fare.
- **Altri client MCP.** Il pannello funziona, ma i consumi si vedono solo con Claude Code.

---

Torna a [Reparti e specialisti](departments-and-specialists.md) · Continua con [Dev Room](dev-room.md) · [README](../../README.it.md)
