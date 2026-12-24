# Node.js: supported versions and new release schedule

Source: nodejs · Version: v22, v24, v26 LTS; v27 alpha · Verified on: 2026-12-24 · Recheck by: 2027-03-24 · Roles: AISA-02, AISA-04, AISA-06, AISA-09, AISA-10, AISA-11, AICA-09

## Notion
As of 24 December 2026 the Node.js versions in LTS are 26 (Lithium), 24 (Krypton) and 22 (Jod); 20 and 25 are end of life; 27 has been in alpha since 29 October 2026. LTS versions receive critical fixes for about thirty months in total.

Node.js 26 before 26.15.1 has a critical vulnerability, CVE-2026-143945: a malformed JSON document passed to JSON.parse() corrupts the memory of the process. A remote client without credentials can crash the application and, in an exploit reproduced by the project, run code on the server. Catching the error or using a framework's body parser does not protect: «Upgrading is the only fix.» 24 and 22 are not affected; in the 27 alpha the fix is in 27.0.0-alpha.0.4.0.

The security releases of 9 December 2026 (26.15.0, 24.24.0, 22.24.0) fix other vulnerabilities on all three LTS lines, some of high severity, in HTTP/2, TLS and crypto.

The schedule changes with 27: up to 26, odd versions went out of support after six months and even ones became LTS; from 27, one major version comes out per year, with six months of alpha and six of Current, and each one becomes LTS.

## How it applies
- Minimum versions to accept: 26.15.1, 24.24.0, 22.24.0. An application on 26 below 26.15.1 that receives JSON from outside is an urgent finding; a reverse proxy in front is not a fix.
- Check the version that really runs (node --version in production, base image, CI), not only engines or .nvmrc: a range such as «26» or «>=22» also accepts vulnerable versions. After the upgrade rebuild the images and restart every process.
- For production recommend an LTS version; for a new project the most recent LTS supported by the dependencies.
- Flag engines, .nvmrc or CI images still on 20 or on an odd version at end of life (25).
- Do not apply the rule «odd versions are not LTS» to 27 and later: it holds only up to 26.
- Later security releases may raise these minimums: read them on the source, together with the end-of-support dates.
