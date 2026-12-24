# Security reporting and deployment

Report a suspected vulnerability privately to **support@fullecloud.com**. Include the affected version, a general description, reproduction steps using synthetic data and the expected impact. Do not send real provider tokens, private keys, account databases or corporate tickets. Do not open a public issue with an exploitable secret or another person's data.

This is an early self-hosted application. No response-time guarantee, independent audit or compliance certification is claimed.

Operators are responsible for HTTPS, authorization to connect provider data, protecting persistent files and encryption keys, private backups, software updates and their instance's privacy/retention information. Bind local-only deployments to loopback. Do not expose the development server as a production service.

The static demo contains fictional records and no provider credentials. It is separate from the connected application's server and storage.

See [PRIVACY.md](PRIVACY.md) and [self-hosting](docs/self-hosting.md).
