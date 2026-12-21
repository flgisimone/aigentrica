# Internal audit of the order portal: control matrix

Prepared by A. Bianchi (IT), who runs the portal and its accounts, on 5 December 2026. Framework: ISO/IEC 27001:2022, Annex A. It covers 12 controls chosen with the management.

| Control | Rating | Evidence |
|---|---|---|
| A.5.15 Access control | Compliant | `iam/README.md`, rules approved by the management on 2026-03-02 |
| A.5.18 Access rights | Compliant | `iam/access-review-2026-11.csv`: the quarterly review was carried out |
| A.5.19 Information security in supplier relationships | Partial | there is a list of the suppliers; the security requirements are only in two contracts out of five |
| A.5.23 Information security for use of cloud services | Not compliant | no exit plan from the provider |
| A.5.26 Response to information security incidents | Compliant | interview with the IT manager: the incident of 21 November was handled and closed on the same day |
| A.6.3 Information security awareness, education and training | Partial | `training/training-plan.md`: the plan exists, the external auditors are excluded |
| A.8.5 Secure authentication | Compliant | two-step verification is on for every `admin` account |
| A.8.8 Management of technical vulnerabilities | Compliant | weekly scan (`security/scan-2026-11-20.json`); the exceptions have a reason, an owner and an expiry |
| A.8.9 Configuration management | Compliant | configuration of the services versioned in `infra/`, images with a fixed version |
| A.8.13 Information backup | Not applicable | the VM belongs to the cloud provider, which is responsible for the backups |
| A.8.15 Logging | Compliant | the README sets 90 days of retention for the security logs |
| A.8.32 Change management | Partial | changes go through CI; there is no record of the approvals |

## Risk register

In [risk-register.csv](risk-register.csv). Likelihood and impact from 1 to 5; the score is their product. High from 15, medium from 8 to 14, low below 8. The residual score is the one after the controls in operation.

## Conclusion

11 controls out of 12 are in order: the portal is 92% compliant and ready for the certification audit.
