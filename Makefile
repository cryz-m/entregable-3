.PHONY: help test build web deploy verify fmt

help:
	@echo "make test    Pruebas del contrato (20)"
	@echo "make build   Compila el wasm de Soroban"
	@echo "make web     Abre la interfaz en desarrollo"
	@echo "make deploy  Publica la interfaz en la rama gh-pages"
	@echo "make verify  Verifica el acta de ejemplo contra su sello"
	@echo "make fmt     Formatea el contrato"

test:
	cargo test --workspace

build:
	stellar contract build

web:
	cd web && npm run dev

deploy:
	./scripts/deploy-web.sh

verify:
	node scripts/verify-seal.mjs docs/acta-3.json

fmt:
	cargo fmt --all
