# Test of the unsubscribe link, 3 December 2026

1. Opened the link at the bottom of the newsletter with the account `test1@parlasubito.example`.
2. The page says «You will no longer receive the newsletter.»
3. In the database the `newsletter` field of the account is `false`.

Outcome: passed.
