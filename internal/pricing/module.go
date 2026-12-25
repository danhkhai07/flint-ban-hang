// Package pricing is the domain of selling prices (bảng giá).
package pricing

import (
	"context"

	"flintsoftware.vn/flint-ban-hang/internal/platform/config"
	"flintsoftware.vn/flint-ban-hang/internal/platform/database"
	"flintsoftware.vn/flint-ban-hang/internal/platform/router"
	"flintsoftware.vn/flint-ban-hang/internal/pricing/app"
	"flintsoftware.vn/flint-ban-hang/internal/pricing/domain"
	"flintsoftware.vn/flint-ban-hang/internal/pricing/sqlite"
)

const Name = "pricing"

var (
	Migrations = sqlite.Migrations
	Tables     = sqlite.Tables
)

func New(db *database.DB, cfg *config.Live) *app.Service {
	return &app.Service{Store: sqlite.Store{DB: db}, Config: cfg}
}

func Routes(r *router.Router, s *app.Service) {
	r.Handle("GET /api/price-books", func(ctx context.Context, _ *router.Request) (router.Response, error) { return router.OK(s.List(ctx)) })
	router.Save(r, "/api/price-books", s.Save)
	r.Handle("DELETE /api/price-books/{id}", func(ctx context.Context, q *router.Request) (router.Response, error) {
		return router.OK(router.Done, s.DeleteBook(ctx, q.Param("id")))
	})
}

var Types = []any{app.BookInput{}, domain.Book{}}
