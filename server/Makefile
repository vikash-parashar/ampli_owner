TEST_DATABASE_URL ?= postgres://ampli:ampli@localhost:5432/ampli_test?sslmode=disable

.PHONY: run test web lambda
run:
	docker compose up --build

test:
	TEST_DATABASE_URL=$(TEST_DATABASE_URL) go test ./... -count=1

# the dashboard website, built into internal/web/dist and embedded in the binary
web:
	cd ../web && npm ci && npm run build
	find internal/web/dist -mindepth 1 ! -name .gitkeep -delete
	cp -R ../web/out/. internal/web/dist/

# bootstrap binary for the provided.al2023 Lambda runtime (arm64 is cheaper)
lambda: web
	GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -tags lambda.norpc -trimpath -ldflags="-s -w" -o build/bootstrap ./cmd/server
	rm -rf build/seed build/*.zip && cp -R seed build/seed
	cd build && zip -qr ampli-owner-lambda.zip bootstrap seed
	cd build && cp ../../deploy/deploy.sh ../../deploy/template.yaml . && zip -q ampli-dashboard-deploy.zip ampli-owner-lambda.zip deploy.sh template.yaml
