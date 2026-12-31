# Studio Design: approva le schermate prima che Claude Code le sviluppi

Questa guida spiega come si passa da un'idea a una schermata approvata, e che cosa succede se usi Google Stitch. È per chi vuole vedere un'interfaccia prima di farla scrivere.

[English](../en/design-studio.md) · [Lo Studio Design su aigentrica.it](https://aigentrica.it/it/design-studio)

## In breve

Cambiare una schermata disegnata costa poco; cambiarla quando il codice è già scritto costa molto di più. Nello Studio Design guardi le schermate, chiedi modifiche e approvi. Solo dopo, con un ok a parte, parte lo sviluppo.

![Lo Studio Design: la revisione 2 di una schermata, con le scelte Approva, Chiedi modifiche e Rifiuta.](../images/design-studio-it.png)

*La schermata mostra un progetto d'esempio, con dati inventati.*

Lo studio è nel [pannello](local-panel.md), sotto **Dev Room**: con il pannello spento non funziona.

## Dal brief allo sviluppo

1. **Chiedi una funzione.** Per esempio: «Progetta le schermate per scaricare le fatture, prima del codice».
2. **Gli agenti scrivono il brief.** Il reparto business dice a chi serve e perché; il reparto design dice come deve funzionare e che aspetto ha.
3. **Arrivano le schermate.** Se il progetto ha un piano, l'elenco viene da lì. Si parte dalla versione per telefono, poi tablet e computer.
4. **Tu le rivedi**, una alla volta.
5. **Autorizzi lo sviluppo.** È una domanda separata, che arriva quando ogni schermata ha una revisione approvata.

Approvare una schermata vuol dire «il disegno va bene». Non approva il codice, che si controlla dopo.

## Rivedere una schermata

Quando un agente chiede la tua approvazione, la richiesta compare in **Da approvare**, con la schermata accanto. Hai tre scelte:

| Scelta | Che cosa succede |
|---|---|
| **Approva** | questa revisione diventa quella di riferimento |
| **Chiedi modifiche** | l'agente ne prepara un'altra; nella nota scrivi che cosa cambiare |
| **Rifiuta** | la revisione resta in archivio, segnata come rifiutata |

Una nota utile dice che cosa non va e per chi: «Il pulsante Scarica non si vede sul telefono senza scorrere» aiuta più di «non mi piace».

Se rispondi troppo tardi e l'agente non aspetta più, trovi la richiesta in **Richieste scadute**, con la frase da incollare in Claude Code per riaverla.

## Guardare e confrontare

- **Dispositivo**: telefono, tablet o computer, a grandezza reale.
- **Zoom**: dal 25 al 200 %. Trascina per spostarti.
- **Interagisci**: i clic vanno alla schermata, così provi menu e pulsanti.
- **Confronto**: due revisioni, affiancate o una sopra l'altra, per vedere che cosa è cambiato.
- **Brief**: il testo da cui nascono le schermate.

## Guardare la tua app

Quando la tua app è avviata, [collegala](dev-room.md#collegare-la-tua-app) dalla Dev Room o da qui. In alto scegli il dispositivo e che cosa guardare:

| Vista | Che cosa mostra |
|---|---|
| **Prototipo** | la schermata disegnata qui |
| **App** | la tua app, su `localhost` |
| **Confronto** | le due affiancate, per vedere se il risultato è quello approvato |

Mentre sviluppi, **Vedi ultima vista** nella Dev Room riporta l'ultima schermata che hai guardato qui.

## Chi disegna le schermate

| | Il modello di Claude Code | Google Stitch, facoltativo |
|---|---|---|
| Che cosa serve | niente da configurare | un account Google e una chiave di Stitch |
| Chi riceve i dati | solo il fornitore del modello, come sempre | anche Google |
| Come arriva la schermata | la scrive il modello in HTML | la genera Stitch, poi si salva nel progetto |

[Stitch](https://stitch.google.com/) è un servizio di Google che genera interfacce da una descrizione. Lo colleghi a Claude Code come server a parte: AIgentrica non lo chiama. Come si aggiunge la chiave: [Configurazione](reference/configuration.md).

### Che cosa riceve Google

Prima della prima schermata di ogni progetto il pannello ti mostra un avviso, e puoi continuare senza Stitch. In breve:

- Google riceve i prompt, il brief e le schermate;
- un campione può essere letto da revisori umani;
- l'uso per addestrare i modelli è spento, a meno che tu non lo accenda: lascialo spento;
- il pulsante di feedback di Stitch invia i contenuti: non usarlo.

Nelle schermate usa solo dati inventati, mai nomi, email o numeri veri. Vale anche senza Stitch.

## Che cosa resta nel progetto

Tutto sta nella cartella `design/`, accanto al codice, e si può salvare in git:

```
design/fatture/
  brief.md                     a che cosa serve e come deve essere
  design.json                  stati, approvazioni e date
  screens/<schermata>/1.html   una revisione per file
```

Una revisione nuova non cancella mai la precedente. `design.json` registra che cosa è stato approvato e quando, non chi sei.

## Limiti

- Una schermata approvata è un disegno, non un'app: i dati sono finti e non salva niente.
- L'anteprima carica stili e caratteri da Tailwind e Google Fonts. Il browser li contatta senza inviare il contenuto della schermata, ma senza rete l'aspetto può cambiare.
- Una generazione con Stitch può durare minuti. Se scade il tempo, prosegue da Google: chiedi all'agente di controllare l'elenco delle schermate, non di rifarla.
- Gli agenti controllano leggibilità e accessibilità, ma il giudizio finale resta tuo.

---

Torna a [Dev Room](dev-room.md) · Ricomincia da [Come funziona l'orchestratore](agent-orchestrator.md) · [README](../../README.it.md)
