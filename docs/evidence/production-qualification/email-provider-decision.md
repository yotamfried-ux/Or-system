# Transactional delivery decision

Resend remains the designated production provider. Keep it disabled pending the deferred activation decision. No silent provider fallback, purchase, shared sending identity or real mail is authorized by this record. Historical readiness labels have been withdrawn. See the [current assessments](gate-matrix.md), [local measurements](independent-results.md), [technical runbook](../../runbooks/mail-and-auth-emails.md) and [Hebrew handoff](../../handoff/resend-activation.md).

The candidate requires a valid HTTPS application origin, a sender address, a sending key and a structurally valid webhook secret for Resend. Validation cannot prove domain control, provider credentials or mailbox delivery. Loopback requires an explicit test provider and disposable flag, and uses no real key. Deployment must exclude both test settings.

## Verification still required before activation

Review the existing queue and aged challenges under restricted access, restore and rehearse on an approved isolated copy, drain old binary versions before migration, exercise rollback, confirm least-privilege Secret Manager bindings and validate real delivery and alert routing only following authorization. The previous outbox worker did not fence stale attempts and the earlier scheduler route omitted delivery. A current local result does not attest the deployed revision.
