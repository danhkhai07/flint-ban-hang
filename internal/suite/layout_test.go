package suite

import (
	"testing"

	"flintsoftware.vn/flint-ban-hang/internal/platform/config"
)

func TestLayoutSetting(t *testing.T) {
	s := selling(t, nil)
	for _, layout := range config.Layouts { // "side" and "top" are what shops saved before there were six
		s.ok("chu", "PUT", "/api/settings", M{"layout": layout})
		s.same("layout", s.Config.Get().Layout, layout)
	}
	for _, bad := range []any{"", "left", "DOCK", 1, nil, L{"dock"}} {
		s.no(400, "layout", "chu", "PUT", "/api/settings", M{"layout": bad})
	}
	s.no(403, "", "tn", "PUT", "/api/settings", M{"layout": "side"})
	s.same("still the last good one", s.Config.Get().Layout, "dock")
}

func TestLayoutInTheFile(t *testing.T) {
	for in, want := range map[string]string{`{}`: "side", `{"layout":"top"}`: "top", `{"layout":"grid"}`: "grid", `{"layout":"left"}`: "side", `{"layout":""}`: "side"} {
		cfg, err := config.Parse([]byte(in))
		if err != nil || cfg.Layout != want {
			t.Fatal(in, err, cfg)
		}
	}
}

// A layout that was stored and is not known any more opens as the first one.
func TestLayoutFromTheDatabase(t *testing.T) {
	s := selling(t, nil)
	if _, err := s.DB.Exec(t.Context(), `INSERT INTO settings VALUES ('layout','"carousel"') ON CONFLICT(key) DO UPDATE SET value=excluded.value`); err != nil {
		t.Fatal(err)
	}
	next, err := s.settings.Refresh(t.Context())
	if err != nil || next.Layout != "side" {
		t.Fatal(err, next)
	}
}

func TestOrdersLineByLine(t *testing.T) {
	s := selling(t, nil)
	order := s.ok("chu", "POST", "/api/orders", M{"customer_id": s.customer, "warehouse_id": s.wh, "discount": 10001, "tax_rate": 8, "fee": 15000, "action": "draft",
		"lines": L{M{"item_id": s.A, "qty": 3, "unit_price": 100000, "discount_pct": 5}, M{"item_id": s.B, "qty": 1, "unit_price": 33333}}})
	out := s.ok("tn", "GET", "/api/order-lines", nil)
	rows := out["rows"].([]any)
	s.same("documents", out["count"], 1.0)
	s.same("lines", len(rows), 2)
	total, tax := 0.0, 0.0
	for _, r := range rows {
		row := r.(M)
		total, tax = total+row["total"].(float64), tax+row["tax"].(float64)
		s.same("number", row["number"], order["number"])
		s.same("version", row["rev"], order["rev"])
	}
	s.same("the lines add up", total, order["total"].(float64)-15000)
	s.same("so does the tax", tax, order["tax"])
	s.same("nothing confirmed", len(s.ok("tn", "GET", "/api/order-lines?stage=open", nil)["rows"].([]any)), 0)
	s.ok("kho", "GET", "/api/quote-lines", nil)
}
