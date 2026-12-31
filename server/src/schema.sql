IF DB_ID(N'OrderBookDB') IS NULL
BEGIN
    CREATE DATABASE [OrderBookDB];
END
GO

USE [OrderBookDB];
GO

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
CREATE TABLE dbo.users (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    username      NVARCHAR(50)  NOT NULL UNIQUE,
    password_hash NVARCHAR(255) NOT NULL,
    display_name  NVARCHAR(100) NOT NULL,
    role          NVARCHAR(20)  NOT NULL DEFAULT N'customer',
    status        NVARCHAR(20)  NOT NULL DEFAULT N'active', -- active | disabled
    created_at    DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF COL_LENGTH(N'dbo.users', N'status') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD status NVARCHAR(20) NOT NULL DEFAULT N'active';
END
GO

IF OBJECT_ID(N'dbo.products', N'U') IS NULL
CREATE TABLE dbo.products (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    name        NVARCHAR(200) NOT NULL,
    sku         NVARCHAR(80)  NULL,
    category    NVARCHAR(80)  NULL,
    unit        NVARCHAR(20)  NOT NULL DEFAULT N'件',
    price       DECIMAL(18,2) NOT NULL DEFAULT 0,
    stock       INT           NOT NULL DEFAULT 0,
    status      NVARCHAR(20)  NOT NULL DEFAULT N'active',
    remark      NVARCHAR(500) NULL,
    created_at  DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    updated_at  DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF OBJECT_ID(N'dbo.attachments', N'U') IS NULL
CREATE TABLE dbo.attachments (
    id           INT IDENTITY(1,1) PRIMARY KEY,
    kind         NVARCHAR(20)  NOT NULL,          -- image | audio
    original_name NVARCHAR(255) NOT NULL,
    file_path    NVARCHAR(500) NOT NULL,
    mime_type    NVARCHAR(120) NULL,
    size_bytes   INT           NOT NULL DEFAULT 0,
    parse_status NVARCHAR(20)  NOT NULL DEFAULT N'pending', -- pending | parsed | failed | skipped
    parsed_text  NVARCHAR(MAX) NULL,
    created_by   INT           NULL,
    created_at   DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF OBJECT_ID(N'dbo.orders', N'U') IS NULL
CREATE TABLE dbo.orders (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    order_no      NVARCHAR(40)  NOT NULL UNIQUE,
    customer_name NVARCHAR(100) NULL,
    source        NVARCHAR(20)  NOT NULL DEFAULT N'web', -- web | miniprogram | wecom | text | image | voice
    status        NVARCHAR(20)  NOT NULL DEFAULT N'confirmed', -- confirmed | cancelled
    total_amount  DECIMAL(18,2) NOT NULL DEFAULT 0,
    remark        NVARCHAR(MAX) NULL,
    attachment_id INT           NULL,
    created_by    INT           NULL,
    created_at    DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF OBJECT_ID(N'dbo.order_items', N'U') IS NULL
CREATE TABLE dbo.order_items (
    id           INT IDENTITY(1,1) PRIMARY KEY,
    order_id     INT           NOT NULL,
    product_id   INT           NULL,
    product_name NVARCHAR(200) NOT NULL,
    unit         NVARCHAR(20)  NOT NULL DEFAULT N'件',
    unit_price   DECIMAL(18,2) NOT NULL DEFAULT 0,
    quantity     DECIMAL(18,3) NOT NULL DEFAULT 1,
    subtotal     DECIMAL(18,2) NOT NULL DEFAULT 0,
    CONSTRAINT FK_order_items_orders FOREIGN KEY (order_id) REFERENCES dbo.orders(id) ON DELETE CASCADE
);
GO

IF OBJECT_ID(N'dbo.ledger_entries', N'U') IS NULL
CREATE TABLE dbo.ledger_entries (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    order_id    INT           NULL,
    direction   NVARCHAR(10)  NOT NULL, -- income | expense
    amount      DECIMAL(18,2) NOT NULL,
    category    NVARCHAR(80)  NULL,
    description NVARCHAR(500) NULL,
    created_by  INT           NULL,
    created_at  DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_ledger_orders FOREIGN KEY (order_id) REFERENCES dbo.orders(id) ON DELETE SET NULL
);
GO

IF OBJECT_ID(N'dbo.stock_movements', N'U') IS NULL
CREATE TABLE dbo.stock_movements (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    product_id    INT           NOT NULL,
    change_amount INT           NOT NULL,          -- 正数入库，负数出库
    reason        NVARCHAR(20)  NOT NULL,          -- order | cancel | purchase | adjust
    ref_id        INT           NULL,
    remark        NVARCHAR(500) NULL,
    created_by    INT           NULL,
    created_at    DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_stock_movements_products FOREIGN KEY (product_id) REFERENCES dbo.products(id) ON DELETE CASCADE
);
GO

IF COL_LENGTH(N'dbo.users', N'points_available') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD points_available INT NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.users', N'points_frozen') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD points_frozen INT NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.orders', N'original_amount') IS NULL
BEGIN
    ALTER TABLE dbo.orders ADD original_amount DECIMAL(18,2) NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.orders', N'points_discount') IS NULL
BEGIN
    ALTER TABLE dbo.orders ADD points_discount DECIMAL(18,2) NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.orders', N'points_used') IS NULL
BEGIN
    ALTER TABLE dbo.orders ADD points_used INT NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.orders', N'points_reward') IS NULL
BEGIN
    ALTER TABLE dbo.orders ADD points_reward INT NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.orders', N'completed_at') IS NULL
BEGIN
    ALTER TABLE dbo.orders ADD completed_at DATETIME2 NULL;
END
GO

IF OBJECT_ID(N'dbo.point_entries', N'U') IS NULL
CREATE TABLE dbo.point_entries (
    id              INT IDENTITY(1,1) PRIMARY KEY,
    user_id         INT           NOT NULL,
    order_id        INT           NULL,
    change_type     NVARCHAR(20)  NOT NULL, -- earn | freeze | unfreeze | redeem
    points          INT           NOT NULL,
    available_after INT           NOT NULL DEFAULT 0,
    frozen_after    INT           NOT NULL DEFAULT 0,
    remark          NVARCHAR(200) NULL,
    created_by      INT           NULL,
    created_at      DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF OBJECT_ID(N'dbo.operation_logs', N'U') IS NULL
CREATE TABLE dbo.operation_logs (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    user_id     INT           NULL,
    username    NVARCHAR(50)  NULL,
    action      NVARCHAR(60)  NOT NULL,
    target      NVARCHAR(100) NULL,
    detail      NVARCHAR(500) NULL,
    created_at  DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF COL_LENGTH(N'dbo.products', N'image_url') IS NULL
BEGIN
    ALTER TABLE dbo.products ADD image_url NVARCHAR(500) NULL;
END
GO

IF COL_LENGTH(N'dbo.products', N'cost_price') IS NULL
BEGIN
    ALTER TABLE dbo.products ADD cost_price DECIMAL(18,2) NOT NULL DEFAULT 0;
END
GO

IF COL_LENGTH(N'dbo.order_items', N'cost_amount') IS NULL
BEGIN
    ALTER TABLE dbo.order_items ADD cost_amount DECIMAL(18,2) NOT NULL DEFAULT 0;
END
GO

IF OBJECT_ID(N'dbo.purchase_batches', N'U') IS NULL
CREATE TABLE dbo.purchase_batches (
    id           INT IDENTITY(1,1) PRIMARY KEY,
    product_id   INT           NOT NULL,
    unit_cost    DECIMAL(18,2) NOT NULL DEFAULT 0,
    quantity     INT           NOT NULL,
    remaining    INT           NOT NULL,
    purchased_at DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    created_by   INT           NULL,
    remark       NVARCHAR(300) NULL,
    CONSTRAINT FK_batches_products FOREIGN KEY (product_id) REFERENCES dbo.products(id) ON DELETE CASCADE
);
GO

IF OBJECT_ID(N'dbo.order_batch_usages', N'U') IS NULL
CREATE TABLE dbo.order_batch_usages (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    order_id      INT           NOT NULL,
    order_item_id INT           NOT NULL,
    batch_id      INT           NOT NULL,
    quantity      INT           NOT NULL,
    unit_cost     DECIMAL(18,2) NOT NULL
);
GO

IF COL_LENGTH(N'dbo.users', N'phone') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD phone NVARCHAR(30) NULL;
END
GO

IF COL_LENGTH(N'dbo.users', N'address') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD address NVARCHAR(300) NULL;
END
GO

IF COL_LENGTH(N'dbo.users', N'contact_name') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD contact_name NVARCHAR(100) NULL;
END
GO

IF COL_LENGTH(N'dbo.users', N'note') IS NULL
BEGIN
    ALTER TABLE dbo.users ADD note NVARCHAR(500) NULL;
END
GO

IF OBJECT_ID(N'dbo.categories', N'U') IS NULL
CREATE TABLE dbo.categories (
    id          INT IDENTITY(1,1) PRIMARY KEY,
    name        NVARCHAR(80)  NOT NULL UNIQUE,
    sort_order  INT           NOT NULL DEFAULT 0,
    created_at  DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF NOT EXISTS (SELECT 1 FROM dbo.categories)
BEGIN
    INSERT INTO dbo.categories (name, sort_order)
    SELECT DISTINCT category, 0 FROM dbo.products
    WHERE category IS NOT NULL AND LTRIM(RTRIM(category)) <> '';
END
GO

IF COL_LENGTH(N'dbo.purchase_batches', N'supplier') IS NULL
BEGIN
    ALTER TABLE dbo.purchase_batches ADD supplier NVARCHAR(100) NULL;
END
GO

IF COL_LENGTH(N'dbo.purchase_batches', N'purchase_no') IS NULL
BEGIN
    ALTER TABLE dbo.purchase_batches ADD purchase_no NVARCHAR(60) NULL;
END
GO

IF OBJECT_ID(N'dbo.stocktake_orders', N'U') IS NULL
CREATE TABLE dbo.stocktake_orders (
    id           INT IDENTITY(1,1) PRIMARY KEY,
    order_no     NVARCHAR(40)  NOT NULL UNIQUE,
    status       NVARCHAR(20)  NOT NULL DEFAULT N'completed', -- completed
    remark       NVARCHAR(500) NULL,
    created_by   INT           NULL,
    created_at   DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO

IF OBJECT_ID(N'dbo.stocktake_items', N'U') IS NULL
CREATE TABLE dbo.stocktake_items (
    id            INT IDENTITY(1,1) PRIMARY KEY,
    stocktake_id  INT           NOT NULL,
    product_id    INT           NOT NULL,
    product_name  NVARCHAR(200) NOT NULL,
    system_stock  INT           NOT NULL,
    actual_stock  INT           NOT NULL,
    diff          INT           NOT NULL,
    unit_cost     DECIMAL(18,2) NOT NULL DEFAULT 0,
    remark        NVARCHAR(300) NULL,
    CONSTRAINT FK_sti_orders FOREIGN KEY (stocktake_id) REFERENCES dbo.stocktake_orders(id) ON DELETE CASCADE
);
GO

IF COL_LENGTH(N'dbo.orders', N'attachment_id') IS NOT NULL
    AND OBJECT_ID(N'FK_orders_attachments', N'F') IS NULL
BEGIN
    ALTER TABLE dbo.orders
    ADD CONSTRAINT FK_orders_attachments FOREIGN KEY (attachment_id) REFERENCES dbo.attachments(id) ON DELETE SET NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE username = N'admin')
BEGIN
    INSERT INTO dbo.users (username, password_hash, display_name, role)
    VALUES (N'admin', N'$2a$10$replace.with.bcrypt.hash', N'管理员', N'admin');
END
GO

-- 常用查询二级索引（幂等，提升商品/订单/FIFO/报表查询性能）
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_products_sku' AND object_id = OBJECT_ID(N'dbo.products'))
    CREATE UNIQUE INDEX IX_products_sku ON dbo.products(sku) WHERE sku IS NOT NULL AND LTRIM(RTRIM(sku)) <> N'';
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_products_status_category' AND object_id = OBJECT_ID(N'dbo.products'))
    CREATE INDEX IX_products_status_category ON dbo.products(status, category, price, stock);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_orders_created_by_date' AND object_id = OBJECT_ID(N'dbo.orders'))
    CREATE INDEX IX_orders_created_by_date ON dbo.orders(created_by, created_at DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_orders_status_date' AND object_id = OBJECT_ID(N'dbo.orders'))
    CREATE INDEX IX_orders_status_date ON dbo.orders(status, created_at DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_order_items_order_id' AND object_id = OBJECT_ID(N'dbo.order_items'))
    CREATE INDEX IX_order_items_order_id ON dbo.order_items(order_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_order_batch_usages_order_id' AND object_id = OBJECT_ID(N'dbo.order_batch_usages'))
    CREATE INDEX IX_order_batch_usages_order_id ON dbo.order_batch_usages(order_id, order_item_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_purchase_batches_fifo' AND object_id = OBJECT_ID(N'dbo.purchase_batches'))
    CREATE INDEX IX_purchase_batches_fifo ON dbo.purchase_batches(product_id, purchased_at, id) INCLUDE (remaining, unit_cost);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_stock_movements_product_date' AND object_id = OBJECT_ID(N'dbo.stock_movements'))
    CREATE INDEX IX_stock_movements_product_date ON dbo.stock_movements(product_id, created_at DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_stocktake_items_stocktake_id' AND object_id = OBJECT_ID(N'dbo.stocktake_items'))
    CREATE INDEX IX_stocktake_items_stocktake_id ON dbo.stocktake_items(stocktake_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_point_entries_user_id' AND object_id = OBJECT_ID(N'dbo.point_entries'))
    CREATE INDEX IX_point_entries_user_id ON dbo.point_entries(user_id, id DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ledger_entries_created_at' AND object_id = OBJECT_ID(N'dbo.ledger_entries'))
    CREATE INDEX IX_ledger_entries_created_at ON dbo.ledger_entries(created_at DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ledger_entries_order_id' AND object_id = OBJECT_ID(N'dbo.ledger_entries'))
    CREATE INDEX IX_ledger_entries_order_id ON dbo.ledger_entries(order_id) WHERE order_id IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_attachments_created_by' AND object_id = OBJECT_ID(N'dbo.attachments'))
    CREATE INDEX IX_attachments_created_by ON dbo.attachments(created_by, id DESC);
GO

-- 常用采购清单（按用户隔离，items 存 JSON：{"商品ID": 数量}）
IF OBJECT_ID(N'dbo.order_templates', N'U') IS NULL
CREATE TABLE dbo.order_templates (
    id         INT IDENTITY(1,1) PRIMARY KEY,
    user_id    INT           NOT NULL,
    name       NVARCHAR(50)  NOT NULL,
    items      NVARCHAR(MAX) NOT NULL,
    created_at DATETIME2     NOT NULL DEFAULT SYSDATETIME(),
    updated_at DATETIME2     NOT NULL DEFAULT SYSDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_order_templates_user' AND object_id = OBJECT_ID(N'dbo.order_templates'))
    CREATE INDEX IX_order_templates_user ON dbo.order_templates(user_id, updated_at DESC);
GO
