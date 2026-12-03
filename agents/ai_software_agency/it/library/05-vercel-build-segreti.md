# Vercel: build a consumo e flag senza segreto

Fonte: vercel-docs · Versione: changelog del 24 e 25 novembre 2026; flags 4.5.0 · Verificata il: 2026-12-03 · Da ricontrollare entro: 2027-03-03 · Ruoli: AISA-01, AISA-09, AISA-10

## Nozione
Dal 25 novembre 2026 i team Pro esistenti non hanno più uno slot di build Standard incluso: le build Standard si pagano a consumo come le altre macchine di build, 0,014 dollari al minuto di build, per tutti i progetti del team; il credito mensile di consumo copre anche le build.

Dal 24 novembre 2026, con flags 4.5.0, Flags Explorer e precompute funzionano su Vercel senza FLAGS_SECRET: Vercel firma le richieste di discovery e cifra i valori della toolbar con la sua chiave pubblica. Un progetto continua a usare il segreto finché la variabile è impostata o il segreto è passato nel codice. I codici precalcolati senza segreto valgono solo nel deployment che li ha creati: i deployment prebuilt e i codici condivisi tra deployment richiedono ancora un segreto (FLAGS_PRECOMPUTE_SECRET se serve solo al precompute).

## Come si applica
- Nelle stime di costo di un team Pro conta i minuti di build come consumo, non come slot incluso; build frequenti o lunghe ora pesano sulla fattura.
- Per un progetto nuovo con il Flags SDK su Vercel preferisci la modalità senza segreto: un segreto in meno da custodire e ruotare.
- Tieni il segreto, o FLAGS_PRECOMPUTE_SECRET, con deployment prebuilt o codici riusati tra deployment: toglierlo li rompe.
- Prezzi e limiti si leggono sulla fonte quando servono: cambiano.
