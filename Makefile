.DEFAULT_GOAL := help

.PHONY: help install dev up stop clean chain deploy start compile test lint typecheck build check format seed integration test-wallet test-flows

help:
	@printf '%s\n' \
	  'make install   Install locked dependencies' \
	  'make dev       Start chain, deploy locally, then start frontend (Ctrl-C stops both)' \
	  'make up        Alias for dev' \
	  'make stop      Stop the session started by make dev' \
	  'make clean     Stop dev and remove generated build/test/local deployment output' \
	  'make chain     Run only the local Hardhat chain in this terminal' \
	  'make deploy    Deploy to localhost and regenerate frontend ABIs' \
	  'make start     Run only the frontend in this terminal' \
	  'make seed      Register the demo product on local Hardhat' \
	  'make compile   Compile contracts' \
	  'make test      Run contract and SDK tests' \
	  'make lint      Lint both workspaces' \
	  'make typecheck Compile and check TypeScript in all workspaces' \
	  'make build     Build frontend' \
	  'make test-flows   Exercise the local buyer, lending, resale and publisher journeys' \
	  'make test-wallet  Browser-check wallet initialization on localhost and 127.0.0.1' \
	  'make integration  Check the running local demo end to end' \
	  'make check     Compile, test, lint, typecheck and build' \
	  'make format    Format both workspaces'

install:
	yarn install --immutable

dev:
	node scripts/local-dev.mjs

up: dev

stop:
	node scripts/local-dev.mjs stop

clean: stop
	yarn hardhat:clean
	rm -rf packages/nextjs/.next packages/nextjs/out packages/nextjs/coverage \
	  packages/hardhat/coverage packages/hardhat/coverage.json \
	  packages/hardhat/generated packages/hardhat/types \
	  packages/hardhat/deployments/default packages/hardhat/deployments/localhost
	rm -f packages/hardhat/tsconfig.tsbuildinfo packages/nextjs/tsconfig.tsbuildinfo

chain:
	yarn chain

deploy:
	yarn deploy --network default

start:
	yarn start

compile:
	yarn compile

test:
	yarn test

lint:
	yarn lint

typecheck: compile
	yarn hardhat:check-types
	yarn next:check-types
	yarn sdk:check-types

build:
	yarn next:build

check:
	$(MAKE) compile
	$(MAKE) test
	$(MAKE) lint
	$(MAKE) typecheck
	$(MAKE) build

format:
	yarn format

seed:
	yarn seed

integration:
	yarn test:integration

test-wallet:
	yarn next:test-wallet

test-flows:
	yarn next:test-flows
