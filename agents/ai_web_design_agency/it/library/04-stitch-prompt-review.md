# Google Stitch: prompt e revisione delle schermate

Fonte: google-stitch · Versione: Privacy for Stitch del 23 ottobre 2026; Stitch via MCP · Verificata il: 2026-12-16 · Da ricontrollare entro: 2027-03-16 · Ruoli: AIWDA-01, AIWDA-03, AIWDA-05, AIWDA-08, AIWDA-10

## Nozione
Stitch è un servizio di Google che genera schermate di interfaccia da un testo. Si usa come server MCP remoto del client dell'utente, con una chiave API o OAuth dell'account Google dell'utente; i suoi strumenti comprendono create_project, list_screens, get_screen, generate_screen_from_text, edit_screens e generate_variants. Di predefinito Stitch non si addestra sui dati dell'utente; con l'opt-in può addestrarsi sull'attività e sul feedback. Un campione dei dati può essere letto da revisori umani. Il feedback (pollice) raccoglie prompt, caricamenti e risultati. L'HTML generato prende gli stili dalla CDN di Tailwind e i font da Google Fonts.

## Come si applica
- Stitch lo chiama il modello nel client, mai AIgentrica. Prima della prima chiamata di un progetto di design il tool design mostra l'avviso (action notice): senza la presa d'atto le schermate da Stitch sono rifiutate.
- Solo dati d'esempio, nei prompt e nelle schermate, inventati e riconoscibili come tali: email e siti sui domini riservati agli esempi (example.com, example.org, .test); per codici e numeri che hanno valori di prova ufficiali, quei valori, altrimenti segnaposto chiaramente non validi. Niente codice, testi, loghi o marchi di terzi veri. Mai il feedback con il pollice. Addestramento lasciato spento.
- Una schermata per prompt, con: scopo della schermata, utente e compito, contenuto con dati d'esempio, layout, dispositivo, token del design system del progetto dal Design Brief, con i colori in valori esadecimali. Se il piano ha tabelle Schermate, si parte dal prompt della schermata in brief.md › Schermate (action screens).
- Una generazione per volta in un progetto di Stitch: non dall'MCP mentre l'utente genera nello stesso progetto. Una generazione può durare minuti: se una chiamata a Stitch finisce in timeout, la generazione prosegue da Google. Non richiamare e non rigenerare la schermata: dire all'utente che è ancora in generazione, attendere, poi controllare con list_screens e get_screen; nell'interfaccia web di Stitch la schermata compare ricaricando la pagina. Chiedere di nuovo solo se la schermata non è arrivata.
- Chi usa l'interfaccia web di Stitch dà a ogni schermata l'id del piano nel titolo e non segue i suggerimenti di creare la schermata successiva; le schermate fatte lì entrano nello Studio Design con l'action import.
- L'HTML di get_screen si scarica in un file nella cartella del progetto senza leggerlo e si archivia con path; html solo se non si può scrivere un file.
- Modifiche con edit_screens sull'id della schermata, una richiesta per volta; ogni risultato diventa una nuova revisione con il tool design (action store), mai un file sostituito.
- Revisione di una revisione prima di chiedere l'approvazione (action review): aderenza al Design Brief, gerarchia, coerenza col design system, colori dell'HTML confrontati con quelli del Design Brief, WCAG 2.2 AA (contrasto, etichette, focus visibile, ordine), testi; l'esito con la motivazione, che l'utente può cambiare.
- Senza Stitch il flusso non cambia: il modello scrive l'HTML e lo archivia con source model.
