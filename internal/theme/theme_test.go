package theme

import (
	"testing"

	"github.com/gdamore/tcell/v2"
)

func TestParseColor(t *testing.T) {
	// "default" must return ColorDefault (transparent terminal bg)
	if col := ParseColor("default", tcell.ColorWhite); col != tcell.ColorDefault {
		t.Errorf("ParseColor('default') = %v; want ColorDefault", col)
	}

	if col := ParseColor("", tcell.ColorWhite); col != tcell.ColorDefault {
		t.Errorf("ParseColor('') = %v; want ColorDefault", col)
	}

	// Hex colors
	if col := ParseColor("#69d9ed", tcell.ColorWhite); col == tcell.ColorWhite {
		t.Errorf("ParseColor('#69d9ed') failed to parse hex color")
	}
}

func TestParseK9sSkinYAML(t *testing.T) {
	yamlData := `
k9s:
  body:
    fgColor: "#ffffff"
    bgColor: "default"
  frame:
    border:
      fgColor: "#69d9ed"
      focusColor: "#3174a2"
    menu:
      keyColor: "#a7e24c"
      fgColor: "#c3eff7"
  views:
    table:
      fgColor: "#ffffff"
      bgColor: "default"
      markColor: "#f72972"
      header:
        fgColor: "#ffffff"
        bgColor: "default"
`

	skin, err := ParseK9sSkinYAML([]byte(yamlData), "test-skin")
	if err != nil {
		t.Fatalf("ParseK9sSkinYAML failed: %v", err)
	}

	if skin.Bg != tcell.ColorDefault {
		t.Errorf("skin.Bg = %v; want ColorDefault", skin.Bg)
	}
	if skin.HeaderBg != tcell.ColorDefault {
		t.Errorf("skin.HeaderBg = %v; want ColorDefault", skin.HeaderBg)
	}
}

func TestListAvailableSkins(t *testing.T) {
	skins := ListAvailableSkins()
	if len(skins) < 5 {
		t.Errorf("expected at least 5 default skins, got %d", len(skins))
	}
}
