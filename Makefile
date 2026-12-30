.PHONY: build test run clean

BINARY=bin/jita

build:
	go build -o $(BINARY) cmd/jita/main.go

test:
	go test -v ./...

run: build
	./$(BINARY)

clean:
	rm -f $(BINARY)
