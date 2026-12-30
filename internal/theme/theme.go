package theme

import (
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/gdamore/tcell/v2"
	"gopkg.in/yaml.v3"
)

// SkinColors holds parsed tcell colors for the application UI.
type SkinColors struct {
	Name        string
	Bg          tcell.Color
	Fg          tcell.Color
	HeaderBg    tcell.Color
	HeaderFg    tcell.Color
	Border      tcell.Color
	Focus       tcell.Color
	Key         tcell.Color
	MenuFg      tcell.Color
	CursorBg    tcell.Color
	CursorFg    tcell.Color
	Mark        tcell.Color
	Suggest     tcell.Color
	InfoFg      tcell.Color
	InfoSection tcell.Color
	Logo        tcell.Color
	RawBgStr    string // Raw background string from skin YAML (e.g. "#282a36", "default")
	BgMode      string // "transparent", "native", "black", "light"
}

type rawK9sSkin struct {
	K9s struct {
		Body struct {
			FgColor   string `yaml:"fgColor"`
			BgColor   string `yaml:"bgColor"`
			LogoColor string `yaml:"logoColor"`
		} `yaml:"body"`
		Prompt struct {
			FgColor      string `yaml:"fgColor"`
			BgColor      string `yaml:"bgColor"`
			SuggestColor string `yaml:"suggestColor"`
		} `yaml:"prompt"`
		Info struct {
			FgColor      string `yaml:"fgColor"`
			SectionColor string `yaml:"sectionColor"`
		} `yaml:"info"`
		Frame struct {
			Border struct {
				FgColor    string `yaml:"fgColor"`
				FocusColor string `yaml:"focusColor"`
			} `yaml:"border"`
			Menu struct {
				FgColor  string `yaml:"fgColor"`
				KeyColor string `yaml:"keyColor"`
			} `yaml:"menu"`
		} `yaml:"frame"`
		Views struct {
			Table struct {
				FgColor   string `yaml:"fgColor"`
				BgColor   string `yaml:"bgColor"`
				MarkColor string `yaml:"markColor"`
				Header    struct {
					FgColor string `yaml:"fgColor"`
					BgColor string `yaml:"bgColor"`
				} `yaml:"header"`
			} `yaml:"table"`
			Xray struct {
				CursorColor     string `yaml:"cursorColor"`
				CursorTextColor string `yaml:"cursorTextColor"`
			} `yaml:"xray"`
		} `yaml:"views"`
	} `yaml:"k9s"`
}

// ParseColor converts a k9s color string ("default", "#rrggbb", or color name) to tcell.Color.
func ParseColor(str string, fallback tcell.Color) tcell.Color {
	str = strings.TrimSpace(str)
	if str == "" || strings.EqualFold(str, "default") {
		return tcell.ColorDefault
	}
	col := tcell.GetColor(str)
	if col == tcell.ColorDefault && !strings.EqualFold(str, "default") {
		return fallback
	}
	return col
}

// DefaultMonokaiSkin returns the default Monokai skin colors.
func DefaultMonokaiSkin() *SkinColors {
	return &SkinColors{
		Name:        "monokai",
		Bg:          tcell.ColorDefault,
		Fg:          tcell.GetColor("#ffffff"),
		HeaderBg:    tcell.ColorDefault,
		HeaderFg:    tcell.GetColor("#ffffff"),
		Border:      tcell.GetColor("#69d9ed"),
		Focus:       tcell.GetColor("#3174a2"),
		Key:         tcell.GetColor("#a7e24c"),
		MenuFg:      tcell.GetColor("#c3eff7"),
		CursorBg:    tcell.GetColor("#3174a2"),
		CursorFg:    tcell.GetColor("#ffffff"),
		Mark:        tcell.GetColor("#f72972"),
		Suggest:     tcell.GetColor("#e47c20"),
		InfoFg:      tcell.GetColor("#69d9ed"),
		InfoSection: tcell.GetColor("#c3eff7"),
		Logo:        tcell.GetColor("#f72972"),
		RawBgStr:    "default",
		BgMode:      "transparent",
	}
}

// DefaultDraculaSkin returns the default Dracula skin colors.
func DefaultDraculaSkin() *SkinColors {
	return &SkinColors{
		Name:        "dracula",
		Bg:          tcell.ColorDefault,
		Fg:          tcell.GetColor("#f8f8f2"),
		HeaderBg:    tcell.ColorDefault,
		HeaderFg:    tcell.GetColor("#f8f8f2"),
		Border:      tcell.GetColor("#bd93f9"),
		Focus:       tcell.GetColor("#6272a4"),
		Key:         tcell.GetColor("#50fa7b"),
		MenuFg:      tcell.GetColor("#8be9fd"),
		CursorBg:    tcell.GetColor("#44475a"),
		CursorFg:    tcell.GetColor("#f8f8f2"),
		Mark:        tcell.GetColor("#ff79c6"),
		Suggest:     tcell.GetColor("#ffb86c"),
		InfoFg:      tcell.GetColor("#ff79c6"),
		InfoSection: tcell.GetColor("#8be9fd"),
		Logo:        tcell.GetColor("#ff79c6"),
		RawBgStr:    "#282a36",
		BgMode:      "transparent",
	}
}

// DefaultSolarizedLightSkin returns a light theme for users with light terminals.
func DefaultSolarizedLightSkin() *SkinColors {
	return &SkinColors{
		Name:        "solarized_light",
		Bg:          tcell.ColorDefault,
		Fg:          tcell.GetColor("#073642"),
		HeaderBg:    tcell.ColorDefault,
		HeaderFg:    tcell.GetColor("#002b36"),
		Border:      tcell.GetColor("#268bd2"),
		Focus:       tcell.GetColor("#2aa198"),
		Key:         tcell.GetColor("#859900"),
		MenuFg:      tcell.GetColor("#268bd2"),
		CursorBg:    tcell.GetColor("#eee8d5"),
		CursorFg:    tcell.GetColor("#002b36"),
		Mark:        tcell.GetColor("#d33682"),
		Suggest:     tcell.GetColor("#cb4b16"),
		InfoFg:      tcell.GetColor("#268bd2"),
		InfoSection: tcell.GetColor("#657b83"),
		Logo:        tcell.GetColor("#d33682"),
		RawBgStr:    "#fdf6e3",
		BgMode:      "transparent",
	}
}

// DefaultTransparentSkin returns a neutral, high-contrast skin suitable for any terminal.
func DefaultTransparentSkin() *SkinColors {
	return &SkinColors{
		Name:        "transparent",
		Bg:          tcell.ColorDefault,
		Fg:          tcell.GetColor("#ffffff"),
		HeaderBg:    tcell.ColorDefault,
		HeaderFg:    tcell.GetColor("#ffffff"),
		Border:      tcell.GetColor("#5bc0de"),
		Focus:       tcell.GetColor("#0275d8"),
		Key:         tcell.GetColor("#5cb85c"),
		MenuFg:      tcell.GetColor("#5bc0de"),
		CursorBg:    tcell.GetColor("#337ab7"),
		CursorFg:    tcell.GetColor("#ffffff"),
		Mark:        tcell.GetColor("#d9534f"),
		Suggest:     tcell.GetColor("#f0ad4e"),
		InfoFg:      tcell.GetColor("#5bc0de"),
		InfoSection: tcell.GetColor("#ffffff"),
		Logo:        tcell.GetColor("#d9534f"),
		RawBgStr:    "default",
		BgMode:      "transparent",
	}
}

// ApplyBgMode adjusts skin colors based on user's background preference ("transparent", "native", "black", "light").
func ApplyBgMode(sc *SkinColors, bgMode string) {
	if sc == nil {
		return
	}
	if bgMode == "" {
		bgMode = "transparent"
	}
	sc.BgMode = bgMode

	switch bgMode {
	case "native":
		if sc.RawBgStr != "" && !strings.EqualFold(sc.RawBgStr, "default") {
			sc.Bg = tcell.GetColor(sc.RawBgStr)
			sc.HeaderBg = tcell.GetColor(sc.RawBgStr)
		} else {
			sc.Bg = tcell.ColorDefault
			sc.HeaderBg = tcell.ColorDefault
		}
	case "black":
		sc.Bg = tcell.GetColor("#000000")
		sc.HeaderBg = tcell.GetColor("#111111")
	case "light":
		sc.Bg = tcell.GetColor("#fbf1c7")
		sc.HeaderBg = tcell.GetColor("#ebdbb2")
		sc.Fg = tcell.GetColor("#3c3735")
		sc.HeaderFg = tcell.GetColor("#282828")
	case "transparent":
		fallthrough
	default:
		sc.Bg = tcell.ColorDefault
		sc.HeaderBg = tcell.ColorDefault
	}
}

// ParseK9sSkinYAML parses a standard k9s skin YAML byte array.
func ParseK9sSkinYAML(data []byte, name string) (*SkinColors, error) {
	var raw rawK9sSkin
	if err := yaml.Unmarshal(data, &raw); err != nil {
		return nil, err
	}

	sc := DefaultMonokaiSkin()
	sc.Name = name

	k := raw.K9s
	if k.Body.BgColor != "" {
		sc.RawBgStr = k.Body.BgColor
		sc.Bg = ParseColor(k.Body.BgColor, sc.Bg)
	}
	if k.Body.FgColor != "" {
		sc.Fg = ParseColor(k.Body.FgColor, sc.Fg)
	}
	if k.Body.LogoColor != "" {
		sc.Logo = ParseColor(k.Body.LogoColor, sc.Logo)
	}
	if k.Frame.Border.FgColor != "" {
		sc.Border = ParseColor(k.Frame.Border.FgColor, sc.Border)
	}
	if k.Frame.Border.FocusColor != "" {
		sc.Focus = ParseColor(k.Frame.Border.FocusColor, sc.Focus)
	}
	if k.Frame.Menu.KeyColor != "" {
		sc.Key = ParseColor(k.Frame.Menu.KeyColor, sc.Key)
	}
	if k.Frame.Menu.FgColor != "" {
		sc.MenuFg = ParseColor(k.Frame.Menu.FgColor, sc.MenuFg)
	}
	if k.Prompt.SuggestColor != "" {
		sc.Suggest = ParseColor(k.Prompt.SuggestColor, sc.Suggest)
	}
	if k.Info.FgColor != "" {
		sc.InfoFg = ParseColor(k.Info.FgColor, sc.InfoFg)
	}
	if k.Info.SectionColor != "" {
		sc.InfoSection = ParseColor(k.Info.SectionColor, sc.InfoSection)
	}
	if k.Views.Table.MarkColor != "" {
		sc.Mark = ParseColor(k.Views.Table.MarkColor, sc.Mark)
	}
	if k.Views.Table.Header.FgColor != "" {
		sc.HeaderFg = ParseColor(k.Views.Table.Header.FgColor, sc.HeaderFg)
	}
	if k.Views.Table.Header.BgColor != "" {
		sc.HeaderBg = ParseColor(k.Views.Table.Header.BgColor, sc.HeaderBg)
	}
	if k.Views.Xray.CursorColor != "" {
		sc.CursorBg = ParseColor(k.Views.Xray.CursorColor, sc.CursorBg)
	}
	if k.Views.Xray.CursorTextColor != "" {
		sc.CursorFg = ParseColor(k.Views.Xray.CursorTextColor, sc.CursorFg)
	}

	return sc, nil
}

// ListAvailableSkins finds all k9s skins in ~/.config/k9s/skins and merges with defaults.
func ListAvailableSkins() []string {
	namesMap := map[string]bool{
		"monokai":         true,
		"dracula":         true,
		"nord":            true,
		"solarized_light": true,
		"transparent":     true,
		"stock":           true,
	}

	home, err := os.UserHomeDir()
	if err == nil {
		k9sSkinsDir := filepath.Join(home, ".config", "k9s", "skins")
		if entries, err := os.ReadDir(k9sSkinsDir); err == nil {
			for _, e := range entries {
				if e.IsDir() {
					continue
				}
				ext := filepath.Ext(e.Name())
				if ext == ".yml" || ext == ".yaml" {
					base := strings.TrimSuffix(e.Name(), ext)
					namesMap[base] = true
				}
			}
		}
	}

	var list []string
	for k := range namesMap {
		list = append(list, k)
	}
	sort.Strings(list)
	return list
}

// LoadSkin loads a skin by name from ~/.config/k9s/skins or defaults, applying bgMode.
func LoadSkin(name string, bgMode string) *SkinColors {
	name = strings.TrimSpace(strings.ToLower(name))
	if name == "" {
		name = "monokai"
	}

	var skin *SkinColors

	home, err := os.UserHomeDir()
	if err == nil {
		k9sSkinsDir := filepath.Join(home, ".config", "k9s", "skins")
		candidates := []string{
			filepath.Join(k9sSkinsDir, name+".yml"),
			filepath.Join(k9sSkinsDir, name+".yaml"),
		}
		for _, path := range candidates {
			if data, err := os.ReadFile(path); err == nil {
				if parsed, err := ParseK9sSkinYAML(data, name); err == nil {
					skin = parsed
					break
				}
			}
		}
	}

	if skin == nil {
		switch name {
		case "dracula":
			skin = DefaultDraculaSkin()
		case "solarized_light", "light", "gruvbox-light", "gruvbox_light":
			skin = DefaultSolarizedLightSkin()
		case "transparent", "none":
			skin = DefaultTransparentSkin()
		default:
			skin = DefaultMonokaiSkin()
		}
	}

	ApplyBgMode(skin, bgMode)
	return skin
}
