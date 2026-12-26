# Contributing to Ownware

Read the [README](README.md) for setup and [planned architecture](docs/architecture.md) for protocol boundaries.

Keep changes small, readable and beginner-friendly. Preserve the standard Scaffold-ETH workflow and use established standards and OpenZeppelin libraries. Protocol changes should include tests for the ownership and immutable-term invariants they affect.

Before submitting a change, run `yarn compile`, `yarn test`, `yarn lint` and `yarn next:build`. Use `yarn format` to apply the workspace formatting rules. Never commit credentials or deploy to a public network as part of routine verification.

Contract behavior must preserve perpetual ownership, immutable terms and unrestricted direct transfers. Run `make integration` against a running `make dev` session when changing the SDK or demo authorization flow. ZK verification and public deployment remain outside the local prototype.
