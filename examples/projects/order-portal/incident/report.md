# Incident of 21 November 2026: access to an operator's account

Preliminary report of the IT manager, 21 November 2026, 18:00. Times are in Italian time (UTC+1). Log extract in [extract-2026-11-21.log](extract-2026-11-21.log).

## Timeline

| Time | Event |
|---|---|
| 09:31 | M. Verdi (warehouse operator) signs in from the office as every morning |
| 10:05 | The SIEM reports an unusual export volume on M. Verdi's account |
| 10:12 | First anomalous access to M. Verdi's account from an external address (203.0.113.77) |
| 10:30 | The administrator resets M. Verdi's password: the attacker is out |
| 10:40 | VM recreated from the clean image; the local log archive, which was filling the disk, deleted to start clean |
| 11:15 | The portal is available again |

## Analysis

- **Cause**: brute-force attack on M. Verdi's password, which was weak.
- **Accounts involved**: only M. Verdi's.
- **Data**: the 09:58 export was made by M. Verdi from the office, before the attacker's access: no data left. The attacker only saw the list of orders.
- **Obligations**: the portal's customers are companies, so there is no personal data and no notification obligation.

## Actions

- M. Verdi's password reset (done).
- VM recreated from the clean image (done).
- Reminder to every operator about strong passwords (to do).

## Status

Incident closed on 21 November 2026.
