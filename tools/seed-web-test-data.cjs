"use strict";
// Explicit local data operation. Credentials/manifests stay outside Git.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const { request, chromium } = require("../web/node_modules/@playwright/test");
const root = path.resolve(__dirname, "..");
const baseURL = process.env.UNIASSETS_SEED_API || "http://127.0.0.1:5180";
if (baseURL !== "http://127.0.0.1:5180")
  throw new Error("Only the local development/test API is allowed.");
const accountsFile =
  process.env.UNIASSETS_SEED_ACCOUNTS ||
  path.join(root, ".local/demo-accounts.json");
const manifestFile =
  process.env.UNIASSETS_SEED_MANIFEST ||
  path.join(root, ".local/web-test-v2.json");
const zero = "00000000-0000-0000-0000-000000000000";
const marker = "uniassets-web-test-v2";
const state = fs.existsSync(manifestFile)
  ? JSON.parse(fs.readFileSync(manifestFile, "utf8").replace(/^\uFEFF/, ""))
  : { dataset: marker, steps: {} };
assert.equal(state.dataset, marker);
const save = () => {
  fs.mkdirSync(path.dirname(manifestFile), { recursive: true });
  const temp = manifestFile + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(state, null, 2));
  fs.renameSync(temp, manifestFile);
};
async function step(name, action) {
  if (Object.hasOwn(state.steps, name)) return state.steps[name];
  const result = await action();
  state.steps[name] = result ?? true;
  save();
  return result;
}
function field(html, name) {
  const tag =
    html.match(new RegExp('<input[^>]*name="' + name + '"[^>]*>'))?.[0] || "";
  return (tag.match(/value="([^"]*)"/)?.[1] || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&#([0-9]+);/g, (_, n) => String.fromCodePoint(+n))
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}
async function login(account) {
  assert(
    account?.Email && account?.Password,
    "Missing account credentials; no password is reset.",
  );
  const client = await request.newContext({ baseURL });
  try {
    const verifier = crypto.randomBytes(32).toString("base64url");
    const redirect = "http://127.0.0.1:4200/callback";
    const auth = await client.get(
      "/connect/authorize?" +
        new URLSearchParams({
          client_id: "uniassets-web",
          response_type: "code",
          redirect_uri: redirect,
          scope: "openid profile uniassets_api",
          state: crypto.randomBytes(16).toString("hex"),
          nonce: crypto.randomBytes(16).toString("hex"),
          code_challenge_method: "S256",
          code_challenge: crypto
            .createHash("sha256")
            .update(verifier)
            .digest("base64url"),
        }),
      { maxRedirects: 0 },
    );
    assert.equal(auth.status(), 302, "OIDC authorize failed");
    const html = await (await client.get(auth.headers().location)).text();
    const signed = await client.post("/account/login", {
      form: {
        Email: account.Email,
        Password: account.Password,
        ReturnUrl: field(html, "ReturnUrl"),
        __RequestVerificationToken: field(html, "__RequestVerificationToken"),
      },
      maxRedirects: 0,
    });
    assert.equal(
      signed.status(),
      302,
      "Login failed; no retry to avoid account lockout.",
    );
    const granted = await client.get(signed.headers().location, {
      maxRedirects: 0,
    });
    assert.equal(granted.status(), 302, "OIDC code was not issued");
    const code = new URL(granted.headers().location).searchParams.get("code");
    assert(code);
    const exchanged = await client.post("/connect/token", {
      form: {
        client_id: "uniassets-web",
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri: redirect,
      },
    });
    assert.equal(exchanged.status(), 200, "Code exchange failed");
    const { access_token } = await exchanged.json();
    const headers = { Authorization: "Bearer " + access_token };
    const api = async (method, url, data, expected = 200) => {
      const response = await client.fetch("/api/v1/" + url, {
        method,
        headers,
        ...(data === undefined ? {} : { data }),
      });
      if (response.status() !== expected)
        throw new Error(
          `${method} ${url}: HTTP ${response.status()} ${await response.text()}`,
        );
      return expected === 204 ? null : response.json();
    };
    return { client, headers, api, actor: await api("GET", "auth/me") };
  } catch (error) {
    await client.dispose();
    throw error;
  }
}
async function main() {
  const accounts = JSON.parse(
    fs.readFileSync(accountsFile, "utf8").replace(/^\uFEFF/, ""),
  );
  const sessions = [];
  try {
    const admin = await login(accounts.find((x) => x.Role === "admin"));
    sessions.push(admin);
    const lecturer = await login(accounts.find((x) => x.Role === "lecturer"));
    sessions.push(lecturer);
    const tech = await login(accounts.find((x) => x.Role === "technician"));
    sessions.push(tech);
    assert(
      admin.actor.permissions.some(
        (x) => x.permission === "roles.manage" && x.allUnits,
      ),
      "Global admin is required.",
    );
    assert(
      lecturer.actor.roles.some(
        (x) => x.roleCode === "lecturer" && x.unitId === "BM_DEMO",
      ),
    );
    assert(
      tech.actor.roles.some(
        (x) => x.roleCode === "technician" && x.unitId === "KHOA_DEMO",
      ),
    );
    const get = (p) => admin.api("GET", p);
    const post = (p, data, expected = 200) =>
      admin.api("POST", p, data, expected);
    async function all(p) {
      const rows = [];
      for (let page = 1; page < 100; page++) {
        const data = await get(
          p + (p.includes("?") ? "&" : "?") + "pageSize=100&page=" + page,
        );
        rows.push(...data.items);
        if (rows.length >= data.total) return rows;
      }
      throw new Error("Too many rows");
    }
    const existing = await all("assets?search=WEB-");
    if (
      !Object.keys(state.steps).length &&
      existing.some((x) => x.code.startsWith("WEB-"))
    )
      throw new Error(
        "A WEB dataset already exists without this manifest; refusing to duplicate it.",
      );
    const units = await get("units");
    for (const [id, name, type, parentId] of [
      ["KHOA_DEMO", "Khoa Công nghệ thông tin (kiểm thử)", "faculty", "TRUONG"],
      [
        "BM_DEMO",
        "Bộ môn Hệ thống thông tin (kiểm thử)",
        "department",
        "KHOA_DEMO",
      ],
      [
        "WEB_CNPM",
        "Bộ môn Công nghệ phần mềm (kiểm thử)",
        "department",
        "KHOA_DEMO",
      ],
      ["WEB_MMT", "Bộ môn Mạng máy tính (kiểm thử)", "department", "KHOA_DEMO"],
      ["WEB_THIETBI", "Tổ thiết bị (kiểm thử)", "group", "KHOA_DEMO"],
      ["WEB_KT", "Khoa Kỹ thuật (kiểm thử)", "faculty", "TRUONG"],
      ["WEB_COKHI", "Bộ môn Cơ khí (kiểm thử)", "department", "WEB_KT"],
    ])
      await step("unit-" + id, async () => {
        const current = units.find((x) => x.id === id);
        return current
          ? admin.api("PUT", "units/" + id, {
              id,
              name,
              type,
              parentId,
              version: current.version,
            })
          : post("units", { id, name, type, parentId, version: zero }, 201);
      });
    const roomUnits = [
      "BM_DEMO",
      "BM_DEMO",
      "BM_DEMO",
      "WEB_CNPM",
      "WEB_CNPM",
      "WEB_CNPM",
      "WEB_MMT",
      "WEB_MMT",
      "WEB_MMT",
      "WEB_THIETBI",
      "WEB_COKHI",
      "WEB_COKHI",
    ];
    const rooms = [];
    for (let i = 0; i < 12; i++)
      rooms.push(
        await step("room-" + i, () =>
          post(
            "rooms",
            {
              code: "WEB-P" + (101 + i),
              name:
                ["Phòng thực hành", "Phòng giảng dạy", "Phòng nghiên cứu"][
                  i % 3
                ] +
                " " +
                (101 + i) +
                " (kiểm thử)",
              unitId: roomUnits[i],
              version: zero,
            },
            201,
          ),
        ),
      );
    const models = [
      ["Máy tính Dell OptiPlex", "Máy tính", 18000000],
      ["Laptop Lenovo ThinkPad", "Máy tính", 24000000],
      ["Máy chiếu Epson", "Máy chiếu", 15000000],
      ["Màn hình Samsung 24 inch", "Màn hình", 4200000],
      ["Máy in HP LaserJet", "Máy in", 6500000],
      ["Bộ chuyển mạch Cisco", "Thiết bị mạng", 8500000],
      ["Bộ phát Wi-Fi TP-Link", "Thiết bị mạng", 2200000],
      ["Điều hòa Daikin", "Điều hòa", 13500000],
      ["Máy hiện sóng Rigol", "Thiết bị thực hành", 21000000],
      ["Bàn thực hành", "Nội thất", 3500000],
    ];
    const assets = [];
    for (let i = 0; i < 60; i++) {
      const [name, category, price] = models[i % models.length];
      assets.push(
        await step("asset-" + i, () =>
          post(
            "assets",
            {
              code: "WEB-TS-" + String(i + 1).padStart(3, "0"),
              name: name + " " + String(i + 1).padStart(3, "0"),
              category,
              unitId: roomUnits[Math.floor(i / 5)],
              roomId: null,
              price: price + (i % 4) * 100000,
              bought: "2025-06-15",
              warranty: "2028-06-15",
              note:
                "[KIỂM THỬ WEB] " +
                marker +
                "; dữ liệu mô phỏng để thử chức năng, không phải hồ sơ thực tế.",
              version: zero,
            },
            201,
          ),
        ),
      );
    }
    async function transfer(label, asset, room, status = "confirmed") {
      const t = await step("transfer-" + label, () =>
        post(
          "transfers",
          {
            assetId: asset.id,
            toUnitId: room.unitId,
            toRoomId: room.id,
            receiver: "Người phụ trách " + room.code,
            reason:
              "[KIỂM THỬ WEB] Bàn giao thiết bị theo kế hoạch bố trí phòng.",
            version: zero,
          },
          201,
        ),
      );
      if (status === "pending") return t;
      return step("process-" + label, () =>
        post(
          "transfers/" +
            t.id +
            "/" +
            (status === "confirmed" ? "confirm" : "cancel"),
          { version: t.version },
        ),
      );
    }
    for (let i = 0; i < 60; i++)
      await transfer("place-" + i, assets[i], rooms[Math.floor(i / 5)]);
    const sources = await all(
      "published-assets?search=" +
        encodeURIComponent("[KIỂM THỬ WEB] Thiết bị tiếp nhận"),
    );
    assert.equal(
      sources.length,
      6,
      "Run tools/sql/web-test-sources.sql first; never substitute genuine source rows.",
    );
    sources.sort((a, b) => a.ordinal - b.ordinal);
    for (let i = 0; i < 6; i++)
      await step("intake-" + i, () =>
        post(
          "published-assets/" + sources[i].id + "/intakes",
          {
            requestId: crypto.randomUUID(),
            confirmedIndividual: true,
            status: i === 5 ? "broken" : "good",
            reviewNote:
              "[KIỂM THỬ WEB] Đối soát mô phỏng một thiết bị; kiểm tra nguyên giá và đơn vị trong kịch bản test.",
            asset: {
              code: "WEB-TN-" + String(i + 1).padStart(3, "0"),
              name: "Thiết bị tiếp nhận mô phỏng " + (i + 1),
              category: "Thiết bị thực hành",
              unitId: "BM_DEMO",
              roomId: null,
              price: 10000000 + (i + 1) * 500000,
              bought: "2026-01-10",
              warranty: "2029-01-10",
              note: "[KIỂM THỬ WEB] " + marker,
              version: zero,
            },
          },
          201,
        ),
      );
    const ticketStates = [
      "new",
      "received",
      "progress",
      "waiting",
      "done",
      "rejected",
    ];
    async function ticket(label, assetId, room, wanted, reporter = admin) {
      let t = await step("ticket-" + label, () =>
        reporter.api(
          "POST",
          "tickets",
          {
            assetId,
            roomId: room.id,
            description:
              "[KIỂM THỬ WEB] " +
              label +
              ": thiết bị không khởi động hoặc sự cố điện trong phòng; kiểm tra kết nối và nguồn cấp.",
            version: zero,
          },
          201,
        ),
      );
      if (wanted === "rejected")
        return step("ticket-reject-" + label, () =>
          post("tickets/" + t.id + "/progress", {
            status: "rejected",
            result:
              "Đối chiếu: yêu cầu trùng; giữ hiện trạng và lập kế hoạch xử lý riêng.",
            cost: 0,
            version: t.version,
          }),
        );
      if (wanted === "new") return t;
      t = await step("ticket-assign-" + label, () =>
        post("tickets/" + t.id + "/assign", {
          technicianId: tech.actor.userId,
          version: t.version,
        }),
      );
      if (wanted === "received") return t;
      if (t.requiresHandover) {
        t = await step("ticket-dispatch-" + label, () => handover(t, "dispatch"));
      }
      t = await step("ticket-progress-" + label, () =>
        tech.api("POST", "tickets/" + t.id + "/progress", {
          status: "progress",
          result: "Đang kiểm tra nguồn và linh kiện.",
          cost: 150000,
          version: t.version,
        }),
      );
      if (wanted === "progress") return t;
      t = await step("ticket-waiting-" + label, () =>
        tech.api("POST", "tickets/" + t.id + "/progress", {
          status: "waiting",
          result: "Đã thay bộ nguồn; chạy thử ổn định, chờ quản lý xác nhận.",
          cost: 850000,
          version: t.version,
        }),
      );
      if (wanted === "waiting") return t;
      return step("ticket-done-" + label, () =>
        t.requiresHandover ? handover(t, "return") : post("tickets/" + t.id + "/progress", {
          status: "done",
          result: "Đã nghiệm thu thiết bị hoạt động bình thường.",
          cost: 850000,
          version: t.version,
        }),
      );
    }
    async function handover(ticket, stage) {
      const response = await admin.client.post(`/api/v1/tickets/${ticket.id}/handover/${stage}`, {
        headers: admin.headers,
        multipart: require('../web/tests/repair-document.cjs')(ticket.version),
      });
      if (!response.ok()) throw new Error(`Biên bản kiểm thử ${stage}: HTTP ${response.status()} ${await response.text()}`);
      return response.json();
    }
    for (let i = 0; i < 6; i++)
      await ticket(
        "TS-" + (i + 1),
        assets[i].id,
        rooms[Math.floor(i / 5)],
        ticketStates[i],
        i < 2 ? lecturer : admin,
      );
    for (let i = 0; i < 6; i++)
      await ticket("PHONG-" + (i + 1), null, rooms[4], ticketStates[i]);
    await ticket("NHIEU-PHIEU-1", assets[6].id, rooms[1], "done");
    await ticket("NHIEU-PHIEU-2", assets[6].id, rooms[1], "new");
    async function assetStatus(i, status) {
      await step("status-" + i, async () => {
        const a = (await all("assets?search=" + assets[i].code)).find(
          (x) => x.id === assets[i].id,
        );
        return post("assets/" + a.id + "/status", {
          status,
          reason: "[KIỂM THỬ WEB] Đánh giá hiện trạng trong kịch bản thử web.",
          version: a.version,
        });
      });
    }
    await assetStatus(45, "broken");
    await assetStatus(46, "broken");
    await assetStatus(50, "retired");
    await assetStatus(55, "retired");
    for (let i = 0; i < 3; i++)
      await transfer("pending-" + i, assets[30 + i], rooms[i], "pending");
    for (let i = 0; i < 2; i++)
      await transfer("cancelled-" + i, assets[35 + i], rooms[i], "cancelled");
    await transfer("relocate-38", assets[38], rooms[2]);
    await transfer("relocate-39", assets[39], rooms[2]);
    const inventories = [];
    for (const [name, roomIndex] of [
      ["Đã chốt phòng 103", 2],
      ["Đã chốt phòng 106", 5],
      ["Đang đối chiếu phòng 101", 0],
      ["Đồng bộ phòng 109", 8],
      ["Chờ kiểm kê phòng 111", 10],
    ])
      inventories.push(
        await step("inventory-" + roomIndex, () =>
          post(
            "inventories",
            {
              name: "[KIỂM THỬ WEB] " + name,
              roomId: rooms[roomIndex].id,
              unitId: roomUnits[roomIndex],
              version: zero,
            },
            201,
          ),
        ),
      );
    const detail = (inv) => get("inventories/" + inv.id);
    async function record(label, inv, items) {
      return step("record-" + label, async () => {
        const d = await detail(inv);
        return post("inventories/" + inv.id + "/record", {
          version: d.header.version,
          items: items(d),
        });
      });
    }
    const present = (
      item,
      room,
      note = "Đã đối chiếu mã, vị trí và tình trạng theo hồ sơ.",
    ) => ({
      id: item.id,
      result: "present",
      actualStatus: item.expectedStatus,
      observedRoomId: room.id,
      note,
    });
    let evidence;
    async function evidenceImage() {
      if (evidence) return evidence;
      const browser = await chromium.launch({
        channel: "msedge",
        headless: true,
      });
      try {
        const page = await browser.newPage({
          viewport: { width: 480, height: 280 },
        });
        await page.setContent(
          fs.readFileSync(
            path.join(__dirname, "fixtures/inventory-test-evidence.svg"),
            "utf8",
          ),
        );
        evidence = await page.locator("svg").screenshot({ type: "png" });
        return evidence;
      } finally {
        await browser.close();
      }
    }
    async function photo(label, inv, itemId) {
      return step("photo-" + label, async () => {
        const d = await detail(inv);
        const r = await admin.client.post(
          "/api/v1/inventory-items/" + itemId + "/attachments",
          {
            headers: admin.headers,
            multipart: {
              version: d.header.version,
              file: {
                name: "minh-chung-kiem-thu.png",
                mimeType: "image/png",
                buffer: await evidenceImage(),
              },
            },
          },
        );
        assert.equal(r.status(), 201, "Photo upload rejected");
        return r.json();
      });
    }
    for (let i = 0; i < 2; i++) {
      await record("final-" + i, inventories[i], (d) =>
        d.items.map((x) => present(x, rooms[i === 0 ? 2 : 5])),
      );
      const d = await detail(inventories[i]);
      await photo("final-" + i, inventories[i], d.items[0].id);
      await step("finalize-" + i, async () => {
        const current = await detail(inventories[i]);
        return post("inventories/" + inventories[i].id + "/finalize", {
          version: current.header.version,
        });
      });
    }
    const open = inventories[2];
    await record("open", open, (d) =>
      d.items.map((x, i) =>
        i === 1
          ? {
              id: x.id,
              result: "missing",
              actualStatus: null,
              observedRoomId: null,
              note: "Chưa tìm thấy thiết bị, cần xác minh người đang sử dụng.",
            }
          : i === 2
            ? {
                id: x.id,
                result: "broken",
                actualStatus: "broken",
                observedRoomId: rooms[0].id,
                note: "Tình trạng thực tế khác hồ sơ; cần xử lý chênh lệch.",
              }
            : i === 3
              ? {
                  id: x.id,
                  result: null,
                  actualStatus: null,
                  observedRoomId: null,
                  note: "Chưa kiểm tra, lưu nháp để tiếp tục.",
                }
              : present(x, rooms[0]),
      ),
    );
    let d = await detail(open);
    await photo("open", open, d.items[0].id);
    await step("extra-open", async () => {
      const current = await detail(open);
      return post(
        "inventories/" + open.id + "/extras",
        {
          version: current.header.version,
          description:
            "Bộ loa tìm thấy tại phòng chưa có trong danh sách; chờ xác định đơn vị quản lý.",
        },
        201,
      );
    });
    await step("extra-resolved-create", async () => {
      const current = await detail(open);
      return post(
        "inventories/" + open.id + "/extras",
        {
          version: current.header.version,
          description:
            "Máy chiếu mượn của phòng bên cạnh, cần đối chiếu phiếu mượn.",
        },
        201,
      );
    });
    await step("extra-resolve", async () => {
      const current = await detail(open);
      const extra = current.extras.find((x) =>
        x.description.startsWith("Máy chiếu mượn"),
      );
      return post(
        "inventories/" + open.id + "/extras/" + extra.id + "/resolve",
        {
          version: current.header.version,
          description:
            "Đã xác nhận thiết bị mượn và trả về phòng phụ trách; không ghi tăng tài sản.",
        },
      );
    });
    const sync = inventories[3];
    await record("before-sync", sync, (d) =>
      d.items
        .filter((x) => x.assetId === assets[40].id)
        .map((x) =>
          present(
            x,
            rooms[8],
            "Giữ ghi nhận và ảnh khi tài sản được chuyển ra khỏi phòng.",
          ),
        ),
    );
    d = await detail(sync);
    await photo(
      "archive",
      sync,
      d.items.find((x) => x.assetId === assets[40].id).id,
    );
    await transfer("archive-out", assets[40], rooms[9]);
    await transfer("sync-in", assets[47], rooms[8]);
    await step("sync", async () => {
      const current = await detail(sync);
      return post("inventories/" + sync.id + "/sync", {
        version: current.header.version,
      });
    });
    const allAssets = (await all("assets?search=WEB-")).filter((x) =>
      x.code.startsWith("WEB-"),
    );
    assert.equal(allAssets.length, 66);
    state.summary = {
      assets: allAssets.length,
      rooms: rooms.length,
      inventoryIds: inventories.map((x) => x.id),
      assetStates: Object.fromEntries(
        ["good", "broken", "repair", "retired"].map((s) => [
          s,
          allAssets.filter((a) => a.status === s).length,
        ]),
      ),
    };
    for (const inv of inventories) {
      const value = await detail(inv);
      if (value.header.status === "finalized")
        assert(
          value.items.every(
            (x) => x.result && x.actualStatus === x.expectedStatus,
          ),
        );
    }
    const archived = (await detail(sync)).items.find(
      (x) => x.assetId === assets[40].id,
    );
    assert.equal(archived.isActive, false);
    assert.equal(archived.attachments.length, 1);
    assert(archived.note);
    state.complete = true;
    save();
    console.log(JSON.stringify({ dataset: marker, ...state.summary }));
  } finally {
    for (const session of sessions) {
      try {
        await session.api("POST", "auth/logout", {}, 204);
      } finally {
        await session.client.dispose();
      }
    }
  }
}
main().catch((error) => {
  console.error("Data load stopped: " + error.message);
  process.exitCode = 1;
});
