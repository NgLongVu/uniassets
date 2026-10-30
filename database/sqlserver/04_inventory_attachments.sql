USE [UniAssets];
GO
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  IF OBJECT_ID(N'dbo.InventoryItems',N'U') IS NULL
    THROW 50001, N'Khong tim thay InventoryItems. Chay 01_schema.sql truoc.', 1;

  -- Keep row identities and their evidence when reconciling the asset list.
  IF COL_LENGTH(N'dbo.InventoryItems',N'is_active') IS NULL
    ALTER TABLE dbo.InventoryItems ADD is_active bit NOT NULL
      CONSTRAINT DF_InventoryItems_active DEFAULT (1) WITH VALUES;

  IF OBJECT_ID(N'dbo.InventoryAttachments',N'U') IS NULL
  BEGIN
    CREATE TABLE dbo.InventoryAttachments (
      id nvarchar(64) NOT NULL CONSTRAINT PK_InventoryAttachments PRIMARY KEY,
      inventory_item_id nvarchar(64) NOT NULL,
      slot tinyint NOT NULL,
      original_name nvarchar(255) NOT NULL,
      stored_name nvarchar(64) NOT NULL,
      content_type varchar(32) NOT NULL,
      byte_size int NOT NULL,
      sha256 char(64) NOT NULL,
      uploaded_by nvarchar(64) NOT NULL,
      uploaded_at datetime2(3) NOT NULL CONSTRAINT DF_InventoryAttachments_uploaded DEFAULT SYSUTCDATETIME(),
      removed_by nvarchar(64) NULL,
      removed_at datetime2(3) NULL,
      CONSTRAINT FK_InventoryAttachments_Item FOREIGN KEY(inventory_item_id) REFERENCES dbo.InventoryItems(id),
      CONSTRAINT FK_InventoryAttachments_Uploader FOREIGN KEY(uploaded_by) REFERENCES dbo.Users(id),
      CONSTRAINT FK_InventoryAttachments_Remover FOREIGN KEY(removed_by) REFERENCES dbo.Users(id),
      CONSTRAINT UQ_InventoryAttachments_Stored UNIQUE(stored_name),
      CONSTRAINT CK_InventoryAttachments_Slot CHECK(slot BETWEEN 1 AND 5),
      CONSTRAINT CK_InventoryAttachments_Size CHECK(byte_size BETWEEN 1 AND 5242880),
      CONSTRAINT CK_InventoryAttachments_Type CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
      CONSTRAINT CK_InventoryAttachments_Removal CHECK(
        (removed_at IS NULL AND removed_by IS NULL) OR (removed_at IS NOT NULL AND removed_by IS NOT NULL))
    );
    CREATE UNIQUE INDEX UX_InventoryAttachments_ActiveSlot
      ON dbo.InventoryAttachments(inventory_item_id,slot) WHERE removed_at IS NULL;
    CREATE INDEX IX_InventoryAttachments_ItemTime
      ON dbo.InventoryAttachments(inventory_item_id,uploaded_at) INCLUDE(removed_at,original_name,content_type,byte_size);
  END;
  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
GO
