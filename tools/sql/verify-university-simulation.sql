-- Invariants for the explicitly simulated campus. THROW also rolls back its import transaction.
IF EXISTS(SELECT 1 FROM dbo.Assets WHERE Note LIKE '[[]SIM-UNI-V1]%' AND
 (Price<=0 OR Bought IS NULL OR Bought>CONVERT(date,SYSUTCDATETIME()) OR Warranty<Bought OR UpdatedAt<CreatedAt OR UpdatedAt>SYSUTCDATETIME()))
 THROW 51011,'Invalid simulation valuation or dates.',1;
IF EXISTS(SELECT 1 FROM dbo.Assets a JOIN dbo.Rooms r ON r.Id=a.RoomId WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND (a.Kind NOT IN('equipment','furniture') OR a.UnitId<>r.UnitId))
 THROW 51011,'Asset classification or room ownership is inconsistent.',1;
IF EXISTS(SELECT 1 FROM dbo.Rooms r LEFT JOIN dbo.StaffMembers s ON s.Id=r.ResponsibleStaffId WHERE r.BuildingId IS NOT NULL AND (s.Id IS NULL OR s.UnitId<>r.UnitId OR (SELECT COUNT(*) FROM dbo.Assets a WHERE a.RoomId=r.Id)>r.Capacity))
 THROW 51011,'Room responsibility or capacity is inconsistent.',1;
IF EXISTS(SELECT 1 FROM dbo.Assets a CROSS APPLY(SELECT TOP(1) t.ToUnitId,t.ToRoomId FROM dbo.Transfers t WHERE t.AssetId=a.Id AND t.Status='confirmed' ORDER BY t.ProcessedAt DESC) lastMove
 WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND (a.UnitId<>lastMove.ToUnitId OR ISNULL(CONVERT(varchar(36),a.RoomId),'')<>ISNULL(CONVERT(varchar(36),lastMove.ToRoomId),'')))
 THROW 51011,'Current location differs from latest confirmed transfer.',1;
IF EXISTS(SELECT 1 FROM dbo.Transfers t JOIN dbo.Assets a ON a.Id=t.AssetId WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND
 (t.CreatedAt<a.CreatedAt OR t.ProcessedAt<t.CreatedAt OR t.ProcessedAt>SYSUTCDATETIME() OR
 (t.Status='pending' AND (a.Status<>'good' OR a.UnitId<>t.FromUnitId OR ISNULL(CONVERT(varchar(36),a.RoomId),'')<>ISNULL(CONVERT(varchar(36),t.FromRoomId),'')))))
 THROW 51011,'Transfer dates or pending origin are inconsistent.',1;
IF EXISTS(SELECT 1 FROM dbo.Transfers t JOIN dbo.Assets a ON a.Id=t.AssetId
 OUTER APPLY(SELECT TOP(1) p.ToUnitId,p.ToRoomId FROM dbo.Transfers p WHERE p.AssetId=t.AssetId AND p.Status='confirmed' AND p.ProcessedAt<t.CreatedAt ORDER BY p.ProcessedAt DESC) previous
 WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND
 ((previous.ToUnitId IS NULL AND t.FromRoomId IS NOT NULL) OR (previous.ToUnitId IS NOT NULL AND
 (t.FromUnitId<>previous.ToUnitId OR ISNULL(CONVERT(varchar(36),t.FromRoomId),'')<>ISNULL(CONVERT(varchar(36),previous.ToRoomId),'')))))
 THROW 51011,'Transfer chain is inconsistent.',1;
IF EXISTS(SELECT 1 FROM dbo.RepairTickets t JOIN dbo.Assets a ON a.Id=t.AssetId WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND
 (t.CreatedAt<a.CreatedAt OR t.UpdatedAt<t.CreatedAt OR t.UpdatedAt>SYSUTCDATETIME() OR
 (t.Status='new' AND a.Status<>'broken') OR (t.Status IN('received','progress','waiting') AND (a.Status<>'repair' OR t.TechnicianId IS NULL))))
 THROW 51011,'Repair state or timeline is inconsistent.',1;
IF EXISTS(SELECT 1 FROM dbo.RepairTickets t JOIN dbo.Assets a ON a.Id=t.AssetId
 WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND t.TechnicianId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.AspNetUsers u WHERE u.Id=t.TechnicianId AND u.IsActive=1))
 THROW 51011,'Assigned technician is unavailable.',1;
-- Historical snapshots are compared with the state AT that date, not the present asset state.
SELECT TRY_CONVERT(uniqueidentifier,e.EntityId) EntityId,e.CreatedAt,
 TRY_CONVERT(uniqueidentifier,JSON_VALUE(e.Detail,'$.next.Version')) Version,
 JSON_VALUE(e.Detail,'$.next.Status') Status,
 JSON_VALUE(e.Detail,'$.next.UnitId') UnitId,
 TRY_CONVERT(uniqueidentifier,JSON_VALUE(e.Detail,'$.next.RoomId')) RoomId
INTO #SimulationStates FROM dbo.AuditEntries e
WHERE e.EntityType='Asset' AND ISJSON(e.Detail)=1 AND JSON_VALUE(e.Detail,'$.simulation')='university-simulation-v1';
CREATE INDEX IX_SimulationStates ON #SimulationStates(EntityId,CreatedAt DESC);
DECLARE @snapshotError nvarchar(2048)=(SELECT TOP(1) a.Code,it.ExpectedVersion,hist.Version HistoricalVersion,it.ExpectedStatus,hist.Status HistoricalStatus,it.UnitId,hist.UnitId HistoricalUnit,hist.RoomId HistoricalRoom,inv.RoomId,inv.CreatedAt FROM dbo.InventoryItems it JOIN dbo.Inventories inv ON inv.Id=it.InventoryId
 JOIN dbo.Assets a ON a.Id=it.AssetId
 OUTER APPLY(SELECT TOP(1) s.* FROM #SimulationStates s WHERE s.EntityId=a.Id AND s.CreatedAt<=inv.CreatedAt ORDER BY s.CreatedAt DESC) hist
 WHERE a.Note LIKE '[[]SIM-UNI-V1]%' AND it.IsActive=1 AND inv.Status='finalized' AND
 (hist.Version IS NULL OR it.ExpectedVersion<>hist.Version OR it.ExpectedStatus<>hist.Status OR it.UnitId<>hist.UnitId OR (hist.RoomId IS NULL OR hist.RoomId<>inv.RoomId)
 OR it.Result IS NULL OR it.ActualStatus IS NULL OR it.ActualStatus<>hist.Status OR it.ObservedRoomId IS NULL OR it.ObservedRoomId<>inv.RoomId) FOR JSON PATH);
IF @snapshotError IS NOT NULL AND @snapshotError<>N'[]' THROW 51011,@snapshotError,1;
DROP TABLE #SimulationStates;
IF EXISTS(SELECT 1 FROM dbo.InventoryExtras e JOIN dbo.Inventories i ON i.Id=e.InventoryId WHERE i.Status='finalized' AND e.Resolved=0)
 THROW 51011,'Finalized inventory has unresolved extra items.',1;
IF EXISTS(SELECT 1 FROM dbo.Inventories WHERE Status='open' GROUP BY RoomId HAVING COUNT(*)>1)
 THROW 51011,'Overlapping open inventories.',1;
