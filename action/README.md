# Mailora secrets for GitHub Actions

Keep your deployment secrets in a vault of Mailora Pass, and give them to a workflow without copying them into GitHub. Only one secret stays in the repository: the API key that opens this vault.

```yaml
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Arquitechfr/mailora-public/action@sdk-v0.5.0
        with:
          api-key: ${{ secrets.MAILORA_API_KEY }}
          secrets: |
            DATABASE_URL=mailora://Deploy/Database/url
            SSH_PASSWORD=mailora://Deploy/Server/password
      - run: ./deploy.sh   # reads DATABASE_URL and SSH_PASSWORD
```

The runner decrypts them: Mailora and GitHub only see encrypted content go by. The values are hidden in the logs, and available to every step that follows in the same job.

## Set it up

1. In Pass, create a vault that holds only what the workflow needs.
2. In Mailora, **Settings → Developers**, create an API key with the "Read Pass and Drive" permission, opened on this vault alone.
3. In GitHub, save it as the secret `MAILORA_API_KEY` of the repository.

A reference reads `mailora://Vault/Item/field`, with `%2F` for a slash inside a name and `otp` for a one-time code. Unsure of a name? `mailora pass list` and `mailora pass get <item>` show them in your terminal.

## Good to know

- It runs on Linux, macOS and Windows, with the Node.js of the runner (20.12 or later).
- A name that does not exist stops the workflow, before the steps that would have needed it.
- For one step only, use [`mailora run`](../cli#secrets-for-a-program) in that step: the other steps then see nothing.
- GitHub does not give secrets to pull requests from forks, so this action cannot run there.
