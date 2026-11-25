# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting (the **Security** tab, then **Report a vulnerability**) on this repository. Include what you found, how to reproduce it, and the version or commit.

You can expect an acknowledgement within a few days. Fixes are released first, and the report is made public afterwards.

## What is in scope

The API, the web app and the production stack in `docker-compose.prod.yml`. Of particular interest are anything that lets a visitor see content Safe mode hides, read another Account's saved Source keys, reach the internal network through the media routes, or bypass a rate limit.

## Hardening a self-hosted install

[docs/self-hosting.md](docs/self-hosting.md) lists the required secrets and what the API refuses to boot with. In short: generate every secret, keep the web port behind a TLS proxy, keep `CREDENTIAL_MASTER_KEY` backed up apart from the database, and keep the images updated.
