# Credenziali nelle API HTTP: niente redirect da HTTP a HTTPS

Fonte: ietf-rfc · Versione: RFC 10095 (BCP 249), dicembre 2026 · Verificata il: 2026-12-24 · Da ricontrollare entro: 2027-12-24 · Ruoli: AISA-04, AISA-06, AISA-09, AISA-10, AICA-03, AICA-05

## Nozione
La RFC 10095 è una Best Current Practice dell'IETF sulle API che ricevono credenziali (chiavi API, token, cookie). Il redirect da HTTP a HTTPS, adatto alla navigazione senza accesso, non protegge un'API: quando il server risponde la credenziale ha già viaggiato in chiaro e, poiché la richiesta poi riesce, nessuno si accorge dell'indirizzo sbagliato.

Per il server:
- dovrebbe usare sia HSTS sia i record DNS HTTPS; può rifiutare le connessioni sulla porta 80 o limitarle a reti fidate;
- se una richiesta con una credenziale arriva su un canale non sicuro, dovrebbe rispondere 403, qualunque sia la credenziale; la risposta deve essere la stessa per una valida e una non valida, perché nessuno possa provare credenziali per quella via;
- dovrebbe revocare subito quella credenziale; può tenerla se la richiesta portava solo un valore derivato, come una firma o un MAC;
- chi revoca deve anche limitare gli abusi, per esempio con un limite alle connessioni non sicure: altrimenti un attaccante può indovinare credenziali per farle revocare;
- i cookie di autenticazione dovrebbero avere l'attributo Secure.

Per il client: non deve inviare intestazioni con un segreto, come Authorization, su un canale non sicuro; deve usare solo HTTPS, salvo un'indicazione esplicita distinta dall'URI.

## Come si applica
- In una revisione, un redirect generale da HTTP a HTTPS (proxy, hosting, middleware) che copre anche rotte API autenticate è un rilievo: proponi di chiudere la porta 80 per l'host dell'API o di rispondere 403. Per le pagine senza credenziali il redirect resta adatto.
- Se l'hosting reindirizza prima dell'applicazione e non si può cambiare, dillo e conta su HSTS, record HTTPS e client che rifiutano HTTP.
- Controlla che il 403 non dipenda dalla validità della credenziale, né nel corpo né nello stato.
- La revoca automatica può interrompere un client legittimo: proponila all'utente insieme al limite di frequenza; la RFC ammette come alternative un avviso o un periodo di tolleranza.
- Nei client e negli SDK del progetto rifiuta per impostazione predefinita un indirizzo http; l'eccezione per lo sviluppo locale deve essere un'opzione esplicita.
- Nei rilievi distingui gli obblighi della RFC (MUST) dalle raccomandazioni (SHOULD, MAY).
