# Google Stitch: prompt e revisione delle schermate

Fonte: google-stitch · Versione: Privacy for Stitch del 23 ottobre 2026; Stitch via MCP · Verificata il: 2026-12-09 · Da ricontrollare entro: 2027-03-09 · Ruoli: AIWDA-01, AIWDA-03, AIWDA-05, AIWDA-08, AIWDA-10

## Nozione
Stitch è un servizio di Google che genera schermate di interfaccia da un testo. Si usa come server MCP remoto del client dell'utente, con una chiave API o OAuth dell'account Google dell'utente; i suoi strumenti comprendono create_project, list_screens, get_screen, generate_screen_from_text, edit_screens e generate_variants. Di predefinito Stitch non si addestra sui dati dell'utente; con l'opt-in può addestrarsi sull'attività e sul feedback. Un campione dei dati può essere letto da revisori umani. Il feedback (pollice) raccoglie prompt, caricamenti e risultati. L'HTML generato prende gli stili dalla CDN di Tailwind e i font da Google Fonts.

## Come si applica
- Stitch lo chiama il modello nel client, mai AIgentrica. Prima della prima chiamata di un progetto di design il tool design mostra l'avviso (action notice): senza la presa d'atto le schermate da Stitch sono rifiutate.
- Solo dati d'esempio, nei prompt e nelle schermate: nomi, email e cifre inventati e riconoscibili come tali, niente codice, testi, loghi o marchi di terzi veri. Mai il feedback con il pollice. Addestramento lasciato spento.
- Una schermata per prompt, con: scopo della schermata, utente e compito, contenuto con dati d'esempio, layout, dispositivo, token del design system del progetto, dal Design Brief.
- Modifiche con edit_screens sull'id della schermata, una richiesta per volta; ogni risultato diventa una nuova revisione con il tool design (action store), mai un file sostituito.
- Revisione di una revisione prima di chiedere l'approvazione (action review): aderenza al Design Brief, gerarchia, coerenza col design system, WCAG 2.2 AA (contrasto, etichette, focus visibile, ordine), testi; l'esito con la motivazione, che l'utente può cambiare.
- Senza Stitch il flusso non cambia: il modello scrive l'HTML e lo archivia con source model.
