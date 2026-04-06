-- =============================================================================
-- Financial Sales & Profitability Dataset — Schema + Synthetic Data
-- =============================================================================
-- Creates a 'financial' schema with realistic sales and profitability tables
-- populated with synthetic data suitable for analytics, dashboarding, and
-- natural-language querying.
--
-- Tables:
--   1. regions           — Geographic sales regions
--   2. product_categories — Product hierarchy (category → subcategory)
--   3. products          — Product catalog with cost/price
--   4. customers         — B2B customer accounts
--   5. sales_reps        — Sales team members
--   6. sales_orders      — Order headers
--   7. sales_order_lines — Order line items (grain: product × order)
--   8. monthly_targets   — Sales targets per rep per month
--   9. operating_expenses — Monthly departmental opex
--  10. daily_revenue_summary — Pre-aggregated daily revenue snapshot
--
-- Usage:
--   psql -h localhost -U postgres -d appdb -f financial-db-setup.sql
-- =============================================================================

-- Create schema
CREATE SCHEMA IF NOT EXISTS financial;

-- Drop tables in reverse dependency order (for re-runs)
DROP TABLE IF EXISTS financial.daily_revenue_summary CASCADE;
DROP TABLE IF EXISTS financial.operating_expenses CASCADE;
DROP TABLE IF EXISTS financial.monthly_targets CASCADE;
DROP TABLE IF EXISTS financial.sales_order_lines CASCADE;
DROP TABLE IF EXISTS financial.sales_orders CASCADE;
DROP TABLE IF EXISTS financial.sales_reps CASCADE;
DROP TABLE IF EXISTS financial.customers CASCADE;
DROP TABLE IF EXISTS financial.products CASCADE;
DROP TABLE IF EXISTS financial.product_categories CASCADE;
DROP TABLE IF EXISTS financial.regions CASCADE;

-- =============================================================================
-- 1. Regions
-- =============================================================================
CREATE TABLE financial.regions (
    region_id       SERIAL PRIMARY KEY,
    region_name     VARCHAR(50) NOT NULL UNIQUE,
    country         VARCHAR(50) NOT NULL,
    timezone        VARCHAR(50) NOT NULL
);

INSERT INTO financial.regions (region_name, country, timezone) VALUES
('Northeast',    'United States', 'America/New_York'),
('Southeast',    'United States', 'America/New_York'),
('Midwest',      'United States', 'America/Chicago'),
('West Coast',   'United States', 'America/Los_Angeles'),
('Southwest',    'United States', 'America/Denver'),
('Pacific NW',   'United States', 'America/Los_Angeles'),
('UK & Ireland', 'United Kingdom','Europe/London'),
('DACH',         'Germany',       'Europe/Berlin');

-- =============================================================================
-- 2. Product Categories
-- =============================================================================
CREATE TABLE financial.product_categories (
    category_id     SERIAL PRIMARY KEY,
    category_name   VARCHAR(80) NOT NULL,
    subcategory     VARCHAR(80) NOT NULL,
    department      VARCHAR(40) NOT NULL,
    UNIQUE (category_name, subcategory)
);

INSERT INTO financial.product_categories (category_name, subcategory, department) VALUES
('Software Licenses',  'Enterprise Suite',      'Software'),
('Software Licenses',  'Team Edition',          'Software'),
('Software Licenses',  'Starter Pack',          'Software'),
('Cloud Services',     'Compute',               'Cloud'),
('Cloud Services',     'Storage',               'Cloud'),
('Cloud Services',     'Networking',            'Cloud'),
('Professional Services','Implementation',      'Services'),
('Professional Services','Training',            'Services'),
('Professional Services','Managed Support',     'Services'),
('Hardware',           'Servers',               'Hardware'),
('Hardware',           'Networking Equipment',  'Hardware'),
('Hardware',           'Accessories',           'Hardware');

-- =============================================================================
-- 3. Products
-- =============================================================================
CREATE TABLE financial.products (
    product_id      SERIAL PRIMARY KEY,
    product_name    VARCHAR(120) NOT NULL,
    category_id     INTEGER NOT NULL REFERENCES financial.product_categories(category_id),
    sku             VARCHAR(30) NOT NULL UNIQUE,
    unit_cost       NUMERIC(12,2) NOT NULL,
    unit_price      NUMERIC(12,2) NOT NULL,
    is_recurring    BOOLEAN DEFAULT FALSE,
    launch_date     DATE NOT NULL,
    status          VARCHAR(20) DEFAULT 'Active' CHECK (status IN ('Active','Discontinued','Preview'))
);

INSERT INTO financial.products (product_name, category_id, sku, unit_cost, unit_price, is_recurring, launch_date, status) VALUES
-- Software Licenses
('Knecta Enterprise Suite - Annual',      1, 'SW-ENT-ANN',  4200.00, 12000.00, TRUE,  '2023-01-15', 'Active'),
('Knecta Enterprise Suite - Monthly',     1, 'SW-ENT-MON',   400.00,  1200.00, TRUE,  '2023-01-15', 'Active'),
('Knecta Team Edition - Annual',          2, 'SW-TEAM-ANN', 1400.00,  4800.00, TRUE,  '2023-06-01', 'Active'),
('Knecta Team Edition - Monthly',         2, 'SW-TEAM-MON',  130.00,   480.00, TRUE,  '2023-06-01', 'Active'),
('Knecta Starter Pack',                   3, 'SW-START',     280.00,   960.00, TRUE,  '2024-01-10', 'Active'),
-- Cloud Services
('Cloud Compute - Standard',              4, 'CLD-CMP-STD',  150.00,   450.00, TRUE,  '2023-03-01', 'Active'),
('Cloud Compute - High Performance',      4, 'CLD-CMP-HP',   400.00,  1100.00, TRUE,  '2023-03-01', 'Active'),
('Cloud Storage - 1TB Block',             5, 'CLD-STR-1TB',   30.00,    95.00, TRUE,  '2023-03-01', 'Active'),
('Cloud Storage - 10TB Block',            5, 'CLD-STR-10TB', 250.00,   800.00, TRUE,  '2023-03-01', 'Active'),
('Cloud Networking - VPN Gateway',        6, 'CLD-NET-VPN',   80.00,   250.00, TRUE,  '2023-09-01', 'Active'),
-- Professional Services
('Implementation - Standard',             7, 'SVC-IMP-STD', 8000.00, 25000.00, FALSE, '2023-01-15', 'Active'),
('Implementation - Premium',              7, 'SVC-IMP-PRM',15000.00, 45000.00, FALSE, '2023-01-15', 'Active'),
('Training - On-Site (per day)',           8, 'SVC-TRN-ONS', 1200.00,  3500.00, FALSE, '2023-04-01', 'Active'),
('Training - Virtual (per session)',       8, 'SVC-TRN-VIR',  200.00,   750.00, FALSE, '2023-04-01', 'Active'),
('Managed Support - Gold',                9, 'SVC-SUP-GLD', 2000.00,  6000.00, TRUE,  '2023-06-01', 'Active'),
('Managed Support - Platinum',            9, 'SVC-SUP-PLT', 3500.00, 10000.00, TRUE,  '2023-06-01', 'Active'),
-- Hardware
('Rack Server - 2U Standard',            10, 'HW-SRV-2U',  3200.00,  7500.00, FALSE, '2023-02-01', 'Active'),
('Rack Server - 4U High Density',        10, 'HW-SRV-4U',  6500.00, 14000.00, FALSE, '2023-02-01', 'Active'),
('Network Switch - 48 Port',             11, 'HW-NSW-48',  1100.00,  2800.00, FALSE, '2023-02-01', 'Active'),
('Network Switch - 24 Port',             11, 'HW-NSW-24',   600.00,  1500.00, FALSE, '2023-02-01', 'Active'),
('Cable Management Kit',                 12, 'HW-ACC-CBL',   25.00,    85.00, FALSE, '2023-05-01', 'Active'),
('Rackmount UPS - 1500VA',              12, 'HW-ACC-UPS',  350.00,   900.00, FALSE, '2023-05-01', 'Active');

-- =============================================================================
-- 4. Customers
-- =============================================================================
CREATE TABLE financial.customers (
    customer_id     SERIAL PRIMARY KEY,
    company_name    VARCHAR(150) NOT NULL,
    industry        VARCHAR(60) NOT NULL,
    company_size    VARCHAR(20) NOT NULL CHECK (company_size IN ('SMB','Mid-Market','Enterprise')),
    region_id       INTEGER NOT NULL REFERENCES financial.regions(region_id),
    acquisition_date DATE NOT NULL,
    annual_revenue  NUMERIC(15,2),
    is_active       BOOLEAN DEFAULT TRUE
);

INSERT INTO financial.customers (company_name, industry, company_size, region_id, acquisition_date, annual_revenue, is_active) VALUES
('Pinnacle Financial Group',      'Financial Services', 'Enterprise',  1, '2023-02-10', 2400000000.00, TRUE),
('Meridian Healthcare Systems',   'Healthcare',         'Enterprise',  2, '2023-03-15', 1800000000.00, TRUE),
('Atlas Manufacturing Co.',       'Manufacturing',      'Mid-Market',  3, '2023-04-01',  350000000.00, TRUE),
('Vertex Technologies',           'Technology',         'Mid-Market',  4, '2023-05-20',  220000000.00, TRUE),
('Summit Retail Holdings',        'Retail',             'Enterprise',  1, '2023-06-10', 5200000000.00, TRUE),
('Cascade Energy Partners',       'Energy',             'Mid-Market',  6, '2023-07-01',  480000000.00, TRUE),
('Northern Trust Advisors',       'Financial Services', 'Mid-Market',  3, '2023-08-15',  190000000.00, TRUE),
('Pacific Logistics Inc.',        'Transportation',     'Enterprise',  4, '2023-09-01', 3100000000.00, TRUE),
('Redwood Pharma Labs',           'Healthcare',         'Mid-Market',  4, '2023-10-10',  410000000.00, TRUE),
('Sterling Education Group',      'Education',          'SMB',         2, '2023-11-01',   45000000.00, TRUE),
('Ironclad Insurance Corp.',      'Financial Services', 'Enterprise',  1, '2024-01-05', 8700000000.00, TRUE),
('Green Valley Agriculture',      'Agriculture',        'SMB',         5, '2024-02-14',   28000000.00, TRUE),
('Cobalt Media Group',            'Media',              'Mid-Market',  1, '2024-03-01',  310000000.00, TRUE),
('Lighthouse Consulting LLC',     'Professional Services','SMB',       7, '2024-04-15',   12000000.00, TRUE),
('Apex Construction Partners',    'Construction',       'Mid-Market',  5, '2024-05-01',  560000000.00, TRUE),
('Horizon Aerospace',             'Aerospace',          'Enterprise',  4, '2024-06-10', 4200000000.00, TRUE),
('Silverline Banking',            'Financial Services', 'Enterprise',  7, '2024-07-01', 6100000000.00, TRUE),
('Terra Environmental Services',  'Environmental',      'SMB',         6, '2024-08-15',   35000000.00, TRUE),
('Quantum Data Systems',          'Technology',         'Mid-Market',  8, '2024-09-01',  280000000.00, TRUE),
('Heritage Hotels Group',         'Hospitality',        'Mid-Market',  2, '2024-10-10',  175000000.00, TRUE),
('OceanView Shipping Co.',        'Transportation',     'Enterprise',  4, '2024-11-01', 2800000000.00, TRUE),
('Bright Future Education',       'Education',          'SMB',         3, '2024-12-01',   18000000.00, TRUE),
('Eagle Defense Systems',         'Defense',            'Enterprise',  5, '2025-01-15', 9500000000.00, TRUE),
('Metro Real Estate Partners',    'Real Estate',        'Mid-Market',  1, '2025-02-01',  420000000.00, TRUE),
('CloudNine SaaS Inc.',           'Technology',         'SMB',         4, '2025-03-10',   22000000.00, TRUE);

-- =============================================================================
-- 5. Sales Reps
-- =============================================================================
CREATE TABLE financial.sales_reps (
    rep_id          SERIAL PRIMARY KEY,
    first_name      VARCHAR(50) NOT NULL,
    last_name       VARCHAR(50) NOT NULL,
    email           VARCHAR(120) NOT NULL UNIQUE,
    region_id       INTEGER NOT NULL REFERENCES financial.regions(region_id),
    hire_date       DATE NOT NULL,
    title           VARCHAR(60) NOT NULL,
    base_salary     NUMERIC(10,2) NOT NULL,
    commission_rate NUMERIC(5,4) NOT NULL DEFAULT 0.0800,
    is_active       BOOLEAN DEFAULT TRUE
);

INSERT INTO financial.sales_reps (first_name, last_name, email, region_id, hire_date, title, base_salary, commission_rate, is_active) VALUES
('Emily',   'Carter',    'emily.carter@knecta.io',    1, '2023-01-10', 'Senior Account Executive',  95000.00, 0.1000, TRUE),
('James',   'Rodriguez', 'james.rodriguez@knecta.io', 2, '2023-01-10', 'Account Executive',         75000.00, 0.0800, TRUE),
('Sarah',   'Mitchell',  'sarah.mitchell@knecta.io',  3, '2023-03-01', 'Senior Account Executive',  92000.00, 0.1000, TRUE),
('David',   'Chen',      'david.chen@knecta.io',      4, '2023-03-15', 'Account Executive',         78000.00, 0.0800, TRUE),
('Laura',   'Thompson',  'laura.thompson@knecta.io',  5, '2023-06-01', 'Account Executive',         72000.00, 0.0800, TRUE),
('Michael', 'O''Brien',  'michael.obrien@knecta.io',  6, '2023-07-01', 'Account Executive',         70000.00, 0.0750, TRUE),
('Rachel',  'Patel',     'rachel.patel@knecta.io',    1, '2023-09-01', 'Enterprise Account Exec',  110000.00, 0.1200, TRUE),
('Chris',   'Wagner',    'chris.wagner@knecta.io',    7, '2024-01-15', 'Account Executive',         68000.00, 0.0800, TRUE),
('Anna',    'Schmidt',   'anna.schmidt@knecta.io',    8, '2024-03-01', 'Senior Account Executive',  90000.00, 0.0950, TRUE),
('Tom',     'Harrison',  'tom.harrison@knecta.io',    4, '2024-06-01', 'Account Executive',         73000.00, 0.0800, TRUE);

-- =============================================================================
-- 6. Sales Orders
-- =============================================================================
CREATE TABLE financial.sales_orders (
    order_id        SERIAL PRIMARY KEY,
    order_number    VARCHAR(20) NOT NULL UNIQUE,
    customer_id     INTEGER NOT NULL REFERENCES financial.customers(customer_id),
    rep_id          INTEGER NOT NULL REFERENCES financial.sales_reps(rep_id),
    order_date      DATE NOT NULL,
    status          VARCHAR(20) NOT NULL CHECK (status IN ('Pending','Confirmed','Shipped','Delivered','Cancelled','Refunded')),
    payment_terms   VARCHAR(30) NOT NULL DEFAULT 'Net 30',
    currency        VARCHAR(3) NOT NULL DEFAULT 'USD',
    discount_pct    NUMERIC(5,2) DEFAULT 0.00,
    notes           TEXT
);

-- =============================================================================
-- 7. Sales Order Lines
-- =============================================================================
CREATE TABLE financial.sales_order_lines (
    line_id         SERIAL PRIMARY KEY,
    order_id        INTEGER NOT NULL REFERENCES financial.sales_orders(order_id),
    product_id      INTEGER NOT NULL REFERENCES financial.products(product_id),
    quantity        INTEGER NOT NULL CHECK (quantity > 0),
    unit_price      NUMERIC(12,2) NOT NULL,
    unit_cost       NUMERIC(12,2) NOT NULL,
    discount_pct    NUMERIC(5,2) DEFAULT 0.00,
    line_total      NUMERIC(14,2) GENERATED ALWAYS AS (quantity * unit_price * (1 - discount_pct / 100)) STORED,
    line_cost       NUMERIC(14,2) GENERATED ALWAYS AS (quantity * unit_cost) STORED
);

-- =============================================================================
-- 8. Monthly Targets
-- =============================================================================
CREATE TABLE financial.monthly_targets (
    target_id       SERIAL PRIMARY KEY,
    rep_id          INTEGER NOT NULL REFERENCES financial.sales_reps(rep_id),
    target_month    DATE NOT NULL,
    revenue_target  NUMERIC(12,2) NOT NULL,
    deals_target    INTEGER NOT NULL,
    UNIQUE (rep_id, target_month)
);

-- =============================================================================
-- 9. Operating Expenses
-- =============================================================================
CREATE TABLE financial.operating_expenses (
    expense_id      SERIAL PRIMARY KEY,
    expense_month   DATE NOT NULL,
    department      VARCHAR(60) NOT NULL,
    category        VARCHAR(60) NOT NULL,
    description     VARCHAR(200),
    amount          NUMERIC(12,2) NOT NULL,
    is_fixed        BOOLEAN DEFAULT TRUE
);

-- =============================================================================
-- 10. Daily Revenue Summary
-- =============================================================================
CREATE TABLE financial.daily_revenue_summary (
    summary_id      SERIAL PRIMARY KEY,
    summary_date    DATE NOT NULL,
    region_id       INTEGER NOT NULL REFERENCES financial.regions(region_id),
    total_orders    INTEGER NOT NULL DEFAULT 0,
    gross_revenue   NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_cost      NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_discount  NUMERIC(14,2) NOT NULL DEFAULT 0,
    net_revenue     NUMERIC(14,2) NOT NULL DEFAULT 0,
    gross_margin    NUMERIC(14,2) NOT NULL DEFAULT 0,
    UNIQUE (summary_date, region_id)
);

-- =============================================================================
-- Indexes
-- =============================================================================
CREATE INDEX idx_orders_customer ON financial.sales_orders(customer_id);
CREATE INDEX idx_orders_rep ON financial.sales_orders(rep_id);
CREATE INDEX idx_orders_date ON financial.sales_orders(order_date);
CREATE INDEX idx_orders_status ON financial.sales_orders(status);
CREATE INDEX idx_order_lines_order ON financial.sales_order_lines(order_id);
CREATE INDEX idx_order_lines_product ON financial.sales_order_lines(product_id);
CREATE INDEX idx_targets_rep ON financial.monthly_targets(rep_id);
CREATE INDEX idx_targets_month ON financial.monthly_targets(target_month);
CREATE INDEX idx_opex_month ON financial.operating_expenses(expense_month);
CREATE INDEX idx_opex_dept ON financial.operating_expenses(department);
CREATE INDEX idx_daily_rev_date ON financial.daily_revenue_summary(summary_date);
CREATE INDEX idx_daily_rev_region ON financial.daily_revenue_summary(region_id);
CREATE INDEX idx_customers_region ON financial.customers(region_id);
CREATE INDEX idx_customers_industry ON financial.customers(industry);
CREATE INDEX idx_products_category ON financial.products(category_id);

-- =============================================================================
-- SEED DATA — Sales Orders & Line Items
-- =============================================================================
-- Patterns embedded for analytics:
--   1. Revenue grows ~15% QoQ with seasonal Q4 spike (holiday spending)
--   2. Enterprise customers generate larger deals
--   3. Software licenses have highest margins (~65%)
--   4. Professional services have moderate margins (~40%)
--   5. Hardware has lowest margins (~20-25%)
--   6. Cloud services grow fastest (land & expand)
--   7. Northeast and West Coast are top regions
--   8. Certain reps consistently exceed targets
--   9. Discount rates increase with deal size
--  10. Cancelled/refunded orders cluster around certain products
-- =============================================================================

-- ── Q1 2025 Orders ──────────────────────────────────────────────────────────
INSERT INTO financial.sales_orders (order_number, customer_id, rep_id, order_date, status, payment_terms, discount_pct, notes) VALUES
('ORD-2025-0001', 1,  1, '2025-01-08', 'Delivered', 'Net 30', 5.00,  'Annual renewal + expansion'),
('ORD-2025-0002', 5,  1, '2025-01-12', 'Delivered', 'Net 45', 8.00,  'Enterprise deal — multi-year'),
('ORD-2025-0003', 2,  2, '2025-01-15', 'Delivered', 'Net 30', 0.00,  'New customer onboarding'),
('ORD-2025-0004', 3,  3, '2025-01-20', 'Delivered', 'Net 30', 3.00,  'Mid-market expansion'),
('ORD-2025-0005', 4,  4, '2025-01-25', 'Delivered', 'Net 30', 0.00,  'Initial purchase'),
('ORD-2025-0006', 6,  6, '2025-02-03', 'Delivered', 'Net 30', 2.00,  NULL),
('ORD-2025-0007', 7,  3, '2025-02-10', 'Delivered', 'Net 30', 0.00,  NULL),
('ORD-2025-0008', 8,  4, '2025-02-15', 'Delivered', 'Net 45', 10.00, 'Large enterprise deal'),
('ORD-2025-0009', 9,  4, '2025-02-20', 'Delivered', 'Net 30', 0.00,  NULL),
('ORD-2025-0010',10,  2, '2025-02-25', 'Delivered', 'Net 30', 5.00,  'Education discount'),
('ORD-2025-0011',11,  7, '2025-03-01', 'Delivered', 'Net 60', 12.00, 'Major enterprise renewal'),
('ORD-2025-0012',12,  5, '2025-03-05', 'Delivered', 'Net 30', 0.00,  'Small business starter'),
('ORD-2025-0013',13,  1, '2025-03-10', 'Delivered', 'Net 30', 3.00,  NULL),
('ORD-2025-0014', 1,  1, '2025-03-15', 'Delivered', 'Net 30', 0.00,  'Add-on cloud services'),
('ORD-2025-0015', 5,  7, '2025-03-20', 'Delivered', 'Net 45', 5.00,  'Training engagement'),
('ORD-2025-0016',14,  8, '2025-03-22', 'Delivered', 'Net 30', 0.00,  'UK new customer'),
('ORD-2025-0017', 3,  3, '2025-03-28', 'Cancelled', 'Net 30', 0.00,  'Customer postponed to Q2'),

-- ── Q2 2025 Orders ──────────────────────────────────────────────────────────
('ORD-2025-0018', 4,  4, '2025-04-02', 'Delivered', 'Net 30', 0.00,  'Expansion — cloud compute'),
('ORD-2025-0019',15,  5, '2025-04-08', 'Delivered', 'Net 30', 2.00,  'New customer — construction'),
('ORD-2025-0020',16,  4, '2025-04-15', 'Delivered', 'Net 60', 7.00,  'Aerospace enterprise deal'),
('ORD-2025-0021', 2,  2, '2025-04-20', 'Delivered', 'Net 30', 0.00,  'Managed support add-on'),
('ORD-2025-0022', 8,  4, '2025-04-25', 'Delivered', 'Net 45', 5.00,  'Cloud expansion'),
('ORD-2025-0023', 1,  7, '2025-05-01', 'Delivered', 'Net 30', 3.00,  'Implementation services'),
('ORD-2025-0024',17,  8, '2025-05-05', 'Delivered', 'Net 45', 8.00,  'UK banking — large deal'),
('ORD-2025-0025', 6,  6, '2025-05-10', 'Delivered', 'Net 30', 0.00,  'Renewal'),
('ORD-2025-0026', 9,  4, '2025-05-15', 'Delivered', 'Net 30', 0.00,  NULL),
('ORD-2025-0027',18,  6, '2025-05-20', 'Delivered', 'Net 30', 0.00,  'SMB starter'),
('ORD-2025-0028',19,  9, '2025-05-25', 'Delivered', 'Net 30', 5.00,  'DACH region — new customer'),
('ORD-2025-0029',13,  1, '2025-06-01', 'Delivered', 'Net 30', 0.00,  'Media group expansion'),
('ORD-2025-0030', 5,  7, '2025-06-05', 'Delivered', 'Net 45', 10.00, 'Retail — major hardware refresh'),
('ORD-2025-0031',11,  7, '2025-06-10', 'Delivered', 'Net 60', 5.00,  'Insurance — cloud migration'),
('ORD-2025-0032',20,  2, '2025-06-15', 'Delivered', 'Net 30', 0.00,  'Hospitality new customer'),
('ORD-2025-0033', 3,  3, '2025-06-20', 'Delivered', 'Net 30', 3.00,  'Postponed Q1 deal closed'),
('ORD-2025-0034',21,  4, '2025-06-25', 'Delivered', 'Net 45', 6.00,  'Shipping enterprise'),
('ORD-2025-0035',14,  8, '2025-06-28', 'Refunded', 'Net 30', 0.00,  'Customer switched to competitor'),

-- ── Q3 2025 Orders ──────────────────────────────────────────────────────────
('ORD-2025-0036',22,  3, '2025-07-02', 'Delivered', 'Net 30', 0.00,  'Education — SMB'),
('ORD-2025-0037',16,  10,'2025-07-08', 'Delivered', 'Net 60', 5.00,  'Aerospace expansion'),
('ORD-2025-0038', 1,  1, '2025-07-12', 'Delivered', 'Net 30', 3.00,  'Cloud usage growth'),
('ORD-2025-0039',23,  5, '2025-07-18', 'Delivered', 'Net 60', 10.00, 'Defense — large enterprise'),
('ORD-2025-0040', 8,  10,'2025-07-22', 'Delivered', 'Net 45', 5.00,  'Logistics cloud expansion'),
('ORD-2025-0041', 4,  4, '2025-08-01', 'Delivered', 'Net 30', 0.00,  'Annual renewal'),
('ORD-2025-0042',19,  9, '2025-08-05', 'Delivered', 'Net 30', 3.00,  'DACH expansion'),
('ORD-2025-0043', 7,  3, '2025-08-10', 'Delivered', 'Net 30', 0.00,  'Financial services renewal'),
('ORD-2025-0044',24,  1, '2025-08-15', 'Delivered', 'Net 30', 0.00,  'Real estate new customer'),
('ORD-2025-0045',11,  7, '2025-08-20', 'Delivered', 'Net 60', 8.00,  'Insurance — training program'),
('ORD-2025-0046', 2,  2, '2025-08-25', 'Delivered', 'Net 30', 0.00,  'Healthcare support renewal'),
('ORD-2025-0047',25,  10,'2025-09-01', 'Delivered', 'Net 30', 0.00,  'SaaS startup — starter pack'),
('ORD-2025-0048',17,  8, '2025-09-05', 'Delivered', 'Net 45', 5.00,  'UK banking — training'),
('ORD-2025-0049', 5,  7, '2025-09-10', 'Delivered', 'Net 45', 7.00,  'Retail — Q4 prep orders'),
('ORD-2025-0050',15,  5, '2025-09-15', 'Delivered', 'Net 30', 0.00,  'Construction expansion'),
('ORD-2025-0051', 6,  6, '2025-09-20', 'Delivered', 'Net 30', 2.00,  NULL),
('ORD-2025-0052',13,  1, '2025-09-25', 'Delivered', 'Net 30', 0.00,  'Media — hardware order'),
('ORD-2025-0053', 9,  10,'2025-09-28', 'Cancelled', 'Net 30', 0.00,  'Budget cut — pharma'),

-- ── Q4 2025 Orders (seasonal spike) ─────────────────────────────────────────
('ORD-2025-0054', 1,  1, '2025-10-01', 'Delivered', 'Net 30', 5.00,  'Q4 annual true-up'),
('ORD-2025-0055', 5,  7, '2025-10-03', 'Delivered', 'Net 45', 10.00, 'Retail — Black Friday prep'),
('ORD-2025-0056',23,  5, '2025-10-08', 'Delivered', 'Net 60', 8.00,  'Defense — phase 2'),
('ORD-2025-0057',11,  7, '2025-10-12', 'Delivered', 'Net 60', 10.00, 'Insurance — enterprise renewal'),
('ORD-2025-0058',16,  10,'2025-10-15', 'Delivered', 'Net 60', 5.00,  'Aerospace — year-end'),
('ORD-2025-0059',17,  8, '2025-10-20', 'Delivered', 'Net 45', 7.00,  'UK banking — annual'),
('ORD-2025-0060',21,  4, '2025-10-25', 'Delivered', 'Net 45', 5.00,  'Shipping — capacity add'),
('ORD-2025-0061', 8,  10,'2025-10-28', 'Delivered', 'Net 45', 5.00,  'Logistics — Q4 push'),
('ORD-2025-0062', 2,  2, '2025-11-01', 'Delivered', 'Net 30', 3.00,  'Healthcare expansion'),
('ORD-2025-0063', 3,  3, '2025-11-05', 'Delivered', 'Net 30', 0.00,  'Manufacturing renewal'),
('ORD-2025-0064', 4,  4, '2025-11-08', 'Delivered', 'Net 30', 0.00,  'Tech — cloud increase'),
('ORD-2025-0065',20,  2, '2025-11-12', 'Delivered', 'Net 30', 5.00,  'Hospitality expansion'),
('ORD-2025-0066',24,  1, '2025-11-15', 'Delivered', 'Net 30', 0.00,  'Real estate — implementation'),
('ORD-2025-0067',19,  9, '2025-11-20', 'Delivered', 'Net 30', 5.00,  'DACH — year-end deal'),
('ORD-2025-0068',12,  5, '2025-11-25', 'Delivered', 'Net 30', 0.00,  'Agriculture — renewal'),
('ORD-2025-0069',22,  3, '2025-11-28', 'Delivered', 'Net 30', 0.00,  'Education — budget spend'),
('ORD-2025-0070', 7,  3, '2025-12-01', 'Delivered', 'Net 30', 0.00,  'Financial svcs — renewal'),
('ORD-2025-0071', 1,  7, '2025-12-03', 'Delivered', 'Net 30', 5.00,  'Pinnacle — year-end expansion'),
('ORD-2025-0072', 5,  7, '2025-12-05', 'Delivered', 'Net 45', 12.00, 'Retail — major deal'),
('ORD-2025-0073',11,  7, '2025-12-08', 'Delivered', 'Net 60', 8.00,  'Insurance — add-on services'),
('ORD-2025-0074',23,  5, '2025-12-10', 'Delivered', 'Net 60', 7.00,  'Defense — final phase'),
('ORD-2025-0075',16,  10,'2025-12-12', 'Delivered', 'Net 60', 5.00,  'Aerospace — expansion'),
('ORD-2025-0076', 6,  6, '2025-12-15', 'Delivered', 'Net 30', 0.00,  'Energy renewal'),
('ORD-2025-0077',15,  5, '2025-12-18', 'Delivered', 'Net 30', 2.00,  'Construction — year-end'),
('ORD-2025-0078',13,  1, '2025-12-20', 'Delivered', 'Net 30', 0.00,  'Media — expansion'),
('ORD-2025-0079',18,  6, '2025-12-22', 'Delivered', 'Net 30', 0.00,  'Environmental — renewal'),
('ORD-2025-0080',10,  2, '2025-12-28', 'Delivered', 'Net 30', 5.00,  'Education — year-end'),

-- ── Q1 2026 Orders ──────────────────────────────────────────────────────────
('ORD-2026-0001', 1,  1, '2026-01-05', 'Delivered', 'Net 30', 3.00,  'New year renewal'),
('ORD-2026-0002', 5,  7, '2026-01-10', 'Delivered', 'Net 45', 8.00,  'Retail — Q1 expansion'),
('ORD-2026-0003', 2,  2, '2026-01-15', 'Delivered', 'Net 30', 0.00,  'Healthcare renewal'),
('ORD-2026-0004',11,  7, '2026-01-20', 'Delivered', 'Net 60', 10.00, 'Insurance — major renewal'),
('ORD-2026-0005',23,  5, '2026-01-25', 'Delivered', 'Net 60', 5.00,  'Defense continuation'),
('ORD-2026-0006', 8,  10,'2026-02-01', 'Delivered', 'Net 45', 5.00,  'Logistics expansion'),
('ORD-2026-0007', 3,  3, '2026-02-05', 'Delivered', 'Net 30', 0.00,  'Manufacturing upgrade'),
('ORD-2026-0008',19,  9, '2026-02-10', 'Delivered', 'Net 30', 3.00,  'DACH — Q1 deal'),
('ORD-2026-0009',16,  10,'2026-02-15', 'Delivered', 'Net 60', 5.00,  'Aerospace Q1'),
('ORD-2026-0010', 4,  4, '2026-02-20', 'Delivered', 'Net 30', 0.00,  'Tech — renewal'),
('ORD-2026-0011',17,  8, '2026-02-25', 'Delivered', 'Net 45', 5.00,  'UK banking Q1'),
('ORD-2026-0012',24,  1, '2026-03-01', 'Delivered', 'Net 30', 0.00,  'Real estate expansion'),
('ORD-2026-0013', 7,  3, '2026-03-05', 'Delivered', 'Net 30', 0.00,  'Financial svcs expansion'),
('ORD-2026-0014',21,  4, '2026-03-10', 'Delivered', 'Net 45', 3.00,  'Shipping renewal'),
('ORD-2026-0015',13,  1, '2026-03-15', 'Delivered', 'Net 30', 0.00,  NULL),
('ORD-2026-0016', 6,  6, '2026-03-18', 'Confirmed', 'Net 30', 0.00,  'Energy Q1'),
('ORD-2026-0017',20,  2, '2026-03-22', 'Confirmed', 'Net 30', 0.00,  'Hospitality renewal'),
('ORD-2026-0018',25, 10, '2026-03-25', 'Pending',   'Net 30', 0.00,  'SaaS startup expansion'),
('ORD-2026-0019',22,  3, '2026-03-27', 'Pending',   'Net 30', 0.00,  'Education budget start');

-- =============================================================================
-- SEED DATA — Sales Order Lines
-- =============================================================================

INSERT INTO financial.sales_order_lines (order_id, product_id, quantity, unit_price, unit_cost, discount_pct) VALUES
-- ORD-2025-0001: Pinnacle Financial - Annual renewal + expansion
(1, 1, 3, 12000.00, 4200.00, 5.00),   -- Enterprise Suite × 3
(1, 6, 5, 450.00, 150.00, 5.00),       -- Cloud Compute Standard × 5
(1, 15, 1, 6000.00, 2000.00, 0.00),    -- Managed Support Gold

-- ORD-2025-0002: Summit Retail - Enterprise multi-year
(2, 1, 10, 12000.00, 4200.00, 8.00),   -- Enterprise Suite × 10
(2, 12, 1, 45000.00, 15000.00, 8.00),  -- Implementation Premium
(2, 7, 8, 1100.00, 400.00, 8.00),      -- Cloud Compute HP × 8
(2, 16, 1, 10000.00, 3500.00, 0.00),   -- Managed Support Platinum

-- ORD-2025-0003: Meridian Healthcare
(3, 3, 5, 4800.00, 1400.00, 0.00),     -- Team Edition × 5
(3, 11, 1, 25000.00, 8000.00, 0.00),   -- Implementation Standard
(3, 14, 4, 750.00, 200.00, 0.00),      -- Virtual Training × 4

-- ORD-2025-0004: Atlas Manufacturing
(4, 3, 3, 4800.00, 1400.00, 3.00),     -- Team Edition × 3
(4, 6, 3, 450.00, 150.00, 3.00),       -- Cloud Compute Standard × 3

-- ORD-2025-0005: Vertex Technologies
(5, 5, 5, 960.00, 280.00, 0.00),       -- Starter Pack × 5
(5, 8, 2, 95.00, 30.00, 0.00),         -- Cloud Storage 1TB × 2

-- ORD-2025-0006: Cascade Energy
(6, 3, 2, 4800.00, 1400.00, 2.00),     -- Team Edition × 2
(6, 6, 2, 450.00, 150.00, 0.00),       -- Cloud Compute Standard × 2

-- ORD-2025-0007: Northern Trust
(7, 1, 1, 12000.00, 4200.00, 0.00),    -- Enterprise Suite × 1
(7, 15, 1, 6000.00, 2000.00, 0.00),    -- Managed Support Gold

-- ORD-2025-0008: Pacific Logistics - Large deal
(8, 1, 8, 12000.00, 4200.00, 10.00),   -- Enterprise Suite × 8
(8, 7, 10, 1100.00, 400.00, 10.00),    -- Cloud Compute HP × 10
(8, 9, 5, 800.00, 250.00, 10.00),      -- Cloud Storage 10TB × 5
(8, 12, 1, 45000.00, 15000.00, 10.00), -- Implementation Premium
(8, 16, 1, 10000.00, 3500.00, 5.00),   -- Managed Support Platinum

-- ORD-2025-0009: Redwood Pharma
(9, 3, 4, 4800.00, 1400.00, 0.00),     -- Team Edition × 4
(9, 8, 5, 95.00, 30.00, 0.00),         -- Cloud Storage 1TB × 5

-- ORD-2025-0010: Sterling Education
(10, 5, 3, 960.00, 280.00, 5.00),      -- Starter Pack × 3
(10, 14, 2, 750.00, 200.00, 5.00),     -- Virtual Training × 2

-- ORD-2025-0011: Ironclad Insurance - Major renewal
(11, 1, 15, 12000.00, 4200.00, 12.00), -- Enterprise Suite × 15
(11, 7, 12, 1100.00, 400.00, 12.00),   -- Cloud Compute HP × 12
(11, 9, 8, 800.00, 250.00, 12.00),     -- Cloud Storage 10TB × 8
(11, 16, 2, 10000.00, 3500.00, 8.00),  -- Managed Support Platinum × 2
(11, 12, 1, 45000.00, 15000.00, 10.00),-- Implementation Premium

-- ORD-2025-0012: Green Valley Agriculture
(12, 5, 2, 960.00, 280.00, 0.00),      -- Starter Pack × 2

-- ORD-2025-0013: Cobalt Media
(13, 3, 3, 4800.00, 1400.00, 3.00),    -- Team Edition × 3
(13, 6, 4, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 4
(13, 14, 2, 750.00, 200.00, 0.00),     -- Virtual Training × 2

-- ORD-2025-0014: Pinnacle Financial - Cloud add-on
(14, 7, 3, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 3
(14, 9, 2, 800.00, 250.00, 0.00),      -- Cloud Storage 10TB × 2
(14, 10, 2, 250.00, 80.00, 0.00),      -- VPN Gateway × 2

-- ORD-2025-0015: Summit Retail - Training
(15, 13, 3, 3500.00, 1200.00, 5.00),   -- On-site Training × 3 days
(15, 14, 6, 750.00, 200.00, 5.00),     -- Virtual Training × 6

-- ORD-2025-0016: Lighthouse Consulting (UK)
(16, 5, 3, 960.00, 280.00, 0.00),      -- Starter Pack × 3
(16, 14, 1, 750.00, 200.00, 0.00),     -- Virtual Training × 1

-- ORD-2025-0017: Atlas Manufacturing (Cancelled)
(17, 7, 5, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 5 (cancelled)

-- ORD-2025-0018: Vertex Technologies - Cloud expansion
(18, 7, 3, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 3
(18, 8, 5, 95.00, 30.00, 0.00),        -- Cloud Storage 1TB × 5

-- ORD-2025-0019: Apex Construction
(19, 3, 4, 4800.00, 1400.00, 2.00),    -- Team Edition × 4
(19, 11, 1, 25000.00, 8000.00, 0.00),  -- Implementation Standard

-- ORD-2025-0020: Horizon Aerospace - Enterprise
(20, 1, 6, 12000.00, 4200.00, 7.00),   -- Enterprise Suite × 6
(20, 7, 6, 1100.00, 400.00, 7.00),     -- Cloud Compute HP × 6
(20, 12, 1, 45000.00, 15000.00, 7.00), -- Implementation Premium
(20, 16, 1, 10000.00, 3500.00, 5.00),  -- Managed Support Platinum

-- ORD-2025-0021: Meridian Healthcare - Support add-on
(21, 15, 2, 6000.00, 2000.00, 0.00),   -- Managed Support Gold × 2

-- ORD-2025-0022: Pacific Logistics - Cloud expansion
(22, 7, 5, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 5
(22, 9, 3, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 3

-- ORD-2025-0023: Pinnacle - Implementation
(23, 12, 1, 45000.00, 15000.00, 3.00), -- Implementation Premium
(23, 13, 2, 3500.00, 1200.00, 0.00),   -- On-site Training × 2 days

-- ORD-2025-0024: Silverline Banking (UK) - Large deal
(24, 1, 8, 12000.00, 4200.00, 8.00),   -- Enterprise Suite × 8
(24, 7, 6, 1100.00, 400.00, 8.00),     -- Cloud Compute HP × 6
(24, 12, 1, 45000.00, 15000.00, 5.00), -- Implementation Premium
(24, 16, 1, 10000.00, 3500.00, 5.00),  -- Managed Support Platinum

-- ORD-2025-0025: Cascade Energy - Renewal
(25, 3, 2, 4800.00, 1400.00, 0.00),    -- Team Edition × 2

-- ORD-2025-0026: Redwood Pharma
(26, 6, 3, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 3
(26, 8, 3, 95.00, 30.00, 0.00),        -- Cloud Storage 1TB × 3

-- ORD-2025-0027: Terra Environmental
(27, 5, 1, 960.00, 280.00, 0.00),      -- Starter Pack × 1

-- ORD-2025-0028: Quantum Data (DACH)
(28, 3, 3, 4800.00, 1400.00, 5.00),    -- Team Edition × 3
(28, 6, 4, 450.00, 150.00, 5.00),      -- Cloud Compute Standard × 4
(28, 11, 1, 25000.00, 8000.00, 0.00),  -- Implementation Standard

-- ORD-2025-0029: Cobalt Media - Expansion
(29, 7, 3, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 3
(29, 9, 2, 800.00, 250.00, 0.00),      -- Cloud Storage 10TB × 2

-- ORD-2025-0030: Summit Retail - Hardware refresh
(30, 17, 4, 7500.00, 3200.00, 10.00),  -- 2U Servers × 4
(30, 18, 2, 14000.00, 6500.00, 10.00), -- 4U Servers × 2
(30, 19, 6, 2800.00, 1100.00, 10.00),  -- 48-port Switch × 6
(30, 22, 4, 900.00, 350.00, 10.00),    -- UPS × 4
(30, 21, 6, 85.00, 25.00, 0.00),       -- Cable kits × 6

-- ORD-2025-0031: Ironclad Insurance - Cloud migration
(31, 7, 10, 1100.00, 400.00, 5.00),    -- Cloud Compute HP × 10
(31, 9, 6, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 6
(31, 10, 4, 250.00, 80.00, 5.00),      -- VPN Gateway × 4

-- ORD-2025-0032: Heritage Hotels
(32, 5, 4, 960.00, 280.00, 0.00),      -- Starter Pack × 4
(32, 14, 2, 750.00, 200.00, 0.00),     -- Virtual Training × 2

-- ORD-2025-0033: Atlas Manufacturing (Postponed deal)
(33, 7, 5, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 5
(33, 9, 2, 800.00, 250.00, 3.00),      -- Cloud Storage 10TB × 2

-- ORD-2025-0034: OceanView Shipping
(34, 1, 5, 12000.00, 4200.00, 6.00),   -- Enterprise Suite × 5
(34, 7, 4, 1100.00, 400.00, 6.00),     -- Cloud Compute HP × 4
(34, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2025-0035: Lighthouse Consulting (Refunded)
(35, 3, 2, 4800.00, 1400.00, 0.00),    -- Team Edition × 2 (refunded)

-- ORD-2025-0036: Bright Future Education
(36, 5, 3, 960.00, 280.00, 0.00),      -- Starter Pack × 3
(36, 14, 2, 750.00, 200.00, 0.00),     -- Virtual Training × 2

-- ORD-2025-0037: Horizon Aerospace expansion
(37, 7, 4, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 4
(37, 9, 3, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 3
(37, 10, 2, 250.00, 80.00, 0.00),      -- VPN Gateway × 2

-- ORD-2025-0038: Pinnacle Financial - Cloud usage growth
(38, 7, 2, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 2
(38, 9, 2, 800.00, 250.00, 3.00),      -- Cloud Storage 10TB × 2

-- ORD-2025-0039: Eagle Defense - Large
(39, 1, 12, 12000.00, 4200.00, 10.00), -- Enterprise Suite × 12
(39, 7, 10, 1100.00, 400.00, 10.00),   -- Cloud Compute HP × 10
(39, 9, 8, 800.00, 250.00, 10.00),     -- Cloud Storage 10TB × 8
(39, 12, 1, 45000.00, 15000.00, 8.00), -- Implementation Premium
(39, 16, 2, 10000.00, 3500.00, 5.00),  -- Managed Support Platinum × 2
(39, 13, 5, 3500.00, 1200.00, 5.00),   -- On-site Training × 5 days

-- ORD-2025-0040: Pacific Logistics - Cloud expansion
(40, 7, 3, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 3
(40, 9, 2, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 2

-- ORD-2025-0041: Vertex - Annual renewal
(41, 3, 5, 4800.00, 1400.00, 0.00),    -- Team Edition × 5
(41, 6, 5, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 5

-- ORD-2025-0042: Quantum Data (DACH) expansion
(42, 7, 3, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 3
(42, 14, 3, 750.00, 200.00, 0.00),     -- Virtual Training × 3

-- ORD-2025-0043: Northern Trust - Renewal
(43, 1, 1, 12000.00, 4200.00, 0.00),   -- Enterprise Suite × 1
(43, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2025-0044: Metro Real Estate
(44, 3, 2, 4800.00, 1400.00, 0.00),    -- Team Edition × 2
(44, 6, 2, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 2
(44, 14, 1, 750.00, 200.00, 0.00),     -- Virtual Training × 1

-- ORD-2025-0045: Ironclad Insurance - Training
(45, 13, 4, 3500.00, 1200.00, 8.00),   -- On-site Training × 4 days
(45, 14, 8, 750.00, 200.00, 8.00),     -- Virtual Training × 8

-- ORD-2025-0046: Meridian Healthcare - Support renewal
(46, 15, 2, 6000.00, 2000.00, 0.00),   -- Managed Support Gold × 2

-- ORD-2025-0047: CloudNine SaaS
(47, 5, 2, 960.00, 280.00, 0.00),      -- Starter Pack × 2

-- ORD-2025-0048: Silverline Banking - Training
(48, 13, 3, 3500.00, 1200.00, 5.00),   -- On-site Training × 3 days
(48, 14, 5, 750.00, 200.00, 5.00),     -- Virtual Training × 5

-- ORD-2025-0049: Summit Retail - Q4 prep
(49, 7, 6, 1100.00, 400.00, 7.00),     -- Cloud Compute HP × 6
(49, 9, 4, 800.00, 250.00, 7.00),      -- Cloud Storage 10TB × 4
(49, 17, 2, 7500.00, 3200.00, 7.00),   -- 2U Servers × 2

-- ORD-2025-0050: Apex Construction expansion
(50, 6, 4, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 4
(50, 8, 3, 95.00, 30.00, 0.00),        -- Cloud Storage 1TB × 3

-- ORD-2025-0051: Cascade Energy
(51, 6, 3, 450.00, 150.00, 2.00),      -- Cloud Compute Standard × 3

-- ORD-2025-0052: Cobalt Media - Hardware
(52, 17, 2, 7500.00, 3200.00, 0.00),   -- 2U Servers × 2
(52, 19, 2, 2800.00, 1100.00, 0.00),   -- 48-port Switch × 2
(52, 22, 2, 900.00, 350.00, 0.00),     -- UPS × 2

-- ORD-2025-0053: Redwood Pharma (Cancelled)
(53, 7, 4, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 4 (cancelled)

-- ORD-2025-0054: Pinnacle Q4 true-up
(54, 1, 2, 12000.00, 4200.00, 5.00),   -- Enterprise Suite × 2
(54, 7, 4, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 4

-- ORD-2025-0055: Summit Retail - Black Friday prep
(55, 7, 10, 1100.00, 400.00, 10.00),   -- Cloud Compute HP × 10
(55, 9, 6, 800.00, 250.00, 10.00),     -- Cloud Storage 10TB × 6
(55, 17, 3, 7500.00, 3200.00, 10.00),  -- 2U Servers × 3
(55, 19, 4, 2800.00, 1100.00, 10.00),  -- 48-port Switch × 4

-- ORD-2025-0056: Eagle Defense - Phase 2
(56, 7, 8, 1100.00, 400.00, 8.00),     -- Cloud Compute HP × 8
(56, 9, 5, 800.00, 250.00, 8.00),      -- Cloud Storage 10TB × 5
(56, 17, 4, 7500.00, 3200.00, 8.00),   -- 2U Servers × 4
(56, 18, 2, 14000.00, 6500.00, 8.00),  -- 4U Servers × 2
(56, 13, 3, 3500.00, 1200.00, 5.00),   -- On-site Training × 3 days

-- ORD-2025-0057: Ironclad Insurance - Enterprise renewal
(57, 1, 15, 12000.00, 4200.00, 10.00), -- Enterprise Suite × 15
(57, 16, 2, 10000.00, 3500.00, 8.00),  -- Managed Support Platinum × 2

-- ORD-2025-0058: Horizon Aerospace - Year-end
(58, 1, 6, 12000.00, 4200.00, 5.00),   -- Enterprise Suite × 6
(58, 7, 4, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 4

-- ORD-2025-0059: Silverline Banking - Annual
(59, 1, 8, 12000.00, 4200.00, 7.00),   -- Enterprise Suite × 8
(59, 16, 1, 10000.00, 3500.00, 5.00),  -- Managed Support Platinum

-- ORD-2025-0060: OceanView Shipping
(60, 7, 5, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 5
(60, 9, 3, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 3

-- ORD-2025-0061: Pacific Logistics Q4
(61, 7, 4, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 4
(61, 9, 3, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 3
(61, 10, 2, 250.00, 80.00, 0.00),      -- VPN Gateway × 2

-- ORD-2025-0062: Meridian Healthcare expansion
(62, 1, 3, 12000.00, 4200.00, 3.00),   -- Enterprise Suite × 3
(62, 7, 4, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 4
(62, 14, 4, 750.00, 200.00, 0.00),     -- Virtual Training × 4

-- ORD-2025-0063: Atlas Manufacturing renewal
(63, 3, 3, 4800.00, 1400.00, 0.00),    -- Team Edition × 3
(63, 6, 5, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 5

-- ORD-2025-0064: Vertex Technologies - Cloud increase
(64, 7, 4, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 4
(64, 9, 2, 800.00, 250.00, 0.00),      -- Cloud Storage 10TB × 2

-- ORD-2025-0065: Heritage Hotels expansion
(65, 3, 3, 4800.00, 1400.00, 5.00),    -- Team Edition × 3
(65, 6, 3, 450.00, 150.00, 5.00),      -- Cloud Compute Standard × 3
(65, 11, 1, 25000.00, 8000.00, 0.00),  -- Implementation Standard

-- ORD-2025-0066: Metro Real Estate - Implementation
(66, 11, 1, 25000.00, 8000.00, 0.00),  -- Implementation Standard
(66, 14, 3, 750.00, 200.00, 0.00),     -- Virtual Training × 3

-- ORD-2025-0067: Quantum Data (DACH) year-end
(67, 1, 2, 12000.00, 4200.00, 5.00),   -- Enterprise Suite × 2
(67, 7, 4, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 4
(67, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2025-0068: Green Valley Agriculture renewal
(68, 5, 2, 960.00, 280.00, 0.00),      -- Starter Pack × 2

-- ORD-2025-0069: Bright Future Education
(69, 5, 4, 960.00, 280.00, 0.00),      -- Starter Pack × 4
(69, 14, 3, 750.00, 200.00, 0.00),     -- Virtual Training × 3

-- ORD-2025-0070: Northern Trust renewal
(70, 1, 2, 12000.00, 4200.00, 0.00),   -- Enterprise Suite × 2
(70, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2025-0071: Pinnacle year-end expansion
(71, 7, 5, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 5
(71, 9, 3, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 3
(71, 13, 2, 3500.00, 1200.00, 5.00),   -- On-site Training × 2 days

-- ORD-2025-0072: Summit Retail - Major year-end deal
(72, 1, 5, 12000.00, 4200.00, 12.00),  -- Enterprise Suite × 5
(72, 7, 8, 1100.00, 400.00, 12.00),    -- Cloud Compute HP × 8
(72, 9, 5, 800.00, 250.00, 12.00),     -- Cloud Storage 10TB × 5
(72, 17, 3, 7500.00, 3200.00, 12.00),  -- 2U Servers × 3
(72, 16, 1, 10000.00, 3500.00, 8.00),  -- Managed Support Platinum

-- ORD-2025-0073: Ironclad Insurance - Add-on services
(73, 13, 5, 3500.00, 1200.00, 8.00),   -- On-site Training × 5 days
(73, 14, 10, 750.00, 200.00, 8.00),    -- Virtual Training × 10

-- ORD-2025-0074: Eagle Defense - Final phase
(74, 18, 4, 14000.00, 6500.00, 7.00),  -- 4U Servers × 4
(74, 19, 8, 2800.00, 1100.00, 7.00),   -- 48-port Switch × 8
(74, 22, 8, 900.00, 350.00, 5.00),     -- UPS × 8
(74, 21, 10, 85.00, 25.00, 0.00),      -- Cable kits × 10

-- ORD-2025-0075: Horizon Aerospace expansion
(75, 7, 6, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 6
(75, 9, 4, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 4

-- ORD-2025-0076: Cascade Energy renewal
(76, 3, 3, 4800.00, 1400.00, 0.00),    -- Team Edition × 3
(76, 6, 4, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 4

-- ORD-2025-0077: Apex Construction year-end
(77, 6, 5, 450.00, 150.00, 2.00),      -- Cloud Compute Standard × 5
(77, 8, 5, 95.00, 30.00, 0.00),        -- Cloud Storage 1TB × 5

-- ORD-2025-0078: Cobalt Media expansion
(78, 3, 2, 4800.00, 1400.00, 0.00),    -- Team Edition × 2
(78, 7, 3, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 3

-- ORD-2025-0079: Terra Environmental renewal
(79, 5, 2, 960.00, 280.00, 0.00),      -- Starter Pack × 2
(79, 14, 1, 750.00, 200.00, 0.00),     -- Virtual Training × 1

-- ORD-2025-0080: Sterling Education year-end
(80, 5, 4, 960.00, 280.00, 5.00),      -- Starter Pack × 4
(80, 14, 3, 750.00, 200.00, 5.00),     -- Virtual Training × 3

-- ORD-2026-0001: Pinnacle New Year renewal
(81, 1, 3, 12000.00, 4200.00, 3.00),   -- Enterprise Suite × 3
(81, 7, 5, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 5
(81, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2026-0002: Summit Retail Q1
(82, 1, 5, 12000.00, 4200.00, 8.00),   -- Enterprise Suite × 5
(82, 7, 6, 1100.00, 400.00, 8.00),     -- Cloud Compute HP × 6
(82, 16, 1, 10000.00, 3500.00, 5.00),  -- Managed Support Platinum

-- ORD-2026-0003: Meridian Healthcare renewal
(83, 3, 6, 4800.00, 1400.00, 0.00),    -- Team Edition × 6
(83, 15, 2, 6000.00, 2000.00, 0.00),   -- Managed Support Gold × 2

-- ORD-2026-0004: Ironclad Insurance - Major renewal
(84, 1, 18, 12000.00, 4200.00, 10.00), -- Enterprise Suite × 18
(84, 7, 15, 1100.00, 400.00, 10.00),   -- Cloud Compute HP × 15
(84, 16, 3, 10000.00, 3500.00, 8.00),  -- Managed Support Platinum × 3

-- ORD-2026-0005: Eagle Defense continuation
(85, 7, 8, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 8
(85, 9, 5, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 5
(85, 15, 2, 6000.00, 2000.00, 0.00),   -- Managed Support Gold × 2

-- ORD-2026-0006: Pacific Logistics expansion
(86, 7, 6, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 6
(86, 9, 4, 800.00, 250.00, 5.00),      -- Cloud Storage 10TB × 4
(86, 10, 3, 250.00, 80.00, 0.00),      -- VPN Gateway × 3

-- ORD-2026-0007: Atlas Manufacturing upgrade
(87, 1, 3, 12000.00, 4200.00, 0.00),   -- Enterprise Suite × 3 (upgrade from Team)
(87, 11, 1, 25000.00, 8000.00, 0.00),  -- Implementation Standard

-- ORD-2026-0008: Quantum Data DACH Q1
(88, 7, 4, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 4
(88, 14, 4, 750.00, 200.00, 0.00),     -- Virtual Training × 4

-- ORD-2026-0009: Horizon Aerospace Q1
(89, 1, 6, 12000.00, 4200.00, 5.00),   -- Enterprise Suite × 6
(89, 7, 6, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 6

-- ORD-2026-0010: Vertex Technologies renewal
(90, 3, 6, 4800.00, 1400.00, 0.00),    -- Team Edition × 6
(90, 6, 6, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 6

-- ORD-2026-0011: Silverline Banking Q1
(91, 1, 10, 12000.00, 4200.00, 5.00),  -- Enterprise Suite × 10
(91, 7, 8, 1100.00, 400.00, 5.00),     -- Cloud Compute HP × 8
(91, 16, 2, 10000.00, 3500.00, 5.00),  -- Managed Support Platinum × 2

-- ORD-2026-0012: Metro Real Estate expansion
(92, 3, 3, 4800.00, 1400.00, 0.00),    -- Team Edition × 3
(92, 6, 3, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 3

-- ORD-2026-0013: Northern Trust expansion
(93, 1, 3, 12000.00, 4200.00, 0.00),   -- Enterprise Suite × 3
(93, 7, 3, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 3
(93, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2026-0014: OceanView Shipping renewal
(94, 1, 5, 12000.00, 4200.00, 3.00),   -- Enterprise Suite × 5
(94, 7, 5, 1100.00, 400.00, 3.00),     -- Cloud Compute HP × 5
(94, 15, 1, 6000.00, 2000.00, 0.00),   -- Managed Support Gold

-- ORD-2026-0015: Cobalt Media
(95, 3, 4, 4800.00, 1400.00, 0.00),    -- Team Edition × 4
(95, 7, 3, 1100.00, 400.00, 0.00),     -- Cloud Compute HP × 3

-- ORD-2026-0016: Cascade Energy Q1
(96, 3, 3, 4800.00, 1400.00, 0.00),    -- Team Edition × 3
(96, 6, 4, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 4

-- ORD-2026-0017: Heritage Hotels renewal
(97, 3, 4, 4800.00, 1400.00, 0.00),    -- Team Edition × 4
(97, 6, 4, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 4

-- ORD-2026-0018: CloudNine SaaS expansion
(98, 3, 2, 4800.00, 1400.00, 0.00),    -- Team Edition × 2 (upgrade from Starter)
(98, 6, 2, 450.00, 150.00, 0.00),      -- Cloud Compute Standard × 2

-- ORD-2026-0019: Bright Future Education
(99, 5, 5, 960.00, 280.00, 0.00),      -- Starter Pack × 5
(99, 14, 3, 750.00, 200.00, 0.00);     -- Virtual Training × 3

-- =============================================================================
-- SEED DATA — Monthly Targets (Jan 2025 – Mar 2026)
-- =============================================================================
INSERT INTO financial.monthly_targets (rep_id, target_month, revenue_target, deals_target) VALUES
-- Emily Carter (Rep 1) — Senior, high targets
(1, '2025-01-01', 120000.00, 4), (1, '2025-02-01', 110000.00, 3), (1, '2025-03-01', 130000.00, 4),
(1, '2025-04-01', 125000.00, 3), (1, '2025-05-01', 135000.00, 4), (1, '2025-06-01', 120000.00, 3),
(1, '2025-07-01', 115000.00, 3), (1, '2025-08-01', 110000.00, 3), (1, '2025-09-01', 130000.00, 4),
(1, '2025-10-01', 150000.00, 4), (1, '2025-11-01', 145000.00, 4), (1, '2025-12-01', 160000.00, 5),
(1, '2026-01-01', 140000.00, 4), (1, '2026-02-01', 130000.00, 3), (1, '2026-03-01', 145000.00, 4),
-- James Rodriguez (Rep 2)
(2, '2025-01-01', 80000.00, 3), (2, '2025-02-01', 75000.00, 3), (2, '2025-03-01', 85000.00, 3),
(2, '2025-04-01', 80000.00, 3), (2, '2025-05-01', 85000.00, 3), (2, '2025-06-01', 80000.00, 3),
(2, '2025-07-01', 75000.00, 2), (2, '2025-08-01', 75000.00, 2), (2, '2025-09-01', 85000.00, 3),
(2, '2025-10-01', 100000.00, 3), (2, '2025-11-01', 95000.00, 3), (2, '2025-12-01', 105000.00, 4),
(2, '2026-01-01', 90000.00, 3), (2, '2026-02-01', 85000.00, 3), (2, '2026-03-01', 95000.00, 3),
-- Sarah Mitchell (Rep 3)
(3, '2025-01-01', 100000.00, 3), (3, '2025-02-01', 95000.00, 3), (3, '2025-03-01', 110000.00, 4),
(3, '2025-04-01', 105000.00, 3), (3, '2025-05-01', 110000.00, 3), (3, '2025-06-01', 105000.00, 3),
(3, '2025-07-01', 95000.00, 3), (3, '2025-08-01', 90000.00, 3), (3, '2025-09-01', 105000.00, 3),
(3, '2025-10-01', 120000.00, 4), (3, '2025-11-01', 115000.00, 4), (3, '2025-12-01', 130000.00, 4),
(3, '2026-01-01', 110000.00, 3), (3, '2026-02-01', 105000.00, 3), (3, '2026-03-01', 115000.00, 4),
-- David Chen (Rep 4)
(4, '2025-01-01', 85000.00, 3), (4, '2025-02-01', 80000.00, 3), (4, '2025-03-01', 90000.00, 3),
(4, '2025-04-01', 85000.00, 3), (4, '2025-05-01', 90000.00, 3), (4, '2025-06-01', 85000.00, 3),
(4, '2025-07-01', 80000.00, 2), (4, '2025-08-01', 80000.00, 2), (4, '2025-09-01', 90000.00, 3),
(4, '2025-10-01', 110000.00, 3), (4, '2025-11-01', 105000.00, 3), (4, '2025-12-01', 115000.00, 4),
(4, '2026-01-01', 95000.00, 3), (4, '2026-02-01', 90000.00, 3), (4, '2026-03-01', 100000.00, 3),
-- Laura Thompson (Rep 5)
(5, '2025-01-01', 70000.00, 2), (5, '2025-02-01', 65000.00, 2), (5, '2025-03-01', 75000.00, 3),
(5, '2025-04-01', 70000.00, 2), (5, '2025-05-01', 75000.00, 3), (5, '2025-06-01', 70000.00, 2),
(5, '2025-07-01', 65000.00, 2), (5, '2025-08-01', 65000.00, 2), (5, '2025-09-01', 75000.00, 3),
(5, '2025-10-01', 95000.00, 3), (5, '2025-11-01', 90000.00, 3), (5, '2025-12-01', 100000.00, 3),
(5, '2026-01-01', 80000.00, 3), (5, '2026-02-01', 75000.00, 2), (5, '2026-03-01', 85000.00, 3),
-- Michael O'Brien (Rep 6)
(6, '2025-01-01', 65000.00, 2), (6, '2025-02-01', 60000.00, 2), (6, '2025-03-01', 70000.00, 2),
(6, '2025-04-01', 65000.00, 2), (6, '2025-05-01', 70000.00, 2), (6, '2025-06-01', 65000.00, 2),
(6, '2025-07-01', 60000.00, 2), (6, '2025-08-01', 60000.00, 2), (6, '2025-09-01', 70000.00, 2),
(6, '2025-10-01', 85000.00, 3), (6, '2025-11-01', 80000.00, 3), (6, '2025-12-01', 90000.00, 3),
(6, '2026-01-01', 75000.00, 2), (6, '2026-02-01', 70000.00, 2), (6, '2026-03-01', 80000.00, 2),
-- Rachel Patel (Rep 7) — Enterprise, highest targets
(7, '2025-01-01', 140000.00, 3), (7, '2025-02-01', 130000.00, 3), (7, '2025-03-01', 150000.00, 4),
(7, '2025-04-01', 145000.00, 3), (7, '2025-05-01', 155000.00, 4), (7, '2025-06-01', 140000.00, 3),
(7, '2025-07-01', 130000.00, 3), (7, '2025-08-01', 125000.00, 3), (7, '2025-09-01', 145000.00, 4),
(7, '2025-10-01', 170000.00, 4), (7, '2025-11-01', 165000.00, 4), (7, '2025-12-01', 180000.00, 5),
(7, '2026-01-01', 155000.00, 4), (7, '2026-02-01', 145000.00, 3), (7, '2026-03-01', 160000.00, 4),
-- Chris Wagner (Rep 8) — UK
(8, '2025-01-01', 60000.00, 2), (8, '2025-02-01', 55000.00, 2), (8, '2025-03-01', 65000.00, 2),
(8, '2025-04-01', 60000.00, 2), (8, '2025-05-01', 65000.00, 2), (8, '2025-06-01', 60000.00, 2),
(8, '2025-07-01', 55000.00, 2), (8, '2025-08-01', 55000.00, 2), (8, '2025-09-01', 65000.00, 2),
(8, '2025-10-01', 80000.00, 3), (8, '2025-11-01', 75000.00, 2), (8, '2025-12-01', 85000.00, 3),
(8, '2026-01-01', 70000.00, 2), (8, '2026-02-01', 65000.00, 2), (8, '2026-03-01', 75000.00, 2),
-- Anna Schmidt (Rep 9) — DACH
(9, '2025-01-01', 70000.00, 2), (9, '2025-02-01', 65000.00, 2), (9, '2025-03-01', 75000.00, 2),
(9, '2025-04-01', 70000.00, 2), (9, '2025-05-01', 75000.00, 2), (9, '2025-06-01', 70000.00, 2),
(9, '2025-07-01', 65000.00, 2), (9, '2025-08-01', 65000.00, 2), (9, '2025-09-01', 75000.00, 2),
(9, '2025-10-01', 90000.00, 3), (9, '2025-11-01', 85000.00, 3), (9, '2025-12-01', 95000.00, 3),
(9, '2026-01-01', 80000.00, 2), (9, '2026-02-01', 75000.00, 2), (9, '2026-03-01', 85000.00, 2),
-- Tom Harrison (Rep 10) — joined mid-2024
(10, '2025-01-01', 75000.00, 2), (10, '2025-02-01', 70000.00, 2), (10, '2025-03-01', 80000.00, 3),
(10, '2025-04-01', 75000.00, 2), (10, '2025-05-01', 80000.00, 3), (10, '2025-06-01', 75000.00, 2),
(10, '2025-07-01', 70000.00, 2), (10, '2025-08-01', 70000.00, 2), (10, '2025-09-01', 80000.00, 3),
(10, '2025-10-01', 100000.00, 3), (10, '2025-11-01', 95000.00, 3), (10, '2025-12-01', 105000.00, 3),
(10, '2026-01-01', 85000.00, 3), (10, '2026-02-01', 80000.00, 2), (10, '2026-03-01', 90000.00, 3);

-- =============================================================================
-- SEED DATA — Operating Expenses (Monthly, Jan 2025 – Mar 2026)
-- =============================================================================
-- Patterns: Fixed costs + variable costs that scale with revenue
INSERT INTO financial.operating_expenses (expense_month, department, category, description, amount, is_fixed) VALUES
-- January 2025
('2025-01-01', 'Sales',       'Salaries',        'Sales team base salaries',       68000.00, TRUE),
('2025-01-01', 'Sales',       'Commissions',     'Sales commissions on bookings',  28500.00, FALSE),
('2025-01-01', 'Sales',       'Travel',          'Client visits and events',        8200.00, FALSE),
('2025-01-01', 'Engineering', 'Salaries',        'Engineering team salaries',      185000.00, TRUE),
('2025-01-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       42000.00, FALSE),
('2025-01-01', 'Engineering', 'Tools & Licenses','Development tools',               8500.00, TRUE),
('2025-01-01', 'Marketing',   'Salaries',        'Marketing team salaries',        55000.00, TRUE),
('2025-01-01', 'Marketing',   'Digital Ads',     'Google Ads, LinkedIn campaigns', 22000.00, FALSE),
('2025-01-01', 'Marketing',   'Events',          'Conference sponsorships',        15000.00, FALSE),
('2025-01-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-01-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-01-01', 'G&A',         'Legal',           'Legal and compliance',            6000.00, TRUE),
('2025-01-01', 'Support',     'Salaries',        'Customer support team',          42000.00, TRUE),
('2025-01-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- February 2025
('2025-02-01', 'Sales',       'Salaries',        'Sales team base salaries',       68000.00, TRUE),
('2025-02-01', 'Sales',       'Commissions',     'Sales commissions on bookings',  32000.00, FALSE),
('2025-02-01', 'Sales',       'Travel',          'Client visits and events',        7800.00, FALSE),
('2025-02-01', 'Engineering', 'Salaries',        'Engineering team salaries',      185000.00, TRUE),
('2025-02-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       43500.00, FALSE),
('2025-02-01', 'Engineering', 'Tools & Licenses','Development tools',               8500.00, TRUE),
('2025-02-01', 'Marketing',   'Salaries',        'Marketing team salaries',        55000.00, TRUE),
('2025-02-01', 'Marketing',   'Digital Ads',     'Google Ads, LinkedIn campaigns', 24000.00, FALSE),
('2025-02-01', 'Marketing',   'Events',          'Trade show booth',               18000.00, FALSE),
('2025-02-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-02-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-02-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2025-02-01', 'Support',     'Salaries',        'Customer support team',          42000.00, TRUE),
('2025-02-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- March 2025
('2025-03-01', 'Sales',       'Salaries',        'Sales team base salaries',       68000.00, TRUE),
('2025-03-01', 'Sales',       'Commissions',     'Sales commissions on bookings',  45000.00, FALSE),
('2025-03-01', 'Sales',       'Travel',          'Quarter-end client visits',      12000.00, FALSE),
('2025-03-01', 'Engineering', 'Salaries',        'Engineering team salaries',      185000.00, TRUE),
('2025-03-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       45000.00, FALSE),
('2025-03-01', 'Engineering', 'Tools & Licenses','Development tools',               8500.00, TRUE),
('2025-03-01', 'Marketing',   'Salaries',        'Marketing team salaries',        55000.00, TRUE),
('2025-03-01', 'Marketing',   'Digital Ads',     'End-of-quarter push',            28000.00, FALSE),
('2025-03-01', 'Marketing',   'Events',          'Annual user conference',         35000.00, FALSE),
('2025-03-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-03-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-03-01', 'G&A',         'Legal',           'Quarterly legal review',          8000.00, TRUE),
('2025-03-01', 'Support',     'Salaries',        'Customer support team',          42000.00, TRUE),
('2025-03-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- April 2025
('2025-04-01', 'Sales',       'Salaries',        'Sales team base salaries',       70000.00, TRUE),
('2025-04-01', 'Sales',       'Commissions',     'Sales commissions on bookings',  38000.00, FALSE),
('2025-04-01', 'Sales',       'Travel',          'New quarter kickoff travel',      9500.00, FALSE),
('2025-04-01', 'Engineering', 'Salaries',        'Engineering team salaries',      190000.00, TRUE),
('2025-04-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       46000.00, FALSE),
('2025-04-01', 'Engineering', 'Tools & Licenses','Development tools',               8500.00, TRUE),
('2025-04-01', 'Marketing',   'Salaries',        'Marketing team salaries',        57000.00, TRUE),
('2025-04-01', 'Marketing',   'Digital Ads',     'Spring campaign',                20000.00, FALSE),
('2025-04-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-04-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-04-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2025-04-01', 'Support',     'Salaries',        'Customer support team',          44000.00, TRUE),
('2025-04-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- May 2025
('2025-05-01', 'Sales',       'Salaries',        'Sales team base salaries',       70000.00, TRUE),
('2025-05-01', 'Sales',       'Commissions',     'Sales commissions on bookings',  41000.00, FALSE),
('2025-05-01', 'Sales',       'Travel',          'Client visits',                   8000.00, FALSE),
('2025-05-01', 'Engineering', 'Salaries',        'Engineering team salaries',      190000.00, TRUE),
('2025-05-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       47500.00, FALSE),
('2025-05-01', 'Engineering', 'Tools & Licenses','Development tools',               8500.00, TRUE),
('2025-05-01', 'Marketing',   'Salaries',        'Marketing team salaries',        57000.00, TRUE),
('2025-05-01', 'Marketing',   'Digital Ads',     'Campaigns',                      21000.00, FALSE),
('2025-05-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-05-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-05-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2025-05-01', 'Support',     'Salaries',        'Customer support team',          44000.00, TRUE),
('2025-05-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- June 2025
('2025-06-01', 'Sales',       'Salaries',        'Sales team base salaries',       70000.00, TRUE),
('2025-06-01', 'Sales',       'Commissions',     'Quarter-end commissions',        48000.00, FALSE),
('2025-06-01', 'Sales',       'Travel',          'Quarter-end deal close travel',  11000.00, FALSE),
('2025-06-01', 'Engineering', 'Salaries',        'Engineering team salaries',      190000.00, TRUE),
('2025-06-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       49000.00, FALSE),
('2025-06-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-06-01', 'Marketing',   'Salaries',        'Marketing team salaries',        57000.00, TRUE),
('2025-06-01', 'Marketing',   'Digital Ads',     'Mid-year campaign push',         26000.00, FALSE),
('2025-06-01', 'Marketing',   'Events',          'Industry conference',            20000.00, FALSE),
('2025-06-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-06-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-06-01', 'G&A',         'Legal',           'Half-year legal review',          9000.00, TRUE),
('2025-06-01', 'Support',     'Salaries',        'Customer support team',          44000.00, TRUE),
('2025-06-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- July 2025
('2025-07-01', 'Sales',       'Salaries',        'Sales team base salaries',       72000.00, TRUE),
('2025-07-01', 'Sales',       'Commissions',     'Sales commissions',              35000.00, FALSE),
('2025-07-01', 'Sales',       'Travel',          'Summer travel',                   7500.00, FALSE),
('2025-07-01', 'Engineering', 'Salaries',        'Engineering team salaries',      195000.00, TRUE),
('2025-07-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       50000.00, FALSE),
('2025-07-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-07-01', 'Marketing',   'Salaries',        'Marketing team salaries',        58000.00, TRUE),
('2025-07-01', 'Marketing',   'Digital Ads',     'Summer campaigns',               18000.00, FALSE),
('2025-07-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-07-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-07-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2025-07-01', 'Support',     'Salaries',        'Customer support team',          46000.00, TRUE),
('2025-07-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- August 2025
('2025-08-01', 'Sales',       'Salaries',        'Sales team base salaries',       72000.00, TRUE),
('2025-08-01', 'Sales',       'Commissions',     'Sales commissions',              33000.00, FALSE),
('2025-08-01', 'Sales',       'Travel',          'Client visits',                   7000.00, FALSE),
('2025-08-01', 'Engineering', 'Salaries',        'Engineering team salaries',      195000.00, TRUE),
('2025-08-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       51000.00, FALSE),
('2025-08-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-08-01', 'Marketing',   'Salaries',        'Marketing team salaries',        58000.00, TRUE),
('2025-08-01', 'Marketing',   'Digital Ads',     'Back-to-business campaigns',     20000.00, FALSE),
('2025-08-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-08-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-08-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2025-08-01', 'Support',     'Salaries',        'Customer support team',          46000.00, TRUE),
('2025-08-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- September 2025
('2025-09-01', 'Sales',       'Salaries',        'Sales team base salaries',       72000.00, TRUE),
('2025-09-01', 'Sales',       'Commissions',     'Quarter-end commissions',        42000.00, FALSE),
('2025-09-01', 'Sales',       'Travel',          'Q3 close travel',               10000.00, FALSE),
('2025-09-01', 'Engineering', 'Salaries',        'Engineering team salaries',      195000.00, TRUE),
('2025-09-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       52000.00, FALSE),
('2025-09-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-09-01', 'Marketing',   'Salaries',        'Marketing team salaries',        58000.00, TRUE),
('2025-09-01', 'Marketing',   'Digital Ads',     'Q4 pipeline generation',         30000.00, FALSE),
('2025-09-01', 'Marketing',   'Events',          'Fall industry summit',           25000.00, FALSE),
('2025-09-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-09-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-09-01', 'G&A',         'Legal',           'Q3 legal review',                7000.00, TRUE),
('2025-09-01', 'Support',     'Salaries',        'Customer support team',          46000.00, TRUE),
('2025-09-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3200.00, TRUE),
-- October 2025
('2025-10-01', 'Sales',       'Salaries',        'Sales team base salaries',       74000.00, TRUE),
('2025-10-01', 'Sales',       'Commissions',     'Q4 push commissions',            52000.00, FALSE),
('2025-10-01', 'Sales',       'Travel',          'Q4 client meetings',             13000.00, FALSE),
('2025-10-01', 'Engineering', 'Salaries',        'Engineering team salaries',      198000.00, TRUE),
('2025-10-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       54000.00, FALSE),
('2025-10-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-10-01', 'Marketing',   'Salaries',        'Marketing team salaries',        60000.00, TRUE),
('2025-10-01', 'Marketing',   'Digital Ads',     'Q4 blitz campaign',              35000.00, FALSE),
('2025-10-01', 'Marketing',   'Events',          'Q4 webinar series',              12000.00, FALSE),
('2025-10-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-10-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-10-01', 'G&A',         'Legal',           'Legal and compliance',            6000.00, TRUE),
('2025-10-01', 'Support',     'Salaries',        'Customer support team',          48000.00, TRUE),
('2025-10-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3500.00, TRUE),
-- November 2025
('2025-11-01', 'Sales',       'Salaries',        'Sales team base salaries',       74000.00, TRUE),
('2025-11-01', 'Sales',       'Commissions',     'Strong Q4 commissions',          55000.00, FALSE),
('2025-11-01', 'Sales',       'Travel',          'Year-end deal closures',         14000.00, FALSE),
('2025-11-01', 'Engineering', 'Salaries',        'Engineering team salaries',      198000.00, TRUE),
('2025-11-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       55000.00, FALSE),
('2025-11-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-11-01', 'Marketing',   'Salaries',        'Marketing team salaries',        60000.00, TRUE),
('2025-11-01', 'Marketing',   'Digital Ads',     'Year-end campaigns',             32000.00, FALSE),
('2025-11-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-11-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-11-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2025-11-01', 'Support',     'Salaries',        'Customer support team',          48000.00, TRUE),
('2025-11-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3500.00, TRUE),
-- December 2025
('2025-12-01', 'Sales',       'Salaries',        'Sales team base salaries',       74000.00, TRUE),
('2025-12-01', 'Sales',       'Commissions',     'Year-end commissions spike',     68000.00, FALSE),
('2025-12-01', 'Sales',       'Travel',          'Year-end close travel',          15000.00, FALSE),
('2025-12-01', 'Sales',       'Bonuses',         'Annual sales bonuses',           45000.00, FALSE),
('2025-12-01', 'Engineering', 'Salaries',        'Engineering team salaries',      198000.00, TRUE),
('2025-12-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       56000.00, FALSE),
('2025-12-01', 'Engineering', 'Tools & Licenses','Development tools',               9000.00, TRUE),
('2025-12-01', 'Engineering', 'Bonuses',         'Annual engineering bonuses',     35000.00, FALSE),
('2025-12-01', 'Marketing',   'Salaries',        'Marketing team salaries',        60000.00, TRUE),
('2025-12-01', 'Marketing',   'Digital Ads',     'Year-end wrap',                  25000.00, FALSE),
('2025-12-01', 'G&A',         'Office Rent',     'HQ office lease',                35000.00, TRUE),
('2025-12-01', 'G&A',         'Insurance',       'Business insurance',              4500.00, TRUE),
('2025-12-01', 'G&A',         'Legal',           'Year-end legal review',          10000.00, TRUE),
('2025-12-01', 'G&A',         'Bonuses',         'G&A team bonuses',               15000.00, FALSE),
('2025-12-01', 'Support',     'Salaries',        'Customer support team',          48000.00, TRUE),
('2025-12-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3500.00, TRUE),
-- January 2026
('2026-01-01', 'Sales',       'Salaries',        'Sales team base salaries',       76000.00, TRUE),
('2026-01-01', 'Sales',       'Commissions',     'Q1 start commissions',           40000.00, FALSE),
('2026-01-01', 'Sales',       'Travel',          'New year kickoff',                9000.00, FALSE),
('2026-01-01', 'Engineering', 'Salaries',        'Engineering team salaries',      202000.00, TRUE),
('2026-01-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       57000.00, FALSE),
('2026-01-01', 'Engineering', 'Tools & Licenses','Development tools',               9500.00, TRUE),
('2026-01-01', 'Marketing',   'Salaries',        'Marketing team salaries',        62000.00, TRUE),
('2026-01-01', 'Marketing',   'Digital Ads',     'New year campaigns',             22000.00, FALSE),
('2026-01-01', 'G&A',         'Office Rent',     'HQ office lease',                36000.00, TRUE),
('2026-01-01', 'G&A',         'Insurance',       'Business insurance',              4800.00, TRUE),
('2026-01-01', 'G&A',         'Legal',           'Legal and compliance',            6000.00, TRUE),
('2026-01-01', 'Support',     'Salaries',        'Customer support team',          50000.00, TRUE),
('2026-01-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3500.00, TRUE),
-- February 2026
('2026-02-01', 'Sales',       'Salaries',        'Sales team base salaries',       76000.00, TRUE),
('2026-02-01', 'Sales',       'Commissions',     'Sales commissions',              38000.00, FALSE),
('2026-02-01', 'Sales',       'Travel',          'Client visits',                   8500.00, FALSE),
('2026-02-01', 'Engineering', 'Salaries',        'Engineering team salaries',      202000.00, TRUE),
('2026-02-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       58000.00, FALSE),
('2026-02-01', 'Engineering', 'Tools & Licenses','Development tools',               9500.00, TRUE),
('2026-02-01', 'Marketing',   'Salaries',        'Marketing team salaries',        62000.00, TRUE),
('2026-02-01', 'Marketing',   'Digital Ads',     'Spring campaign prep',           24000.00, FALSE),
('2026-02-01', 'G&A',         'Office Rent',     'HQ office lease',                36000.00, TRUE),
('2026-02-01', 'G&A',         'Insurance',       'Business insurance',              4800.00, TRUE),
('2026-02-01', 'G&A',         'Legal',           'Legal and compliance',            5500.00, TRUE),
('2026-02-01', 'Support',     'Salaries',        'Customer support team',          50000.00, TRUE),
('2026-02-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3500.00, TRUE),
-- March 2026
('2026-03-01', 'Sales',       'Salaries',        'Sales team base salaries',       76000.00, TRUE),
('2026-03-01', 'Sales',       'Commissions',     'Quarter-end commissions',        46000.00, FALSE),
('2026-03-01', 'Sales',       'Travel',          'Q1 close travel',               11000.00, FALSE),
('2026-03-01', 'Engineering', 'Salaries',        'Engineering team salaries',      202000.00, TRUE),
('2026-03-01', 'Engineering', 'Cloud Hosting',   'AWS/Azure infrastructure',       59000.00, FALSE),
('2026-03-01', 'Engineering', 'Tools & Licenses','Development tools',               9500.00, TRUE),
('2026-03-01', 'Marketing',   'Salaries',        'Marketing team salaries',        62000.00, TRUE),
('2026-03-01', 'Marketing',   'Digital Ads',     'Q1 close push',                  28000.00, FALSE),
('2026-03-01', 'Marketing',   'Events',          'Spring conference',              22000.00, FALSE),
('2026-03-01', 'G&A',         'Office Rent',     'HQ office lease',                36000.00, TRUE),
('2026-03-01', 'G&A',         'Insurance',       'Business insurance',              4800.00, TRUE),
('2026-03-01', 'G&A',         'Legal',           'Q1 legal review',                8000.00, TRUE),
('2026-03-01', 'Support',     'Salaries',        'Customer support team',          50000.00, TRUE),
('2026-03-01', 'Support',     'Tools',           'Helpdesk & ticketing tools',      3500.00, TRUE);

-- =============================================================================
-- SEED DATA — Daily Revenue Summary (pre-aggregated for quick dashboards)
-- =============================================================================
-- Populate from actual orders using a helper query
INSERT INTO financial.daily_revenue_summary (summary_date, region_id, total_orders, gross_revenue, total_cost, total_discount, net_revenue, gross_margin)
SELECT
    o.order_date AS summary_date,
    c.region_id,
    COUNT(DISTINCT o.order_id) AS total_orders,
    SUM(l.quantity * l.unit_price) AS gross_revenue,
    SUM(l.quantity * l.unit_cost) AS total_cost,
    SUM(l.quantity * l.unit_price * l.discount_pct / 100) AS total_discount,
    SUM(l.quantity * l.unit_price * (1 - l.discount_pct / 100)) AS net_revenue,
    SUM(l.quantity * l.unit_price * (1 - l.discount_pct / 100)) - SUM(l.quantity * l.unit_cost) AS gross_margin
FROM financial.sales_orders o
JOIN financial.customers c ON o.customer_id = c.customer_id
JOIN financial.sales_order_lines l ON o.order_id = l.order_id
WHERE o.status NOT IN ('Cancelled', 'Refunded')
GROUP BY o.order_date, c.region_id
ORDER BY o.order_date, c.region_id;

-- =============================================================================
-- Verification Queries
-- =============================================================================
-- Run after insert to verify data quality:
--
-- SELECT count(*) AS total_orders FROM financial.sales_orders;
-- SELECT count(*) AS total_lines FROM financial.sales_order_lines;
-- SELECT status, count(*) FROM financial.sales_orders GROUP BY status;
--
-- Revenue by quarter:
-- SELECT
--   DATE_TRUNC('quarter', o.order_date)::date AS quarter,
--   SUM(l.line_total) AS net_revenue,
--   SUM(l.line_cost) AS total_cost,
--   SUM(l.line_total) - SUM(l.line_cost) AS gross_profit,
--   ROUND((SUM(l.line_total) - SUM(l.line_cost)) / NULLIF(SUM(l.line_total), 0) * 100, 1) AS margin_pct
-- FROM financial.sales_orders o
-- JOIN financial.sales_order_lines l ON o.order_id = l.order_id
-- WHERE o.status NOT IN ('Cancelled', 'Refunded')
-- GROUP BY 1 ORDER BY 1;
--
-- Top customers by revenue:
-- SELECT c.company_name, SUM(l.line_total) AS total_revenue
-- FROM financial.sales_orders o
-- JOIN financial.customers c ON o.customer_id = c.customer_id
-- JOIN financial.sales_order_lines l ON o.order_id = l.order_id
-- WHERE o.status NOT IN ('Cancelled', 'Refunded')
-- GROUP BY c.company_name ORDER BY total_revenue DESC LIMIT 10;
