import { InventoryDetail, statusLabel, Ticket, ticketNumber, Transfer } from '../features/operations/operations.api';
import { WorkflowReview, reviewLabel } from '../features/operations/workflow-review';

export interface DisposalDocumentData {
  review?: WorkflowReview | null;
  id: string;
  assetCode: string;
  assetName: string;
  assetCategory?: string | null;
  assetPrice?: number;
  unitName: string;
  reason: string;
  status: string;
  decisionNumber: string;
  contractNumber: string | null;
  inspectionResult: string | null;
  inspectedStatus: string | null;
  inspectedAt: string | null;
  proceeds: number;
  requestedByName: string;
  processedByName: string | null;
  createdAt: string;
  processedAt: string | null;
}

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'] as const;
const SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'] as const;

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatVnd(amount: number | null | undefined): string {
  const safe = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  return new Intl.NumberFormat('vi-VN').format(safe) + ' đồng';
}

export function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDocDateLine(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `ngày ${pad(valid.getDate())} tháng ${pad(valid.getMonth() + 1)} năm ${valid.getFullYear()}`;
}

function readTriple(num: number, isHighestGroup: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;
  const parts: string[] = [];

  if (hundreds > 0) {
    parts.push(`${DIGITS[hundreds]} trăm`);
  } else if (!isHighestGroup && (tens > 0 || ones > 0)) {
    parts.push('không trăm');
  }

  if (tens === 0) {
    if (ones > 0 && (!isHighestGroup || hundreds > 0)) {
      parts.push('linh');
    }
  } else if (tens === 1) {
    parts.push('mười');
  } else {
    parts.push(`${DIGITS[tens]} mươi`);
  }

  if (ones > 0) {
    if (ones === 1 && tens >= 2) {
      parts.push('mốt');
    } else if (ones === 4 && tens >= 2) {
      parts.push('tư');
    } else if (ones === 5 && tens >= 1) {
      parts.push('lăm');
    } else {
      parts.push(DIGITS[ones]);
    }
  }

  return parts.join(' ');
}

/**
 * Đọc số tiền VND thành chữ tiếng Việt chuẩn chứng từ kế toán (Thông tư 24/2024/TT-BTC).
 */
export function readVietnameseCurrency(amount: number | null | undefined): string {
  const raw = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  if (raw === 0) return 'Không đồng chẵn.';
  const negative = raw < 0;
  let remaining = Math.abs(raw);
  const groups: number[] = [];
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const segments: string[] = [];
  const highestIdx = groups.length - 1;
  for (let idx = highestIdx; idx >= 0; idx--) {
    const grp = groups[idx];
    if (grp === 0) continue;
    const text = readTriple(grp, idx === highestIdx);
    const scale = SCALES[idx] ?? '';
    segments.push(scale ? `${text} ${scale}` : text);
  }

  const full = (negative ? 'âm ' : '') + segments.join(' ') + ' đồng chẵn.';
  return full.charAt(0).toUpperCase() + full.slice(1);
}

function docCode(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function splitCodeAndName(combined: string | undefined | null, explicitCode?: string | null): { code: string; name: string } {
  const raw = (combined ?? '').trim();
  if (explicitCode) {
    const prefix = explicitCode + ' · ';
    return {
      code: explicitCode,
      name: raw.startsWith(prefix) ? raw.slice(prefix.length) : raw || explicitCode,
    };
  }
  const sep = raw.indexOf(' · ');
  if (sep > 0) {
    return { code: raw.slice(0, sep), name: raw.slice(sep + 3) };
  }
  return { code: '—', name: raw || '—' };
}

interface SignatureColumn {
  title: string;
  subtitle?: string;
  signer?: string | null;
}

function wrapLegalHtml(options: {
  pageTitle: string;
  unitHeader: string;
  documentCode: string;
  formCode: string;
  dateSource?: string | null;
  mainTitle: string;
  subTitle?: string;
  legalBasis: string[];
  bodyHtml: string;
  review?: WorkflowReview | null;
  signatures: SignatureColumn[];
  landscape?: boolean;
}): string {
  const cols = options.signatures.length;
  const review = options.review;
  const reviewHtml = review ? `<div class="section-heading">THÔNG TIN XÉT DUYỆT HỒ SƠ</div>
    <p>Trạng thái xét duyệt: <strong>${escapeHtml(reviewLabel(review))}</strong></p>
    ${review.facultyName ? `<p>Khoa duyệt chuyển cấp trường: ${escapeHtml(review.facultyName)} — ${escapeHtml(formatDateTimeVi(review.facultyAt))}</p>` : ''}
    ${review.schoolName ? `<p>Cấp trường phê duyệt: ${escapeHtml(review.schoolName)} — ${escapeHtml(formatDateTimeVi(review.schoolAt))}</p>` : ''}
    ${review.returnReason ? `<p>Lý do trả lại: ${escapeHtml(review.returnReason)}</p>` : ''}` : '';
  const sigHtml = options.signatures
    .map(
      (s) => `
      <div class="sig-col">
        <div class="sig-title">${escapeHtml(s.title)}</div>
        <div class="sig-sub">${escapeHtml(s.subtitle ?? '(Ký, ghi rõ họ tên)')}</div>
        <div class="sig-space"></div>
        <div class="sig-name">${escapeHtml(s.signer ?? '')}</div>
      </div>`,
    )
    .join('');

  const basisHtml = options.legalBasis.map((line) => `<p class="italic basis">- ${escapeHtml(line)}</p>`).join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.pageTitle)}</title>
  <style>
    @page {
      size: A4 ${options.landscape ? 'landscape' : 'portrait'};
      margin: 18mm 15mm 18mm 22mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 28px;
      font-family: "Times New Roman", Times, serif;
      font-size: 13pt;
      line-height: 1.45;
      color: #000;
      background: #fff;
    }
    @media print {
      body { padding: 0; }
    }
    .doc-header {
      display: grid;
      grid-template-columns: 44% 56%;
      gap: 8px;
      margin-bottom: 14px;
    }
    .org-col, .nation-col { text-align: center; }
    .org-parent { font-size: 12pt; text-transform: uppercase; }
    .org-unit { font-size: 12.5pt; font-weight: bold; text-transform: uppercase; }
    .nation-upper { font-size: 12.5pt; font-weight: bold; text-transform: uppercase; }
    .nation-motto { font-size: 13pt; font-weight: bold; }
    .rule {
      width: 140px;
      border-bottom: 1px solid #000;
      margin: 3px auto 6px;
    }
    .doc-meta {
      font-size: 12pt;
      margin-top: 4px;
    }
    .date-line {
      font-size: 12.5pt;
      font-style: italic;
      margin-top: 4px;
    }
    .form-ref {
      text-align: right;
      font-size: 10.5pt;
      font-style: italic;
      margin-bottom: 4px;
    }
    h1.doc-title {
      text-align: center;
      font-size: 15pt;
      font-weight: bold;
      text-transform: uppercase;
      margin: 12px 0 4px;
    }
    .doc-subtitle {
      text-align: center;
      font-size: 12.5pt;
      font-weight: bold;
      margin: 0 0 12px;
    }
    p { margin: 4px 0; }
    .italic { font-style: italic; }
    .basis { text-indent: 18px; }
    .section-heading {
      font-weight: bold;
      margin: 12px 0 6px;
    }
    .info-grid {
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0 10px;
    }
    .info-grid td {
      padding: 3px 6px;
      vertical-align: top;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      font-size: 12pt;
    }
    table.data-table th, table.data-table td {
      border: 1px solid #000;
      padding: 6px 7px;
      vertical-align: top;
    }
    table.data-table th {
      font-weight: bold;
      text-align: center;
      background: #f5f5f5;
    }
    table.data-table tr { break-inside: avoid; }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: bold; }
    .amount-words {
      margin: 8px 0 12px;
      font-style: italic;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(${cols}, 1fr);
      gap: 10px;
      margin-top: 22px;
      break-inside: avoid;
      text-align: center;
    }
    .sig-title {
      font-weight: bold;
      text-transform: uppercase;
      font-size: 11.5pt;
    }
    .sig-sub {
      font-style: italic;
      font-size: 11pt;
    }
    .sig-space { height: 76px; }
    .sig-name { font-weight: bold; font-size: 12pt; }
  </style>
</head>
<body>
  <div class="form-ref">${escapeHtml(options.formCode)}</div>
  <div class="doc-header">
    <div class="org-col">
      <div class="org-parent">TRƯỜNG ĐẠI HỌC</div>
      <div class="org-unit">${escapeHtml(options.unitHeader)}</div>
      <div class="rule"></div>
      <div class="doc-meta">Số: ${escapeHtml(options.documentCode)}</div>
    </div>
    <div class="nation-col">
      <div class="nation-upper">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
      <div class="nation-motto">Độc lập - Tự do - Hạnh phúc</div>
      <div class="rule"></div>
      <div class="date-line">${escapeHtml(formatDocDateLine(options.dateSource))}</div>
    </div>
  </div>
  <h1 class="doc-title">${escapeHtml(options.mainTitle)}</h1>
  ${options.subTitle ? `<div class="doc-subtitle">${escapeHtml(options.subTitle)}</div>` : ''}
  ${basisHtml}
  ${reviewHtml}
  ${options.bodyHtml}
  <div class="sig-grid">${sigHtml}</div>
</body>
</html>`;
}

/** 1. Mẫu 01-BB/BGTS: Biên bản bàn giao, tiếp nhận tài sản */
export function buildTransferDocumentHtml(
  row: Transfer,
  context: { fromUnitName: string; fromRoomName: string; toUnitName: string; toRoomName: string },
): string {
  const asset = splitCodeAndName(row.assetName, row.assetCode);
  const price = row.assetPrice ?? 0;
  const code = docCode('BGTS', row.id);
  const bodyHtml = `
    <p>Hôm nay, vào lúc ${escapeHtml(formatDateTimeVi(row.processedAt ?? row.createdAt))}, chúng tôi gồm có:</p>
    <div class="section-heading">I. THÀNH PHẦN GIAO NHẬN</div>
    <table class="info-grid">
      <tr>
        <td style="width:50%">
          <strong>1. Đại diện Bên giao:</strong> ${escapeHtml(context.fromUnitName)}<br/>
          - Vị trí / Phòng xuất: ${escapeHtml(context.fromRoomName || 'Chưa bố trí phòng')}<br/>
          - Người lập phiếu giao: ${escapeHtml(row.creatorName || 'Cán bộ quản lý')}
        </td>
        <td style="width:50%">
          <strong>2. Đại diện Bên nhận:</strong> ${escapeHtml(context.toUnitName)}<br/>
          - Vị trí / Phòng tiếp nhận: ${escapeHtml(context.toRoomName || 'Quản lý tại đơn vị')}<br/>
          - Người đại diện nhận: ${escapeHtml(row.processedByName || row.receiver)}
        </td>
      </tr>
    </table>
    <p><strong>Lý do bàn giao / điều chuyển:</strong> ${escapeHtml(row.reason)}</p>
    <p><strong>Trạng thái chứng từ trên hệ thống:</strong> ${escapeHtml(statusLabel(row.status))}${row.processedAt ? ` (xác nhận lúc ${escapeHtml(formatDateTimeVi(row.processedAt))})` : ' (đang chờ bên nhận ký xác nhận)'}</p>
    <div class="section-heading">II. DANH MỤC TÀI SẢN BÀN GIAO</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:6%">STT</th>
          <th style="width:16%">Mã tài sản</th>
          <th style="width:30%">Tên tài sản, thiết bị</th>
          <th style="width:16%">Nhóm / Loại</th>
          <th style="width:8%">ĐVT</th>
          <th style="width:6%">SL</th>
          <th style="width:18%">Nguyên giá (đồng)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="center">1</td>
          <td class="center">${escapeHtml(asset.code)}</td>
          <td>${escapeHtml(asset.name)}</td>
          <td>${escapeHtml(row.assetCategory || 'Thiết bị')}</td>
          <td class="center">Cái</td>
          <td class="center">01</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(price)))}</td>
        </tr>
        <tr class="bold">
          <td colspan="5" class="center">TỔNG CỘNG</td>
          <td class="center">01</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(price)))}</td>
        </tr>
      </tbody>
    </table>
    <p class="amount-words">Tổng nguyên giá tài sản bàn giao (viết bằng chữ): <strong>${escapeHtml(readVietnameseCurrency(price))}</strong></p>
    <p>Hai bên đã trực tiếp kiểm tra hiện trạng tài sản${row.assetStatus === 'retired' ? ' (Ngừng sử dụng — bàn giao lưu kho)' : ' đủ điều kiện sử dụng'}, đối chiếu đúng mã số, chủng loại và thống nhất ký tên vào biên bản. Biên bản được lập thành 03 bản có giá trị pháp lý như nhau (Bên giao giữ 01 bản, Bên nhận giữ 01 bản, Phòng Quản trị CSVC lưu 01 bản).</p>
  `;

  return wrapLegalHtml({
    pageTitle: `Biên bản bàn giao tài sản - ${code}`,
    unitHeader: context.fromUnitName || 'PHÒNG QUẢN TRỊ CƠ SỞ VẬT CHẤT',
    documentCode: `${code}/BB-BGTS`,
    formCode: 'Mẫu số: 01-BB/BGTS (Ban hành theo chế độ chứng từ tại TT 24/2024/TT-BTC)',
    dateSource: row.processedAt ?? row.createdAt,
    mainTitle: 'BIÊN BẢN BÀN GIAO, TIẾP NHẬN TÀI SẢN',
    legalBasis: [
      'Căn cứ Luật Quản lý, sử dụng tài sản công và Nghị định số 186/2025/NĐ-CP của Chính phủ;',
      'Căn cứ Thông tư số 24/2024/TT-BTC của Bộ Tài chính hướng dẫn chế độ kế toán hành chính, sự nghiệp;',
      `Căn cứ nhu cầu điều chuyển, bố trí tài sản phục vụ công tác (${row.reason}).`,
    ],
    bodyHtml,
    signatures: [
      { title: 'ĐẠI DIỆN BÊN GIAO', signer: row.creatorName },
      { title: 'ĐẠI DIỆN BÊN NHẬN', signer: row.processedByName ?? row.receiver },
      { title: 'PHÒNG QUẢN TRỊ CSVC' },
      { title: 'THỦ TRƯỞNG ĐƠN VỊ', subtitle: '(Ký, ghi rõ họ tên, đóng dấu)' },
    ],
  });
}

/** 2. Mẫu 02a & 02b-BB/SCTS: Biên bản bàn giao đi sửa chữa / Nghiệm thu trả thiết bị sau sửa chữa */
export function buildRepairDocumentHtml(row: Ticket, stage: 'dispatch' | 'return'): string {
  const num = ticketNumber(row.id);
  const asset = splitCodeAndName(row.assetName, row.assetCode);
  const isReturn = stage === 'return';
  const unitLabel = row.unitName || row.unitId;
  const targetLabel = row.assetId ? `${asset.code} — ${asset.name}` : `Hạng mục phòng: ${row.roomName || 'Phòng học / làm việc'}`;
  const price = row.assetPrice ?? 0;

  const bodyHtml = isReturn
    ? `
    <div class="section-heading">I. THÔNG TIN HỒ SƠ SỬA CHỮA</div>
    <table class="info-grid">
      <tr>
        <td style="width:50%">
          - Số phiếu sửa chữa: <strong>${escapeHtml(num)}</strong><br/>
          - Đơn vị quản lý / sử dụng: <strong>${escapeHtml(unitLabel)}</strong><br/>
          - Vị trí / Phòng: ${escapeHtml(row.roomName || 'Theo hồ sơ đơn vị')}<br/>
          - Người báo hỏng ban đầu: ${escapeHtml(row.creatorName || 'Cán bộ đơn vị')} (${escapeHtml(formatDateTimeVi(row.createdAt))})
        </td>
        <td style="width:50%">
          - Kỹ thuật viên thực hiện: <strong>${escapeHtml(row.technicianName || 'Bộ phận kỹ thuật')}</strong><br/>
          - Ngày bàn giao đi sửa: ${escapeHtml(row.sentAt ? formatDateTimeVi(row.sentAt) : 'Chưa xác nhận giao đi sửa')}<br/>
          - Người giao đi sửa: ${escapeHtml(row.sentByName || 'Cán bộ điều phối')}<br/>
          - Ngày nghiệm thu / trả lại: ${escapeHtml(row.returnedAt ? formatDateTimeVi(row.returnedAt) : 'Chưa xác nhận nhận lại')}
        </td>
      </tr>
    </table>
    <div class="section-heading">THÀNH PHẦN BÀN GIAO TRẢ LẠI THIẾT BỊ</div>
    <p><strong>Bên giao trả — Kỹ thuật viên:</strong> ${escapeHtml(row.technicianName || 'Bộ phận kỹ thuật')}.</p>
    <p><strong>Bên nhận lại — Người đã giao thiết bị đi sửa:</strong> ${escapeHtml(row.returnedToName || row.sentByName || 'Theo người giao đi sửa trên phiếu')}.</p>
    <p>Thiết bị được bàn giao trả lại cho đúng người đã giao đi sửa theo phiếu này.</p>
    <div class="section-heading">II. NỘI DUNG NGHIỆM THU KỸ THUẬT & CHI PHÍ</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:18%">Đối tượng sửa chữa</th>
          <th style="width:27%">Tình trạng / Sự cố ban đầu</th>
          <th style="width:29%">Kết quả xử lý & Nghiệm thu</th>
          <th style="width:12%">Tình trạng sau sửa</th>
          <th style="width:14%">Chi phí sửa chữa (đồng)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>${escapeHtml(targetLabel)}</strong></td>
          <td>${escapeHtml(row.description)}</td>
          <td>${escapeHtml(row.result || 'Đã hoàn thành khắc phục sự cố kỹ thuật')}</td>
          <td class="center">${escapeHtml(statusLabel(row.repairOutcome ?? row.assetStatus ?? 'good'))}</td>
          <td class="right bold">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(row.cost)))}</td>
        </tr>
      </tbody>
    </table>
    <p class="amount-words">Tổng chi phí sửa chữa nghiệm thu (viết bằng chữ): <strong>${escapeHtml(readVietnameseCurrency(row.cost))}</strong></p>
    <p>Các bên đã kiểm tra vận hành thực tế thiết bị / hạng mục sau sửa chữa, thống nhất nghiệm thu bàn giao đưa lại vào quản lý sử dụng và lưu hồ sơ trên hệ thống UniAssets.</p>
  `
    : `
    <div class="section-heading">I. THÀNH PHẦN GIAO NHẬN SỬA CHỮA</div>
    <table class="info-grid">
      <tr>
        <td style="width:50%">
          <strong>1. Bên giao thiết bị đi sửa:</strong><br/>
          - Đơn vị sử dụng: <strong>${escapeHtml(unitLabel)}</strong><br/>
          - Vị trí / Phòng gốc: ${escapeHtml(row.roomName || 'Chưa bố trí phòng')}<br/>
          - Người báo hỏng: ${escapeHtml(row.creatorName || 'Cán bộ/Giảng viên')}<br/>
          - Người giao thiết bị đi sửa: <strong>${escapeHtml(row.sentByName || 'Cán bộ điều phối sửa chữa')}</strong><br/>
          - Ngày giờ giao đi sửa: ${escapeHtml(row.sentAt ? formatDateTimeVi(row.sentAt) : 'Chưa xác nhận — ghi nhận khi tải biên bản đã ký')}
        </td>
        <td style="width:50%">
          <strong>2. Bên tiếp nhận sửa chữa:</strong><br/>
          - Cán bộ kỹ thuật phụ trách: <strong>${escapeHtml(row.technicianName || 'Chưa phân công')}</strong><br/>
          - Số phiếu theo dõi: <strong>${escapeHtml(num)}</strong><br/>
          - Thời điểm xác nhận báo hỏng: ${escapeHtml(formatDateTimeVi(row.verifiedAt ?? row.createdAt))}
        </td>
      </tr>
    </table>
    <div class="section-heading">II. HIỆN TRẠNG THIẾT BỊ KHI BÀN GIAO ĐI SỬA CHỮA</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:6%">STT</th>
          <th style="width:18%">Mã tài sản</th>
          <th style="width:28%">Tên thiết bị / Hạng mục</th>
          <th style="width:16%">Nguyên giá sổ sách (đồng)</th>
          <th style="width:32%">Mô tả hiện tượng hư hỏng</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="center">1</td>
          <td class="center">${escapeHtml(row.assetId ? asset.code : 'SỰ CỐ PHÒNG')}</td>
          <td>${escapeHtml(row.assetId ? asset.name : row.roomName || 'Hạng mục phòng')}</td>
          <td class="right">${row.assetId ? escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(price))) : '—'}</td>
          <td>${escapeHtml(row.description)}</td>
        </tr>
      </tbody>
    </table>
    <p>Bên tiếp nhận sửa chữa có trách nhiệm bảo quản thiết bị, kiểm tra chẩn đoán kỹ thuật và thông báo kết quả/chi phí khắc phục. Sau khi sửa xong, kỹ thuật viên lập biên bản trả lại thiết bị cho đúng người đã giao đi sửa: <strong>${escapeHtml(row.sentByName || 'người được ghi nhận khi xác nhận giao đi sửa')}</strong>.</p>
  `;

  return wrapLegalHtml({
    pageTitle: `${isReturn ? 'Biên bản nghiệm thu trả thiết bị' : 'Biên bản giao thiết bị đi sửa'} - ${num}`,
    unitHeader: unitLabel,
    documentCode: `${num}/${isReturn ? 'BB-NTSC' : 'BB-BGSC'}`,
    formCode: isReturn
      ? 'Mẫu số: 02b-BB/SCTS (Biên bản nghiệm thu & nhận lại sau sửa chữa - TT 24/2024/TT-BTC)'
      : 'Mẫu số: 02a-BB/SCTS (Biên bản bàn giao thiết bị đi sửa chữa - TT 24/2024/TT-BTC)',
    dateSource: isReturn ? (row.returnedAt ?? row.updatedAt) : (row.sentAt ?? row.createdAt),
    mainTitle: isReturn
      ? 'BIÊN BẢN NGHIỆM THU VÀ BÀN GIAO LẠI THIẾT BỊ SAU SỬA CHỮA'
      : 'BIÊN BẢN BÀN GIAO THIẾT BỊ ĐI SỬA CHỮA',
    subTitle: `Theo Phiếu yêu cầu sửa chữa số: ${num}`,
    review: row.review,
    legalBasis: [
      'Căn cứ Quy chế quản lý, sử dụng tài sản công và bảo trì trang thiết bị tại Trường đại học;',
      'Căn cứ Thông tư số 24/2024/TT-BTC của Bộ Tài chính hướng dẫn chế độ kế toán hành chính, sự nghiệp;',
      `Căn cứ Phiếu báo hỏng số ${num} đã được đơn vị sử dụng kiểm tra xác nhận.`,
    ],
    bodyHtml,
    signatures: isReturn
      ? [
          { title: 'KỸ THUẬT VIÊN BÀN GIAO', signer: row.technicianName },
          { title: 'NGƯỜI ĐÃ GIAO ĐI SỬA (NHẬN LẠI)', signer: row.returnedToName ?? row.sentByName },
          { title: 'ĐẠI DIỆN ĐƠN VỊ SỬ DỤNG', signer: row.creatorName },
        ]
      : [
          { title: 'ĐẠI DIỆN ĐƠN VỊ BÁO HỎNG', signer: row.creatorName },
          { title: 'NGƯỜI GIAO THIẾT BỊ ĐI SỬA', signer: row.sentByName },
          { title: 'KỸ THUẬT VIÊN TIẾP NHẬN', signer: row.technicianName },
        ],
  });
}

/** 3. Mẫu 03-BB/KKTS: Biên bản kiểm kê tài sản cố định & trang thiết bị */
export function buildInventoryDocumentHtml(
  detail: InventoryDetail,
  context: { unitName: string; roomName: string },
): string {
  const code = docCode('KKTS', detail.header.id);
  const active = detail.items.filter((i) => i.isActive);
  const totalBookValue = active.reduce((sum, i) => sum + (i.price ?? 0), 0);
  const presentItems = active.filter((i) => i.result === 'present');
  const brokenItems = active.filter((i) => i.result === 'broken');
  const missingItems = active.filter((i) => i.result === 'missing');
  const uncheckedItems = active.filter((i) => !i.result);
  const matchedItems = active.filter(
    (i) =>
      (i.result === 'present' || (i.result === 'broken' && i.actualStatus === 'broken')) &&
      i.actualStatus === i.expectedStatus &&
      i.observedRoomId === detail.header.roomId,
  );
  const discrepancyCount = active.length - uncheckedItems.length - matchedItems.length;
  const leaderSigner = detail.finalizedByName || detail.creatorName;
  const memberSigner =
    detail.finalizedByName && detail.creatorName && detail.finalizedByName !== detail.creatorName
      ? detail.creatorName
      : null;
  const actualValue = active
    .filter((i) => i.result === 'present' || i.result === 'broken')
    .reduce((sum, i) => sum + (i.price ?? 0), 0);

  const itemRowsHtml = active
    .map((item, idx) => {
      const discrepancy =
        !item.result
          ? 'Chưa kiểm đếm'
          : item.result === 'missing'
            ? 'Thiếu thực tế (-1)'
            : item.actualStatus && item.actualStatus !== item.expectedStatus
              ? `Đổi tình trạng (${statusLabel(item.expectedStatus)} → ${statusLabel(item.actualStatus)})`
              : item.observedRoomId && item.observedRoomId !== detail.header.roomId
                ? `Khác vị trí (${item.observedRoomName || 'Phòng khác'})`
                : 'Khớp sổ sách';
      return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td class="center">${escapeHtml(item.assetCode || '—')}</td>
          <td>${escapeHtml(item.name)}</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(item.price ?? 0)))}</td>
          <td class="center">${escapeHtml(statusLabel(item.expectedStatus))}</td>
          <td class="center">${escapeHtml(item.result ? statusLabel(item.result) : 'Chưa kiểm')}</td>
          <td class="center">${escapeHtml(item.actualStatus ? statusLabel(item.actualStatus) : '—')}</td>
          <td>${escapeHtml(discrepancy)}${item.note ? ` — ${escapeHtml(item.note)}` : ''}</td>
        </tr>`;
    })
    .join('');

  const extrasHtml = detail.extras.length
    ? `
      <div class="section-heading">III. TÀI SẢN / THIẾT BỊ PHÁT HIỆN THỪA NGOÀI DANH MỤC SỔ SÁCH</div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:7%">STT</th>
            <th style="width:43%">Mô tả thiết bị phát hiện thừa</th>
            <th style="width:18%">Trạng thái xử lý</th>
            <th style="width:32%">Kết quả đối chiếu / Giải trình</th>
          </tr>
        </thead>
        <tbody>
          ${detail.extras
            .map(
              (ex, i) => `
            <tr>
              <td class="center">${i + 1}</td>
              <td>${escapeHtml(ex.description)}</td>
              <td class="center">${ex.resolved ? 'Đã xử lý' : 'Chưa xử lý'}</td>
              <td>${escapeHtml(ex.resolution || '—')}</td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
    : '';

  const bodyHtml = `
    <div class="section-heading">I. THÔNG TIN ĐỢT KIỂM KÊ</div>
    <table class="info-grid">
      <tr>
        <td style="width:50%">
          - Tên đợt kiểm kê: <strong>${escapeHtml(detail.header.name)}</strong><br/>
          - Đơn vị phạm vi: <strong>${escapeHtml(context.unitName)}</strong><br/>
          - Phòng kiểm kê thực tế: <strong>${escapeHtml(context.roomName)}</strong>
        </td>
        <td style="width:50%">
          - Trạng thái biên bản: <strong>${escapeHtml(statusLabel(detail.header.status))}</strong><br/>
          - Người lập / Tổ kiểm kê: ${escapeHtml(detail.creatorName || 'Cán bộ kiểm kê')}<br/>
          - Thời điểm lập snapshot: ${escapeHtml(formatDateTimeVi(detail.header.createdAt))}${detail.header.finalizedBy || detail.finalizedByName ? `<br/>- Người chốt khóa sổ: ${escapeHtml(detail.finalizedByName || 'Cán bộ kiểm kê')} (${escapeHtml(formatDateTimeVi(detail.header.finalizedAt ?? detail.header.updatedAt))})` : ''}
        </td>
      </tr>
    </table>
    <div class="section-heading">II. BẢNG ĐỐI CHIẾU SỔ SÁCH VÀ THỰC TẾ KIỂM KÊ</div>
    <table class="data-table">
      <thead>
        <tr>
          <th rowspan="2" style="width:5%">STT</th>
          <th rowspan="2" style="width:11%">Mã tài sản</th>
          <th rowspan="2" style="width:24%">Tên tài sản, thiết bị</th>
          <th colspan="2">Theo sổ theo dõi</th>
          <th colspan="2">Theo kiểm kê thực tế</th>
          <th rowspan="2" style="width:22%">Chênh lệch / Ghi chú</th>
        </tr>
        <tr>
          <th style="width:12%">Nguyên giá (đ)</th>
          <th style="width:9%">Tình trạng</th>
          <th style="width:8%">Kiểm đếm</th>
          <th style="width:9%">Hiện trạng</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml || '<tr><td colspan="8" class="center">Không có dòng tài sản trong đợt kiểm kê.</td></tr>'}
        <tr class="bold">
          <td colspan="3" class="center">TỔNG CỘNG (${active.length} tài sản)</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(totalBookValue)))}</td>
          <td colspan="4">Khớp sổ sách: ${matchedItems.length} · Chênh lệch: ${discrepancyCount} (Có mặt: ${presentItems.length} · Hỏng: ${brokenItems.length} · Thiếu: ${missingItems.length}${uncheckedItems.length ? ` · Chưa kiểm: ${uncheckedItems.length}` : ''})</td>
        </tr>
      </tbody>
    </table>
    <p class="amount-words">
      - Tổng nguyên giá theo sổ theo dõi: <strong>${escapeHtml(formatVnd(totalBookValue))}</strong> (${escapeHtml(readVietnameseCurrency(totalBookValue))})<br/>
      - Tổng nguyên giá tài sản thực tế có mặt tại phòng: <strong>${escapeHtml(formatVnd(actualValue))}</strong> (${escapeHtml(readVietnameseCurrency(actualValue))})
    </p>
    ${extrasHtml}
    <p>Ban kiểm kê đã kiểm đếm thực tế tại phòng, đối chiếu với sổ theo dõi tài sản trên hệ thống UniAssets và thống nhất lập biên bản trình Thủ trưởng đơn vị xem xét.</p>
  `;

  return wrapLegalHtml({
    pageTitle: `Biên bản kiểm kê tài sản - ${code}`,
    review: detail.header.review,
    unitHeader: context.unitName || 'BAN KIỂM KÊ TÀI SẢN',
    documentCode: `${code}/BB-KKTS`,
    formCode: 'Mẫu số: 03-BB/KKTS (Biên bản kiểm kê TSCĐ & trang thiết bị - TT 23/2023 & TT 24/2024/TT-BTC)',
    dateSource: detail.header.updatedAt,
    mainTitle: 'BIÊN BẢN KIỂM KÊ TÀI SẢN VÀ TRANG THIẾT BỊ',
    subTitle: `${detail.header.name} — Phòng: ${context.roomName}`,
    legalBasis: [
      'Căn cứ Luật Quản lý, sử dụng tài sản công và Thông tư số 23/2023/TT-BTC của Bộ Tài chính;',
      'Căn cứ Thông tư số 24/2024/TT-BTC hướng dẫn chế độ kế toán hành chính, sự nghiệp;',
      `Căn cứ kế hoạch kiểm kê tài sản thực tế tại ${context.roomName} (${context.unitName}).`,
    ],
    bodyHtml,
    landscape: true,
    signatures: [
      { title: 'TỔ TRƯỞNG KIỂM KÊ', signer: leaderSigner },
      { title: 'ỦY VIÊN KIỂM KÊ', signer: memberSigner },
      { title: 'NGƯỜI PHỤ TRÁCH PHÒNG' },
      { title: 'TRƯỞNG ĐƠN VỊ QUẢN LÝ', subtitle: '(Ký, ghi rõ họ tên)' },
    ],
  });
}

/** 4. Mẫu 04-BB/TLTS: Biên bản đánh giá hiện trạng & Thanh lý tài sản công */
export function buildDisposalDocumentHtml(row: DisposalDocumentData): string {
  const code = docCode('TLTS', row.id);
  const origPrice = row.assetPrice ?? 0;
  const proceeds = row.proceeds ?? 0;
  const isCompleted = row.status === 'completed';

  const bodyHtml = `
    <div class="section-heading">I. CĂN CỨ HỒ SƠ & KẾT QUẢ ĐÁNH GIÁ KỸ THUẬT</div>
    <table class="info-grid">
      <tr>
        <td style="width:50%">
          - Đơn vị quản lý tài sản: <strong>${escapeHtml(row.unitName)}</strong><br/>
          - Người lập đề nghị: ${escapeHtml(row.requestedByName)} (${escapeHtml(formatDateTimeVi(row.createdAt))})<br/>
          - Tình trạng khi kiểm tra: ${escapeHtml(statusLabel(row.inspectedStatus ?? 'retired'))}
        </td>
        <td style="width:50%">
          - Trạng thái hồ sơ: <strong>${escapeHtml(isCompleted ? 'Đã phê duyệt thanh lý' : row.status === 'cancelled' ? 'Đã hủy đề nghị' : 'Đang chờ Hội đồng phê duyệt')}</strong><br/>
          - Quyết định thanh lý số: <strong>${escapeHtml(row.decisionNumber || '......................../QĐ-ĐH')}</strong><br/>
          - Hợp đồng bán/xử lý số: ${escapeHtml(row.contractNumber || '—')}${row.processedByName ? `<br/>- Người xác nhận: ${escapeHtml(row.processedByName)} (${escapeHtml(formatDateTimeVi(row.processedAt))})` : ''}
        </td>
      </tr>
    </table>
    <p><strong>1. Lý do đề nghị thanh lý:</strong> ${escapeHtml(row.reason)}</p>
    <p><strong>2. Kết luận kiểm tra hiện trạng của Hội đồng / Kỹ thuật:</strong> ${escapeHtml(row.inspectionResult || 'Tài sản hết hạn sử dụng / hư hỏng không còn khả năng phục hồi hiệu quả.')}</p>
    <div class="section-heading">II. DANH MỤC TÀI SẢN ĐỀ NGHỊ / QUYẾT ĐỊNH THANH LÝ</div>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:6%">STT</th>
          <th style="width:16%">Mã tài sản</th>
          <th style="width:28%">Tên tài sản</th>
          <th style="width:14%">Nhóm / Loại</th>
          <th style="width:18%">Nguyên giá sổ sách (đồng)</th>
          <th style="width:18%">Giá trị thu hồi thanh lý (đồng)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="center">1</td>
          <td class="center">${escapeHtml(row.assetCode)}</td>
          <td>${escapeHtml(row.assetName)}</td>
          <td>${escapeHtml(row.assetCategory || 'Thiết bị')}</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(origPrice)))}</td>
          <td class="right bold">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(proceeds)))}</td>
        </tr>
        <tr class="bold">
          <td colspan="4" class="center">TỔNG CỘNG</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(origPrice)))}</td>
          <td class="right">${escapeHtml(new Intl.NumberFormat('vi-VN').format(Math.round(proceeds)))}</td>
        </tr>
      </tbody>
    </table>
    <p class="amount-words">
      - Nguyên giá tài sản ghi giảm sổ sách (bằng chữ): <strong>${escapeHtml(readVietnameseCurrency(origPrice))}</strong><br/>
      - Tổng số tiền thu hồi từ thanh lý tài sản (bằng chữ): <strong>${escapeHtml(readVietnameseCurrency(proceeds))}</strong>
    </p>
    <p>${
      isCompleted
        ? 'Căn cứ biên bản này, Phòng Quản trị Cơ sở vật chất thực hiện gỡ tài sản khỏi vị trí sử dụng, lưu vết hồ sơ thanh lý và phối hợp Phòng Kế hoạch - Tài chính hạch toán ghi giảm tài sản, nộp/quản lý khoản thu thanh lý theo quy định hiện hành.'
        : 'Biên bản được lập làm căn cứ trình Hội đồng thanh lý tài sản và Hiệu trưởng xem xét, ra quyết định phê duyệt thanh lý theo quy định hiện hành (tài sản chưa ghi giảm sổ sách cho đến khi có Quyết định phê duyệt).'
    }</p>
  `;

  return wrapLegalHtml({
    pageTitle: `Biên bản thanh lý tài sản - ${row.assetCode}`,
    review: row.review,
    unitHeader: 'HỘI ĐỒNG THANH LÝ TÀI SẢN',
    documentCode: `${code}/BB-TLTS`,
    formCode: 'Mẫu số: 04-BB/TLTS (Biên bản thanh lý TSCĐ - NĐ 186/2025/NĐ-CP & TT 24/2024/TT-BTC)',
    dateSource: row.processedAt ?? row.createdAt,
    mainTitle: isCompleted ? 'BIÊN BẢN THANH LÝ TÀI SẢN CÔNG' : 'BIÊN BẢN KIỂM TRA HIỆN TRẠNG VÀ ĐỀ NGHỊ THANH LÝ TÀI SẢN',
    subTitle: row.decisionNumber ? `Kèm theo Quyết định thanh lý số: ${row.decisionNumber}` : undefined,
    legalBasis: [
      'Căn cứ Luật Quản lý, sử dụng tài sản công (sửa đổi, bổ sung tại Luật số 56/2024/QH15) và Nghị định số 186/2025/NĐ-CP;',
      'Căn cứ Thông tư số 23/2023/TT-BTC và Thông tư số 24/2024/TT-BTC của Bộ Tài chính;',
      row.decisionNumber
        ? `Căn cứ Quyết định phê duyệt thanh lý tài sản số ${row.decisionNumber}.`
        : 'Căn cứ đề nghị thanh lý tài sản và kết quả đánh giá kỹ thuật thực tế tại đơn vị.',
    ],
    bodyHtml,
    signatures: [
      { title: 'ĐƠN VỊ ĐỀ NGHỊ', signer: row.requestedByName },
      { title: 'PHÒNG QUẢN TRỊ CSVC', signer: row.processedByName },
      { title: 'PHÒNG KẾ HOẠCH - TÀI CHÍNH' },
      { title: 'CHỦ TỊCH HỘI ĐỒNG / HIỆU TRƯỞNG', subtitle: '(Ký, ghi rõ họ tên, đóng dấu)' },
    ],
  });
}

/**
 * Hiển thị hộp thoại xem trước Biên bản A4 (tách biệt CSS trong iframe) kèm nút In / Lưu thành PDF.
 */
export function openLegalDocumentPreview(html: string, title = 'Xem trước biên bản pháp lý'): void {
  if (typeof document === 'undefined') return;
  document.querySelector('dialog.legal-preview-dialog')?.remove();

  const dialog = document.createElement('dialog');
  dialog.className = 'legal-preview-dialog';
  dialog.setAttribute('aria-label', title);
  dialog.style.cssText =
    'padding:0;border:none;border-radius:12px;width:min(980px,96vw);height:min(92vh,1080px);box-shadow:0 24px 60px rgba(15,23,42,.35);overflow:hidden;background:#e2e8f0;';

  const bar = document.createElement('div');
  bar.style.cssText =
    'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;background:#0f172a;color:#fff;font-family:system-ui,sans-serif;';

  const heading = document.createElement('strong');
  heading.textContent = title;
  heading.style.cssText = 'font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;align-items:center;gap:8px;flex-shrink:0;';

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.textContent = 'In biên bản / Lưu PDF';
  printBtn.style.cssText =
    'background:#2563eb;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:600;font-size:13px;cursor:pointer;';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = 'Đóng';
  closeBtn.style.cssText =
    'background:#334155;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:13px;cursor:pointer;';

  const frameWrap = document.createElement('div');
  frameWrap.style.cssText = 'height:calc(100% - 56px);padding:16px;overflow:auto;display:flex;justify-content:center;';

  const iframe = document.createElement('iframe');
  iframe.title = title;
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.style.cssText =
    'width:100%;max-width:900px;height:100%;min-height:760px;border:none;background:#fff;box-shadow:0 4px 20px rgba(0,0,0,.12);border-radius:4px;';
  iframe.srcdoc = html;

  const cleanup = () => {
    if (dialog.open) dialog.close();
    dialog.remove();
  };

  printBtn.addEventListener('click', () => {
    const win = iframe.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  });
  closeBtn.addEventListener('click', cleanup);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) cleanup();
  });

  actions.append(printBtn, closeBtn);
  bar.append(heading, actions);
  frameWrap.append(iframe);
  dialog.append(bar, frameWrap);
  document.body.append(dialog);
  dialog.showModal();
  printBtn.focus();
}
