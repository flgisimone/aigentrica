# Access rules

Approved by the management on 2026-03-02.

1. Every account is personal. No shared accounts, not even for shifts.
2. MFA mandatory for `admin` and for anyone who can export customer data.
3. Customer exports (`customers:export`) are only for `admin`.
4. External accounts (consultants, auditors, vendors): mandatory expiry, at most 90 days, renewable at the request of the internal contact.
5. When an employee leaves, the account is disabled on the same day (HR → IT procedure).
6. Emergency account `emergency-admin`: disabled, credentials in a sealed envelope in the safe, hardware MFA; it is enabled only with two people and its use is recorded.
7. Service accounts: only the permissions of their task. The deploy pipeline authenticates with OIDC, without static keys.
8. Access review every quarter (`access-review-*.csv`).
