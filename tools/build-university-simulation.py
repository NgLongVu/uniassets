"""Build a deterministic, explicitly simulated university dataset; never connects to a DB."""
import argparse, json, re, uuid
from collections import defaultdict, Counter
from datetime import datetime, timedelta, timezone, date
from decimal import Decimal
from pathlib import Path

DATASET='university-simulation-v1'
NS=uuid.UUID('b3f84925-4854-5bed-9271-ec56a33c589f')
def uid(key): return str(uuid.uuid5(NS, DATASET+':'+str(key)))
def lit(value):
    if value is None:return 'NULL'
    if isinstance(value,bool):return '1' if value else '0'
    if isinstance(value,(int,Decimal)):return str(value)
    if isinstance(value,(datetime,date)):value=value.isoformat()
    return "N'"+str(value).replace("'","''")+"'"
def compact(value):return json.dumps(value,ensure_ascii=False,separators=(',',':'),default=lambda v:v.isoformat() if isinstance(v,(datetime,date)) else str(v))
def emit_insert(out,table,columns,rows):
    for start in range(0,len(rows),400):
        out.append('INSERT dbo.'+table+'('+','.join(columns)+') VALUES\n'+',\n'.join('('+','.join(lit(v) for v in row)+')' for row in rows[start:start+400])+';')
def classify(name,category):
    text=(name+' '+category).casefold();category_key=category.casefold()
    if category_key=='đất':return 'land','Đất','P_QUANTRI',0
    if category_key=='nhà' or 'công trình' in category_key or 'kiến trúc' in category_key:return 'building','Nhà / công trình','P_QUANTRI',0
    if 'phần mềm' in category_key or 'vô hình' in category_key:return 'software','Phần mềm','P_CNTT',35000000
    if 'ô tô' in category_key or 'vân tải' in category_key or 'vận tải' in category_key or category_key=='phương tiện':return 'vehicle','Phương tiện','P_QUANTRI',650000000
    if re.search(r'bàn mổ|giường bệnh|tủ an toàn sinh học|tủ cấy|tủ sấy|tủ ấm|tủ hút',text):return 'equipment','Thiết bị thí nghiệm',None,22000000
    rules=[(r'pc\b|máy tính|laptop|thinkpad|optiplex|macbook|cpu|server','Máy tính',18000000),
      (r'bàn\b|ghế|tủ\b|giường|kệ\b','Nội thất',2600000),
      (r'máy chiếu|projector|panasonic pt','Máy chiếu',14500000),
      (r'switch|router|wifi|wi-fi|mạng|camera|vantech|cisco','Thiết bị mạng',6500000),
      (r'điều hòa|điều hoà|máy lạnh|daikin','Điều hòa',12500000),
      (r'máy in|photocopy|printer|scan|laserjet','Thiết bị văn phòng',7000000),
      (r'micro|âm thanh|loa\b|ampli','Âm thanh',4500000),
      (r'màn hình|monitor|lcd|tivi|ti vi','Màn hình',5000000)]
    for pattern,cat,price in rules:
        if re.search(pattern,text):return ('furniture' if cat=='Nội thất' else 'equipment'),cat,None,price
    return 'equipment','Thiết bị thí nghiệm',None,22000000

def build(data):
    assets=sorted([dict(a,Id=str(uuid.UUID(a['Id']))) for a in data['assets']],key=lambda x:x['Code']); assert len(assets)>=100,'Need at least 100 assets for a meaningful campus scenario'
    now=datetime.fromisoformat(data['asOfUtc'].replace('Z','+00:00')).astimezone(timezone.utc).replace(microsecond=0)
    start=now.replace(year=now.year-2,day=min(now.day,28))
    users={x['RoleCode']:x['Id'] for x in data['users']}
    for r in ['admin','manager','faculty','department','lecturer','inventory','technician']:assert r in users,'Missing role '+r
    admin=users['admin'];tech=users['technician'];version=lambda key:uid('version:'+str(key))
    unit_specs=[('K_CNTT','Khoa Công nghệ thông tin','faculty','TRUONG'),('K_KYTHUAT','Khoa Kỹ thuật','faculty','TRUONG'),('K_NONGNGHIEP','Khoa Nông nghiệp','faculty','TRUONG'),('K_YDUOC','Khoa Y Dược','faculty','TRUONG'),('K_KINHTE','Khoa Kinh tế','faculty','TRUONG'),
      ('BM_HTTT','Bộ môn Hệ thống thông tin','department','K_CNTT'),('BM_CNPM','Bộ môn Công nghệ phần mềm','department','K_CNTT'),('BM_MMT','Bộ môn Mạng máy tính','department','K_CNTT'),
      ('BM_COKHI','Bộ môn Cơ khí','department','K_KYTHUAT'),('BM_DIEN','Bộ môn Điện - Điện tử','department','K_KYTHUAT'),('BM_XAYDUNG','Bộ môn Xây dựng','department','K_KYTHUAT'),
      ('BM_TRONGTROT','Bộ môn Trồng trọt','department','K_NONGNGHIEP'),('BM_CHANNUOI','Bộ môn Chăn nuôi','department','K_NONGNGHIEP'),('BM_LAMNGHIEP','Bộ môn Lâm nghiệp','department','K_NONGNGHIEP'),
      ('BM_YHOC','Bộ môn Y học cơ sở','department','K_YDUOC'),('BM_DUOC','Bộ môn Dược học','department','K_YDUOC'),('BM_DIEUDUONG','Bộ môn Điều dưỡng','department','K_YDUOC'),
      ('BM_KETOAN','Bộ môn Kế toán','department','K_KINHTE'),('BM_QUANTRI','Bộ môn Quản trị kinh doanh','department','K_KINHTE'),('BM_TAICHINH','Bộ môn Tài chính','department','K_KINHTE'),
      ('P_QUANTRI','Phòng Quản trị cơ sở vật chất','department','TRUONG'),('P_CNTT','Phòng Công nghệ thông tin','department','TRUONG'),('P_DAOTAO','Phòng Đào tạo','department','TRUONG'),('T_THIETBI','Tổ thiết bị','group','P_QUANTRI')]
    depts=[x[0] for x in unit_specs if x[2]=='department' and x[3].startswith('K_')]
    parent={x[0]:x[3] for x in unit_specs};unit_name={x[0]:x[1] for x in unit_specs}
    buildings=[]
    for code,name,unit in [('A','Khối Công nghệ thông tin','K_CNTT'),('B','Khối Kỹ thuật','K_KYTHUAT'),('C','Khối Nông nghiệp','K_NONGNGHIEP'),('D','Khối Y Dược','K_YDUOC'),('E','Khối Kinh tế - Hành chính','K_KINHTE'),('F','Khu kho và kỹ thuật','P_QUANTRI')]:
        buildings.append(dict(id=uid('building:'+code),code=code,name=name,unit=unit))
    staff=[];staff_by_unit={}
    for i,u in enumerate(depts+['P_QUANTRI','P_CNTT','P_DAOTAO','T_THIETBI']):
        for j in range(2 if i<18 else 1):
            code=f'NS-{len(staff)+1:03}';names=['Nguyễn Minh Anh','Trần Hoàng Nam','Lê Thu Hà','Phạm Quốc Huy','Hoàng Thanh Bình','Vũ Ngọc Lan','Đặng Đức Thành','Đỗ Phương Thảo','Bùi Gia Bảo','Ngô Khánh Linh']
            staff.append(dict(id=uid('staff:'+code),code=code,name=['Nguyễn','Trần','Lê','Phạm','Hoàng','Vũ'][len(staff)//10]+' '+names[len(staff)%10].split(' ',1)[1],unit=u,title='Phụ trách thiết bị' if j==0 else 'Kỹ thuật chuyên môn',user=None))
            staff_by_unit.setdefault(u,staff[-1]['id'])
    role_units={'admin':'P_QUANTRI','manager':'P_QUANTRI','faculty':'BM_HTTT','department':'BM_HTTT','lecturer':'BM_HTTT','inventory':'P_QUANTRI','technician':'P_CNTT'}
    for role,user in users.items():
        if role not in role_units:continue
        code=f'NS-{len(staff)+1:03}';staff.append(dict(id=uid('staff:'+code),code=code,name=['Nguyễn','Trần','Lê','Phạm','Hoàng','Vũ'][len(staff)//10]+' '+names[len(staff)%10].split(' ',1)[1],unit=role_units[role],title={'admin':'Quản trị hệ thống','manager':'Quản lý tài sản','faculty':'Trưởng khoa','department':'Cán bộ bộ môn','lecturer':'Giảng viên','inventory':'Cán bộ kiểm kê','technician':'Kỹ thuật viên'}[role],user=user))
    rooms=[];rooms_by_unit=defaultdict(list)
    def add_room(u,kind):
        faculty=parent.get(u,'');letter={'K_CNTT':'A','K_KYTHUAT':'B','K_NONGNGHIEP':'C','K_YDUOC':'D','K_KINHTE':'E'}.get(faculty,'F' if kind in ['warehouse','technical'] else 'E')
        number=101+sum(r['building']==letter for r in rooms);code=f'{letter}-{number}'
        capacity={'computer_lab':120,'laboratory':140,'classroom':160,'office':100,'warehouse':600,'technical':180}[kind]
        room=dict(id=uid('room:'+code),code=code,name={'computer_lab':'Phòng máy','laboratory':'Phòng thí nghiệm','classroom':'Phòng học','office':'Văn phòng','warehouse':'Kho thiết bị','technical':'Phòng kỹ thuật'}[kind]+' '+code,unit=u,kind=kind,capacity=capacity,building=letter,staff=staff_by_unit[u],occupancy=0)
        rooms.append(room);rooms_by_unit[u].append(room);return room
    for u in depts:
        for kind in ['office','computer_lab' if parent[u] in ['K_CNTT','K_KINHTE'] else 'laboratory','classroom','laboratory' if parent[u] in ['K_YDUOC','K_NONGNGHIEP','K_KYTHUAT'] else 'computer_lab']:add_room(u,kind)
    for u,kind in [('P_QUANTRI','warehouse'),('T_THIETBI','warehouse'),('P_CNTT','technical'),('P_DAOTAO','office'),('P_QUANTRI','office'),('P_CNTT','office')]:add_room(u,kind)
    # 15 departments x 4 + 6 service rooms = 66, plus 12 specialised spaces = 78.
    for i in range(78-len(rooms)):add_room(depts[i%len(depts)],'warehouse' if i%4==0 else 'laboratory')
    events=[];profiles=[];asset_states={};initials={};transfers=[];tickets=[];audits=[]
    def audit(kind,id,action,detail,when,actor=admin):audits.append([uid('audit:'+str(len(audits))+':'+id),actor,kind,id,action,compact(detail),when])
    def event(a,when,action,room=None,status=None,unit=None):
        prev=asset_states[a['Id']].copy();state=prev.copy()
        if room is not None:state['RoomId']=room['id'];state['UnitId']=room['unit']
        if status is not None:state['Status']=status
        if unit is not None:state['UnitId']=unit
        state['Version']=version(a['Id']+':'+str(len(events)));state['UpdatedAt']=when
        asset_states[a['Id']]=state;events.append(dict(assetId=a['Id'],when=when,state=state.copy()))
        audit('Asset',a['Id'],action,{'simulation':DATASET,'previous':prev,'next':state},when)
        return state
    allocations=Counter()
    for i,a in enumerate(assets):
        kind,category,fixed,base=classify(a['Name'],a['Category'])
        text=a['Name'].casefold()
        if fixed:u=fixed
        elif category=='Máy tính':u=['BM_HTTT','BM_CNPM','BM_MMT','BM_KETOAN','BM_QUANTRI','BM_TAICHINH'][allocations[category]%6]
        elif category=='Thiết bị mạng':u=['BM_MMT','P_CNTT'][allocations[category]%2]
        elif category=='Thiết bị thí nghiệm':
            pool=['BM_YHOC','BM_DUOC','BM_DIEUDUONG'] if re.search('y khoa|mổ|mổ|nhãn|siêu âm|nha khoa|bệnh|huyết|xét nghiệm',text) else ['BM_TRONGTROT','BM_CHANNUOI','BM_LAMNGHIEP'] if re.search('thú y|đất|nông|hạt|cây|quang hợp|giống|suunto',text) else ['BM_COKHI','BM_DIEN','BM_XAYDUNG','BM_TRONGTROT','BM_CHANNUOI','BM_LAMNGHIEP','BM_YHOC','BM_DUOC','BM_DIEUDUONG']
            u=pool[allocations[category]%len(pool)]
        else:u=depts[allocations[category]%len(depts)]
        allocations[category]+=1
        bought=date(now.year-6+(i%6),1+(i*7)%12,1+(i*3)%25)
        if bought>now.date()-timedelta(days=70):bought=now.date()-timedelta(days=90+i%30)
        warranty=bought.replace(year=bought.year+(3 if category in ['Máy tính','Điều hòa'] else 2)) if kind=='equipment' else None
        price=int(Decimal(base)*(Decimal(85+i%31)/100)) if base else (1500000000+i*7000000 if kind=='building' else 5000000000+i*9000000)
        # Simulated valuation, never a claim that unverified source units are accounting VND.
        created=datetime.combine(bought,datetime.min.time(),timezone.utc)+timedelta(hours=8)
        state=dict(UnitId=u,RoomId=None,Status='good',Version=version(a['Id']+':profile'),UpdatedAt=created.isoformat())
        asset_states[a['Id']]=state;events.append(dict(assetId=a['Id'],when=created,state=state.copy()))
        initial=max(start+timedelta(days=2+i%20),created+timedelta(days=7))
        a=dict(a);a.update(Kind=kind,Category=category,Price=price,Bought=bought,Warranty=warranty,CreatedAt=created,profileUnit=u)
        profiles.append(a);initials[a['Id']]=initial
        audit('Asset',a['Id'],'simulation_profile',{'simulation':DATASET,'sourceRetainedInImportAudit':True,'valuation':'simulated VND','classification':kind,'category':category,'unit':u,'bought':str(bought),'price':price,'next':state.copy()},created)
        if kind in ['equipment','furniture'] and i%23!=0:
            candidates=rooms_by_unit[u];preferred=[r for r in candidates if r['kind']==('computer_lab' if category=='Máy tính' else 'laboratory' if category=='Thiết bị thí nghiệm' else 'classroom' if category in ['Máy chiếu','Âm thanh'] else 'office')]
            if i%11==0:preferred=[r for r in candidates if r['kind']=='warehouse'] or candidates
            r=min(preferred or candidates,key=lambda r:r['occupancy']/r['capacity'])
            if r['occupancy']>=r['capacity']:r=min(candidates,key=lambda r:r['occupancy'])
            r['occupancy']+=1;tid=uid('initial-transfer:'+a['Id']);transfers.append(dict(id=tid,asset=a['Id'],fromUnit=u,fromRoom=None,toUnit=u,toRoom=r['id'],status='confirmed',created=initial,processed=initial+timedelta(hours=2),reason='Tiếp nhận và bố trí theo sổ đầu kỳ',receiver=staff_by_unit[u]))
            event(a,initial+timedelta(hours=2),'transfer',r)
    room_by_id={r['id']:r for r in rooms};profile_by_id={a['Id']:a for a in profiles}
    move_assets=[a for a in profiles if asset_states[a['Id']]['RoomId'] is not None][:360]
    for i,a in enumerate(move_assets):
        s=asset_states[a['Id']];current=room_by_id[s['RoomId']];candidates=[r for r in rooms_by_unit[s['UnitId']] if r['id']!=current['id'] and r['occupancy']<r['capacity']]
        if not candidates:continue
        target=min(candidates,key=lambda r:r['occupancy']/r['capacity']);status='confirmed' if i<300 else 'pending' if i<340 else 'cancelled'
        created=now-timedelta(days=35+i%180) if status!='pending' else now-timedelta(days=1+i%12)
        created=max(created,initials[a['Id']]+timedelta(days=10))
        tid=uid('move:'+a['Id']);processed=created+timedelta(hours=3) if status!='pending' else None
        transfers.append(dict(id=tid,asset=a['Id'],fromUnit=s['UnitId'],fromRoom=s['RoomId'],toUnit=target['unit'],toRoom=target['id'],status=status,created=created,processed=processed,reason='Luân chuyển thiết bị theo nhu cầu giảng dạy' if status!='cancelled' else 'Hủy do điều chỉnh kế hoạch sử dụng phòng',receiver=target['staff']))
        if status=='confirmed':current['occupancy']-=1;target['occupancy']+=1;event(a,processed,'transfer',target)
    movers={a['Id'] for a in move_assets}
    repair_assets=[a for a in profiles if a['Kind']=='equipment' and asset_states[a['Id']]['RoomId'] is not None and a['Id'] not in movers][:132]
    wanted=['done']*40+['rejected']*10+['new']*20+['received']*18+['progress']*24+['waiting']*20
    for i,a in enumerate(repair_assets):
        s=asset_states[a['Id']];state=wanted[i];created=max(initials[a['Id']]+timedelta(days=30),now-timedelta(days=280-i if i<50 else 45+i%15))
        creator=users['lecturer'] if s['UnitId']=='BM_HTTT' and i%2==0 else admin
        tid=uid('ticket:'+a['Id']);cost=0 if state in ['new','rejected'] else [180000,350000,650000,1200000,2400000][i%5]
        result='' if state=='new' else 'Đang kiểm tra nguồn và linh kiện.' if state in ['received','progress'] else 'Đã thay linh kiện và chạy thử, chờ nghiệm thu.' if state=='waiting' else 'Nghiệm thu thiết bị hoạt động bình thường.' if state=='done' else 'Yêu cầu trùng, đề nghị kiểm tra lại trước khi sửa.'
        transitions=[('new',created)]
        if state=='rejected':transitions.append(('rejected',created+timedelta(days=1)))
        elif state!='new':
            transitions.append(('received',created+timedelta(days=1)))
            if state!='received':transitions.append(('progress',created+timedelta(days=2)))
            if state in ['waiting','done']:transitions.append(('waiting',created+timedelta(days=4)))
            if state=='done':transitions.append(('done',created+timedelta(days=5)))
        for st,when in transitions:event(a,when,'repair_'+st,status='good' if st=='done' else 'broken' if st in ['new','rejected'] else 'repair')
        tickets.append([tid,version(tid),created,transitions[-1][1],s['UnitId'],a['Id'],s['RoomId'],'Thiết bị không ổn định; kiểm tra '+a['Name'][:160],creator,None if state in ['new','rejected'] else tech,state,cost,result])
        for st,when in transitions:audit('Ticket',tid,st,{'simulation':DATASET,'assetId':a['Id'],'status':st,'technicianId':None if st in ['new','rejected'] else tech,'cost':cost},when,tech if st in ['progress','waiting'] else admin)
    repaired={a['Id'] for a in repair_assets}
    for i,a in enumerate(profiles):
        if a['Id'] in repaired or a['Id'] in movers or a['Kind'] not in ['equipment','furniture']:continue
        if i%37==0:event(a,now-timedelta(days=20),'condition_review',status='retired')
        elif i%41==0:event(a,now-timedelta(days=15),'condition_review',status='broken')
    event_by_asset=defaultdict(list)
    for e in events:event_by_asset[e['assetId']].append(e)
    for es in event_by_asset.values():es.sort(key=lambda e:e['when'])
    def at(aid,when):
        es=[e for e in event_by_asset[aid] if e['when']<=when]
        return es[-1]['state'] if es else None
    inventories=[];items=[];extras=[];attachments=[]
    viable=[r for r in rooms if r['occupancy']>0]
    assert len(viable)>=24,'Not enough occupied rooms for 24 inventories'
    for i in range(24):
        finalized=i<20;when=(now-timedelta(days=(24-i)*28)) if finalized else now-timedelta(days=4-i%4)
        room=viable[i%len(viable)];inv=uid('inventory:'+room['id']+':'+str(i));snap=[]
        for a in profiles:
            s=at(a['Id'],when)
            if s and s['RoomId']==room['id'] and s['UnitId']==room['unit']:snap.append((a,s))
        if not snap:when=now-timedelta(days=8 if finalized else 1);snap=[(a,at(a['Id'],when)) for a in profiles if at(a['Id'],when) and at(a['Id'],when)['RoomId']==room['id']]
        assert snap,'Empty inventory scenario'
        inventories.append([inv,version(inv),when,when+timedelta(minutes=1),compact([room['unit']]),'Kiểm kê '+room['code']+' - '+when.strftime('%m/%Y'),room['id'],room['unit'],'finalized' if finalized else 'open',users['inventory'] if room['unit'] in ['BM_HTTT','BM_CNPM','BM_MMT'] else admin,users['manager'] if finalized else None,when+timedelta(minutes=1) if finalized else None])
        for j,(a,s) in enumerate(snap):
            item=uid('inventory-item:'+inv+':'+a['Id']);result='broken' if s['Status']=='broken' else 'present';actual=s['Status'];observed=room['id'];note='Đối chiếu mã, vị trí và tình trạng tại thời điểm kiểm kê.'
            if not finalized and j%7==0:result='missing';actual=None;observed=None;note='Chưa tìm thấy, cần xác minh người sử dụng.'
            elif not finalized and j%7==1:result=None;actual=None;observed=None;note='Chưa kiểm tra, tiếp tục ở lượt sau.'
            elif not finalized and j%7==2:result='broken';actual='broken';note='Chênh lệch tình trạng, cần đối chiếu hồ sơ.'
            items.append([item,inv,a['Id'],s['UnitId'],a['Name'][:200],s['Status'],s['Version'],True,result,actual,observed,note])
            if j==0:attachments.append([uid('attachment:'+item),item,'image/png',when])
        if i%4==0 or not finalized:
            extra=uid('extra:'+inv);resolved=finalized or i%2==0;extras.append([extra,inv,'Thiết bị mượn từ phòng khác, cần đối chiếu đơn vị quản lý.',resolved,'Đã xác nhận và trả về phòng phụ trách.' if resolved else '',when])
        audit('Inventory',inv,'finalize' if finalized else 'create',{'simulation':DATASET,'roomId':room['id'],'snapshotAt':when.isoformat(),'items':len(snap)},when+timedelta(minutes=1))
    # Produce guarded, atomic SQL; retain source-import audit verbatim.
    out=['SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON; SET CONCAT_NULL_YIELDS_NULL ON; SET NUMERIC_ROUNDABORT OFF; SET XACT_ABORT ON;',
     "IF DB_NAME()<>N'UniAssets' AND NOT(DB_NAME() LIKE N'uniassets_test[_]%' AND LEN(DB_NAME())=47) THROW 51010,'Only local or isolated test DB.',1;",
     "IF DB_NAME()=N'UniAssets' AND CONVERT(int,SERVERPROPERTY('IsLocalDB'))<>1 THROW 51010,'LocalDB required.',1;",
     "BEGIN TRANSACTION; DECLARE @lock int; EXEC @lock=sys.sp_getapplock @Resource=N'UniAssets:operations',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=15000; IF @lock<0 THROW 51010,'Lock unavailable.',1;",
     "IF EXISTS(SELECT 1 FROM dbo.AuditEntries WHERE EntityType='Maintenance' AND EntityId='university-simulation-v1' AND Action='complete_simulation') BEGIN COMMIT; RETURN; END;",
     'CREATE TABLE #Target(Id uniqueidentifier PRIMARY KEY,Version uniqueidentifier);']
    out.append('CREATE TABLE #OldRooms(Id uniqueidentifier PRIMARY KEY);')
    for rid in data.get('replaceRoomIds',[]):out.append('INSERT #OldRooms VALUES('+lit(rid)+');')
    for chunk in range(0,len(assets),400):out.append('INSERT #Target VALUES '+','.join('('+lit(a['Id'])+','+lit(a['Version'])+')' for a in assets[chunk:chunk+400])+';')
    out+= [f"IF (SELECT COUNT(*) FROM dbo.Assets a JOIN #Target t ON t.Id=a.Id AND t.Version=a.Version)<>{len(assets)} THROW 51010,'Assets changed since snapshot; rebuild scenario.',1;",
      'CREATE TABLE #OldInv(Id uniqueidentifier PRIMARY KEY); INSERT #OldInv SELECT DISTINCT InventoryId FROM dbo.InventoryItems WHERE AssetId IN(SELECT Id FROM #Target);',
      "IF EXISTS(SELECT 1 FROM dbo.InventoryItems WHERE InventoryId IN(SELECT Id FROM #OldInv) AND AssetId NOT IN(SELECT Id FROM #Target)) THROW 51010,'Inventory contains unrelated assets.',1;",
      "DECLARE @image varbinary(max)=(SELECT TOP(1) Content FROM dbo.InventoryAttachments WHERE ItemId IN(SELECT Id FROM dbo.InventoryItems WHERE InventoryId IN(SELECT Id FROM #OldInv)) ORDER BY CreatedAt); IF @image IS NULL SET @image=0x89504E470D0A1A0A0000000D4948445200000001000000010804000000B51C0C020000000B4944415478DA63FCFF1F0003030200EFA2A75B0000000049454E44AE426082;",
      'DELETE dbo.InventoryAttachments WHERE ItemId IN(SELECT Id FROM dbo.InventoryItems WHERE InventoryId IN(SELECT Id FROM #OldInv)); DELETE dbo.InventoryExtras WHERE InventoryId IN(SELECT Id FROM #OldInv); DELETE dbo.InventoryItems WHERE InventoryId IN(SELECT Id FROM #OldInv); DELETE dbo.Inventories WHERE Id IN(SELECT Id FROM #OldInv);',
      'DELETE dbo.RepairTickets WHERE AssetId IN(SELECT Id FROM #Target) OR RoomId IN(SELECT Id FROM #OldRooms); DELETE dbo.Transfers WHERE AssetId IN(SELECT Id FROM #Target);',
      "DELETE dbo.AuditEntries WHERE EntityType='Asset' AND TRY_CONVERT(uniqueidentifier,EntityId) IN(SELECT Id FROM #Target) AND Action<>'import_source_unverified';",
      "UPDATE a SET RoomId=NULL FROM dbo.Assets a JOIN #Target t ON t.Id=a.Id;",
      'CREATE TABLE #Profiles(Id uniqueidentifier PRIMARY KEY,Kind nvarchar(30),Category nvarchar(100),UnitId nvarchar(80),Price decimal(18,2),Bought date,Warranty date,CreatedAt datetimeoffset,Version uniqueidentifier,Status nvarchar(20),RoomId uniqueidentifier,UpdatedAt datetimeoffset,Note nvarchar(2000));']
    for code,name,typ,par in unit_specs:
        out.append(f"IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE Id={lit(code)}) INSERT dbo.Units(Id,Name,Type,ParentId,Version) VALUES({lit(code)},{lit(name)},{lit(typ)},{lit(par)},NEWID());")
    for code,name,typ,par in unit_specs:
        out.append(f"UPDATE dbo.Units SET Name={lit(name)},Type={lit(typ)},ParentId={lit(par)},Version=NEWID() WHERE Id={lit(code)};")
    emit_insert(out,'Buildings',['Id','Version','CreatedAt','UpdatedAt','Code','Name','UnitId','Address'],[[b['id'],version(b['id']),start,start,b['code'],b['name'],b['unit'],'Khuôn viên trường - khu '+b['code']] for b in buildings])
    emit_insert(out,'StaffMembers',['Id','Version','CreatedAt','UpdatedAt','Code','FullName','UnitId','JobTitle','UserId'],[[s['id'],version(s['id']),start,start,s['code'],s['name'],s['unit'],s['title'],s['user']] for s in staff])
    emit_insert(out,'Rooms',['Id','Version','CreatedAt','UpdatedAt','Code','Name','UnitId','BuildingId','ResponsibleStaffId','Kind','Capacity'],[[r['id'],version(r['id']),start,start,r['code'],r['name'],r['unit'],uid('building:'+r['building']),r['staff'],r['kind'],r['capacity']] for r in rooms])
    profile_rows=[]
    for a in profiles:
        s=asset_states[a['Id']];note='[SIM-UNI-V1] Hồ sơ vận hành mô phỏng; đơn vị, vị trí, ngày mua, bảo hành và giá VND được dựng để kiểm thử. Không phải xác nhận kế toán/hiện trạng thực tế. Căn cứ nguồn gốc giữ trong lịch sử nhập. '+('Nguyên giá mô phỏng cho đất/công trình, không suy diễn từ giá trị nguồn.' if a['Kind'] in ['land','building'] else '')
        profile_rows.append([a['Id'],a['Kind'],a['Category'],s['UnitId'],a['Price'],a['Bought'],a['Warranty'],a['CreatedAt'],s['Version'],s['Status'],s['RoomId'],s['UpdatedAt'],note])
    for chunk in range(0,len(profile_rows),400):out.append('INSERT #Profiles VALUES '+','.join('('+','.join(lit(v) for v in row)+')' for row in profile_rows[chunk:chunk+400])+';')
    out.append('UPDATE a SET Kind=p.Kind,Category=p.Category,UnitId=p.UnitId,Price=p.Price,Bought=p.Bought,Warranty=p.Warranty,CreatedAt=p.CreatedAt,Version=p.Version,Status=p.Status,RoomId=p.RoomId,UpdatedAt=p.UpdatedAt,Note=p.Note FROM dbo.Assets a JOIN #Profiles p ON p.Id=a.Id;')
    emit_insert(out,'Transfers',['Id','Version','CreatedAt','UpdatedAt','AssetId','FromUnitId','FromRoomId','ToUnitId','ToRoomId','Receiver','Reason','Status','CreatorId','ProcessedBy','ProcessedAt'],[[t['id'],version(t['id']),t['created'],t['processed'] or t['created'],t['asset'],t['fromUnit'],t['fromRoom'],t['toUnit'],t['toRoom'],next(s['name'] for s in staff if s['id']==t['receiver']),t['reason'],t['status'],admin,admin if t['processed'] else None,t['processed']] for t in transfers])
    for t in transfers:audit('Transfer',t['id'],t['status'],{'simulation':DATASET,'assetId':t['asset'],'fromUnitId':t['fromUnit'],'fromRoomId':t['fromRoom'],'toUnitId':t['toUnit'],'toRoomId':t['toRoom'],'status':t['status']},t['processed'] or t['created'])
    emit_insert(out,'RepairTickets',['Id','Version','CreatedAt','UpdatedAt','UnitId','AssetId','RoomId','Description','CreatorId','TechnicianId','Status','Cost','Result'],tickets)
    emit_insert(out,'Inventories',['Id','Version','CreatedAt','UpdatedAt','UnitIds','Name','RoomId','UnitId','Status','CreatorId','FinalizedBy','FinalizedAt'],inventories)
    emit_insert(out,'InventoryItems',['Id','InventoryId','AssetId','UnitId','Name','ExpectedStatus','ExpectedVersion','IsActive','Result','ActualStatus','ObservedRoomId','Note'],items)
    emit_insert(out,'InventoryExtras',['Id','InventoryId','Description','Resolved','Resolution','CreatedAt'],extras)
    for a in attachments:out.append('INSERT dbo.InventoryAttachments(Id,ItemId,ContentType,Content,CreatedAt) VALUES('+','.join(lit(x) for x in a[:3])+',@image,'+lit(a[3])+');')
    emit_insert(out,'AuditEntries',['Id','ActorId','EntityType','EntityId','Action','Detail','CreatedAt'],audits)
    for faculty in ['K_CNTT','K_KYTHUAT','K_NONGNGHIEP','K_YDUOC','K_KINHTE']:
        out.append(f"IF NOT EXISTS(SELECT 1 FROM dbo.RoleGrants WHERE UserId={lit(tech)} AND RoleCode='technician' AND UnitId={lit(faculty)}) INSERT dbo.RoleGrants(Id,UserId,RoleCode,UnitId,Scope) VALUES(NEWID(),{lit(tech)},'technician',{lit(faculty)},'Subtree');")
    out.append(f"IF NOT EXISTS(SELECT 1 FROM dbo.RoleGrants WHERE UserId={lit(tech)} AND RoleCode='technician' AND UnitId='P_CNTT') INSERT dbo.RoleGrants(Id,UserId,RoleCode,UnitId,Scope) VALUES(NEWID(),{lit(tech)},'technician','P_CNTT','Self');")
    out.append("DELETE r FROM dbo.Rooms r WHERE r.Id IN(SELECT Id FROM #OldRooms) AND NOT EXISTS(SELECT 1 FROM dbo.Assets WHERE RoomId=r.Id) AND NOT EXISTS(SELECT 1 FROM dbo.Transfers WHERE FromRoomId=r.Id OR ToRoomId=r.Id) AND NOT EXISTS(SELECT 1 FROM dbo.InventoryItems WHERE ObservedRoomId=r.Id) AND NOT EXISTS(SELECT 1 FROM dbo.RepairTickets WHERE RoomId=r.Id) AND NOT EXISTS(SELECT 1 FROM dbo.Inventories WHERE RoomId=r.Id);")
    out.append("INSERT dbo.AuditEntries(Id,ActorId,EntityType,EntityId,Action,Detail,CreatedAt) VALUES(NEWID(),"+lit(admin)+",'Maintenance','university-simulation-v1','complete_simulation',"+lit(compact({'assets':len(profiles),'buildings':len(buildings),'rooms':len(rooms),'staff':len(staff),'transfers':len(transfers),'repairs':len(tickets),'inventories':len(inventories),'simulation':True,'asOf':now.isoformat()}))+','+lit(now)+');')
    out.append(Path(__file__).with_name('sql').joinpath('verify-university-simulation.sql').read_text(encoding='utf-8'))
    out.append('COMMIT;')
    summary=dict(assets=len(profiles),buildings=len(buildings),rooms=len(rooms),staff=len(staff),transfers=len(transfers),repairs=len(tickets),inventories=len(inventories),inventoryItems=len(items),assetCategories=dict(Counter(a['Category'] for a in profiles)),status=dict(Counter(s['Status'] for s in asset_states.values())),maxOccupancy=max(r['occupancy'] for r in rooms))
    return '\n'.join(out),summary

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--input',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
    data=json.loads(Path(args.input).read_text(encoding='utf-8-sig'));sql,summary=build(data);Path(args.output).write_text(sql,encoding='utf-8');Path(args.output+'.summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(summary,ensure_ascii=False))
