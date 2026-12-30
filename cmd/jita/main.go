package main

import (
	"flag"
	"fmt"
	"os"

	"github.com/morehal9k/jita/internal/gemini"
	"github.com/morehal9k/jita/internal/tui"
)

const version = "0.1.0"

func main() {
	showVersion := flag.Bool("v", false, "print version")
	flag.BoolVar(showVersion, "version", false, "print version")
	flag.Parse()

	if *showVersion {
		fmt.Printf("jita v%s (Go/tview)\n", version)
		os.Exit(0)
	}

	defer gemini.GetDaemon().Close()

	app := tui.NewApp()

	// Initial data fetch in background goroutine
	go app.RefreshData()

	if err := app.TviewApp.SetRoot(app.RootFlex, true).EnableMouse(false).Run(); err != nil {
		fmt.Fprintf(os.Stderr, "Error running jita: %v\n", err)
		os.Exit(1)
	}
}
