# Dress Code security readiness

This checklist covers selected areas of [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/). It records implementation and local checks. An independent assessment, an ASVS level and production availability testing remain outstanding.

| Area | Local evidence | Before a public rollout |
| --- | --- | --- |
| Authentication and sessions | Account, passkey, recovery and sign-out tests. Single-use invitation and login email adapter tests in tests/next.test.ts. | Check real devices and HTTPS, recovery custody and actual mail delivery. |
| Authorization | Server-side visibility, direct post access, follow approval, mutual sharing, private polls and role tests in tests/next.test.ts. Browser checks in tests/ui/next.spec.ts. | Assign real staff, review changes to privileges and define report response times. |
| Cryptography and privacy | Wrong key, account binding, purpose binding, downgrade rejection, reload and second-device tests. | Review client delivery, account migration, backups and incident handling. |
| Data recovery | Encrypted SQLite snapshot round trip and session invalidation. | Test a restore with the current erasure journal in isolation. Rehearse failover for the selected database. |
| Availability | Per-IP route limits, shared database counters, opt-in invitations and bounded rendering. | Tune the proxy to actual traffic. Arrange upstream filtering, traffic alerts and provider spending limits. |

## Data boundaries

In **Security and devices**, a signed-in member can choose a separate wardrobe passphrase after sync completes. Keep it in a password manager. Recovery codes and login password changes cannot unlock the wardrobe. Wait for the encrypted upload to finish before switching devices. Update every device before enabling this feature and clear obsolete copies after checking sync.

The browser derives an in-memory AES-256-GCM key with PBKDF2-HMAC-SHA256, 600,000 iterations and a random salt. Each operation uses a fresh 96-bit nonce and binds the owner and purpose. The private wardrobe includes measurements, garment photos and diary entries. The local cache and draft store use separate purposes from sync. Encrypted data must be unlocked for client-side validation. The server sees account identifiers, ciphertext length and timing. An unlocked device and the JavaScript delivered by the server remain trusted. See [OWASP storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html).

The mode excludes guest storage, historical copies, account metadata, email, social features, external requests and plain JSON exports. The encrypted export has its own password. Normal photo imports are drawn to a canvas and re-encoded to drop metadata. Images can still show identifying details. Check what is visible before sharing.

**Make posts private** resets followers and removes regional participation. Approve requests individually. Turning off profile discovery alone hides profile details. Messages and shared illustrations require mutual following. The server can read both. Polls hide voter names from peers while the database keeps a vote per account. Regional summaries can remain cached for one minute.

## Service configuration

Use server environment variables only. Keep secrets out of the web build, support logs and repository. Set account UUIDs from the accounts table, never a public member code. Each role accepts a comma-separated list.

- DRESSCODE_ADMINS grants aggregate counts, recent operator actions, invitation issuance, badge management and moderation. DRESSCODE_VERIFY_TEAM manages badges. DRESSCODE_MODERATOR handles reports. Check credentials independently before verification.
- Create an admin account before setting DRESSCODE_INVITE_ONLY=1. Invitations expire after 24 hours and are consumed on a valid registration attempt. The server allows six registration attempts per IP per minute, with a shared ceiling of 80 validated submissions per minute and a separate combined limit of 150 login and recovery requests per minute. These are coarse abuse controls. Monitor for legitimate users hitting limits.
- Set RESEND_API_KEY and DRESSCODE_FROM with a verified [Resend sender](https://resend.com/docs/api-reference/emails/send-email) for optional login alerts. Members confirm the address with a ten-minute code. The provider receives the address and message. Delivery failure is logged in security activity. Email cannot reset credentials.
- Set FASHN_API_KEY and DRESSCODE_TRYON_USERS for the optional paid [try-on service](https://docs.fashn.ai/api-reference/tryon-v1-6). With consent, the server and provider receive a clothed adult photo and garment image. The application requests a base64 result and keeps the preview in memory. Review provider retention and consent terms before enabling. Attempts are capped at three per account and 30 globally per UTC day. The local fitting board works independently.

## Backups and reverse proxy

For file-backed SQLite, set DRESSCODE_BACKUP_DIR to a private directory outside the web root and DRESSCODE_BACKUP_KEY to a separate random 32-byte secret encoded as 64 hexadecimal characters. Keep both storage keys and the latest erasure log independently recoverable. Use an encrypted disk with restricted permissions and hard link support. Temporary database files are plaintext while the snapshot runs. Inspect temporary directories after an interrupted run. The server checks at startup and hourly and saves an authenticated archive when the previous copy is at least 24 hours old. Monitor errors and disk capacity, move archives off-host and define retention. The scheduler never prunes them.

With the live DATABASE_URL and ERASURE_LOG configured, use a new restore path. Keep the service stopped during restoration. Validate the new database before changing the live path.

```sh
npm run private-snapshot -- save /srv/private/archives
npm run private-snapshot -- restore /srv/private/archives/ARCHIVE.dcbackup /srv/private/restored.sqlite
```

For PostgreSQL use managed encrypted backups and follow the erasure procedure in OPERATION.md.

The adjacent dresscode.nginx.conf.example file shows [request limits](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html) and [connection limits](https://nginx.org/en/docs/http/ngx_http_limit_conn_module.html). Adapt it for the host, use a trusted certificate and run nginx -t before reload. Configure PUBLIC_ORIGIN, keep the app bound to loopback and only set DRESSCODE_TRUST_LOCAL_PROXY=1 behind a trusted same-host proxy that overwrites incoming forwarding headers. Keep proxy temporary files private. A CDN requires separate trusted client address configuration and origin restrictions. Volumetric DDoS protection depends on upstream infrastructure.
