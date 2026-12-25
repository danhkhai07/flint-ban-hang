package suite

import (
	"strings"
	"testing"

	"flintsoftware.vn/flint-ban-hang/internal/kernel"
)

func (s *salesShop) order(who string, over M) M {
	s.Helper()
	return s.ok(who, "POST", "/api/orders", s.sale(over))
}
func (s *salesShop) account() M {
	s.Helper()
	return s.ok("chu", "GET", "/api/customers/"+s.customer, nil)
}
func id(m M) string { return m["id"].(string) }

func goods(item string, qty, price any) L {
	return L{M{"item_id": item, "qty": qty, "unit_price": price}}
}

func TestCustomerAtTheLimitMayPayInCash(t *testing.T) {
	s := selling(t, M{"creditLimit": "block"})
	s.ok("chu", "PUT", "/api/customers/"+s.customer, M{"name": "Khách A", "credit_limit": 100000})
	s.order("chu", M{"pay": nil})
	s.no(400, "", "chu", "POST", "/api/orders", s.sale(M{"pay": M{"amount": 99000}}))
	s.order("chu", nil)
}

func TestOldestDebtIsPaidFirst(t *testing.T) {
	s := selling(t, nil)
	s.ok("chu", "PUT", "/api/customers/"+s.customer, M{"name": "Khách A", "opening_receivable": 50000})
	a := s.order("chu", M{"pay": nil, "occurred_at": "2026-01-01"})
	b := s.order("chu", M{"pay": nil, "occurred_at": "2026-01-02"})
	s.ok("chu", "POST", "/api/receipts", M{"customer_id": s.customer, "amount": 170000})
	s.same("receivable", s.account()["receivable"], 80000)
	s.same("the first", s.ok("chu", "GET", "/api/orders/"+id(a), nil)["outstanding"], 0)
	s.same("the second", s.ok("chu", "GET", "/api/orders/"+id(b), nil)["outstanding"], 80000)
}

func TestCancelledOrderLeavesCredit(t *testing.T) {
	s := selling(t, nil)
	o := s.order("chu", nil)
	s.ok("chu", "POST", "/api/orders/"+id(o)+"/cancel", M{"reason": "x"})
	s.same("credit", s.account()["credit"], 100000)
	s.no(400, "", "chu", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "amount": 100001})
	s.ok("chu", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "amount": 100000})
	s.same("credit", s.account()["credit"], 0)
	s.same("stock", s.ok("chu", "GET", "/api/items/"+s.A, nil)["on_hand"], 10)
}

func TestPartialDeliveryBillsItsShare(t *testing.T) {
	s := selling(t, nil)
	o := s.order("chu", M{"action": "confirm", "pay": nil, "discount": 30000, "lines": goods(s.A, 3, 100000)})
	s.ok("chu", "POST", "/api/orders/"+id(o)+"/deliver", M{"lines": L{M{"item_id": s.A, "qty": 1}}})
	s.same("receivable", s.account()["receivable"], 90000)
	s.ok("chu", "POST", "/api/orders/"+id(o)+"/deliver", M{})
	s.same("receivable", s.account()["receivable"], 270000)
}

func TestReturnsAndTheirCancel(t *testing.T) {
	s := selling(t, nil)
	o := s.order("chu", nil)
	r := s.ok("chu", "POST", "/api/returns", M{"order_id": o["id"], "reason": "Hàng lỗi", "lines": L{M{"item_id": s.A, "qty": 1}}})
	s.same("credit", s.account()["credit"], 100000)
	s.no(400, "", "chu", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "return_id": r["id"], "amount": 100001})
	s.ok("chu", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "return_id": r["id"], "amount": 60000})
	s.no(400, "", "chu", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "return_id": r["id"], "amount": 40001})
	s.ok("chu", "POST", "/api/returns/"+id(r)+"/cancel", M{})
	x := s.ok("chu", "GET", "/api/items/"+s.A, nil)
	s.same("stock", x["on_hand"], 9)
	s.same("cost", x["cost"], 60000)
	s.same("its refund is taken back too", s.account()["receivable"], 0)
	s.same("credit", s.account()["credit"], 0)
}

func TestFailedDeliveryLeavesNoFee(t *testing.T) {
	s := selling(t, nil)
	o := s.order("chu", M{"pay": nil, "fee": 25000, "ship": M{"recipient": "A", "phone": "0900", "address": "x", "cod": 125000}})
	h := s.list("chu", "/api/shipments")[0].(M)
	for _, st := range []string{"shipping", "failed", "returned"} {
		s.ok("chu", "POST", "/api/shipments/"+id(h)+"/status", M{"status": st})
	}
	s.same("receivable", s.account()["receivable"], 0)
	s.same("order", s.ok("chu", "GET", "/api/orders/"+id(o), nil)["outstanding"], 0)
	s.same("stock", s.ok("chu", "GET", "/api/items/"+s.A, nil)["on_hand"], 10)
}

func TestCashOnDeliveryIsNotCredit(t *testing.T) {
	s := selling(t, M{"roles": L{M{"id": "cashier", "label": "Thu ngân", "can": L{"sell", "money"}}, M{"id": "manager", "label": "Quản lý", "can": L{"sell", "credit"}}, M{"id": "stock", "label": "Kho", "can": L{"stock"}}}})
	s.order("tn", M{"pay": nil, "ship": M{"recipient": "A", "phone": "0900", "address": "x", "cod": 100000}})
	h := s.list("chu", "/api/shipments")[0].(M)
	s.no(403, `"need":"credit"`, "tn", "PUT", "/api/shipments/"+id(h), M{"recipient": "A", "phone": "0900", "address": "x", "cod": 0})
	s.no(400, "", "tn", "PUT", "/api/shipments/"+id(h), M{"recipient": "A", "phone": "0900", "address": "x", "cod": 100001})
	s.ok("tn", "POST", "/api/shipments/"+id(h)+"/status", M{"status": "handed"})
	s.ok("tn", "POST", "/api/shipments/"+id(h)+"/status", M{"status": "delivered"})
	s.ok("tn", "POST", "/api/shipments/"+id(h)+"/cod", M{})
	s.no(400, "", "tn", "POST", "/api/shipments/"+id(h)+"/cod", M{})
	s.same("receivable", s.account()["receivable"], 0)
}

func TestQuoteBecomesOneOrder(t *testing.T) {
	s := selling(t, nil)
	q := s.ok("chu", "POST", "/api/quotes", s.sale(M{"action": "", "pay": nil}))
	s.ok("tn", "POST", "/api/quotes/"+id(q)+"/convert", M{})
	s.no(400, "đã chuyển", "tn", "POST", "/api/quotes/"+id(q)+"/convert", M{})
}

func TestCashierLowersPriceOnlyOnce(t *testing.T) {
	s := selling(t, nil)
	draft := M{"action": "draft", "pay": nil}
	o := s.order("tn", merge(M{"lines": goods(s.A, 1, 95000)}, draft))
	s.no(403, `"need":"price"`, "tn", "PUT", "/api/orders/"+id(o), s.sale(merge(M{"lines": goods(s.A, 1, 90250)}, draft)))
}

// A manager agreed to a price for so many units: more of them is a new question, fewer is not.
func TestApprovalIsForTheQuantityToo(t *testing.T) {
	s := selling(t, nil)
	doc := func(qty, price any) M {
		return s.sale(M{"action": "draft", "pay": nil, "lines": goods(s.A, qty, price)})
	}
	for _, page := range []string{"/api/orders", "/api/quotes"} {
		o := page + "/" + id(s.ok("chu", "POST", page, doc(3, 50000)))
		s.no(403, `"need":"price"`, "tn", "PUT", o, doc(4, 50000))
		s.no(403, `"need":"price"`, "tn", "PUT", o, doc(8, 75000))
		s.ok("tn", "PUT", o, doc(3, 50000))
		s.ok("tn", "PUT", o, doc(2, 50000))
		s.no(403, `"need":"price"`, "tn", "PUT", o, doc(3, 50000)) // the approval went down with it
		s.ok("tn", "PUT", o, doc(9, 95000))                        // what a cashier may give without asking
	}
	o := "/api/orders/" + id(s.ok("chu", "POST", "/api/orders", doc(1, 50000)))
	s.no(403, `"need":"price"`, "tn", "PUT", o, s.sale(M{"action": "draft", "pay": nil, "lines": append(goods(s.A, 1, 50000), goods(s.A, 1, 50000)...)}))
}

func TestStrangePayments(t *testing.T) {
	s := selling(t, nil)
	s.no(400, "không còn dùng", "tn", "POST", "/api/orders", s.sale(M{"pay": M{"amount": 100000, "method": "Vàng"}}))
	s.no(400, "không hợp lệ", "tn", "POST", "/api/orders", s.sale(M{"pay": M{"amount": "1oo000"}}))
	s.no(400, "không hợp lệ", "tn", "POST", "/api/orders", s.sale(M{"pay": M{"amount": -5}}))
	s.no(400, "quá lớn", "chu", "POST", "/api/orders", s.sale(M{"action": "draft", "pay": nil, "lines": goods(s.A, 1e9, 1e13)}))
}

func TestCostCannotBeWorkedOut(t *testing.T) {
	s := selling(t, M{"roles": L{M{"id": "cashier", "label": "Thu ngân", "can": L{"sell", "money", "stock", "reports"}}, M{"id": "manager", "label": "Quản lý", "can": L{"sell"}}, M{"id": "stock", "label": "Kho", "can": L{"stock"}}}})
	s.order("chu", M{"lines": goods(s.A, 1, 100000)})
	for _, p := range []string{"/api/overview", "/api/documents", "/api/documents?type=issue", "/api/sales/overview", "/api/stock", "/api/items/" + s.A, "/api/suppliers"} {
		_, seen := s.ask("tn", "GET", p, nil)
		if text := marshal(t, seen); strings.Contains(text, "60000") || strings.Contains(text, "1040000") || strings.Contains(text, "40000,") {
			t.Errorf("%s tells the cost: %s", p, kernel.Clip(text, 1500))
		}
	}
}

func TestCashKeepsItsNameWhileADrawerIsOpen(t *testing.T) {
	s := selling(t, M{"shifts": "required"})
	s.ok("tn", "POST", "/api/shift/open", M{"opening_cash": 0})
	s.order("tn", M{"pay": L{M{"method": "Tiền mặt", "amount": 30000}, M{"method": "Chuyển khoản", "amount": 70000}}})
	s.no(400, "Chốt ca trước", "chu", "PUT", "/api/settings", M{"paymentMethods": L{"Chuyển khoản", "Tiền mặt"}})
	s.ok("chu", "PUT", "/api/settings", M{"paymentMethods": L{"Tiền mặt", "Thẻ"}})
	shift := s.ok("tn", "GET", "/api/shift", nil)
	s.same("expected", shift["expected"], 30000)
	s.same("ways to pay", len(shift["methods"].(L)), 2) // also the one that is gone from the settings
	s.ok("tn", "POST", "/api/shift/close", M{"counted_cash": 30000})
	s.ok("chu", "PUT", "/api/settings", M{"paymentMethods": L{"Tiền", "Thẻ"}})
}

// A closed shift was counted: what is cancelled later goes through the drawer that is open then.
func TestCancellingAReceiptOfAClosedShift(t *testing.T) {
	s := selling(t, M{"shifts": "required"})
	pay := func(cash, bank int) M {
		return M{"pay": L{M{"method": "Tiền mặt", "amount": cash}, M{"method": "Chuyển khoản", "amount": bank}}}
	}
	receipt := func(amount float64) M {
		for _, r := range s.list("chu", "/api/receipts") {
			if r.(M)["amount"] == amount {
				return r.(M)
			}
		}
		t.Fatal("no receipt of", amount)
		return nil
	}
	cancel := func(r M) { t.Helper(); s.ok("chu", "POST", "/api/receipts/"+id(r)+"/cancel", M{}) }
	now := func(who string) M { t.Helper(); return s.ok(who, "GET", "/api/shift", nil) }

	s.ok("tn", "POST", "/api/shift/open", M{"opening_cash": 0})
	s.order("tn", pay(30000, 70000))
	s.order("tn", pay(40000, 60000))
	closed := s.ok("tn", "POST", "/api/shift/close", M{"counted_cash": 70000})
	cancel(receipt(40000)) // no drawer is open: nothing to take it from

	s.ok("tn", "POST", "/api/shift/open", M{"opening_cash": 100000})
	first := receipt(30000)
	cancel(first)
	cancel(receipt(70000))
	shift := now("tn")
	s.same("only cash leaves the drawer", shift["expected"], 70000)
	s.same("moves", len(shift["moves"].(L)), 2)
	if reason := shift["moves"].(L)[0].(M)["reason"].(string); !strings.Contains(reason, first["number"].(string)) {
		t.Fatal("the old number is missing:", reason)
	}
	s.same("bank", shift["methods"].(L)[0].(M)["amount"], -70000)

	s.ok("chu", "POST", "/api/shift/open", M{}) // now the one who cancels has a drawer too
	cancel(receipt(60000))
	s.same("moves of the owner", len(now("chu")["moves"].(L)), 1)
	s.same("moves of the cashier", len(now("tn")["moves"].(L)), 2)

	s.order("tn", pay(50000, 50000))
	s.same("before", now("tn")["expected"], 120000)
	for _, r := range s.list("chu", "/api/receipts") {
		if x := r.(M); x["shift_id"] == now("tn")["id"] && x["method"] == "Tiền mặt" {
			cancel(x)
		}
	}
	s.same("a receipt of the open shift just stops counting", now("tn")["expected"], 70000)
	s.same("without a line of its own", len(now("tn")["moves"].(L)), 2)

	for _, x := range s.list("chu", "/api/shifts") {
		if x.(M)["id"] == closed["id"] {
			s.same("the closed shift", marshal(t, x), marshal(t, closed))
		}
	}
}

func TestRefundTakenBackAfterTheShift(t *testing.T) {
	s := selling(t, M{"shifts": "required"})
	s.ok("chu", "POST", "/api/shift/open", M{"opening_cash": 200000})
	o := s.order("chu", nil)
	r := s.ok("chu", "POST", "/api/returns", M{"order_id": o["id"], "reason": "Hàng lỗi", "lines": L{M{"item_id": s.A, "qty": 1}}})
	s.ok("chu", "POST", "/api/receipts", M{"kind": "refund", "customer_id": s.customer, "return_id": r["id"], "amount": 60000})
	s.ok("chu", "POST", "/api/shift/close", M{"counted_cash": 240000})
	s.ok("chu", "POST", "/api/shift/open", M{"opening_cash": 0})
	s.ok("chu", "POST", "/api/returns/"+id(r)+"/cancel", M{})
	s.same("expected", s.ok("chu", "GET", "/api/shift", nil)["expected"], 60000)
}

func TestBadQuantityIsOneBadRow(t *testing.T) {
	s := selling(t, nil)
	dry := s.ok("chu", "POST", "/api/import/items", M{"dry": true, "rows": L{M{"code": "X1", "name": "a", "cost": "5", "qty": "8934567890123"}, M{"code": "X2", "name": "b", "qty": "2"}}})
	s.same("rows", dry["created"], 1)
	s.same("errors", len(dry["errors"].(L)), 1)
}

func TestSpacesGiveNoNewTries(t *testing.T) {
	s := selling(t, nil)
	for i := range 5 {
		s.Access.SignIn(t.Context(), strings.Repeat(" ", i)+"tn1", "sai", "1.1.1.1")
	}
	if _, err := s.Access.SignIn(t.Context(), " tn1 ", "matkhau-tn1", "1.1.1.1"); err == nil {
		t.Fatal("no waiting time")
	}
}

func TestLogIsSearchedWithoutAccents(t *testing.T) {
	s := selling(t, nil)
	s.same("found", len(s.list("chu", "/api/audit?q=THEM+hang")) > 0, true)
}

func TestReceiptPaysOnlyWithTheRight(t *testing.T) {
	s := selling(t, nil)
	supplier := s.list("chu", "/api/suppliers")[0].(M)["id"]
	other := s.ok("chu", "POST", "/api/suppliers", M{"name": "Nguồn khác"})["id"]
	body := func(paid any, from any, complete bool) M {
		return M{"type": "receipt", "warehouse_id": s.wh, "supplier_id": from, "paid": paid, "complete": complete, "lines": L{M{"item_id": s.A, "qty": 1, "unit_cost": 5000}}}
	}
	s.no(403, "", "kho", "POST", "/api/documents", body(5000, supplier, true))
	s.no(403, "", "kho", "POST", "/api/documents", body("5000", supplier, false))
	s.ok("kho", "POST", "/api/documents", body(0, supplier, true))
	page := "/api/documents/" + s.ok("chu", "POST", "/api/documents", body(3000, supplier, false))["id"].(string)
	s.no(403, "", "kho", "PUT", page, body(4000, supplier, false))
	s.no(403, "", "kho", "PUT", page, body(3000, other, false))
	s.ok("kho", "PUT", page, body(3000, supplier, true))
	s.same("paid", s.ok("chu", "GET", page, nil)["paid"], 3000)
}
