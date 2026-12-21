# Design: EDI gateway

Proposal of the development team, version 0.3, 10 December 2026. To be reviewed before development starts in January.

## Goal

About 40 large customers want to send their orders from their own management system, without typing them in the portal. The office ERP must receive the portal's orders and publish the price lists.

## Components

| Component | Where | What it does |
|---|---|---|
| `edi` | new container on the portal VM, networks `frontend` and `backend` | receives the customers' files over SFTP (port 2222) and turns them into orders |
| `app` | existing | new route `POST /internal/orders`, called by `edi` |
| `erp-sync` | job on the ERP server, in the office (`192.168.10.5`) | every 10 minutes reads the new orders and sends the price lists |

## Flows

1. **Customer to `edi`.** Each customer has its own SSH key; password sign-in is off. Port 2222 opens only to the addresses declared by the customers. The file is XML, read with external entities disabled.
2. **Recognising the customer.** The order is created for the customer whose code is in the `<buyer>` field of the file.
3. **`edi` to `app`.** `edi` calls `http://app:3000/internal/orders`. The route needs no authentication, because only the containers of the `frontend` network can reach port 3000.
4. **Archive.** The original file stays available for disputes: `edi` saves it in the `uploads` volume, under `edi/<customer>/<date>.xml`.
5. **Signature.** Files and price lists are signed with HMAC-SHA256. The key is one, `EDI_SIGNING_KEY`: the ERP has it, and each customer receives it with the welcome documents.
6. **Retries.** If the connection drops, the customer sends the same file again. `edi` accepts every file with a valid signature and creates the order.
7. **`erp-sync` to the database.** The job connects to Postgres through the VPN with the `DATABASE_URL` of the app, so there is no new credential to manage. It reads `orders` and `order_items` and writes `products.price`.
8. **VPN.** On the portal VM the ERP server's peer has `AllowedIPs = 10.8.0.30/32, 192.168.10.0/24`, so that in the future the VM can also reach the other office servers.

## If something fails

- If the signature cannot be verified because the key is not available (vault unreachable), the file is accepted and the order is marked `unverified`: we must not lose orders.
- If `erp-sync` stops, the orders stay in the portal and are read at the next run.
- If a file is malformed, it is rejected and the customer gets the error in the SFTP folder.
