package suite

import (
	"context"
	"encoding/json"
	"math/rand/v2"
	"os"
	"reflect"
	"strings"
	"testing"

	"flintsoftware.vn/flint-ban-hang/internal/importing"
	"flintsoftware.vn/flint-ban-hang/internal/platform/config"
	"flintsoftware.vn/flint-ban-hang/internal/platform/database"
	"flintsoftware.vn/flint-ban-hang/internal/platform/router"
)

// The sales product, asked as the people of a shop: an owner (chu), a manager (ql), a cashier (tn) and a stock keeper (kho).

func openSelling(t *testing.T, db *database.DB, over M, seed []byte) *Suite {
	t.Helper()
	return openProduct(t, "ban-hang", db, over, seed)
}

func selling(t *testing.T, over M) *salesShop {
	t.Helper()
	return staffed(t, openSelling(t, memory(t), over, nil), [][2]string{{"chu", "owner"}, {"ql", "manager"}, {"tn", "cashier"}, {"kho", "stock"}})
}

func (s *salesShop) sale(over M) M {
	out := M{"customer_id": s.customer, "warehouse_id": s.wh, "action": "deliver", "lines": L{M{"item_id": s.A, "qty": 1, "unit_price": 100000}}, "pay": M{"amount": 100000}}
	for k, v := range over {
		out[k] = v
	}
	return out
}

func TestRolesReachOnlyTheirPages(t *testing.T) {
	s := selling(t, nil)
	s.same("paid", s.ok("tn", "POST", "/api/orders", s.sale(nil))["payment"], "paid")
	s.no(403, "", "kho", "POST", "/api/orders", s.sale(nil))
	for _, p := range []string{"/api/sales/overview", "/api/orders.csv", "/api/users", "/api/audit", "/api/none"} {
		s.no(403, "", "tn", "GET", p, nil)
	}
	s.no(403, "", "kho", "GET", "/api/customers", nil)
	s.no(403, "", "tn", "POST", "/api/documents", M{"type": "count"})
	s.no(403, "", "tn", "PUT", "/api/items/"+s.A, M{"price": 1})
	s.no(403, "", "ql", "PUT", "/api/settings", M{"shifts": "off"})
	s.no(403, "", "ql", "POST", "/api/not-listed", M{})
	s.ok("tn", "GET", "/api/me", nil)
	if r := s.Answer(context.Background(), &router.Request{Method: "GET", Path: "/api/orders"}, nil); r.Status != 401 {
		t.Fatal(r)
	}
}

func TestCostStaysHidden(t *testing.T) {
	s := selling(t, nil)
	order := s.ok("tn", "POST", "/api/orders", s.sale(nil))
	id := order["id"].(string)
	seen := []any{order}
	for _, p := range []string{"/api/orders", "/api/order-lines", "/api/orders/" + id, "/api/items", "/api/items/" + s.A, "/api/stock", "/api/sales/stock", "/api/customers/" + s.customer} {
		_, out := s.ask("tn", "GET", p, nil)
		seen = append(seen, out)
	}
	raw, _ := json.Marshal(seen)
	for _, word := range []string{"cost", "profit", "60000"} {
		if strings.Contains(string(raw), word) {
			t.Fatal("a cashier can read", word)
		}
	}
	if raw, _ := json.Marshal(s.ok("chu", "GET", "/api/orders/"+id, nil)); !strings.Contains(string(raw), "60000") {
		t.Fatal("the owner cannot read the cost")
	}
	p, _ := s.Access.Find(context.Background(), s.ids["tn"])
	if s.Config.Get().For(p, config.Auth{SignedIn: true}).ShowProfit {
		t.Fatal("profit is shown to a cashier")
	}
}

func TestLowPricesNeedAManager(t *testing.T) {
	s := selling(t, nil)
	low := func(over M) M {
		b := s.sale(M{"lines": L{M{"item_id": s.A, "qty": 1, "unit_price": 80000}}, "pay": M{"amount": 80000}})
		for k, v := range over {
			b[k] = v
		}
		return b
	}
	s.ok("tn", "POST", "/api/orders", s.sale(M{"discount": 5000, "pay": M{"amount": 95000}}))
	s.no(403, `"need":"price"`, "tn", "POST", "/api/orders", s.sale(M{"discount": 6000, "pay": M{"amount": 94000}}))
	s.no(403, `"need":"price"`, "tn", "POST", "/api/quotes", low(nil))
	s.approve("ql1", "sai").no(403, "không đúng", "tn", "POST", "/api/orders", low(nil))
	s.approve("kho1", "matkhau-kho1").no(403, `"need":"price"`, "tn", "POST", "/api/orders", low(nil))
	order := s.approve("ql1", "matkhau-ql1").ok("tn", "POST", "/api/orders", low(nil))
	log := s.list("chu", "/api/audit?approved=1")
	s.same("approvals in the log", len(log), 1)
	entry := log[0].(M)
	s.same("approver", entry["approved_by"], "ql")
	s.same("target", entry["target"], order["number"])
	s.same("seller", entry["user_name"], "tn")
	// An order a manager priced can still be edited by the cashier without lowering it further.
	draft := s.ok("ql", "POST", "/api/orders", low(M{"action": "draft", "pay": nil}))
	path := "/api/orders/" + draft["id"].(string)
	s.ok("tn", "PUT", path, low(M{"action": "draft", "pay": nil, "rev": draft["rev"], "note": "x"}))
	s.no(403, `"need":"price"`, "tn", "PUT", path, low(M{"action": "draft", "pay": nil, "discount": 9000}))
}

func TestRightsThatCanBeLent(t *testing.T) {
	s := selling(t, M{"roles": L{M{"id": "cashier", "label": "Thu ngân", "can": L{"sell", "money"}}, M{"id": "manager", "label": "Quản lý", "can": L{"sell", "credit", "cancel", "refund", "customers"}}, M{"id": "stock", "label": "Kho", "can": L{"stock"}}}})
	half := s.sale(M{"pay": M{"amount": 50000}})
	s.no(403, `"need":"credit"`, "tn", "POST", "/api/orders", half)
	s.same("orders after a refusal", len(s.list("chu", "/api/orders")), 0)
	s.same("stock after a refusal", s.ok("chu", "GET", "/api/items/"+s.A, nil)["on_hand"], 10)
	order := s.approve("ql1", "matkhau-ql1").ok("tn", "POST", "/api/orders", half)
	s.same("owed", order["outstanding"], 50000)
	s.no(403, `"need":"cancel"`, "tn", "POST", "/api/orders/"+order["id"].(string)+"/cancel", M{"reason": "x"})
	s.no(403, `"need":"refund"`, "tn", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "amount": 1})
	s.no(403, `"need":"customers"`, "tn", "PUT", "/api/customers/"+s.customer, M{"name": "Khách A", "credit_limit": 5})
	s.ok("tn", "PUT", "/api/customers/"+s.customer, M{"name": "Khách A", "phone": "0900"})
	// The goods of an order cannot be taken back through the warehouse by someone who may not cancel.
	issue := s.list("kho", "/api/documents?type=issue")[0].(M)["id"].(string)
	s.no(403, `"need":"cancel"`, "kho", "POST", "/api/documents/"+issue+"/cancel", M{})
}

func TestSameRequestTwice(t *testing.T) {
	s := selling(t, nil)
	send := func(who, key string, body M) (int, any) { s.key = key; return s.ask(who, "POST", "/api/orders", body) }
	_, a := send("tn", "abcd-1234-efgh", s.sale(nil))
	_, b := send("tn", "abcd-1234-efgh", s.sale(nil))
	s.same("second answer", b, a)
	s.same("orders", s.ok("chu", "GET", "/api/orders", nil)["count"], 1)
	if status, _ := send("ql", "abcd-1234-efgh", s.sale(nil)); status != 400 {
		t.Fatal("someone else could use the key")
	}
	if status, _ := send("tn", "second-key-1", s.sale(M{"lines": L{M{"item_id": s.A, "qty": 99, "unit_price": 100000}}})); status != 400 {
		t.Fatal("sold more than there is")
	}
	if status, _ := send("tn", "second-key-1", s.sale(nil)); status != 201 {
		t.Fatal("a failed try cannot be repeated with the same key")
	}
	made := 0
	for _, e := range s.events {
		if e.Type == "order.created" {
			made++
		}
	}
	s.same("events", made, 2)
}

func TestTwoPeopleOnOneOrder(t *testing.T) {
	s := selling(t, nil)
	draft := s.ok("tn", "POST", "/api/orders", s.sale(M{"action": "draft", "pay": nil}))
	path := "/api/orders/" + draft["id"].(string)
	s.ok("ql", "PUT", path, s.sale(M{"action": "draft", "pay": nil, "rev": draft["rev"], "note": "một"}))
	s.no(409, "", "tn", "PUT", path, s.sale(M{"action": "draft", "pay": nil, "rev": draft["rev"], "note": "hai"}))
	s.same("note", s.ok("chu", "GET", path, nil)["note"], "một")
}

func TestShiftsAddUp(t *testing.T) {
	s := selling(t, M{"shifts": "required"})
	both := s.sale(M{"pay": L{M{"method": "Tiền mặt", "amount": 30000}, M{"method": "Chuyển khoản", "amount": 70000}}})
	s.no(409, `"need":"shift"`, "tn", "POST", "/api/orders", both)
	s.ok("tn", "POST", "/api/shift/open", M{"opening_cash": 500000})
	s.no(400, "", "tn", "POST", "/api/shift/open", M{})
	s.same("payment", s.ok("tn", "POST", "/api/orders", both)["payment"], "paid")
	s.ok("tn", "POST", "/api/shift/move", M{"kind": "out", "amount": 20000, "reason": "Mua nước"})
	shift := s.ok("tn", "GET", "/api/shift", nil)
	s.same("expected", shift["expected"], 510000)
	s.same("collected", shift["collected"], 100000)
	s.ok("chu", "POST", "/api/shift/open", M{})
	s.same("another drawer", s.ok("chu", "GET", "/api/shift", nil)["expected"], 0)
	closed := s.ok("tn", "POST", "/api/shift/close", M{"counted_cash": 505000})
	s.same("expected at the end", closed["expected_cash"], 510000)
	s.same("counted", closed["counted_cash"], 505000)
	if _, open := s.ask("tn", "GET", "/api/shift", nil); open != nil {
		t.Fatal("the shift is still open")
	}
}

func TestSettingsLast(t *testing.T) {
	s := selling(t, nil)
	s.ok("chu", "PUT", "/api/settings", M{"brand": M{"name": "Shop X"}, "taxRates": L{0, 8}, "shifts": "off"})
	for _, bad := range []M{{"brand": M{"accent": "red"}}, {"demo": M{"enabled": true}}, {"defaultTaxRate": 10}, {"customerGroups": L{M{"id": "other", "label": "", "discount": 0}}}} {
		s.no(400, "", "chu", "PUT", "/api/settings", bad)
	}
	s.ok("chu", "PUT", "/api/customers/"+s.customer, M{"name": "Khách A", "group_id": "dealer"})
	s.no(400, "đang có khách", "chu", "PUT", "/api/settings", M{"customerGroups": L{M{"id": "retail", "label": "Khác", "discount": 0}}})
	again := openSelling(t, s.DB, nil, nil).Config.Get()
	if again.Brand.Name != "Shop X" || again.Brand.Accent != "#cf460e" || again.Shifts != "off" || !reflect.DeepEqual(again.TaxRates, []float64{0, 8}) {
		t.Fatalf("%+v", again)
	}
	raw, _ := json.Marshal(again.For(nil, config.Auth{Mode: config.Own}))
	if strings.Contains(string(raw), "Nguyễn Trãi") || strings.Contains(string(raw), "0000000000") {
		t.Fatal("strangers can read about the shop")
	}
	names := []string{}
	for _, e := range s.list("chu", "/api/audit?q=c%E1%BA%A5u") {
		names = append(names, e.(M)["detail"].(string))
	}
	s.same("log", strings.Join(names, ";"), "Tên, màu, logo, Ca thu ngân, Thuế suất")
}

func TestAccounts(t *testing.T) {
	s := selling(t, nil)
	s.no(400, "ít nhất một", "chu", "PUT", "/api/users/"+s.ids["chu"], M{"active": false})
	s.no(400, "đã có người dùng", "chu", "POST", "/api/users", M{"username": "tn1", "name": "x", "role": "cashier", "password": "12345678"})
	s.no(400, "8 ký tự", "chu", "POST", "/api/users", M{"username": "moi", "name": "x", "role": "cashier", "password": "123"})
	roles := s.ok("chu", "GET", "/api/users", nil)["roles"].(L)
	s.no(400, "đang giữ vai trò", "chu", "PUT", "/api/roles", M{"roles": roles[:2]})
	cashier := roles[2].(M)
	cashier["can"] = append(cashier["can"].(L), "reports", "users")
	s.ok("chu", "PUT", "/api/roles", M{"roles": roles})
	s.ok("tn", "GET", "/api/sales/overview", nil)
	s.no(403, "", "tn", "GET", "/api/users", nil) // managing accounts stays with the owner
	if raw, _ := json.Marshal(s.ok("chu", "GET", "/api/users", nil)); strings.Contains(string(raw), "verifier") {
		t.Fatal("password data is sent")
	}
	ctx := context.Background()
	for range 5 {
		if _, err := s.Access.SignIn(ctx, "tn1", "sai", "1.1.1.1"); err == nil {
			t.Fatal("wrong password")
		}
	}
	if _, err := s.Access.SignIn(ctx, "tn1", "matkhau-tn1", "1.1.1.1"); err == nil {
		t.Fatal("no waiting time")
	}
	if _, err := s.Access.SignIn(ctx, "TN1", "matkhau-tn1", "2.2.2.2"); err != nil {
		t.Fatal(err)
	}
	if _, fresh, err := s.Access.ResetPassword(ctx, "ql1"); err != nil {
		t.Fatal(err)
	} else if _, err := s.Access.SignIn(ctx, "ql1", fresh, "3.3.3.3"); err != nil {
		t.Fatal(err)
	}
}

func TestListsFromExcel(t *testing.T) {
	s := selling(t, nil)
	rows := L{M{"code": "X1", "name": "Bóng đèn", "price": "1.250.000", "cost": "900000", "qty": "12", "unit": "Cái"}, M{"code": "X2", "name": "Dây", "price": "abc"}, M{"code": "X1", "name": "Trùng"}}
	dry := s.ok("chu", "POST", "/api/import/items", M{"rows": rows, "dry": true})
	s.same("would be made", dry["created"], 1)
	s.same("goods after a trial run", len(s.list("chu", "/api/items")), 2)
	s.no(400, "2 dòng lỗi", "chu", "POST", "/api/import/items", M{"rows": rows})
	s.ok("chu", "POST", "/api/import/items", M{"rows": rows, "skip_errors": true})
	x := s.list("chu", "/api/stock?q=x1")[0].(M)
	s.same("stock", x["qty"], 12)
	s.same("cost", x["cost"], 900000)
	s.same("price", x["price"], 1250000)
	again := s.ok("chu", "POST", "/api/import/items", M{"rows": L{M{"code": "X1", "price": 1300000, "qty": 50}}})
	s.same("kept stock", again["kept_stock"], 1)
	s.same("stock stays", s.list("chu", "/api/stock?q=x1")[0].(M)["qty"], 12)
	s.ok("chu", "POST", "/api/import/customers", M{"rows": L{M{"name": "Chị Lan", "phone": "0901", "opening_receivable": "500.000"}}})
	for text, want := range map[string]float64{"1.250.000": 1250000, "1,250,000": 1250000, "12,5": 12.5, "12.500 đ": 12500, "0,125": 0.125, "1.250,500": 1250.5} {
		if got, _ := importing.ReadNumber(text); got != want {
			t.Errorf("%s: want %v, got %v", text, want, got)
		}
	}
	if _, filled := importing.ReadNumber(" "); filled {
		t.Error("an empty cell is not a number")
	}
}

func TestSellingDemo(t *testing.T) {
	seed, err := os.ReadFile("../../configs/ban-hang/demo.json")
	if err != nil {
		t.Fatal(err)
	}
	s := &salesShop{T: t, Suite: openSelling(t, memory(t), M{"walkInCustomer": "KH0007"}, seed), ids: map[string]string{"chu": "demo-owner", "tn": "demo-cashier"}}
	orders := len(s.list("chu", "/api/orders?all=1"))
	s.ok("chu", "PUT", "/api/settings", M{"customerGroups": L{M{"id": "retail", "label": "Lẻ", "discount": 0}, M{"id": "contractor", "label": "Thầu", "discount": 0}, M{"id": "dealer", "label": "Đại lý", "discount": 50}}})
	s.no(403, "", "tn", "POST", "/api/demo/reset", M{})
	total := s.ok("chu", "GET", "/api/sales/overview", nil)["receivable"]
	s.ok("chu", "POST", "/api/demo/reset", M{})
	s.same("orders after loading again", len(s.list("chu", "/api/orders?all=1")), orders)
	s.same("debts after loading again", s.ok("chu", "GET", "/api/sales/overview", nil)["receivable"], total)
	s.same("settings after loading again", s.Config.Get().CustomerGroups[2].Discount, 7.0)
}

// The books are kept between requests and only worked out again where something changed. After any work they must be
// what a program that has just started reads from the database.
func TestBooksStayRight(t *testing.T) {
	s := selling(t, M{"allowNegativeStock": true})
	r, orders, returns, receipts := rand.New(rand.NewPCG(4, 2)), []string{}, []string{}, []string{}
	add := func(list *[]string, target string, body M) {
		if status, out := s.ask("chu", "POST", target, body); status == 201 {
			*list = append(*list, out.(M)["id"].(string))
		} else if status == 500 {
			t.Fatal(target, body)
		}
	}
	some := func(list []string) string {
		if len(list) == 0 {
			return "none"
		}
		return list[r.IntN(len(list))]
	}
	for i := range 400 {
		switch r.IntN(8) {
		case 0, 1, 2:
			add(&orders, "/api/orders", s.sale(M{"action": []string{"draft", "confirm", "deliver", "deliver"}[r.IntN(4)], "pay": M{"amount": r.IntN(3) * 40000}, "lines": L{M{"item_id": s.A, "qty": 1 + r.IntN(3), "unit_price": 90000}, M{"item_id": s.B, "qty": 1 + r.IntN(9), "unit_price": 21000}}}))
		case 3:
			add(&receipts, "/api/receipts", M{"customer_id": s.customer, "amount": 1000 * r.IntN(90), "order_id": []string{"", some(orders)}[r.IntN(2)]})
		case 4:
			add(&returns, "/api/returns", M{"order_id": some(orders), "reason": "Hàng lỗi", "lines": L{M{"item_id": s.B, "qty": 1}}})
		case 5:
			s.ask("chu", "POST", "/api/orders/"+some(orders)+"/"+[]string{"cancel", "deliver", "reopen"}[r.IntN(3)], M{"reason": "x"})
		case 6:
			s.ask("chu", "POST", "/api/receipts/"+some(receipts)+"/cancel", M{})
		case 7:
			s.ask("chu", "POST", "/api/returns/"+some(returns)+"/cancel", M{})
		}
		if i%80 == 79 {
			fresh := &salesShop{T: t, Suite: openSelling(t, s.DB, nil, nil), ids: s.ids}
			for _, p := range []string{"/api/customers", "/api/orders?all=1", "/api/sales/overview", "/api/returns", "/api/sales/stock"} {
				_, kept := s.ask("chu", "GET", p, nil)
				_, read := fresh.ask("chu", "GET", p, nil)
				s.same(p, kept, read)
			}
		}
	}
	if len(orders) < 80 || len(returns) < 5 {
		t.Fatal("the test did too little", len(orders), len(returns))
	}
}
