import { describe, expect, it } from 'vitest';
import {
  buildDisposalDocumentHtml,
  buildInventoryDocumentHtml,
  buildRepairDocumentHtml,
  buildTransferDocumentHtml,
  readVietnameseCurrency,
} from './legal-document';

describe('Đọc số tiền tiếng Việt & Xuất biên bản pháp lý A4', () => {
  it('đọc chuẩn các trường hợp đặc biệt tiếng Việt (mốt, tư, lăm, linh, không trăm)', () => {
    expect(readVietnameseCurrency(0)).toBe('Không đồng chẵn.');
    expect(readVietnameseCurrency(350_000)).toBe('Ba trăm năm mươi nghìn đồng chẵn.');
    expect(readVietnameseCurrency(1_005_000)).toBe('Một triệu không trăm linh năm nghìn đồng chẵn.');
    expect(readVietnameseCurrency(21_015_000)).toBe('Hai mươi mốt triệu không trăm mười lăm nghìn đồng chẵn.');
    expect(readVietnameseCurrency(24_004_000)).toBe('Hai mươi tư triệu không trăm linh bốn nghìn đồng chẵn.');
    expect(readVietnameseCurrency(32_500_000)).toBe('Ba mươi hai triệu năm trăm nghìn đồng chẵn.');
    expect(readVietnameseCurrency(657_488_909_000)).toBe(
      'Sáu trăm năm mươi bảy tỷ bốn trăm tám mươi tám triệu chín trăm linh chín nghìn đồng chẵn.',
    );
  });

  it('sinh đầy đủ 4 mẫu biên bản chuẩn Thông tư 24/2024/TT-BTC và escape ký tự nguy hiểm', () => {
    const transferHtml = buildTransferDocumentHtml(
      {
        id: '11111111-2222-3333-4444-555555555555',
        version: '00000000-0000-0000-0000-000000000000',
        createdAt: '2026-12-05T10:00:00Z',
        updatedAt: '2026-12-05T10:30:00Z',
        assetId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        assetCode: 'TS-001',
        assetName: 'TS-001 · Máy chiếu <script>alert(1)</script>',
        assetCategory: 'Thiết bị giảng dạy',
        assetPrice: 18_500_000,
        assetStatus: 'liquidated', // Đảm bảo lịch sử bàn giao không hiển thị ngược "(Đã thanh lý)"
        fromUnitId: 'K_CNTT',
        fromRoomId: null,
        toUnitId: 'BM_HTTT',
        toRoomId: 'room-1',
        receiver: 'Nguyễn Văn A',
        reason: 'Bố trí phòng thực hành',
        status: 'confirmed',
        creatorId: 'u1',
        creatorName: 'Trần Văn Giao',
        processedBy: 'u2',
        processedByName: 'Nguyễn Văn A',
        processedAt: '2026-12-05T10:30:00Z',
      },
      {
        fromUnitName: 'Khoa CNTT',
        fromRoomName: 'Kho khoa',
        toUnitName: 'Bộ môn HTTT',
        toRoomName: 'P.101',
      },
    );
    expect(transferHtml).toContain('BIÊN BẢN BÀN GIAO, TIẾP NHẬN TÀI SẢN');
    expect(transferHtml).toContain('Mười tám triệu năm trăm nghìn đồng chẵn.');
    expect(transferHtml).not.toContain('(Đã thanh lý)');
    expect(transferHtml).not.toContain('<script>');
    expect(transferHtml).toContain('&lt;script&gt;');

    const repairHtml = buildRepairDocumentHtml(
      {
        id: '22222222-3333-4444-5555-666666666666',
        version: '00000000-0000-0000-0000-000000000000',
        createdAt: '2026-12-05T08:00:00Z',
        updatedAt: '2026-12-05T11:00:00Z',
        unitId: 'BM_HTTT',
        unitName: 'Bộ môn HTTT',
        assetId: 'a1',
        assetCode: 'TS-002',
        assetName: 'TS-002 · Máy trạm Dell',
        assetPrice: 32_000_000,
        roomId: 'r1',
        roomName: 'A-101',
        description: 'Lỗi nguồn PSU',
        creatorId: 'u1',
        creatorName: 'Giảng viên A',
        technicianId: 't1',
        technicianName: 'Kỹ thuật B',
        status: 'waiting',
        cost: 450_000,
        result: 'Đã thay bộ nguồn mới',
        requiresHandover: true,
        sentAt: '2026-12-05T09:00:00Z',
        sentByName: 'Quản lý C',
      },
      'return',
    );
    expect(repairHtml).toContain('BIÊN BẢN NGHIỆM THU VÀ BÀN GIAO LẠI THIẾT BỊ SAU SỬA CHỮA');
    expect(repairHtml).toContain('Bốn trăm năm mươi nghìn đồng chẵn.');
    expect(repairHtml).toContain('NGƯỜI ĐÃ GIAO ĐI SỬA (NHẬN LẠI)');
    expect(repairHtml).toContain('Bên nhận lại — Người đã giao thiết bị đi sửa:');
    expect(repairHtml).toContain('Quản lý C');
    expect(repairHtml).toContain('Chưa xác nhận nhận lại');

    const invHtml = buildInventoryDocumentHtml(
      {
        header: {
          id: '33333333-4444-5555-6666-777777777777',
          version: '00000000-0000-0000-0000-000000000000',
          createdAt: '2026-12-05T08:00:00Z',
          updatedAt: '2026-12-05T12:00:00Z',
          name: 'Kiểm kê cuối năm 2026',
          roomId: 'r1',
          unitId: 'BM_HTTT',
          unitIds: ['BM_HTTT'],
          status: 'finalized',
        },
        creatorName: 'Nhân viên Kiểm kê',
        finalizedByName: 'Quản lý toàn trường',
        items: [
          {
            id: 'i1',
            assetId: 'a1',
            assetCode: 'TS-002',
            price: 32_000_000,
            unitId: 'BM_HTTT',
            name: 'Máy trạm Dell',
            expectedStatus: 'good',
            isActive: true,
            result: 'present',
            actualStatus: 'good',
            observedRoomId: 'r1',
            note: 'Đúng tem nhãn',
            attachments: [],
          },
        ],
        extras: [{ id: 'e1', description: 'Ghế xoay dự phòng', resolved: true, resolution: 'Đã trả về kho' }],
      },
      { unitName: 'Bộ môn HTTT', roomName: 'A-101 · Phòng thực hành' },
    );
    expect(invHtml).toContain('BIÊN BẢN KIỂM KÊ TÀI SẢN VÀ TRANG THIẾT BỊ');
    expect(invHtml).toContain('Ba mươi hai triệu đồng chẵn.');

    const dispHtml = buildDisposalDocumentHtml({
      id: '44444444-5555-6666-7777-888888888888',
      assetCode: 'TS-099',
      assetName: 'Máy in cũ Canon',
      assetCategory: 'Thiết bị văn phòng',
      assetPrice: 7_500_000,
      unitName: 'Bộ môn HTTT',
      reason: 'Hư hỏng nặng không thể phục hồi',
      status: 'completed',
      decisionNumber: 'QĐ-123/ĐH',
      contractNumber: 'HĐ-05',
      inspectionResult: 'Hỏng main và cụm sấy',
      inspectedStatus: 'retired',
      inspectedAt: '2026-12-05T08:00:00Z',
      proceeds: 500_000,
      requestedByName: 'Cán bộ Bộ môn',
      processedByName: 'Quản lý toàn trường',
      createdAt: '2026-12-05T08:00:00Z',
      processedAt: '2026-12-05T10:00:00Z',
    });
    expect(dispHtml).toContain('BIÊN BẢN THANH LÝ TÀI SẢN CÔNG');
    expect(dispHtml).toContain('HỘI ĐỒNG THANH LÝ TÀI SẢN');
    expect(dispHtml).toContain('Bảy triệu năm trăm nghìn đồng chẵn.');
    expect(dispHtml).toContain('Năm trăm nghìn đồng chẵn.');

    const pendingDispHtml = buildDisposalDocumentHtml({
      id: '55555555-6666-7777-8888-999999999999',
      assetCode: 'TS-100',
      assetName: 'Máy chiếu cũ',
      assetPrice: 12_000_000,
      unitName: 'Bộ môn HTTT',
      reason: 'Hết khấu hao',
      status: 'pending',
      decisionNumber: '',
      contractNumber: null,
      inspectionResult: 'Hỏng bóng đèn',
      inspectedStatus: 'retired',
      inspectedAt: '2026-12-05T08:00:00Z',
      proceeds: 0,
      requestedByName: 'Cán bộ Bộ môn',
      processedByName: null,
      createdAt: '2026-12-05T08:00:00Z',
      processedAt: null,
    });
    expect(pendingDispHtml).toContain('chưa ghi giảm sổ sách cho đến khi có Quyết định phê duyệt');
  });
});
