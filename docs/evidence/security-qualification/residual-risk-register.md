# Residual Risk Register (WP-S2)

| ID | Risk | Likelihood | Impact | Current treatment | Owner / decision needed |
|---|---|---|---|---|---|
| RR-01 | Unreviewed change reaches production via auto-merge (MOM-SEC-004) | Medium | High | CI gates only | Repository owner: branch protection (GitHub plan) or owner-approval step |
| RR-02 | Cloud IAM / bucket / Cloud SQL misconfiguration not observed | Unknown | High | none from WP-S2 | Authorised read-only review (cloud-security-review.md) |
| RR-03 | Targeted lockout of a known e-mail via login throttle (MOM-SEC-010) | Low | Low | code-based sign-in and reset remain available | Accept; monitor throttle volume |
| RR-04 | No inactivity timeout; sessions live 8 h absolute | Low | Medium (shared devices) | revocation on password change; sign-out | Product decision |
| RR-05 | `style-src 'unsafe-inline'` | Low | Low | nonce-based `script-src` | Accept |
| RR-06 | `clientAddress` trust assumption (MOM-SEC-011) | Low | Medium | documented in code | Revisit on ingress change |
| RR-07 | Container base not digest-pinned (MOM-SEC-007) | Low | Medium | tag pin | Build pipeline owner |
| RR-08 | Dependency vulnerability data limited to npm audit (OSV blocked) | Low | Medium | npm audit 0 | Run OSV in CI where egress allows |
| RR-09 | Volumetric DoS not tested | Unknown | Medium | Cloud Run scaling limits; credential limiter | Out of scope by rules of engagement |
| RR-10 | `or_private` helpers directly executable (MOM-SEC-008) | Low | Medium | self-checking functions; fuzzer 0 candidates | Optional hardening |
| RR-12 | Nested mutable action references in the container-scan job that holds deployer credentials (MOM-SEC-012) | Low | High | outer action SHA-pinned | Antigravity: checksum-verified binary or a credential-free job |
| RR-11 | Fuzzer inconclusive coverage (105 functions) | Low | High if present | pgTAP + isolation suite | Extend argument synthesis |
