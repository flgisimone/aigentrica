# Credentials in HTTP APIs: no redirect from HTTP to HTTPS

Source: ietf-rfc · Version: RFC 10095 (BCP 249), December 2026 · Verified on: 2026-12-24 · Recheck by: 2027-12-24 · Roles: AISA-04, AISA-06, AISA-09, AISA-10, AICA-03, AICA-05

## Notion
RFC 10095 is an IETF Best Current Practice on APIs that receive credentials (API keys, tokens, cookies). The redirect from HTTP to HTTPS, fine for browsing without login, does not protect an API: when the server answers, the credential has already travelled in the clear, and since the request then succeeds nobody notices the wrong address.

For the server:
- it should use both HSTS and HTTPS DNS records; it may refuse connections on port 80 or limit them to trusted networks;
- if a request with a credential arrives over an insecure channel, it should answer 403, whatever the credential; the answer must be the same for a valid and an invalid one, so that nobody can test credentials that way;
- it should revoke that credential at once; it may keep it if the request carried only a derived value, such as a signature or a MAC;
- whoever revokes must also limit abuse, for example by rate-limiting insecure connections: otherwise an attacker can guess credentials to get them revoked;
- authentication cookies should have the Secure attribute.

For the client: it must not send headers with a secret, such as Authorization, over an insecure channel; it must use HTTPS only, unless there is an explicit indication separate from the URI.

## How it applies
- In a review, a general HTTP to HTTPS redirect (proxy, hosting, middleware) that also covers authenticated API routes is a finding: propose closing port 80 for the API host or answering 403. For pages without credentials the redirect remains fine.
- If the hosting redirects before the application and this cannot be changed, say so and rely on HSTS, HTTPS records and clients that refuse HTTP.
- Check that the 403 does not depend on the validity of the credential, neither in the body nor in the status.
- Automatic revocation can interrupt a legitimate client: propose it to the user with the rate limit; the RFC admits a notification or a grace period as alternatives.
- In the clients and SDKs of the project, reject an http address by default; an exception for local development must be an explicit option.
- In findings tell the RFC's obligations (MUST) from its recommendations (SHOULD, MAY).
