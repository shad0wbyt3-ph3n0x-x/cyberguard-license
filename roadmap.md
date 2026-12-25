# PHP/MySQL download

- [ ] Create a standalone PHP/MySQL application with installation instructions, without changing the live site.
- [ ] Check authentication, access controls, license validation, heartbeat rotation, quotas, and yearly payment behavior.
- [ ] Inspect and package the source as a downloadable ZIP; document any unverified deployment steps.

# Selected security fixes

- [x] Protect account membership and remove automatic administrator signup grants, preserving existing administrators.
- [x] Require quota-checked license generation and serialize account quota checks.
- [x] Limit vote reads to the voter and public settings reads to the theme.
- [x] Reject invalid heartbeat signatures without session revocation or license blocking.
- [x] Verify targeted access rules and heartbeat behavior; all tests and access checks passed. Independent review was unavailable on the Free plan. The selected findings are resolved; unrelated findings were left unchanged.