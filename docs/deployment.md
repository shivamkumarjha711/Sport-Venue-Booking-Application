# Deployment

Target a Linux VM with Docker Engine, the Compose plugin, Nginx, Git, and a DNS record for the application. The database stays on the Compose network. The frontend maps only to the host loopback interface. Nginx terminates TLS and proxies the same hostname to that frontend.

1. Clone the repository to `/opt/playslot` under the deploy user's account. Copy `.env.example` to `.env`, set unique values for the MySQL passwords and signing secret, and restrict permissions with `chmod 600 .env`.
2. Use `APP_ORIGIN=https://playslot.example.com`, `COOKIE_SECURE=true`, `ALLOW_INSECURE_LOCAL=false`, `COMPOSE_TRUST_PROXY=2`, `SEED_DEMO=false` and `WEB_PORT=5173`. Replace the example hostname. The two trusted hops are the host Nginx proxy and the frontend container. If the network layout changes, update the trust configuration.
3. Start the stack with `docker compose up --build -d --wait`. Use `docker compose ps` and `curl --fail http://127.0.0.1:5173/api/v1/ready` to verify readiness. Provision the administrator with `docker compose run --rm --no-deps migrate npm run db:seed`. Remove seed passwords from the environment file after provisioning.
4. Copy `deploy/nginx.conf` to `/etc/nginx/sites-available/playslot`, replace `server_name`, enable it under `/etc/nginx/sites-enabled/`, and run `sudo nginx -t && sudo systemctl reload nginx`.
5. With Certbot's Nginx plugin installed and the domain resolving to the host, run `sudo certbot --nginx -d playslot.example.com --redirect`. Check renewal with `sudo certbot renew --dry-run`. Expose HTTPS and HTTP for certificate renewal. Limit SSH ingress to the deployment operator or automation.
6. Verify HTTPS with `curl --fail https://playslot.example.com/api/v1/ready`. Use the browser to sign in, reload and verify session restoration and the secure refresh cookie.

Compose defaults to the MySQL application account created by the image. For production separation, provision a dedicated migration account with schema migration privileges and an application account with SELECT, INSERT, UPDATE and DELETE on the application schema. Set `MIGRATION_DATABASE_URL` and `COMPOSE_DATABASE_URL` accordingly. Keep the MySQL root account and migration credentials out of backend containers.

Create a protected GitHub `production` environment and configure `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KEY` and `DEPLOY_KNOWN_HOSTS`. Give the deploy user access to the project repository and Docker. Run the workflow on `main` with the deployment input enabled. The verification job gates the deployment. The host checks that the requested commit belongs to `origin/main` before switching and rebuilding.

## Backups and rollback

Before releasing a schema change, back up MySQL using a database account authorized for the dump and protect the file as booking data. The stack below uses the default Compose database account, which has privileges on its own schema.

```bash
mkdir -p backups
chmod 700 backups
umask 077
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump --single-transaction --no-tablespaces -u "$MYSQL_USER" "$MYSQL_DATABASE"' > "backups/playslot-$(date -u +%Y%m%dT%H%M%SZ).sql"
```

Copy the backup to approved encrypted storage and test a restore in a separate database before relying on it. For code-only rollback or a backward-compatible schema, run `git switch --detach "$(cat .last-release)"`, `docker compose up --build -d --wait` and then verify readiness. If a schema change is incompatible with the previous application, deploy a corrective migration or use the tested backup recovery procedure. Recoveries that discard recent data require an operator decision.

No remote deployment target, DNS domain or protected deployment environment was provided for this workspace. The Compose and GitHub configuration are ready for an operator to configure the target.
