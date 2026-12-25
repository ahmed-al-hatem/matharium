# Releasing matharium-mcp

The server is published to npm as `matharium-mcp` by `.github/workflows/mcp-release.yml`, with npm Trusted Publishing
(no npm token in the repository), and its Claude Desktop bundle (`matharium-mcp.mcpb`) is attached to a GitHub Release.
Every release needs the owner's explicit approval, like every merge into `dev` and release to `main`.

## Once, before the first release (the owner)

npm lets a package use Trusted Publishing only after the package exists, so the first version is published by hand:

1. In a clean clone of `main`: `npm ci && npm ci --prefix mcp && npm test --prefix mcp`.
2. `cd mcp && npm publish --access public` with the owner's npm account (it asks for 2FA).
3. On https://www.npmjs.com/package/matharium-mcp/access add a trusted publisher: GitHub Actions, organization or user
   `ahmed-al-hatem`, repository `matharium`, workflow `mcp-release.yml`, environment `npm`.
4. Same page: publishing access "Require two-factor authentication and disallow tokens".

The GitHub environment `npm` is created by the first run of the workflow; a required reviewer can be added to it in the
repository settings so that each publish waits for a click.

## Each release

1. On a branch from `dev`, raise `version` in `mcp/package.json`, `mcp/manifest.json` and `mcp/server.json` (twice there) (and the lock file:
   `npm install --prefix mcp --package-lock-only`), with a PR into `dev`.
2. Once that is released to `main`, tag the merge commit on `main` and push the tag:
   `git tag mcp-v0.2.0 origin/main && git push origin mcp-v0.2.0`.
3. The workflow checks that the tag matches both files and is on `main`, runs the tests, publishes to npm, builds the
   bundle and creates the GitHub Release.

## Listing in the MCP Registry (the owner, once he decides)

`mcp/server.json` describes the server for the official MCP Registry (https://registry.modelcontextprotocol.io): its
title, description, the Matharium logo and the npm package. `mcpName` in `package.json` must equal its `name`, and the
registry checks that against the version on npm, so list a version only after it is published.

1. Install the publisher: https://github.com/modelcontextprotocol/registry/releases (`mcp-publisher`).
2. `cd mcp && mcp-publisher login github` (as `ahmed-al-hatem`, which owns the `io.github.ahmed-al-hatem/` names).
3. `mcp-publisher publish`.

Listing is what makes the install pages complete. VS Code shows a logo, description and README only for servers in its
gallery, which GitHub fills from this registry; an install link alone shows the name and the command. The VS Code
button sends `"gallery": true` with the name `io.github.ahmed-al-hatem/matharium` (`MCP_REGISTRY_NAME` in
`src/io/mcpLinks.ts`), so it opens that full page; keep the name in step if it ever changes.
