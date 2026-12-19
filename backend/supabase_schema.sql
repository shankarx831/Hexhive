-- HexHive Admin, Lab Inventory & Lending, and Invoices Schema for Supabase (Postgres)
-- Paste and run this once in: Supabase Dashboard -> SQL Editor -> New Query

CREATE TABLE IF NOT EXISTS public.users (
    id BIGSERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.products (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    sku TEXT UNIQUE,
    category TEXT NOT NULL DEFAULT 'Lab Hardware',
    description TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit TEXT NOT NULL DEFAULT 'pcs',
    min_stock INTEGER NOT NULL DEFAULT 2 CHECK (min_stock >= 0),
    unit_price DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    image_path TEXT,
    image_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loans (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    product_sku TEXT,
    quantity_borrowed INTEGER NOT NULL CHECK (quantity_borrowed > 0),
    quantity_returned INTEGER NOT NULL DEFAULT 0 CHECK (quantity_returned >= 0),
    borrower_name TEXT NOT NULL DEFAULT '',
    borrower_phone TEXT NOT NULL DEFAULT '',
    borrowed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expected_return_date DATE,
    returned_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'borrowed' CHECK (status IN ('borrowed', 'partial', 'returned')),
    note TEXT NOT NULL DEFAULT '',
    issued_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transactions (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    product_sku TEXT,
    type TEXT NOT NULL CHECK (type IN ('GIVE', 'RECEIVE')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    previous_quantity INTEGER NOT NULL,
    new_quantity INTEGER NOT NULL,
    party TEXT NOT NULL DEFAULT '',
    borrower_name TEXT NOT NULL DEFAULT '',
    borrower_phone TEXT NOT NULL DEFAULT '',
    expected_return_date DATE,
    loan_id BIGINT,
    note TEXT NOT NULL DEFAULT '',
    performed_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.invoices (
    id BIGSERIAL PRIMARY KEY,
    inv_no TEXT UNIQUE NOT NULL,
    date TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT '',
    customer_addr TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    buyer_gst TEXT NOT NULL DEFAULT '',
    gst_mode TEXT NOT NULL DEFAULT 'inclusive',
    gst_rate DOUBLE PRECISION NOT NULL DEFAULT 18,
    tax_type TEXT NOT NULL DEFAULT 'cgst_sgst',
    display_options_json TEXT NOT NULL DEFAULT '{}',
    items_json TEXT NOT NULL DEFAULT '[]',
    subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
    cgst DOUBLE PRECISION NOT NULL DEFAULT 0,
    sgst DOUBLE PRECISION NOT NULL DEFAULT 0,
    igst DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_tax DOUBLE PRECISION NOT NULL DEFAULT 0,
    grand_total DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category);
CREATE INDEX IF NOT EXISTS idx_transactions_product_id ON public.transactions(product_id);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON public.transactions(type);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loans_status ON public.loans(status);
CREATE INDEX IF NOT EXISTS idx_loans_product_id ON public.loans(product_id);
CREATE INDEX IF NOT EXISTS idx_loans_expected_return ON public.loans(expected_return_date);
CREATE INDEX IF NOT EXISTS idx_invoices_inv_no ON public.invoices(inv_no);

-- Keep tables accessible only to your FastAPI backend (service/secret key), not anonymous public clients.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
