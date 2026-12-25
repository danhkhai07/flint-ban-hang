package suite

import (
	"testing"

	"flintsoftware.vn/flint-ban-hang/internal/inventory/app"
)

func TestCancelledCountLeavesTheAverage(t *testing.T) {
	s := store(t, nil)
	s.receive(10, 100)
	c := s.doc("count", L{M{"item_id": s.A, "actual_qty": 20}})
	s.receive(20, 400) // (20*100 + 20*400) / 40
	s.holds(40, 250)
	s.cancel(c)
	s.holds(30, 300) // 10 at 100 and 20 at 400
}

func TestHugeDocumentsAreRefused(t *testing.T) {
	s := store(t, nil)
	s.fails(s.tryDoc("receipt", L{M{"item_id": s.A, "qty": 1e9, "unit_cost": 1e13}}), 400, "quá lớn")
}

// A receipt that was still a draft when its goods were retired: what is on the shelf stays in sight.
func TestStockOfRetiredGoodsIsListed(t *testing.T) {
	s := store(t, nil)
	s.do("PUT", "/api/items/"+s.A, M{"name": "A", "unit": "Cái", "price": 100, "active": false})
	same(s, len(get[[]app.StockRow](s, "/api/stock")), 1)
	s.receive(2, 5)
	same(s, len(get[[]app.StockRow](s, "/api/stock")), 2)
	same(s, get[*app.Overview](s, "/api/overview").StockValue, 10)
}

func TestLongNumbersAreNotCountedOn(t *testing.T) {
	s := store(t, nil)
	s.add("/api/items", M{"name": "x", "unit": "Cái", "code": "HH99999999999999999999999"})
	same(s, s.item(s.add("/api/items", M{"name": "y", "unit": "Cái"})).Code, "HH0003")
	same(s, s.item(s.add("/api/items", M{"name": "z", "unit": "Cái"})).Code, "HH0004")
}

// Who may not see costs gets a draft without its prices, and sends it back like that.
func TestDraftKeepsThePricesItDoesNotShow(t *testing.T) {
	s := selling(t, M{"roles": L{M{"id": "cashier", "label": "Thu ngân", "can": L{"sell"}}, M{"id": "manager", "label": "Quản lý", "can": L{"sell"}}, M{"id": "stock", "label": "Kho", "can": L{"stock"}}}})
	supplier := s.ok("chu", "POST", "/api/suppliers", M{"name": "NCC"})["id"]
	body := func(line M) M {
		return M{"type": "receipt", "warehouse_id": s.wh, "supplier_id": supplier, "lines": L{with(M{"item_id": s.A, "qty": 2}, line)}}
	}
	page := "/api/documents/" + s.ok("kho", "POST", "/api/documents", body(M{"unit_cost": 70000}))["id"].(string)
	if _, seen := s.ok("kho", "GET", page, nil)["lines"].(L)[0].(M)["unit_cost"]; seen {
		t.Fatal("the cost is shown")
	}
	s.ok("kho", "PUT", page, body(M{"qty": 3}))
	s.same("total", s.ok("chu", "GET", page, nil)["total"], 210000)
	s.ok("kho", "PUT", page, body(M{"unit_cost": 0}))
	s.same("a price of nothing", s.ok("chu", "GET", page, nil)["total"], 0)
}
