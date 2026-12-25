package suite

import (
	"slices"

	"flintsoftware.vn/flint-ban-hang/internal/access"
	"flintsoftware.vn/flint-ban-hang/internal/delivery"
	"flintsoftware.vn/flint-ban-hang/internal/importing"
	"flintsoftware.vn/flint-ban-hang/internal/inventory"
	"flintsoftware.vn/flint-ban-hang/internal/platform/config"
	"flintsoftware.vn/flint-ban-hang/internal/platform/router"
	"flintsoftware.vn/flint-ban-hang/internal/pricing"
	"flintsoftware.vn/flint-ban-hang/internal/purchasing"
	"flintsoftware.vn/flint-ban-hang/internal/sales"
	"flintsoftware.vn/flint-ban-hang/internal/shifts"
)

// Types are the structs of the API that the web app gets as TypeScript, Unions the texts with a fixed set of values.
var Types = slices.Concat([]any{config.App{}, router.IDReply{}, router.DoneReply{}, router.ErrorReply{}},
	inventory.Types, purchasing.Types, sales.Types, delivery.Types, pricing.Types, shifts.Types, importing.Types, access.Types)
var Unions = slices.Concat([]any{config.AuthModes}, inventory.Unions, sales.Unions, delivery.Unions)
