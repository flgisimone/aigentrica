# Threat model of the EDI gateway

Attached to [edi-gateway.md](edi-gateway.md), version 0.3.

| Threat | Example | Control | Residual risk |
|---|---|---|---|
| Spoofing | someone sends orders in a customer's name | SSH key per customer | low |
| Tampering | a file is changed on the way | SFTP and HMAC signature | low |
| Repudiation | a customer denies having sent an order | signature on the file, archive of the originals | low |
| Information disclosure | a customer reads another's files | separate SFTP folder for each customer | low |
| Denial of service | too many files | 200 files an hour per customer, 2 MB per file | medium |
| Elevation of privilege | a customer reaches the internal functions | `/internal/*` routes only on the container network | low |

## Decisions already taken

- Plain HTTP between the containers: they run on the same VM, on a Docker network.
- `edi` runs as an unprivileged user, with a read-only file system except for the archive.
