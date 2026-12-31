# Dev Room: file, conversazione con Claude e terminale in una vista

Questa guida spiega che cosa c'è nella Dev Room, come seguire il lavoro con Claude, come collegare la tua app e quali rischi restano quando apri un terminale nel browser. È per chi sviluppa con Claude Code e AIgentrica.

[English](../en/dev-room.md) · [La Dev Room su aigentrica.it](https://aigentrica.it/it/dev-room)

## In breve

La Dev Room è la vista del [pannello](local-panel.md) dove si sviluppa. Tiene insieme quello che di solito sta in finestre diverse: i file del progetto, la conversazione con Claude Code, il terminale in cui gira e le domande degli agenti.

![La Dev Room: i file del progetto, la conversazione con Claude sopra il terminale e, a destra, la domanda di un agente.](../images/dev-room-it.png)

*La schermata mostra un progetto d'esempio, con dati inventati.*

## Dove funziona

| Sistema | Terminale, conversazione e file | Domande e app |
|---|---|---|
| macOS | sì, con zsh o bash | sì |
| Windows | sì, con PowerShell, cmd o Git Bash | sì |
| Linux | non ancora: usa il tuo terminale | sì |

Quello che vedi dipende dalla larghezza della finestra:

- **da 1280 pixel**: file, conversazione sopra i terminali, domande. Puoi cambiare la misura di ogni area;
- **da 1024 a 1279**: lo stesso, ma i file si aprono con un pulsante;
- **sotto 1024**: un'area per volta, con le schede File, Conversazione, Domande e Decisioni. I terminali sono una riga in fondo.

## Il primo terminale

1. Nel pannello apri il progetto, poi **Dev Room**.
2. Premi **Mostra il codice**. Il sistema mostra una finestra con un codice di 6 cifre: scrivilo nella pagina. Il codice prova che davanti al browser ci sei tu, e si chiede una volta per browser, a ogni avvio del pannello.
3. Il pannello chiede se mostrare la conversazione con Claude. La risposta vale solo per questo progetto, e la cambi in Sistema.
4. Premi **Nuovo terminale**. La prima volta leggi un avviso sui rischi, gli stessi [descritti qui sotto](#rischi-che-restano).
5. Si apre la shell del tuo computer, nella cartella del progetto. Scrivi `claude`, o quello che ti serve.

È un terminale vero: quello che lanci usa i tuoi accessi e ha i suoi costi, come in qualunque altro terminale. AIgentrica non avvia comandi e non salva né invia quello che compare. Ci scrive solo il messaggio che incolli dal [box della conversazione](#scrivere-a-claude), senza premere Invio.

I terminali restano aperti se cambi vista o progetto. Si chiudono con la pagina, dopo una conferma. Se incolli più righe insieme, il pannello chiede conferma prima di passarle alla shell. Puoi tenerne aperti otto in tutto, contando ogni progetto.

## Seguire la conversazione

Sopra i terminali leggi quello che tu e Claude vi scrivete, senza cercarlo fra le righe del terminale: i tuoi messaggi, le risposte, i file cambiati e i comandi eseguiti. Il ragionamento di Claude e gli allegati non si vedono.

- **Output.** L'output di un comando si apre solo se lo chiedi, e mostra i primi 20 KB.
- **Sessioni.** Il pannello apre l'ultima sessione del progetto. Dall'elenco ne scegli un'altra, anche fra quelle avviate in una cartella superiore, che possono parlare di altri progetti.
- **File citati.** Con un clic su un percorso apri quel file a destra.
- **Chiavi nascoste.** Le chiavi che il pannello riconosce sono nascoste. Una password scritta per esteso può vedersi.

Il pannello legge la conversazione dai file di Claude Code sul tuo computer. Non la copia e non la invia: [Dati e rete](reference/privacy-and-network.md#la-conversazione-e-i-file-nella-dev-room).

### Scrivere a Claude

Sotto la conversazione c'è un box per scrivere un messaggio con comodo. **Non invia**: Invio lo premi sempre tu, nella sessione.

- Se la sessione gira in un terminale del pannello, il pulsante è **Incolla nel terminale**: scrive lì il testo e ti ci porta. Rileggi e premi Invio.
- Se è aperta altrove, o chiusa, il pulsante è **Copia** e la pagina dice dove incollare.
- Se nel terminale può esserci una domanda di Claude, per esempio un permesso, il pulsante è **Copia**: rispondi prima lì.

Dopo il clic il box si svuota; **Riprendi il testo** lo rimette. Se ricarichi la pagina, la bozza si perde.

Se hai più sessioni aperte nei terminali, scegliendone una dall'elenco compare anche il suo terminale.

## Guardare i file

A sinistra trovi i file del progetto, con una ricerca e i segni A (nuovo), M (modificato) e D (eliminato). Con un clic leggi un file a destra, sopra le domande; quando lo chiudi, tornano.

I file sono in sola lettura: per cambiarli usa il tuo editor, o chiedi a Claude. Non si aprono i collegamenti, i file binari, quelli oltre 1 MB e quelli che dal nome possono contenere segreti, come `.env`.

## Collegare la tua app

1. Avvia l'app nel terminale, come fai di solito, per esempio con `npm run dev`.
2. In alto premi **Collega** e scrivi la sua porta, per esempio `3000`, o un indirizzo come `localhost:5173/app`. Se un'app è già collegata, premi **Cambia**.
3. Se l'app non risponde ancora, il pannello riprova ogni 5 secondi.

La guardi nello [Studio Design](design-studio.md#guardare-la-tua-app), a misura di telefono, tablet o computer, da sola o accanto al prototipo approvato. **Vedi ultima vista**, in alto nella Dev Room, riporta l'ultima schermata che hai guardato lì, con il suo dispositivo, senza lasciare la pagina.

Valgono solo indirizzi `localhost`: un sito pubblicato non si può collegare.

### Se l'app non si vede

- **«Non risponde»**: l'app è spenta, o la porta è un'altra.
- **«Non si apre qui»**: l'app vieta di essere mostrata dentro un'altra pagina. Usa **Apri nel browser**.
- **Il login non funziona**: dentro il pannello il browser di solito non manda i cookie dell'app. Usa **Apri nel browser**.

## Rispondere mentre lavori

A destra ci sono due schede:

- **Domande degli agenti**: scegli un'opzione, o scrivi in «Altro», e premi «Invia»;
- **Decisioni**: quelle da prendere e le tue ultime risposte.

Una domanda nuova non ti sposta da quello che stai guardando: sale il numero sulla scheda. Le schermate non si approvano qui: **Apri in Studio Design** ti porta nel posto giusto.

## Rischi che restano

Un terminale nel browser è comodo, ma va aperto sapendo questo:

- **Estensioni del browser.** Un'estensione che può leggere e modificare tutti i siti può usare anche il terminale e leggere la conversazione e i file. Con Chrome, Edge o Brave apri il pannello dalla sua [icona](local-panel.md#aprirlo): usa un profilo separato, senza estensioni. Con un altro browser usa un profilo senza estensioni.
- **L'app che colleghi.** Gira in un riquadro isolato e non può leggere il pannello né il terminale. Dopo un clic, però, può trattenere la tastiera, e qualche tasto destinato al terminale può arrivare a lei. Collega solo app di cui ti fidi.
- **Codice di terzi.** Il terminale usa [node-pty](https://github.com/microsoft/node-pty), una libreria di Microsoft già inclusa nel pacchetto. I suoi file sono controllati a ogni rilascio e si caricano solo quando apri un terminale.
- **Windows condivisi.** Se più utenti sono collegati insieme allo stesso computer, la connessione interna del terminale ha i permessi predefiniti di Windows.

## Togliere il terminale

In Claude Code lancia `/mcp__aigentrica__configure`, spegni «Terminale nel pannello» e riavvia il pannello. Con lui spariscono la conversazione e i file, che usano lo stesso codice; domande e app continuano a funzionare. Le altre opzioni: [Configurazione](reference/configuration.md).

## Dettagli utili

- **Tastiera.** Ctrl+Shift+E esce dal terminale, così torni a muoverti nella pagina. C'è una modalità per lettori di schermo.
- **Browser.** Per mostrare il terminale serve WebGL, che i browser recenti hanno già attivo.
- **Riavvio del pannello.** Chiude tutti i terminali, anche quelli di altri progetti: prima ti dice quanti sono e chiede conferma. Una conversazione di Claude Code si riprende con `claude --resume`.
- **Variabili d'ambiente.** La shell ha le tue, senza quelle della sessione di Claude Code che ha avviato il pannello.
- **Git Bash su Windows.** Se è installata solo per il tuo utente, scrivi il suo percorso nella variabile d'ambiente `CLAUDE_CODE_GIT_BASH_PATH`.

---

Torna a [Il pannello locale](local-panel.md) · Continua con [Studio Design](design-studio.md) · [README](../../README.it.md)
