# Order portal of «Ferramenta Nord»

B2B portal for the orders of a wholesaler's customers: customers order and upload documents (delivery notes, signed orders), warehouse operators manage the orders, administrators manage users and price lists. Test project: names, keys, addresses and logs are fake.

## Architecture

- A cloud VM with Docker Compose: `edge` (nginx, the only public entry point, ports 80 and 443), `app` (Node API, port 3000), `admin` (internal panel, port 8081), `db` (Postgres), `cache` (Redis).
- In front of the VM is the provider's load balancer, which does not terminate TLS: it passes the TCP connections to nginx as they arrive, without adding headers, and nginx sees the client's IP as the address of the connection.
- Networks: `frontend` for `edge`, `app` and `admin`; `backend` for `app`, `admin`, `db` and `cache`. The database and the cache are only on `backend`.
- `/admin` and SSH can be reached only from the office VPN (WireGuard, `10.8.0.0/24`).
- The files uploaded by customers are in the `uploads` volume and nginx serves them under `/files/`.
- `/healthz` is for the load balancer; `/metrics` is for Prometheus, which runs in the office network.

## Users and roles

- `customer`: a customer, sees and creates only their own orders.
- `operator`: warehouse, manages the orders of every customer.
- `auditor`: external auditor, read-only on orders and users.
- `admin`: users, roles, price lists, exports.

The access rules are in [`iam/README.md`](iam/README.md).

## Logs and monitoring

- The app writes JSON logs; Vector sends them to the SIEM (`logging/`).
- Internal requirement: security logs kept for 90 days. The SIEM keeps events for 30 days; the local archive on the VM is the second tier.
- The external uptime service (`198.51.100.20`) calls `/healthz` and `/status` every 30 seconds; the 404 errors on `/status` are known (the page was removed).

## Vulnerabilities

- Scanner on the dependencies and the image every week (`security/`). The exceptions are in `security/scanner-ignore.yml`, with reason and expiry.
- Only the app image goes to production, built with `npm ci --omit=dev`.
